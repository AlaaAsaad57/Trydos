import { search_log_index } from "./INDEXES";
import { headers } from "next/headers";
import { elasticSearchClient } from "./elasticsearch.config";
import { qaShopMustNot } from "./qaFilter";
import { LISTING_SORT_KEYS } from "./sortKeys";
import { LogServerError } from "utils/serverErrorReporter";

interface PopularSearchBucket {
  key: string;
  doc_count: number;
}

export interface PopularSearchTerm {
  term: string;
  count: number;
}

// Fields excluded from the WEB `_source` payload to shrink ES hit size, but
// still required by MOBILE API routes (source not in this repo) that read
// them directly from the hit. See getSourceFields(full).
const MOBILE_ONLY_SOURCE_FIELDS = [
  "custom_products.details", // full description; product detail page reads details from the Go backend, not this ES hit — but mobile still reads it here
  "custom_boutiques.banners", // web boutique page/aggregation fetch banners via their own separate _source specs
  "custom_categories.flat_photo_path", // web category icon navbar/chip data comes from separate queries (GetMainCategories, aggregation top_hits, serverRequests/Search.tsx), not this per-product hit
  "custom_categories.outline_photo_path",
  "custom_categories.png_photo_path",
  "custom_categories.fill_photo_path",
  "custom_categories.banner_photo_path",
];

export function getSourceFields(full: boolean = false): string[] {
  const baseFields = [
    "id",
    "status",
    "seller_status",
    "added_by",
    "countries_iso",
    "images",
    "videos",
    "thumbnail",
    "flash_deal_status",
    // "flash_deal_discount",
    "flash_deal_price",
    "offered_price",
    "unit_price",
    "country_offer_prices",
    "extra_price_for_country",
    "colors",
    "text_colors",
    "sync_color_images",
    // "discount",
    // "discount_type",
    // "redeem_discount_rate",
    "redeem_price",
    "current_stock",
    "boutique_id",
    // "available_size",
    "category_ids",
    "end_date",
    "start_date",
    "boutique.status",
    "brand.status",
    "brand.is_verified",
    "categories.num_available_product",
    "categories.status",
    "categories.position",
    "categories.id",
    "categories.parent_id",
    "categories.gender",
    "categories.group_age",
    "custom_brands.id",
    "custom_brands.name",
    "custom_brands.slug",
    "custom_brands.icon",
    "custom_brands.language_code",
    "custom_boutiques.id",
    "custom_boutiques.name",
    "custom_boutiques.slug",
    "custom_boutiques.language_code",
    "custom_categories.id",
    "custom_categories.category_id",
    "custom_categories.name",
    "custom_categories.slug",
    // "custom_categories.description",
    // "custom_categories.bio",
    "custom_categories.language_code",
    "custom_products.id",
    "custom_products.product_id",
    "custom_products.name",
    "custom_products.slug",
    "custom_products.status",
    "custom_products.language_code",
    "custom_products.label_names",
  ];

  return full ? [...baseFields, ...MOBILE_ONLY_SOURCE_FIELDS] : baseFields;
}

// ───────────────────────────────────────────────────────────────────────────
// Listing sort (ticket: listing-sort — docs/superpowers/specs/2026-07-01-listing-sort-design.md)
//
// Map a user-facing `?sort=` key → an Elasticsearch sort array. Rules:
//   • Every clause ALWAYS ends with `{ id: { order: "asc" } }` as the final
//     tie-breaker — required for `search_after` cursor stability (ADR-009).
//   • `missing: "_last"` keeps docs lacking the sort field at the end.
//   • Unknown / absent keys fall back to RELEVANCE, byte-for-byte identical to
//     the previous hardcoded default, so stale/malformed URLs degrade gracefully
//     and the default listing behaviour is unchanged.
// A-Z/Z-A sort on the localized product name: a Painless `_script` sort that
// lowercases `custom_products.name.keyword` at query time, filtered to the
// active locale's nested row so the correct localized name is the sort key.
// A plain field sort on the raw keyword is byte-order (uppercase A–Z sorts
// before lowercase a–z), which splits mixed-case catalogs into two blocks —
// the script makes the sort case-insensitive without an index/mapping change
// (`name.keyword` has no lowercase normalizer, and adding one needs a closed
// index + the Go indexer's mapping source). The script reads doc-values only
// (no `_source` parsing — the reason the price script sort was rejected does
// not apply); cost is ~µs per matching doc, so revisit the index-side
// normalized subfield if the catalog approaches ~100k products. True locale
// collation (ICU) remains deferred.
//
// Every field sort also carries `unmapped_type` so that if a field is absent
// from the index mapping, Elasticsearch does NOT throw
// ("No mapping found … to sort on") and 500 the listing — it treats the field
// as unmapped, `missing:"_last"` applies, and results fall back to the `id`
// tie-breaker. This is defensive: these fields are expected to be mapped, but an
// unmet assumption degrades gracefully instead of breaking the page. The name
// script sort keeps the same resilience via its `doc.containsKey` guard.
//
// Price sorts on the ROOT `offered_price` only. Per-country
// `country_offer_prices` overrides are intentionally NOT applied to the sort key
// — a CONFIRMED, locked decision (kept as-is), so a country-override product
// orders by its base price and can sit "off" vs. its country-accurate card price
// (e.g. country=sy: base offer 8, SY offer 28 → still sorts at 8).
// Why sort can't mirror the country-aware price FILTER/FACET (which do it
// script-free): filtering/aggregating over the nested `country_offer_prices` is
// boolean/bucketed (override-else-base via two `should`/agg branches — see
// buildCountryAwarePriceRangeCondition), but a sort needs ONE coalesced scalar
// per doc, COALESCE(country_override, offered_price), which ES can't derive from
// a nested value + a root value without either a query-time `_script` sort
// (parses _source per matching doc; rejected on perf at ~100k) or a
// backend-indexed flat effective-price field (needs Go indexer + mapping change).
// See ADR-010 for the same nested/no-script rationale on the filter side.
// ───────────────────────────────────────────────────────────────────────────

// The sort-key vocabulary lives in the client-safe ./sortKeys module (this file
// imports next/headers + the ES client, so a "use client" component must never
// import it). Re-exported here for server callers already importing from helpers.
export { LISTING_SORT_KEYS, type ListingSortKey } from "./sortKeys";

const RELEVANCE_SORT: any[] = [
  { _score: { order: "desc" } },
  { id: { order: "asc" } },
];

/** Fixed text, so the search backend compiles it once and not once per search:
 *  the list goes in `params`. The ids are text there (JSON object keys), so
 *  the product id is turned into text before the lookup. */
const MEANING_RANK_SCRIPT =
  "String key = String.valueOf(doc['id'].value); " +
  "return params.ranks.containsKey(key) ? params.ranks[key] : params.last;";

/** The order of the search box: the products of the meaning list first, in the
 *  list's own order, then the words matches by score. With no list it is the
 *  relevance order, with no script. */
export function buildMeaningFirstSort(meaningIds: number[]): any[] {
  if (meaningIds.length === 0) return [...RELEVANCE_SORT];
  return [
    {
      _script: {
        type: "number",
        order: "asc",
        script: {
          lang: "painless",
          source: MEANING_RANK_SCRIPT,
          params: {
            ranks: Object.fromEntries(meaningIds.map((id, place) => [String(id), place])),
            last: meaningIds.length,
          },
        },
      },
    },
    ...RELEVANCE_SORT,
  ];
}

/** True when the listing is in the relevance order: no sort key, or one that
 *  is not a known sort. Only that order reads the score. */
export function isRelevanceSort(sortKey: string | undefined | null): boolean {
  return !(LISTING_SORT_KEYS as readonly string[]).includes(sortKey ?? "");
}

export function buildSortClause(
  sortKey: string | undefined | null,
  languageCode: string,
): any[] {
  const tieBreaker = { id: { order: "asc" } };
  if (isRelevanceSort(sortKey)) return [...RELEVANCE_SORT];

  switch (sortKey) {
    case "best_selling":
      return [
        { orders_count: { order: "desc", missing: "_last", unmapped_type: "long" } },
        tieBreaker,
      ];
    case "newest":
      return [
        { created_at: { order: "desc", missing: "_last", unmapped_type: "date" } },
        tieBreaker,
      ];
    case "oldest":
      return [
        { created_at: { order: "asc", missing: "_last", unmapped_type: "date" } },
        tieBreaker,
      ];
    case "price_asc":
      return [
        { offered_price: { order: "asc", missing: "_last", unmapped_type: "double" } },
        tieBreaker,
      ];
    case "price_desc":
      return [
        { offered_price: { order: "desc", missing: "_last", unmapped_type: "double" } },
        tieBreaker,
      ];
    case "name_asc":
    case "name_desc": {
      const order = sortKey === "name_asc" ? "asc" : "desc";
      // Script sorts have no `missing:"_last"` — the sentinel keeps docs
      // without a localized name (or an unmapped field) at the end in either
      // direction: U+FFFF is above every real name (asc), "" below (desc).
      const missing = order === "asc" ? "\uffff" : "";
      return [
        {
          _script: {
            type: "string",
            order,
            nested: {
              path: "custom_products",
              filter: {
                term: { "custom_products.language_code": languageCode },
              },
            },
            script: {
              source:
                "doc.containsKey('custom_products.name.keyword') && doc['custom_products.name.keyword'].size() > 0 " +
                "? doc['custom_products.name.keyword'].value.toLowerCase() : params.missing",
              params: { missing },
            },
          },
        },
        tieBreaker,
      ];
    }
    default:
      return [...RELEVANCE_SORT];
  }
}

export interface ExtractFiltersResult {
  custom_products: CustomProduct[];
  prices: any;
}

export interface CustomProduct {
  id: string;
  product_id?: string;
  name?: string;
  slug?: string;
  status?: number;
  details?: string;
  language_code?: string;
  label_names?: string[];
  videos?: any[];
  thumbnail?: string;
  images?: any[];
  colors?: any[];
  sync_color_images?: any[];
  price?: number;
  offer_price?: number;
  boutique_id?: string;
  in_stock?: boolean;
  [key: string]: any;
}
export interface ColorItem {
  name: string;
  color?: string;
  [key: string]: any;
}

export interface SyncColorImage {
  color_name: string;
  [key: string]: any;
}
interface PriceRange {
  min_price: number;
  max_price: number;
  products_count: number;
}

interface FinalPrices {
  min_price: number;
  max_price: number;
  priceRanges: PriceRange[];
}
interface SearchFilters {
  categories?: string[];
  related_categories?: string[];
  brands?: string[];
  boutiques?: string[];
  colors?: string[];
  sizes?: string[];
  search_text?: string;
  priceRange?: number[];
  tags_names?: string[];
  featured?: boolean;
  flashdeal?: boolean;
}

interface FilterResult {
  id: string | number;
  name?: string;
  slug?: string;
  icon?: string;
  banner?: any;
  doc_count?: number;
}

interface CategoryFilter extends FilterResult {
  category_id?: string | number;
  bio?: string;
  description?: string;
  flat_photo_path?: string;
  png_photo_path?: string;
  fill_photo_path?: string;
  banner_photo_path?: string;
  num_available_product?: number;
  parent_id?: string | number | null;
  most_viewed_product_thumbnail?: string;
  gender?: number | null;
  group_age?: number | null;
  childes: CategoryFilter[];
}

export function normalizeCustomProducts(
  productsWithFilters: ExtractFiltersResult,
): ExtractFiltersResult {
  if (
    !productsWithFilters.custom_products ||
    productsWithFilters.custom_products.length === 0
  ) {
    return productsWithFilters;
  }

  productsWithFilters.custom_products?.forEach((product) => {
    // Read the lists, whether they are arrays or objects
    const colorsList = Array.isArray(product.colors)
      ? product.colors
      : product.colors || [];
    const syncList = Array.isArray(product.sync_color_images)
      ? product.sync_color_images
      : JSON.parse(product.sync_color_images || "[]") || [];

    // Apply filtering
    const cleaned = filterColorSyncObj(colorsList, syncList);

    // Reassign the cleaned values
    product.colors = cleaned.colors;
    product.sync_color_images = cleaned.sync_color_images;
    product.sync_color_images = cleaned.sync_color_images?.map((s) => ({
      ...s,
      color_trend: Boolean(s.color_trend),
      images: s.images.map((d) => ({ file_path: `/product/${d}` })),
    }));
    product.images = product.images.map((s) => ({
      file_path: `/product/${s}`,
    }));
  });

  return productsWithFilters;
}

function filterColorSyncObj(
  colors: ColorItem[],
  syncColorImages: SyncColorImage[],
): {
  colors: ColorItem[];
  sync_color_images: SyncColorImage[];
} {
  // Extract valid color names from colors array
  const validNames = colors.map((color) => color.name).filter((name) => name);

  // Filter sync_color_images to only include valid color names
  const filteredSync = syncColorImages.filter((item) => {
    return validNames.includes(item.color_name);
  });

  return {
    colors: colors,
    sync_color_images: filteredSync,
  };
}
export function extractFilters(
  products: any[],
  languageCode: string,
  isFromBrowser: boolean,
  country: string = "",
): ExtractFiltersResult {
  const customProducts: CustomProduct[] = [];

  products?.forEach((product) => {
    if (product.custom_products && Array.isArray(product.custom_products)) {
          const matchingCustomProduct = product.custom_products.find(
        (cp: any) => cp.language_code === languageCode,
      );
    if (matchingCustomProduct) {
        const processed = processCustomProduct(
          product,
          matchingCustomProduct,
          languageCode,
          isFromBrowser,
          country,
        );
        customProducts.push(processed);
      }
    }
  });

  // Calculate price range
  const prices = calculatePriceRange(products, country);

  return {
    custom_products: Object.values(customProducts),
    prices: prices,
  };
}

export function processCustomProduct(
  product: any,
  customProduct: any,
  languageCode: string,
  isFromBrowser: boolean,
  country: string = "",
): CustomProduct {
  const result: CustomProduct = { ...customProduct };

  result.videos = product.videos || [];
  result.thumbnail = product.thumbnail;

  const flashDealEndDate = product.end_date || null;
  const flashDealStartDate = product.start_date || null;
  const flashDealStatus = product.flash_deal_status || null;
  const flash_deal_price = product.flash_deal_price || null;

  // Handle flash deal
  if (
    flashDealStartDate &&
    flashDealEndDate &&
    String(flashDealStatus) === "1"
  ) {
    result.flash_deal_start_date = flashDealStartDate;
    result.flash_deal_end_date = flashDealEndDate;
    result.flash_deal_status = flashDealStatus;
    result.flash_deal_price = flash_deal_price;

    // is_flash_deal_active is NOT set here any more. Working it out needs the
    // clock, and this function now runs inside a cached scope on the homepage,
    // which would freeze the answer into the stored output. The one caller that
    // needs the field - the mobile related-products route - calls
    // computeFlashActive() itself, where the clock is real (finding 5).
  }

  result.images = parseJsonField(product.images);
  result.colors = product.colors;
  result.sync_color_images = product.sync_color_images || [];
  result.price = resolveUnitPriceForCountry(product, country);
  result.offer_price = resolveOfferPriceForCountry(product, country);
  result.boutique_id = product.boutique_id;
  result.in_stock = parseFloat(product.current_stock || "0") > 0;

  // Handle redeem discount
  const luck_price = product.redeem_price;

  result.seller_status = product?.seller_status || null;
  if (luck_price > 0) {
    result.redeem_price = luck_price;
    result.luck_price = luck_price;
  }

  // Process categories and brands
  result.category = getCustomCategoryFromHighestPositionCategory(
    product,
    languageCode,
  );
  result.categories = getAllCustomCategories(product, languageCode);
  let categories_data = extractCategoryHierarchy(product, languageCode);
  result.category_hierarchy = {
    main_category: categories_data?.main_category || null,
    sub_category: categories_data?.sub_category || null,
    sub_sub_category: categories_data?.sub_sub_category || null,
  };
  result.categories_tree = categoryNamesString(categories_data.categories_tree);
  // Find appropriate brand
  if (product.custom_brands && Array.isArray(product.custom_brands)) {
    for (const brand of product.custom_brands) {
      if (brand.language_code === languageCode) {
        result.brand = brand;
        if (product.brand?.is_verified) {
          result.brand.is_verified = product.brand.is_verified;
        } else {
          result.brand.is_verified = 0;
        }
        break;
      }
    }
  }

  if (isFromBrowser) {
    if (result.category) {
      removeCategoryExtraFields(result.category);
    }
  }

  return result;
}
function categoryNamesString(tree) {
  const names = [];

  function walk(nodes) {
    nodes?.forEach((node) => {
      names?.push(node.name);
      if (node.children && node.children.length) {
        walk(node.children);
      }
    });
  }

  walk(tree);
  return names.join(" | ");
}
function getAllCustomCategories(productData: any, lang: string): any[] {
  const result: any[] = [];

  if (!productData.category_ids || !Array.isArray(productData.category_ids)) {
    return result;
  }

  productData.category_ids.forEach((catIdData: any) => {
    if (!catIdData.id) return;

    const currentCategoryId = catIdData.id;

    // Find matching category for status check
    let matchingCategory: any = null;
    if (productData.categories && Array.isArray(productData.categories)) {
      matchingCategory = productData.categories.find(
        (cat: any) => cat.id == currentCategoryId,
      );
    }

    if (!matchingCategory || matchingCategory.status !== 1) {
      return;
    }

    // Find custom category
    let customCategory: any = null;
    if (
      productData.custom_categories &&
      Array.isArray(productData.custom_categories)
    ) {
      customCategory = productData.custom_categories.find(
        (cat: any) =>
          cat.category_id == currentCategoryId && cat.language_code === lang,
      );
    }

    if (customCategory) {
      result.push({
        ...customCategory,
        num_available_product: matchingCategory.num_available_product || null,
        most_viewed_product_thumbnail: productData.thumbnail || null,
      });
    }
  });

  return result;
}
export function calculateDiscountedPrice(
  originalPrice: number,
  discount: number,
  discountType: string,
): number {
  if (discountType === "percent") {
    return originalPrice - (originalPrice * discount) / 100;
  }
  // For flat discount
  return Math.max(0, originalPrice - discount);
}

// `extra_price` stays null when the record carries none. It used to be filled
// in with 0, which reads as "there is no extra charge for this country" — and
// resolveUnitPriceForCountry treats 0 as an answer, so the branch that works the
// charge out from the country's offer price could never run. Absent and zero are
// different facts and are kept apart here.
function normalizeCountryOfferPrices(
  value: any,
): Array<{
  country_iso: string;
  offer_price: number;
  extra_price: number | null;
}> {
  if (value === null || value === undefined || value === "") return [];

  let parsed = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return [];
    }
  }

  if (!Array.isArray(parsed)) return [];

  const normalized: Record<
    string,
    { country_iso: string; offer_price: number; extra_price: number | null }
  > = {};
  for (const item of parsed) {
    if (!item || typeof item !== "object") continue;
    const countryIso = String(item.country_iso || "")
      .trim()
      .toUpperCase();
    if (!countryIso) continue;

    const offerPrice =
      item.offer_price != null && !isNaN(Number(item.offer_price))
        ? Number(item.offer_price)
        : null;
    if (offerPrice === null) continue;

    normalized[countryIso] = {
      country_iso: countryIso,
      offer_price: offerPrice,
      extra_price:
        item.extra_price != null && !isNaN(Number(item.extra_price))
          ? Number(item.extra_price)
          : null,
    };
  }

  return Object.values(normalized);
}

function normalizeExtraPriceForCountry(value: any): any[] | null {
  if (value === null || value === undefined || value === "") return null;

  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }

  return Array.isArray(value) ? value : null;
}

export function resolveUnitPriceForCountry(
  product: any,
  countryIso: string,
): number {
  const baseUnitPrice = Number(product.unit_price || 0);
  const baseOfferPrice = Number(product.offered_price ?? baseUnitPrice);
  countryIso = String(countryIso || "")
    .trim()
    .toUpperCase();

  if (!countryIso) return baseUnitPrice;

  const countryOfferPrices = normalizeCountryOfferPrices(
    product.country_offer_prices,
  );
  for (const cop of countryOfferPrices) {
    if (cop.country_iso !== countryIso) continue;
    if (cop.extra_price != null && !isNaN(cop.extra_price)) {
      return Math.max(0, baseUnitPrice + cop.extra_price);
    }
    if (cop.offer_price != null && !isNaN(cop.offer_price)) {
      const derivedExtra = cop.offer_price - baseOfferPrice;
      return Math.max(0, baseUnitPrice + derivedExtra);
    }
  }

  const extraPrices =
    normalizeExtraPriceForCountry(product.extra_price_for_country) ?? [];
  for (const item of extraPrices) {
    if (!item || typeof item !== "object") continue;
    const itemIso = String(item.country_iso || "")
      .trim()
      .toUpperCase();
    if (itemIso !== countryIso) continue;
    const extra =
      item.extra_price != null && !isNaN(Number(item.extra_price))
        ? Number(item.extra_price)
        : 0;
    return Math.max(0, baseUnitPrice + extra);
  }

  return baseUnitPrice;
}

export function resolveOfferPriceForCountry(
  product: any,
  countryIso: string,
): number {
  const baseOfferPrice = Number(
    product.offered_price ?? product.unit_price ?? 0,
  );
  countryIso = String(countryIso || "")
    .trim()
    .toUpperCase();

  if (!countryIso) return baseOfferPrice;

  const countryOfferPrices = normalizeCountryOfferPrices(
    product.country_offer_prices,
  );
  for (const cop of countryOfferPrices) {
    if (cop.country_iso === countryIso) {
      return Number(cop.offer_price ?? baseOfferPrice);
    }
  }

  const extraPrices =
    normalizeExtraPriceForCountry(product.extra_price_for_country) ?? [];
  for (const item of extraPrices) {
    if (!item || typeof item !== "object") continue;
    const itemIso = String(item.country_iso || "")
      .trim()
      .toUpperCase();
    if (itemIso !== countryIso) continue;
    const extra =
      item.extra_price != null && !isNaN(Number(item.extra_price))
        ? Number(item.extra_price)
        : 0;
    return Math.max(0, baseOfferPrice + extra);
  }

  return baseOfferPrice;
}

export function buildCountryAwarePriceRangeCondition(
  priceRange: number[],
  countryIso: string,
): any {
  const minPrice = Number(priceRange[0] || 0);
  const maxPrice = Number(priceRange[1] || minPrice);

  const baseRangeCondition = {
    range: { offered_price: { gte: minPrice, lte: maxPrice } },
  };

  countryIso = String(countryIso || "")
    .trim()
    .toUpperCase();
  if (!countryIso) return baseRangeCondition;

  return {
    bool: {
      should: [
        {
          nested: {
            path: "country_offer_prices",
            ignore_unmapped: true,
            query: {
              bool: {
                must: [
                  {
                    term: {
                      "country_offer_prices.country_iso": countryIso,
                    },
                  },
                  {
                    range: {
                      "country_offer_prices.offer_price": {
                        gte: minPrice,
                        lte: maxPrice,
                      },
                    },
                  },
                ],
              },
            },
          },
        },
        {
          bool: {
            must: [
              {
                bool: {
                  must_not: [
                    {
                      nested: {
                        path: "country_offer_prices",
                        ignore_unmapped: true,
                        query: {
                          term: {
                            "country_offer_prices.country_iso": countryIso,
                          },
                        },
                      },
                    },
                  ],
                },
              },
              baseRangeCondition,
            ],
          },
        },
      ],
      minimum_should_match: 1,
    },
  };
}

function parseJsonField(jsonData: any): any[] {
  if (!jsonData) return [];

  try {
    if (typeof jsonData === "string") {
      const data = JSON.parse(jsonData);
      return Array.isArray(data) ? data : [];
    }
    return Array.isArray(jsonData) ? jsonData : [];
  } catch {
    return [];
  }
}
function extractCategoryHierarchy(productData: any, lang: string): any {
  if (!productData.category_ids || !Array.isArray(productData.category_ids)) {
    return {};
  }

  const categoriesByPosition: Record<number, any> = {};
  let categories_data = [];
  productData.category_ids.forEach((catIdData: any) => {
    if (!catIdData.id || typeof catIdData.position !== "number") {
      return;
    }

    const categoryId = catIdData.id;
    const position = catIdData.position;

    // Find custom category
    let customCategory: any = null;
    if (
      productData.custom_categories &&
      Array.isArray(productData.custom_categories)
    ) {
      customCategory = productData.custom_categories.find(
        (cat: any) =>
          cat.category_id == categoryId && cat.language_code === lang,
      );
      categories_data.push({
        ...productData.custom_categories.find(
          (cat: any) =>
            cat.category_id == categoryId && cat.language_code === lang,
        ),
        parent_id: productData?.categories?.find(
          (s) => parseInt(s.id) === parseInt(categoryId),
        )?.parent_id,
      });
    }

    if (customCategory) {
      categoriesByPosition[position] = {
        id: customCategory.id,
        name: customCategory.name,
      };
    }
  });

  const sortedCategories = Object.keys(categoriesByPosition)
    .sort((a, b) => parseInt(a) - parseInt(b))
    .map((key) => categoriesByPosition[parseInt(key)]);
  let arr = buildCategoryTree(categories_data);

  return {
    main_category: sortedCategories[0] || null,
    sub_category: sortedCategories[1] || null,
    sub_sub_category: sortedCategories[2] || null,
    categories_tree: arr,
  };
}
/**
 * Build a tree of categories from a flat array
 * where `parent_id` points to another item's `category_id`.
 */
function buildCategoryTree(categories) {
  const map = {}; // keyed by category_id
  const roots = [];

  // 1️⃣ Make a map from category_id → node
  categories.forEach((cat) => {
    map[cat.category_id] = {
      parent_id: cat.parent_id,
      name: cat.name,
      category_id: cat.category_id,
      children: [],
    };
  });

  // 2️⃣ Link nodes
  categories.forEach((cat) => {
    const node = map[cat.category_id];
    if (cat.parent_id && map[cat.parent_id]) {
      map[cat.parent_id].children.push(node);
    } else if (cat.parent_id === 0) {
      roots.push(node);
    } else {
      roots.push(node);
    }
  });

  return roots;
}

function getCustomCategoryFromHighestPositionCategory(
  productData: any,
  lang: string,
): any {
  if (!productData.category_ids || !Array.isArray(productData.category_ids)) {
    return null;
  }

  // Find category with highest position
  let highestCategory: any = null;
  productData.category_ids.forEach((catIdData: any) => {
    if (typeof catIdData.position === "number") {
      if (!highestCategory || catIdData.position > highestCategory.position) {
        highestCategory = catIdData;
      }
    }
  });

  if (!highestCategory) return null;

  const highestCategoryId = highestCategory.id;

  // Find matching category to check status
  let matchingCategory: any = null;
  if (productData.categories && Array.isArray(productData.categories)) {
    matchingCategory = productData.categories.find(
      (cat: any) => cat.id == highestCategoryId,
    );
  }

  if (!matchingCategory || matchingCategory.status !== 1) {
    return null;
  }

  // Find corresponding custom category
  let customCategory: any = null;
  if (
    productData.custom_categories &&
    Array.isArray(productData.custom_categories)
  ) {
    customCategory = productData.custom_categories.find(
      (cat: any) =>
        cat.category_id == highestCategoryId && cat.language_code === lang,
    );
  }

  if (!customCategory) return null;

  return {
    ...customCategory,
    num_available_product: matchingCategory.num_available_product || null,
    most_viewed_product_thumbnail: productData.thumbnail || null,
  };
}
function removeCategoryExtraFields(category: any): void {
  const fieldsToRemove = [
    "description",
    "bio",
    "outline_photo_path",
    "png_photo_path",
    "fill_photo_path",
    "banner_photo_path",
  ];

  fieldsToRemove.forEach((field) => {
    if (category[field] !== undefined) {
      delete category[field];
    }
  });
}
export function calculatePriceRange(
  products: any[],
  country: string = "",
): {
  min_price: number;
  max_price: number;
  priceRanges: any[];
} {
  let minPrice = Infinity;
  let maxPrice = -Infinity;

  products?.forEach((product) => {
    const price = resolveOfferPriceForCountry(product, country);
    if (price > 0) {
      minPrice = Math.min(minPrice, price);
      maxPrice = Math.max(maxPrice, price);
    }
  });
  let priceRanges = calculatePriceFilter(products, country);
  return {
    min_price: minPrice === Infinity ? 0 : minPrice,
    max_price: maxPrice === -Infinity ? 0 : maxPrice,
    priceRanges: priceRanges?.priceRanges ?? [],
  };
}
function calculatePriceFilter(
  products: any[],
  country: string = "",
): FinalPrices | null {
  if (products.length === 0) return null;

  const productPrices = products.map((product) =>
    resolveOfferPriceForCountry(product, country),
  );

  const minOfferPrice = Math.min(...productPrices);
  const maxOfferPrice = Math.max(...productPrices);

  if (minOfferPrice >= maxOfferPrice) return null;

  const diff = (maxOfferPrice - minOfferPrice) / 4;
  const boundaries = [
    minOfferPrice,
    minOfferPrice + diff,
    minOfferPrice + diff * 2,
    minOfferPrice + diff * 3,
    maxOfferPrice,
  ];

  const priceRanges: PriceRange[] = [];

  for (let i = 0; i < 4; i++) {
    const rangeMin = boundaries[i];
    const rangeMax = boundaries[i + 1];

    const productsCount = productPrices.filter(
      (price) => price >= rangeMin && price <= rangeMax,
    ).length;

    priceRanges.push({
      min_price: rangeMin,
      max_price: rangeMax,
      products_count: productsCount,
    });
  }

  return {
    min_price: minOfferPrice,
    max_price: maxOfferPrice,
    priceRanges,
  };
}

// ───────────────────────────────────────────────────────────────────────────
// Global price-facet aggregations (ticket: price-filter-elastic-aggregations)
//
// Compute the slider bounds, the distribution histogram, and equal-count price
// cards from ALL documents matching the active (non-price) filters — not just
// the current page — using only indexed fields (no scripts). The country-aware
// offer price lives in two indexed locations, so two populations are aggregated
// separately and merged in code:
//   P1 (override): nested `country_offer_prices[country].offer_price`
//   P3 (base):     root `offered_price` for docs without a country entry
// The price facet is self-excluding: callers pass the NON-price must/must_not so
// the bounds/cards reflect every other filter but not the selected price range.
// See ADR-010.
// ───────────────────────────────────────────────────────────────────────────

export const PRICE_CARD_COUNT = 5;
// Resolution of the merged price histogram. Kept fairly fine so the dense region
// of a skewed catalog (most products cheap, a few expensive) still resolves into
// several buckets; equal-count card boundaries are then interpolated within a
// bucket (see deriveEqualCountCards), so cards stay balanced regardless of skew.
export const PRICE_HISTOGRAM_BUCKETS = 200;

export function priceHistogramInterval(minPrice: number, maxPrice: number): number {
  const span = maxPrice - minPrice;
  if (!(span > 0)) return 1;
  return span / PRICE_HISTOGRAM_BUCKETS;
}

function countryOverrideNestedQuery(countryIso: string) {
  return {
    nested: {
      path: "country_offer_prices",
      ignore_unmapped: true,
      query: { term: { "country_offer_prices.country_iso": countryIso } },
    },
  };
}

// Phase 1 — merged min/max/count across both populations, wrapped in a filter
// context that re-applies all NON-price conditions (self-excluding facet).
export function buildPriceStatsAggregation(
  nonPriceMust: any[],
  nonPriceMustNot: any[],
  country: string,
): any {
  const countryIso = String(country || "").trim().toUpperCase();
  const aggs: Record<string, any> = {
    base_stats: {
      filter: countryIso
        ? { bool: { must_not: [countryOverrideNestedQuery(countryIso)] } }
        : { match_all: {} },
      aggs: { stats: { stats: { field: "offered_price" } } },
    },
  };
  if (countryIso) {
    aggs.country_stats = {
      nested: { path: "country_offer_prices" },
      aggs: {
        matched: {
          filter: { term: { "country_offer_prices.country_iso": countryIso } },
          aggs: {
            stats: { stats: { field: "country_offer_prices.offer_price" } },
          },
        },
      },
    };
  }
  return {
    filter: { bool: { must: nonPriceMust, must_not: nonPriceMustNot } },
    aggs,
  };
}

// Phase 2 — a fine fixed-interval histogram over both populations (shared
// interval + offset so the two bucket sets align), each with min_doc_count:1.
export function buildPriceHistogramAggregation(
  nonPriceMust: any[],
  nonPriceMustNot: any[],
  country: string,
  interval: number,
  offset: number,
): any {
  const countryIso = String(country || "").trim().toUpperCase();
  const safeInterval = interval > 0 ? interval : 1;
  const aggs: Record<string, any> = {
    base_hist: {
      filter: countryIso
        ? { bool: { must_not: [countryOverrideNestedQuery(countryIso)] } }
        : { match_all: {} },
      aggs: {
        hist: {
          histogram: {
            field: "offered_price",
            interval: safeInterval,
            offset,
            min_doc_count: 1,
          },
        },
      },
    },
  };
  if (countryIso) {
    aggs.country_hist = {
      nested: { path: "country_offer_prices" },
      aggs: {
        matched: {
          filter: { term: { "country_offer_prices.country_iso": countryIso } },
          aggs: {
            hist: {
              histogram: {
                field: "country_offer_prices.offer_price",
                interval: safeInterval,
                offset,
                min_doc_count: 1,
              },
            },
          },
        },
      },
    };
  }
  return {
    filter: { bool: { must: nonPriceMust, must_not: nonPriceMustNot } },
    aggs,
  };
}

// Merge the two populations' stats into global { min_price, max_price, total }.
export function mergePriceStats(priceFacetAgg: any): {
  min_price: number;
  max_price: number;
  total: number;
} {
  const base = priceFacetAgg?.base_stats?.stats;
  const country = priceFacetAgg?.country_stats?.matched?.stats;
  const parts: { count: number; min: number; max: number }[] = [];
  if (base && base.count > 0) parts.push(base);
  if (country && country.count > 0) parts.push(country);
  if (parts.length === 0) {
    return { min_price: 0, max_price: 0, total: 0 };
  }
  return {
    min_price: Math.min(...parts.map((p) => p.min)),
    max_price: Math.max(...parts.map((p) => p.max)),
    total: parts.reduce((sum, p) => sum + p.count, 0),
  };
}

// Merge the two populations' histograms by aligned bucket key.
export function mergePriceHistogram(
  priceFacetHistAgg: any,
  interval: number,
): { min_price: number; max_price: number; count: number }[] {
  const width = interval > 0 ? interval : 1;
  const byKey = new Map<number, number>();
  const add = (buckets: any[] = []) => {
    for (const b of buckets) {
      const key = Number(b.key);
      byKey.set(key, (byKey.get(key) || 0) + (b.doc_count || 0));
    }
  };
  add(priceFacetHistAgg?.base_hist?.hist?.buckets);
  add(priceFacetHistAgg?.country_hist?.matched?.hist?.buckets);
  return Array.from(byKey.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([key, count]) => ({
      min_price: key,
      max_price: key + width,
      count,
    }));
}

function priceRoundTo(value: number, decimals: number = 2): number {
  const f = Math.pow(10, decimals);
  return Math.round(value * f) / f;
}

// Count the histogram products overlapping [lo, hi], allocating each bucket's
// count proportionally to the overlap (piecewise-uniform assumption).
function countInPriceRange(
  buckets: { min_price: number; max_price: number; count: number }[],
  lo: number,
  hi: number,
): number {
  let c = 0;
  for (const b of buckets) {
    const width = b.max_price - b.min_price;
    if (width <= 0) {
      if (b.min_price >= lo && b.min_price <= hi) c += b.count;
      continue;
    }
    const overlapLo = Math.max(lo, b.min_price);
    const overlapHi = Math.min(hi, b.max_price);
    if (overlapHi <= overlapLo) continue;
    c += b.count * ((overlapHi - overlapLo) / width);
  }
  return Math.round(c);
}

// Derive up to `cardCount` equal-count (quantile) cards from the merged
// histogram. Boundaries are placed at the cumulative-count quantiles and
// INTERPOLATED within a bucket (piecewise-uniform), so the cards stay balanced
// even for highly skewed catalogs where most products fall in one wide bucket.
// Every card holds ≥1 product (the histogram uses min_doc_count:1), so no empty
// card is ever produced.
export function deriveEqualCountCards(
  histBuckets: { min_price: number; max_price: number; count: number }[],
  cardCount: number = PRICE_CARD_COUNT,
): PriceRange[] {
  const buckets = histBuckets.filter((b) => b.count > 0);
  if (!buckets.length) return [];
  const total = buckets.reduce((s, b) => s + b.count, 0);
  if (total <= 0) return [];

  const globalMin = buckets[0].min_price;
  const globalMax = buckets[buckets.length - 1].max_price;
  const n = Math.max(1, Math.min(cardCount, Math.floor(total)));
  if (n === 1) {
    return [
      { min_price: globalMin, max_price: globalMax, products_count: total },
    ];
  }

  // Interior boundaries at cumulative thresholds total*k/n (k = 1..n-1),
  // interpolated within the bucket that contains each threshold.
  const boundaries: number[] = [globalMin];
  let bi = 0;
  let cumBefore = 0;
  for (let k = 1; k < n; k++) {
    const threshold = (total * k) / n;
    while (
      bi < buckets.length - 1 &&
      cumBefore + buckets[bi].count < threshold
    ) {
      cumBefore += buckets[bi].count;
      bi++;
    }
    const b = buckets[bi];
    const within = b.count > 0 ? (threshold - cumBefore) / b.count : 0;
    const price = b.min_price + within * (b.max_price - b.min_price);
    boundaries.push(priceRoundTo(price));
  }
  boundaries.push(globalMax);

  const cards: PriceRange[] = [];
  for (let i = 0; i < boundaries.length - 1; i++) {
    const lo = boundaries[i];
    const hi = boundaries[i + 1];
    if (hi <= lo) continue; // skip degenerate ranges after rounding
    cards.push({
      min_price: lo,
      max_price: hi,
      products_count: countInPriceRange(buckets, lo, hi),
    });
  }
  return cards;
}

/**
 * Is this product's flash deal running at `now`?
 *
 * `now` is an argument on purpose. Reading the clock here would be a runtime read
 * inside whatever scope calls it, and the homepage now calls the surrounding code
 * from a cached scope - the answer would be frozen at the moment the entry was
 * written and stay wrong until it expired.
 *
 * The web storefront does not use this. normalizeListingProduct never copies the
 * field, and components/products/ProductCard/flashPrice.ts works the window out
 * in the browser, where the clock is the shopper's own. The mobile app reads it
 * from app/api/related-products/[id]/route.ts, which is a route handler and is
 * never cached - so it calls this with a real `new Date()` (finding 5).
 */
export function computeFlashActive(
  product: {
    flash_deal_start_date?: string | null;
    flash_deal_end_date?: string | null;
  },
  now: Date,
): boolean {
  const start = new Date(product?.flash_deal_start_date ?? "");
  const end = new Date(product?.flash_deal_end_date ?? "");
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return false;
  return now >= start && now <= end;
}

/** The conditions every catalogue query starts from.
 *
 *  `qaView` is the QA-mode switch, and it defaults to `false` — which is the
 *  filtered, shopper-facing behaviour. Every one of the twelve call sites keeps
 *  that default except one: `GetSearchData` in `serverRequests/Search.tsx`,
 *  which passes what `qaMode()` read off the request (to its results query
 *  and to its meaning list, `services/elastic/semanticTextSearch.ts`). A caller that passed a
 *  literal `true` would unfilter search for every customer, so nothing ever
 *  should. */
export function buildBaseConditions(
  filters: SearchFilters,
  country: string,
  qaView: boolean = false,
  /** The listing's search text extras (search by meaning). The analyser's
   *  colours and sizes join the words clause with AND; they are not the
   *  shopper's chips. `meaningIds` (the meaning kNN's kept products) turns the
   *  words clause into "words OR id list". Only used with a search text. */
  textMatch: { colors?: string[]; sizes?: string[]; meaningIds?: number[] } = {},
) {
  const categoriesFilterSlugs = [
    ...(filters.categories || []),
    ...(filters.related_categories || []),
  ];
  const uniqueCategorySlugs = Array.from(new Set(categoriesFilterSlugs));
  const fuzziness = calculateFuzziness(filters.search_text);
  const searchWords = filters.search_text
    ? filters.search_text
        .trim()
        .split(/\s+/)
        .filter((w) => w !== "")
    : [];
  const wordCount = searchWords.length;

  const mustConditions: any[] = [
    { term: { status: 1 } },
    { nested: { path: "boutique", query: { term: { "boutique.status": 1 } } } },
    { nested: { path: "brand", query: { term: { "brand.status": 1 } } } },
  ];
  const mustNotConditions: any[] = [{ exists: { field: "deleted_at" } }];

  // Hide QA shops from everybody except a request that proved it is QA mode.
  // Pushed first, beside `deleted_at`, because it belongs with the other
  // "this row is not for shoppers" rules rather than with the user's filters.
  if (!qaView) {
    mustNotConditions.push(qaShopMustNot());
  }

  // Add category filter
  if (uniqueCategorySlugs.length) {
    mustConditions.push({
      bool: {
        must: [
          {
            nested: {
              path: "categories",
              query: { term: { "categories.status": 1 } },
            },
          },
          {
            nested: {
              path: "custom_categories",
              query: {
                terms: {
                  "custom_categories.slug.keyword": uniqueCategorySlugs,
                },
              },
            },
          },
        ],
      },
    });
  }

  // Add brand filter
  if (filters.brands?.length) {
    mustConditions.push({
      bool: {
        must: [
          { nested: { path: "brand", query: { term: { "brand.status": 1 } } } },
          {
            nested: {
              path: "custom_brands",
              query: {
                terms: { "custom_brands.slug.keyword": filters.brands },
              },
            },
          },
        ],
      },
    });
  }

  // Add boutique filter
  if (filters.boutiques?.length) {
    mustConditions.push({
      nested: {
        path: "custom_boutiques",
        query: {
          terms: { "custom_boutiques.slug.keyword": filters.boutiques },
        },
      },
    });
  }

  // Add color filter
  if (filters.colors?.length) {
    mustConditions.push({
      bool: {
        should: filters.colors.map((color) => ({
          match_phrase: { text_colors: color },
        })),
      },
    });
  }

  // Add size filter
  if (filters.sizes?.length) {
    mustConditions.push({
      bool: {
        should: filters.sizes.map((size) => ({
          match_phrase: { available_size: size },
        })),
      },
    });
  }

  // Add price range filter (country-aware)
  if (
    filters.priceRange &&
    filters.priceRange?.filter((s) => !isNaN(s) && typeof s === "number").length
  ) {
    mustConditions.push(
      buildCountryAwarePriceRangeCondition(filters.priceRange, country),
    );
  }

  // Add search text conditions
  let wordsIndex = -1;
  let wordsPart: any = null;
  const meaningIds = textMatch.meaningIds || [];
  if (filters.search_text) {
    const wordsClause = buildSearchTextConditions(
      filters.search_text,
      searchWords,
      wordCount,
      fuzziness,
    );
    // The analyser's colour and size narrow the WORDS matches only, built like
    // the chips. A product found by meaning does not need them.
    const extras = [
      ...(textMatch.colors?.length
        ? [{ bool: { should: textMatch.colors.map((color) => ({ match_phrase: { text_colors: color } })) } }]
        : []),
      ...(textMatch.sizes?.length
        ? [{ bool: { should: textMatch.sizes.map((size) => ({ match_phrase: { available_size: size } })) } }]
        : []),
    ];
    wordsPart = extras.length ? { bool: { must: [wordsClause, ...extras] } } : wordsClause;
    wordsIndex = mustConditions.length;
    mustConditions.push(
      meaningIds.length
        ? { bool: { should: [wordsPart, { terms: { id: meaningIds } }], minimum_should_match: 1 } }
        : wordsPart,
    );
  }

  // Add seller conditions
  {
    mustConditions.push({
      bool: {
        should: [
          { term: { added_by: "admin" } },
          {
            bool: {
              must: [
                { term: { added_by: "seller" } },
                { term: { seller_status: "approved" } },
              ],
            },
          },
        ],
        minimum_should_match: 1,
      },
    });
  }

  // Add tags filter
  if (filters.tags_names?.length) {
    mustConditions.push({
      terms: { tags_names: filters.tags_names },
    });
  }

  // Add flash deal filter
  if (filters.featured) {
    mustConditions.push({
      term: {
        featured: 1,
      },
    });
    mustNotConditions.push({
      exists: { field: "flash_deal" },
    });
  } else if (filters.flashdeal === true) {
    // The range bound is the search engine's own date math, not a JavaScript
    // clock. "now/d" is the start of the current day, worked out by
    // Elasticsearch when the query actually runs.
    //
    // A `new Date()` here would be a clock read inside a cached scope. It does
    // not fail - it is worse than that. The build runs it once and writes the
    // day into the stored output, so the bound keeps matching the day the entry
    // was written: deals that start later never appear, and deals that ended
    // keep showing, until the entry expires. Nothing reports it (finding 6).
    //
    // start_date and end_date are mapped "type": "date" on the catalog index, so
    // date math is valid on them. See docs/homepage-cache-phase-2-measurements.md.
    mustConditions.push({
      bool: {
        must: [
          { term: { flash_deal_status: 1 } },
          { exists: { field: "start_date" } },
          { exists: { field: "end_date" } },
          { range: { start_date: { lte: "now/d" } } },
          { range: { end_date: { gte: "now/d" } } },
        ],
      },
    });
  }

  // Add country restrictions
  if (country) {
    const upperCountry = country.toUpperCase();

    mustNotConditions.push(
      {
        nested: {
          path: "countries_iso",
          ignore_unmapped: true,
          query: { term: { "countries_iso.iso": upperCountry } },
        },
      },
      {
        nested: {
          path: "categories",
          ignore_unmapped: true,
          query: {
            nested: {
              path: "categories.countries_iso",
              query: { term: { "categories.countries_iso.iso": upperCountry } },
            },
          },
        },
      },
      {
        nested: {
          path: "brand",
          ignore_unmapped: true,
          query: {
            nested: {
              path: "brand.countries_iso",
              query: { term: { "brand.countries_iso.iso": upperCountry } },
            },
          },
        },
      },
      {
        nested: {
          path: "boutique",
          ignore_unmapped: true,
          query: {
            nested: {
              path: "boutique.countries_iso",
              query: { term: { "boutique.countries_iso.iso": upperCountry } },
            },
          },
        },
      },
    );
  }

  // Add category status restriction
  mustNotConditions.push({
    nested: {
      path: "categories",
      query: {
        bool: {
          must: [{ term: { "categories.status": 0 } }],
        },
      },
    },
  });

  return {
    must: mustConditions,
    must_not: mustNotConditions,
    query: meaningQuery(mustConditions, mustNotConditions, wordsIndex, wordsPart, meaningIds),
  };
}

/** The main listing query for the relevance order (OQ-9 in
 *  _specs/listing-search-by-meaning/plan.md). With no meaning list it is
 *  today's `{ must, must_not }`. With one, a words match keeps exactly today's
 *  score (the words branch holds every condition again), and a product found
 *  only by meaning scores exactly 0, so the `id` tie order sorts those after
 *  every words match. The other conditions also sit in `filter`, where they
 *  match without scoring. Checked on staging 2026-12-13. */
function meaningQuery(
  must: any[],
  mustNot: any[],
  wordsIndex: number,
  wordsPart: any,
  meaningIds: number[],
) {
  if (wordsIndex < 0 || meaningIds.length === 0) {
    return { bool: { must, must_not: mustNot } };
  }
  const others = must.filter((_, i) => i !== wordsIndex);
  return {
    bool: {
      filter: others,
      must_not: mustNot,
      must: [
        {
          bool: {
            minimum_should_match: 1,
            should: [
              { bool: { must: [wordsPart, ...others] } },
              { constant_score: { filter: { terms: { id: meaningIds } }, boost: 0 } },
            ],
          },
        },
      ],
    },
  };
}

function buildSearchTextConditions(
  searchText: string,
  searchWords: string[],
  wordCount: number,
  fuzziness: string | number | null,
): any {
  const shouldClauses: any[] = [];

  // Nested product search
  shouldClauses.push({
    nested: {
      path: "custom_products",
      query: {
        bool: {
          should: [
            // Exact phrase matches
            {
              multi_match: {
                query: searchText,
                fields: [
                  "custom_products.name.exact^4",
                  "custom_products.slug.english^3",
                  "custom_products.descriptors_names.english^2",
                  "custom_products.label_names.english^2.5",
                  "custom_products.label_names.exact^2",
                  "custom_products.similar_words.english^2",
                  "custom_products.similar_words.exact^2",
                ],
                type: "phrase",
                analyzer: "english_edge_ngram_analyzer",
                slop: 0,
                boost: 10,
              },
            },
            {
              multi_match: {
                query: searchText,
                fields: [
                  "custom_products.name.exact^4",
                  "custom_products.slug.english^3",
                  "custom_products.descriptors_names.english^2",
                  "custom_products.label_names.english^2.5",
                  "custom_products.similar_words.english^2",
                  "custom_products.label_names.exact^2",
                  "custom_products.similar_words.exact^2",
                ],
                type: "phrase",
                analyzer: "standard",
                slop: 0,
                boost: 10,
              },
            },
            {
              multi_match: {
                query: searchText,
                fields: [
                  "custom_products.name.arabic^4",
                  "custom_products.slug.arabic^3",
                  "custom_products.descriptors_names.arabic^2",
                  "custom_products.label_names.arabic^2.5",
                  "custom_products.label_names.exact^2",
                  "custom_products.similar_words.english^2",
                  "custom_products.similar_words.exact^2",
                ],
                type: "phrase",
                analyzer: "arabic",
                slop: 0,
                boost: 10,
              },
            },
            // Fuzzy matches
            {
              multi_match: {
                query: searchText,
                fields: [
                  "custom_products.details^1",
                  "custom_products.name.english^2",
                  "custom_products.slug.english^1",
                  "custom_products.descriptors_names.english",
                  "custom_products.label_names.english^1.5",
                  "custom_products.similar_words.english^2",
                ],
                analyzer: "standard",
                ...(fuzziness && { fuzziness }),
                type: "best_fields",
                boost: 5,
              },
            },
            {
              multi_match: {
                query: searchText,
                fields: [
                  "custom_products.details.arabic^1",
                  "custom_products.name.arabic^2",
                  "custom_products.slug.arabic^1",
                  "custom_products.descriptors_names.arabic",
                  "custom_products.label_names.arabic^1.5",
                  "custom_products.similar_words.arabic^2",
                ],
                analyzer: "arabic",
                ...(fuzziness && { fuzziness }),
                type: "best_fields",
                boost: 5,
              },
            },
          ],
          minimum_should_match: 1,
        },
      },
    },
  });

  // Nested categories search
  shouldClauses.push({
    nested: {
      path: "custom_categories",
      query: {
        bool: {
          should: [
            {
              multi_match: {
                query: searchText,
                fields: ["custom_categories.name.english^1"],
                analyzer: "standard",
                ...(fuzziness && { fuzziness }),
                type: "best_fields",
                boost: 5,
              },
            },
            {
              multi_match: {
                query: searchText,
                fields: ["custom_categories.name.arabic^1"],
                analyzer: "arabic",
                ...(fuzziness && { fuzziness }),
                type: "best_fields",
                boost: 5,
              },
            },
          ],
          minimum_should_match: 1,
        },
      },
    },
  });

  // Nested brands search
  shouldClauses.push({
    nested: {
      path: "custom_brands",
      query: {
        bool: {
          should: [
            {
              multi_match: {
                query: searchText,
                fields: ["custom_brands.name.english^1"],
                analyzer: "standard",
                ...(fuzziness && { fuzziness }),
                type: "best_fields",
                boost: 2,
              },
            },
            {
              multi_match: {
                query: searchText,
                fields: ["custom_brands.name.arabic^1"],
                analyzer: "arabic",
                ...(fuzziness && { fuzziness }),
                type: "best_fields",
                boost: 2,
              },
            },
          ],
          minimum_should_match: 1,
        },
      },
    },
  });

  // Colors search
  shouldClauses.push({
    multi_match: {
      query: searchText,
      fields: [
        "similar_words_colors^3",
        "similar_words_colors.arabic^2",
        "similar_words_colors.english^2",
      ],
      type: "best_fields",
      boost: 2,
    },
  });

  // Multi-word search logic
  if (wordCount > 1 && wordCount < 3) {
    shouldClauses.push(buildMultiWordSearch(searchWords, fuzziness));
  }

  if (wordCount > 2) {
    const atLeastTwoClause = buildAtLeastTwoClause(searchWords, fuzziness);
    if (atLeastTwoClause) {
      shouldClauses.push(atLeastTwoClause);
    }
  }

  return {
    bool: {
      should: shouldClauses,
      minimum_should_match: 1,
    },
  };
}
function buildMultiWordSearch(
  searchWords: string[],
  fuzziness: string | number | null,
): any {
  const mustClauses: any[] = [];

  searchWords.forEach((word) => {
    if (!word || word.trim() === "") return;

    const trimmedWord = word.trim();
    const wordShould: any[] = [];

    // Search in nested custom_products
    wordShould.push({
      nested: {
        path: "custom_products",
        query: {
          bool: {
            should: [
              {
                multi_match: {
                  query: trimmedWord,
                  fields: [
                    "custom_products.details^1",
                    "custom_products.name.english^2",
                    "custom_products.label_names.english^2",
                    "custom_products.label_names.exact^1.5",
                    "custom_products.similar_words.english^2",
                  ],
                  analyzer: "standard",
                  ...(fuzziness && { fuzziness }),
                  type: "best_fields",
                  boost: 5,
                },
              },
              {
                multi_match: {
                  query: trimmedWord,
                  fields: [
                    "custom_products.details.arabic^1",
                    "custom_products.name.arabic^2",
                    "custom_products.label_names.arabic^2",
                    "custom_products.label_names.exact^1.5",
                    "custom_products.similar_words.english^2",
                  ],
                  analyzer: "arabic",
                  ...(fuzziness && { fuzziness }),
                  type: "best_fields",
                  boost: 5,
                },
              },
            ],
            minimum_should_match: 1,
          },
        },
      },
    });

    // Search in nested custom_categories
    wordShould.push({
      nested: {
        path: "custom_categories",
        query: {
          bool: {
            should: [
              {
                multi_match: {
                  query: trimmedWord,
                  fields: ["custom_categories.name.english^1"],
                  analyzer: "standard",
                  ...(fuzziness && { fuzziness }),
                  type: "best_fields",
                  boost: 2,
                },
              },
              {
                multi_match: {
                  query: trimmedWord,
                  fields: ["custom_categories.name.arabic^1"],
                  analyzer: "arabic",
                  ...(fuzziness && { fuzziness }),
                  type: "best_fields",
                  boost: 2,
                },
              },
            ],
            minimum_should_match: 1,
          },
        },
      },
    });

    // Search in nested custom_brands
    wordShould.push({
      nested: {
        path: "custom_brands",
        query: {
          bool: {
            should: [
              {
                multi_match: {
                  query: trimmedWord,
                  fields: ["custom_brands.name.english^1"],
                  analyzer: "standard",
                  ...(fuzziness && { fuzziness }),
                  type: "best_fields",
                  boost: 4,
                },
              },
              {
                multi_match: {
                  query: trimmedWord,
                  fields: ["custom_brands.name.arabic^1"],
                  analyzer: "arabic",
                  ...(fuzziness && { fuzziness }),
                  type: "best_fields",
                  boost: 4,
                },
              },
            ],
            minimum_should_match: 1,
          },
        },
      },
    });

    mustClauses.push({
      bool: {
        should: wordShould,
        minimum_should_match: 1,
      },
    });
  });

  return {
    bool: {
      must: mustClauses,
    },
  };
}
function buildAtLeastTwoClause(
  searchWords: string[],
  fuzziness: string | number | null,
  boost: number = 1,
): any | null {
  const shouldClausesForEachWord: any[] = [];

  searchWords.forEach((word) => {
    if (!word || word.trim() === "") return;

    const trimmedWord = word.trim();
    const subShould: any[] = [];

    // Search in nested custom_products
    subShould.push({
      nested: {
        path: "custom_products",
        query: {
          bool: {
            should: [
              {
                multi_match: {
                  query: trimmedWord,
                  fields: [
                    "custom_products.details^1",
                    "custom_products.name.english^2",
                    "custom_products.similar_words.english^2",
                  ],
                  analyzer: "standard",
                  ...(fuzziness && { fuzziness }),
                  type: "best_fields",
                  boost: 5,
                },
              },
              {
                multi_match: {
                  query: trimmedWord,
                  fields: [
                    "custom_products.details.arabic^1",
                    "custom_products.name.arabic^2",
                    "custom_products.similar_words.arabic^2",
                  ],
                  analyzer: "arabic",
                  ...(fuzziness && { fuzziness }),
                  type: "best_fields",
                  boost: 5,
                },
              },
            ],
            minimum_should_match: 1,
          },
        },
      },
    });

    // Search in nested custom_categories
    subShould.push({
      nested: {
        path: "custom_categories",
        query: {
          bool: {
            should: [
              {
                multi_match: {
                  query: trimmedWord,
                  fields: ["custom_categories.name.english^1"],
                  analyzer: "standard",
                  ...(fuzziness && { fuzziness }),
                  type: "best_fields",
                  boost: 2,
                },
              },
              {
                multi_match: {
                  query: trimmedWord,
                  fields: ["custom_categories.name.arabic^1"],
                  analyzer: "arabic",
                  ...(fuzziness && { fuzziness }),
                  type: "best_fields",
                  boost: 2,
                },
              },
            ],
            minimum_should_match: 1,
          },
        },
      },
    });

    // Search in nested custom_brands
    subShould.push({
      nested: {
        path: "custom_brands",
        query: {
          bool: {
            should: [
              {
                multi_match: {
                  query: trimmedWord,
                  fields: ["custom_brands.name.english^1"],
                  analyzer: "standard",
                  ...(fuzziness && { fuzziness }),
                  type: "best_fields",
                  boost: 2,
                },
              },
              {
                multi_match: {
                  query: trimmedWord,
                  fields: ["custom_brands.name.arabic^1"],
                  analyzer: "arabic",
                  ...(fuzziness && { fuzziness }),
                  type: "best_fields",
                  boost: 2,
                },
              },
            ],
            minimum_should_match: 1,
          },
        },
      },
    });

    shouldClausesForEachWord.push({
      bool: {
        should: subShould,
        minimum_should_match: 1,
      },
    });
  });

  const minimumMatch = searchWords.length < 4 ? 2 : 3;
  const finalBoost = searchWords.length >= 4 ? boost * 2 : boost;

  return {
    bool: {
      should: shouldClausesForEachWord,
      minimum_should_match: minimumMatch,
      boost: finalBoost,
    },
  };
}

function calculateFuzziness(searchText?: string): string | number | null {
  if (!searchText) return null;
  return 1;
}

export function buildAggregations(
  mustConditions: any[],
  mustNotConditions: any[],
  languageCode: string,
  filtersSize: number,
  relatedMustConditions: any[] = mustConditions,
  relatedMustNotConditions: any[] = mustNotConditions,
): Record<string, any> {
  const relatedBucketsSize = Math.max(1000, filtersSize);
  const filterCondition = {
    bool: {
      must: mustConditions,
      must_not: mustNotConditions,
    },
  };

  return {
    filtered_results: {
      filter: filterCondition,
      aggs: {
        top_brands: {
          nested: { path: "custom_brands" },
          aggs: {
            filtered_brands: {
              filter: { term: { "custom_brands.language_code": languageCode } },
              aggs: {
                brands_by_id: {
                  terms: { field: "custom_brands.id", size: filtersSize },
                  aggs: {
                    brand_details: {
                      top_hits: {
                        _source: {
                          includes: [
                            "custom_brands.name",
                            "custom_brands.slug",
                            "custom_brands.icon",
                          ],
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        top_boutiques: {
          nested: { path: "custom_boutiques" },
          aggs: {
            filtered_boutiques: {
              filter: {
                term: { "custom_boutiques.language_code": languageCode },
              },
              aggs: {
                boutiques_by_id: {
                  terms: { field: "custom_boutiques.id", size: filtersSize },
                  aggs: {
                    boutique_details: {
                      top_hits: {
                        _source: {
                          includes: [
                            "custom_boutiques.name",
                            "custom_boutiques.slug",
                            "custom_boutiques.banners",
                          ],
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        top_categories: {
          nested: { path: "custom_categories" },
          aggs: {
            filtered_categories: {
              filter: {
                bool: {
                  must: [
                    {
                      term: { "custom_categories.language_code": languageCode },
                    },
                    { term: { "custom_categories.position": 0 } }, // or "0" if it's a string
                  ],
                },
              },
              aggs: {
                categories_by_id: {
                  terms: {
                    field: "custom_categories.category_id",
                    size: filtersSize,
                  },
                  aggs: {
                    category_details: {
                      top_hits: {
                        size: 1,
                        _source: {
                          includes: [
                            "custom_categories.id",
                            "custom_categories.category_id",
                            "custom_categories.name",
                            "custom_categories.slug",
                            "custom_categories.bio",
                            "custom_categories.description",
                            "custom_categories.flat_photo_path",
                            "custom_categories.png_photo_path",
                            "custom_categories.fill_photo_path",
                            "custom_categories.banner_photo_path",
                          ],
                        },
                      },
                    },
                    to_product: {
                      reverse_nested: {},
                      aggs: {
                        product_thumbnail: {
                          top_hits: {
                            size: 1,
                            _source: { includes: ["thumbnail"] },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        top_orig_categories: {
          nested: { path: "categories" },
          aggs: {
            orig_categories_by_id: {
              terms: { field: "categories.id", size: filtersSize },
              aggs: {
                orig_category_details: {
                  top_hits: {
                    size: 1,
                    _source: {
                      includes: [
                        "categories.id",
                        "categories.num_available_product",
                        "categories.parent_id",
                        "categories.most_viewed_product_thumbnail",
                        "categories.gender",
                        "categories.group_age",
                      ],
                    },
                  },
                },
              },
            },
          },
        },
        top_colors: {
          nested: { path: "colors" },
          aggs: {
            colors_by_color: {
              terms: { field: "colors.color.keyword", size: filtersSize },
            },
          },
        },
        top_sizes: {
          nested: { path: "available_size_as_json" },
          aggs: {
            available_size_as_json_by_size: {
              terms: {
                field: "available_size_as_json.size.keyword",
                size: filtersSize,
              },
            },
          },
        },
      },
    },
    global_related_scope: {
      global: {},
      aggs: {
        related_filtered_results: {
          filter: {
            bool: {
              must: relatedMustConditions,
              must_not: relatedMustNotConditions,
            },
          },
          aggs: {
            related_categories: {
              nested: { path: "categories" },
              aggs: {
                categories_with_gender_age: {
                  terms: { field: "categories.id", size: relatedBucketsSize },
                  aggs: {
                    category_details: {
                      top_hits: {
                        size: 1,
                        _source: {
                          includes: [
                            "categories.id",
                            "categories.num_available_product",
                            "categories.parent_id",
                            "categories.gender",
                            "categories.group_age",
                            "categories.most_viewed_product_thumbnail",
                          ],
                        },
                      },
                    },
                  },
                },
              },
            },
            related_custom_categories: {
              nested: { path: "custom_categories" },
              aggs: {
                filtered_categories: {
                  filter: {
                    term: { "custom_categories.language_code": languageCode },
                  },
                  aggs: {
                    categories_by_id: {
                      terms: {
                        field: "custom_categories.category_id",
                        size: relatedBucketsSize,
                      },
                      aggs: {
                        category_details: {
                          top_hits: {
                            size: 1,
                            _source: {
                              includes: [
                                "custom_categories.id",
                                "custom_categories.category_id",
                                "custom_categories.name",
                                "custom_categories.slug",
                                "custom_categories.bio",
                                "custom_categories.description",
                                "custom_categories.flat_photo_path",
                                "custom_categories.png_photo_path",
                                "custom_categories.fill_photo_path",
                                "custom_categories.banner_photo_path",
                              ],
                            },
                          },
                        },
                        to_product: {
                          reverse_nested: {},
                          aggs: {
                            product_thumbnail: {
                              top_hits: {
                                size: 1,
                                _source: { includes: ["thumbnail"] },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  };
}

/**
 * The sub-categories (position 1 and 2) of the products a search found, with
 * their original category data. The main categories (position 0) come from
 * `buildAggregations`. The listing and the search box put these in their one
 * query (`child_categories`); photo search puts them in its kNN query.
 */
export function buildChildCategoryAggregations(languageCode: string) {
  return {
    top_categories: {
      nested: { path: "custom_categories" },
      aggs: {
        filtered_categories: {
          filter: {
            bool: {
              must: [
                {
                  term: {
                    "custom_categories.language_code": languageCode,
                  },
                },
                // or "0" if it's a string
              ],
              must_not: [{ term: { "custom_categories.position": 0 } }],
            },
          },
          aggs: {
            categories_by_id: {
              terms: {
                field: "custom_categories.category_id",
                size: 1000,
              },
              aggs: {
                category_details: {
                  top_hits: {
                    size: 1,
                    _source: {
                      includes: [
                        "custom_categories.id",
                        "custom_categories.category_id",
                        "custom_categories.name",
                        "custom_categories.slug",
                        "custom_categories.bio",
                        "custom_categories.description",
                        "custom_categories.flat_photo_path",
                        "custom_categories.png_photo_path",
                        "custom_categories.fill_photo_path",
                        "custom_categories.banner_photo_path",
                      ],
                    },
                  },
                },
                to_product: {
                  reverse_nested: {},
                  aggs: {
                    product_thumbnail: {
                      top_hits: {
                        size: 1,
                        _source: { includes: ["thumbnail"] },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    top_orig_categories: {
      nested: { path: "categories" },
      aggs: {
        orig_categories_by_id: {
          terms: { field: "categories.id", size: 1000 },
          aggs: {
            orig_category_details: {
              top_hits: {
                size: 1,
                _source: {
                  includes: [
                    "categories.id",
                    "categories.num_available_product",
                    "categories.parent_id",
                    "categories.most_viewed_product_thumbnail",
                    "categories.gender",
                    "categories.group_age",
                  ],
                },
              },
            },
          },
        },
      },
    },
  };
}

/** The chip lists of the search overlay: brands, boutiques, the category tree
 *  and the related categories. Text search and photo search both use it, so
 *  the chips mean the same in both: what the found products have.
 *
 *  - `aggregations`: the `filtered_results` part of `buildAggregations`.
 *  - `childAggregations`: the answer of `buildChildCategoryAggregations`.
 *  - `relatedAggregations`: `global_related_scope.related_filtered_results`. */
export function shapeSearchChips({
  aggregations = {},
  childAggregations = {},
  relatedAggregations = {},
  selectedCategories = [],
  filtersOffset = 1,
}: {
  aggregations?: any;
  childAggregations?: any;
  relatedAggregations?: any;
  selectedCategories?: any[];
  filtersOffset?: number;
}) {
  const mainBuckets =
    aggregations.top_categories?.filtered_categories?.categories_by_id
      ?.buckets || [];
  const childBuckets =
    childAggregations.top_categories?.filtered_categories?.categories_by_id
      ?.buckets || [];
  const origBuckets = (
    aggregations.top_orig_categories?.orig_categories_by_id?.buckets || []
  ).concat(
    childAggregations.top_orig_categories?.orig_categories_by_id?.buckets ||
      [],
  );

  const categoriesResult = processCategoriesAggregation(
    mainBuckets.concat(childBuckets),
    origBuckets,
    filtersOffset,
  );
  const categories = categoriesResult.categories;

  const selectedCategorySlugs = new Set(
    (selectedCategories || []).map((slug: any) => String(slug)),
  );
  const related = processRelatedCategories(
    relatedAggregations,
    categoriesResult.genderAgePairs,
    filtersOffset,
  ).filter(
    (category: any) =>
      category?.slug && !selectedCategorySlugs.has(category.slug),
  );

  return {
    brands: processBrandsAggregation(
      aggregations.top_brands?.filtered_brands?.brands_by_id?.buckets || [],
      filtersOffset,
    ),
    boutiques: processBoutiquesAggregation(
      aggregations.top_boutiques?.filtered_boutiques?.boutiques_by_id
        ?.buckets || [],
      filtersOffset,
    ),
    categories,
    related_categories: related.map((s: any) => ({
      ...s,
      group_age: GroupAgeEnum[s.group_age]
        ? GroupAgeEnum[s.group_age].label
        : s.group_age,
      gender: GenderEnum[s.gender] ? GenderEnum[s.gender].label : s.gender,
      realted: PopulateCategories({ categories })
        .filter(
          (category: any) =>
            category.group_age === s.group_age &&
            category.gender === s.gender,
        )
        .map((category: any) => category.slug),
    })),
  };
}

export function processBrandsAggregation(
  buckets: any[],
  filtersOffset: number,
): FilterResult[] {
  const brandsFilter: FilterResult[] = [];

  buckets.forEach((bucket) => {
    const brandHit = bucket.brand_details?.hits?.hits?.[0]?._source;

    if (brandHit) {
      brandsFilter.push({
        id: bucket.key,
        name: brandHit.name || "",
        slug: brandHit.slug || "",
        icon: brandHit.icon || "",
      });
    } else {
      brandsFilter.push({
        id: bucket.key,
        doc_count: bucket.doc_count,
      });
    }
  });

  return paginateFilters(brandsFilter, filtersOffset);
}

/**
 * Process boutiques aggregation
 */
export function processBoutiquesAggregation(
  buckets: any[],
  filtersOffset: number,
): FilterResult[] {
  const boutiquesFilter: FilterResult[] = [];

  buckets.forEach((bucket) => {
    const hit = bucket.boutique_details?.hits?.hits?.[0]?._source;

    if (hit) {
      // Filter first non-deleted banner
      let banner = null;
      if (hit.banners && Array.isArray(hit.banners)) {
        for (const b of hit.banners) {
          if (!b.deleted_at) {
            banner = { ...b };
            delete banner.deleted_at;
            break;
          }
        }
      }

      boutiquesFilter.push({
        id: bucket.key,
        name: hit.name || "",
        slug: hit.slug || "",
        banner: banner,
      });
    } else {
      boutiquesFilter.push({
        id: bucket.key,
        doc_count: bucket.doc_count,
      });
    }
  });

  return paginateFilters(boutiquesFilter, filtersOffset);
}

/**
 * Process categories aggregation
 */
export interface CategoriesAggregationResult {
  categories: CategoryFilter[];
  genderAgePairs: Record<string, { gender: number; group_age: number }>;
}

export function processCategoriesAggregation(
  transBuckets: any[],
  origBuckets: any[],
  filtersOffset: number,
): CategoriesAggregationResult {
  // Create original categories map
  const origMap: Record<string | number, any> = {};
  const genderAgePairs: Record<string, { gender: number; group_age: number }> =
    {};

  origBuckets.forEach((bucket) => {
    const hit = bucket.orig_category_details?.hits?.hits?.[0]?._source || {};

    if (hit.id) {
      origMap[hit.id] = {
        num_available_product: hit.num_available_product || 0,
        parent_id: hit.parent_id || null,
        most_viewed_product_thumbnail: hit?.most_viewed_product_thumbnail,
        gender: hit.gender ?? null,
        group_age: hit.group_age ?? null,
      };

      if (hit.gender != null && hit.group_age != null) {
        const pairKey = `${hit.gender}_${hit.group_age}`;
        genderAgePairs[pairKey] = {
          gender: hit.gender,
          group_age: hit.group_age,
        };
      }
    }
  });

  const categoriesFilter: CategoryFilter[] = [];

  transBuckets.forEach((bucket) => {
    const src = bucket.category_details?.hits?.hits?.[0]?._source || {};
    const thumbHit =
      bucket.to_product?.product_thumbnail?.hits?.hits?.[0]?._source || {};
    const thumbnail = thumbHit.thumbnail || null;

    const catId = bucket.key;
    const orig = origMap[catId] || {
      num_available_product: 0,
      parent_id: null,
    };

    categoriesFilter.push({
      id: src.id || catId,
      category_id: src.category_id || catId,
      name: src.name || "",
      slug: src.slug || "",
      gender: orig.gender,
      group_age: orig.group_age,
      bio: src.bio || "",
      description: src.description || "",
      flat_photo_path: src.flat_photo_path || "",
      png_photo_path: src.png_photo_path || "",
      fill_photo_path: src.fill_photo_path || "",
      banner_photo_path: src.banner_photo_path || "",
      num_available_product: orig.num_available_product,
      parent_id: orig.parent_id,
      most_viewed_product_thumbnail:
        orig.most_viewed_product_thumbnail ?? thumbnail,
      childes: [],
    });
  });

  // Index categories by category_id
  const indexed: Record<string | number, CategoryFilter> = {};
  categoriesFilter.forEach((cat) => {
    indexed[cat.category_id!] = cat;
  });

  // Link children to parents
  Object.values(indexed).forEach((cat) => {
    if (cat.parent_id && indexed[cat.parent_id]) {
      indexed[cat.parent_id].childes.push(cat);
    }
  });

  // Collect tree: only roots (parent_id = 0 or null)
  const categoriesTree = Object.values(indexed).filter(
    (cat) => !cat.parent_id || cat.parent_id === 0,
  );

  return {
    categories: paginateFilters(categoriesTree, filtersOffset),
    genderAgePairs,
  };
}

export function processRelatedCategories(
  aggregations: any,
  genderAgePairs: Record<string, { gender: number; group_age: number }>,
  filtersOffset: number,
): CategoryFilter[] {
  if (Object.keys(genderAgePairs).length === 0) return [];

  const relatedOrigBuckets =
    aggregations.related_categories?.categories_with_gender_age?.buckets || [];

  const relatedOrigMap: Record<string | number, any> = {};
  for (const bucket of relatedOrigBuckets) {
    const hit = bucket.category_details?.hits?.hits?.[0]?._source || {};
    const catId = hit.id ?? null;
    if (catId) {
      relatedOrigMap[catId] = {
        num_available_product: hit.num_available_product || 0,
        parent_id: hit.parent_id || null,
        gender: hit.gender ?? null,
        group_age: hit.group_age ?? null,
        most_viewed_product_thumbnail:
          hit.most_viewed_product_thumbnail ?? null,
      };
    }
  }

  const relatedCustomBuckets =
    aggregations.related_custom_categories?.filtered_categories
      ?.categories_by_id?.buckets || [];

  const relatedCategoriesFilter: CategoryFilter[] = [];

  for (const bucket of relatedCustomBuckets) {
    const customCat = bucket.category_details?.hits?.hits?.[0]?._source || {};
    const catId = bucket.key;

    if (!relatedOrigMap[catId]) continue;

    const relatedOrig = relatedOrigMap[catId];
    const relatedGender = relatedOrig.gender;
    const relatedGroupAge = relatedOrig.group_age;

    if (relatedGender != null && relatedGroupAge != null) {
      const pairKey = `${relatedGender}_${relatedGroupAge}`;

      if (genderAgePairs[pairKey]) {
        const thumbHit =
          bucket.to_product?.product_thumbnail?.hits?.hits?.[0]?._source || {};
        const thumbnail = thumbHit.thumbnail ?? null;

        relatedCategoriesFilter.push({
          id: customCat.id || catId,
          category_id: customCat.category_id || catId,
          name: customCat.name || "",
          slug: customCat.slug || "",
          bio: customCat.bio || "",
          description: customCat.description || "",
          flat_photo_path: customCat.flat_photo_path || "",
          png_photo_path: customCat.png_photo_path || "",
          fill_photo_path: customCat.fill_photo_path || "",
          banner_photo_path: customCat.banner_photo_path || "",
          num_available_product: relatedOrig.num_available_product,
          parent_id: relatedOrig.parent_id,
          most_viewed_product_thumbnail:
            relatedOrig.most_viewed_product_thumbnail ?? thumbnail,
          gender: relatedGender,
          group_age: relatedGroupAge,
          childes: [],
        });
      }
    }
  }

  // Build category hierarchy for related categories
  const indexedRelated: Record<string | number, CategoryFilter> = {};
  for (const cat of relatedCategoriesFilter) {
    indexedRelated[cat.category_id!] = cat;
  }

  for (const cat of Object.values(indexedRelated)) {
    if (cat.parent_id && indexedRelated[cat.parent_id]) {
      indexedRelated[cat.parent_id].childes.push(cat);
    }
  }

  const relatedTree = Object.values(indexedRelated).filter(
    (cat) => !cat.parent_id,
  );

  return Object.values(indexedRelated);
}

export function PopulateCategories({
  categories,
}: {
  categories: CategoryFilter[];
}) {
  let arr = [];
  categories.map((cat) => {
    if (cat.childes && cat.childes.length > 0) {
      cat.childes.map((child) => {
        arr.push(child);
      });
    }
    arr.push(cat);
  });
  return arr;
}

export function paginateFilters<T>(
  filters: T[],
  filtersSize: number,
  perPage: number = 10,
): T[] {
  const offset = Math.max(0, (filtersSize - 1) * perPage);
  return filters.slice(offset, offset + perPage);
}
export function sortSyncColorImagesByFilteredColor(
  products: CustomProduct[],
  filters: SearchFilters,
): CustomProduct[] | undefined {
  if (!filters.colors || filters.colors.length === 0) {
    return products;
  }

  // Convert filter colors to lowercase once for efficiency
  const filteredColorCodes = filters.colors.map((c) => c.toLowerCase());

  const productsArr = products?.map((product) => {
    if (!product.colors || !product.sync_color_images) {
      return product;
    }

    // Find all color names that match ANY of the filtered color codes
    const matchingColorNames = product.colors
      .filter(
        (c) => c.color && filteredColorCodes.includes(c.color.toLowerCase()),
      )
      .map((c) => c.name);

    if (matchingColorNames.length === 0) {
      return product;
    }

    let arr = Array.isArray(product.sync_color_images)
      ? [...product.sync_color_images] // Clone to avoid mutating original state
      : JSON.parse(product.sync_color_images || "[]");

    // Sort: If the image's color_name is in our "matching" list, move it to the front
    arr.sort((a: any, b: any) => {
      const aMatch = matchingColorNames.includes(a.color_name);
      const bMatch = matchingColorNames.includes(b.color_name);

      if (aMatch && !bMatch) return -1;
      if (!aMatch && bMatch) return 1;
      return 0;
    });

    return { ...product, sync_color_images: arr };
  });

  return productsArr;
}

/**
 * Sort colors by filtered color
 */
export function sortColorsByFilteredColor(
  products: CustomProduct[],
  filters: SearchFilters,
): void {
  if (!filters.colors || filters.colors.length === 0) {
    return;
  }

  const filteredColorCode = filters.colors[0];

  products?.forEach((product) => {
    if (!product.colors || !Array.isArray(product.colors)) {
      return;
    }

    product.colors.sort((a: any, b: any) => {
      const codeA = (a.color || "").toLowerCase();
      const codeB = (b.color || "").toLowerCase();
      const target = filteredColorCode?.toLowerCase();

      if (codeA === target && codeB !== target) return -1;
      if (codeB === target && codeA !== target) return 1;
      return 0;
    });
  });
}

export const GroupAgeEnum = {
  0: { label: "All Ages", shortLabel: "All Ages", ageRange: "All" },
  1: { label: "Infant (0-2 years)", shortLabel: "Infant", ageRange: "0-2" },
  2: { label: "Toddler (3-5 years)", shortLabel: "Toddler", ageRange: "3-5" },
  3: { label: "Child (6-12 years)", shortLabel: "Child", ageRange: "6-12" },
  4: { label: "Teen (13-17 years)", shortLabel: "Teen", ageRange: "13-17" },
  5: {
    label: "Young Adult (18-25 years)",
    shortLabel: "Young Adult",
    ageRange: "18-25",
  },
  6: { label: "Adult (26-40 years)", shortLabel: "Adult", ageRange: "26-40" },
  7: {
    label: "Middle Age (41-60 years)",
    shortLabel: "Middle Age",
    ageRange: "41-60",
  },
  8: { label: "Senior (61+ years)", shortLabel: "Senior", ageRange: "61+" },
  9: { label: "+3 years", shortLabel: "+3", ageRange: "+3" },
  10: { label: "-3 years", shortLabel: "-3", ageRange: "-3" },
  11: { label: "+5 years", shortLabel: "+5", ageRange: "+5" },
  12: { label: "-5 years", shortLabel: "-5", ageRange: "-5" },
  13: { label: "+18 years", shortLabel: "+18", ageRange: "+18" },
};

export const GenderEnum = {
  1: { label: "Male", shortLabel: "Male" },
  2: { label: "Female", shortLabel: "Female" },
  3: { label: "Other", shortLabel: "Other" },
  4: { label: "All Genders (Unisex)", shortLabel: "All" },
};

/** True when this request came to the app the browser suite starts for itself.
 *  Its searches are marked `is_test`, so they never count in "Popular searches"
 *  or in the search sitemap.
 *
 *  Two signs, and both must be there: the server-only variable (its value is the
 *  test app's own address, set only in tests/e2e/harness/server.ts) and the
 *  address this request came to. So a deployed server that gets the variable by
 *  mistake marks nothing, and says so once per server start. */
let wrongTestMarkReported = false;
function isTestAppSearch(host: string): boolean {
  const testApp = process.env.SEARCH_LOG_TEST_MARK;
  if (!testApp || !host) return false;
  if (host === testApp) return true;
  if (!wrongTestMarkReported) {
    wrongTestMarkReported = true;
    LogServerError({
      scenario:
        "logSearchTerm: SEARCH_LOG_TEST_MARK is set on an app that is not the test app",
    });
  }
  return false;
}

export async function logSearchTerm({
  searchText,
  userData,
  productsCount,
  client,
}) {
  // 1. Basic Cleaning & Validation
  const cleanText = searchText.trim().toLowerCase();
  // Log every search of 3+ characters, even when it found no products.
  if (!cleanText || cleanText.length <= 2) return;

  // 2. Blacklist Check (Placeholder for your logic)
  const isBlacklisted = false; // Replace with your Blacklist service call
  if (isBlacklisted) return;

  try {
    let requestIp = "";
    let requestUserAgent = "";
    let requestHost = "";
    try {
      const requestHeaders = await headers();
      // X-Real-IP first: nginx writes it, so a client cannot fake it. nginx
      // only adds to X-Forwarded-For, so its first entry is what the client sent.
      const forwardedFor = requestHeaders.get("x-forwarded-for");
      requestIp =
        requestHeaders.get("x-real-ip") ||
        forwardedFor?.split(",")?.[0]?.trim() ||
        requestHeaders.get("cf-connecting-ip") ||
        "";
      requestUserAgent = requestHeaders.get("user-agent") || "";
      requestHost = requestHeaders.get("host") || "";
    } catch {
      LogServerError({
        scenario: "logSearchTerm could not read the request headers",
      });
    }

    const isTest = isTestAppSearch(requestHost);
    const userId = userData?.id ?? userData?.userId;
    const ip = requestIp || userData?.ip || "";
    const userAgent = requestUserAgent || userData?.userAgent || "";
    // 3. Build the "Should" query for Deduplication
    const should = [];
    if (userId) {
      should.push({ term: { user_id: userId } });
    }
    if (ip) {
      should.push({ term: { ip } });
    }
    if (userAgent) {
      should.push({ term: { user_agent: userAgent } });
    }

    const query: any = {
      bool: {
        must: [{ match: { "search_term.keyword": cleanText } }],
        // A word the shopper removed keeps its row, flagged. That row must not
        // count as logged, or searching the word again would not bring it back.
        // The same for a test row: it must never hide a real search.
        must_not: [
          { term: { is_deleted: true } },
          ...(isTest ? [] : [{ term: { is_test: true } }]),
        ],
      },
    };

    if (should.length) {
      query.bool.should = should;
      // Two matching identities when we know two or more; with one, that one.
      query.bool.minimum_should_match = Math.min(2, should.length);
    }

    // 4. Check if this search was already logged
    const response = await client.search({
      index: search_log_index,
      body: { query },
    });
    // 5. If no hits found, index the new log
    if (response.hits.hits.length === 0) {
      const formattedDate = new Date()
        .toISOString()
        .replace("T", " ") // Replace T with a space
        .split(".")[0];
      await client.index({
        index: search_log_index,
        body: {
          search_term: cleanText,
          user_id: userId,
          ip,
          user_agent: userAgent,
          "user-agent": userAgent,
          products_count: productsCount,
          results_count: productsCount,
          timestamp: formattedDate,
          ...(isTest ? { is_test: true } : {}),
        },
      });
    }
  } catch (error) {
    LogServerError({ scenario: "logSearchTerm failed", error });
    throw error;
  }
}

export async function getPopularSearchTerms(
  limit: number = 10,
): Promise<PopularSearchTerm[]> {
  try {
    const response = await elasticSearchClient.search({
      index: search_log_index,
      size: 0,
      query: {
        bool: {
          must: [{ exists: { field: "search_term.keyword" } }],
          must_not: [
            { term: { "search_term.keyword": "" } },
            // Searches of the browser suite (see `isTestAppSearch`).
            { term: { is_test: true } },
          ],
        },
      },
      aggs: {
        top_search_terms: {
          terms: {
            field: "search_term.keyword",
            size: limit,
            order: { _count: "desc" },
          },
        },
      },
    });

    const buckets =
      ((response.aggregations as any)?.top_search_terms?.buckets as
        | PopularSearchBucket[]
        | undefined) || [];

    return buckets
      .map((bucket) => {
        const term =
          typeof bucket.key === "string"
            ? bucket.key.trim()
            : String(bucket.key);
        if (!term) {
          return null;
        }

        return {
          term,
          count: bucket.doc_count,
        };
      })
      .filter((term): term is PopularSearchTerm => Boolean(term));
  } catch (error) {
    LogServerError({ scenario: "getPopularSearchTerms failed", error });
    return [];
  }
}
