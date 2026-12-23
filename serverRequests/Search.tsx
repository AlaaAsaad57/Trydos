"use server";

import AnalyzeSearchText from "services/elastic/analyzeSearchText";

import { elasticSearchClient } from "services/elastic/elasticsearch.config";
import {
  buildBaseConditions,
  extractFilters,
  normalizeCustomProducts,
  buildAggregations,
  buildChildCategoryAggregations,
  buildMeaningFirstSort,
  shapeSearchChips,
  sortColorsByFilteredColor,
  sortSyncColorImagesByFilteredColor,
} from "services/elastic/helpers";
import { errorSummary, publicAnalysis } from "services/elastic/errorSummary";
import { catalog_index } from "services/elastic/INDEXES";
import type { MeaningOutcome } from "services/elastic/meaningOutcome";
import {
  buildPhotoPickQuery,
  cleanSearchText,
  meaningOutcomeOfError,
  MeaningStepFailed,
  meaningStepFailureLog,
  putMatchedPhotoFirst,
  runMeaningStep,
  searchTextVector,
  TextVectorSkipped,
} from "services/elastic/semanticTextSearch";
import { LogServerError } from "utils/serverErrorReporter";
// Full path, never a `utils/server` barrel — the barrel reaches the client
// graph, and this module calls `next/headers`.
import { qaMode } from "utils/server/qaMode";
let client = elasticSearchClient;

// ------------------------------------------------------------------
// Inline autocomplete (ghost text) suggestion.
// Mirrors GetSearchData's visibility rules: reuses buildBaseConditions
// (status / seller / country / not-deleted) so suggestions respect the
// exact same conditions as the main search query, then layers a
// name prefix match to find the best "starts-with" completion.
// ------------------------------------------------------------------
export async function GetSearchSuggestion({
  language,
  country,
  search_text,
  filters,
}: {
  language: string;
  country: string;
  search_text: string;
  filters?: any;
}) {
  try {
    const text = (search_text || "").trim();
    if (!text) return { suggestion: "" };

    // Respect the applied filters (category / brand / boutique / color / size /
    // price) so the completion is scoped to what the user is actually browsing.
    // Strip search_text out of the filter scope: buildBaseConditions would add
    // a fuzzy text match for it, but we want a clean prefix completion instead
    // (the match_phrase_prefix below), not fuzzy noise.
    const { search_text: _omitSearchText, ...filterScope } = filters || {};
    const { must, must_not } = buildBaseConditions(filterScope, country);

    // "Starts-with" completion on the product name (case-insensitive via
    // the standard/arabic analyzers used by GetSearchData).
    const prefixCondition = {
      nested: {
        path: "custom_products",
        query: {
          bool: {
            should: [
              {
                match_phrase_prefix: {
                  "custom_products.name.exact": { query: text },
                },
              },
              {
                match_phrase_prefix: {
                  "custom_products.name.arabic": { query: text },
                },
              },
            ],
            minimum_should_match: 1,
          },
        },
        inner_hits: {
          size: 5,
          _source: ["custom_products.name", "custom_products.language_code"],
        },
      },
    };

    const response = await client.search({
      index: catalog_index,
      _source: false,
      track_total_hits: false,
      size: 8,
      query: {
        bool: { must: [...must, prefixCondition], must_not },
      },
      sort: [{ _score: { order: "desc" } }, { id: { order: "asc" } }],
    });

    const lowerText = text.toLowerCase();

    // Flatten matched nested custom_products across the top product hits.
    const candidates: { name: string; language_code: string }[] = [];
    (response.hits.hits as any[])?.forEach((hit) => {
      const inner = hit.inner_hits?.custom_products?.hits?.hits || [];
      inner.forEach((nestedHit: any) => {
        const src = nestedHit._source || {};
        if (src.name) {
          candidates.push({
            name: src.name,
            language_code: src.language_code,
          });
        }
      });
    });

    // Keep only true "starts-with" completions (ES phrase_prefix can match
    // the phrase mid-string; ghost text must begin with what the user typed).
    const startsWith = candidates.filter((c) =>
      c.name.toLowerCase().startsWith(lowerText),
    );

    // Language preference: requested language, then English, then anything
    // (custom_* entries may exist in a single language only — see memory).
    const pick =
      startsWith.find((c) => c.language_code === language) ||
      startsWith.find((c) => c.language_code === "en") ||
      startsWith[0];

    return { suggestion: pick?.name || "" };
  } catch (error) {
    LogServerError({
      language,
      country,
      // Never the typed words, and never the raw error (it can quote them).
      error: errorSummary(error),
      scenario: "Error In GetSearchSuggestion in serverRequest/Search",
    });
    // Suggestions are best-effort; never break typing.
    return { suggestion: "" };
  }
}

/** What each card of the box needs. */
const BOX_SOURCE = [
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
  "offered_price",
  "unit_price",
  "country_offer_prices",
  "extra_price_for_country",
  "colors",
  "text_colors",
  "sync_color_images",
  "discount",
  "discount_type",
  "redeem_discount_rate",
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
  "custom_boutiques.banners",
  "custom_boutiques.language_code",
  "custom_categories.id",
  "custom_categories.category_id",
  "custom_categories.name",
  "custom_categories.slug",
  // "custom_categories.description",
  // "custom_categories.bio",
  "custom_categories.language_code",
  "custom_categories.flat_photo_path",
  "custom_categories.outline_photo_path",
  "custom_categories.png_photo_path",
  "custom_categories.fill_photo_path",
  "custom_categories.banner_photo_path",
  "custom_products.id",
  "custom_products.product_id",
  "custom_products.name",
  "custom_products.slug",
  "custom_products.status",
  "custom_products.details",
  "custom_products.language_code",
  "custom_products.label_names",
];

/** One try of 1.5 s for the meaning kNN and for the photo pick. The client's
 *  own limits (8 s, two more tries) are for the results query: the box must not
 *  wait that long for something it can do without. The two sample requests of
 *  the meaning step bring their own, shorter limits. */
const MEANING_SEARCH_LIMITS = { requestTimeout: 1500, maxRetries: 0 };

/** How many products of the meaning list the box puts first. The box shows 20
 *  rows, so row 20 stays free for a product that only its words can find. */
const BOX_MEANING_FIRST = 19;

type MeaningList = {
  vector: number[] | null;
  /** The products close in meaning, nearest first. Empty: words only. */
  ids: number[];
  outcome: MeaningOutcome;
};

/** The products close in meaning to the shopper's text. Never throws: with no
 *  list the box shows the word results, and `outcome` says why. */
async function findMeaningList(
  text: unknown,
  country: string,
  qaView: boolean,
): Promise<MeaningList> {
  const none = (outcome: MeaningOutcome): MeaningList => ({ vector: null, ids: [], outcome });
  const clean = cleanSearchText(text);
  if (!clean) return none("skipped-no-text");

  let vector: number[];
  try {
    vector = await searchTextVector(clean);
  } catch (error) {
    // A skip is expected (a slow model, a failure less than 60 s ago).
    if (!(error instanceof TextVectorSkipped)) {
      LogServerError({
        country,
        error: errorSummary(error),
        scenario: "GetSearchData: the search vector failed, words search only",
      });
    }
    return none(meaningOutcomeOfError(error));
  }

  try {
    const { ids } = await runMeaningStep({
      vector,
      country,
      qaView,
      send: (query, limits = MEANING_SEARCH_LIMITS) => client.search(query, limits),
    });
    return { vector, ids, outcome: ids.length ? "used" : "used-none-close" };
  } catch (error) {
    if (error instanceof MeaningStepFailed) {
      // Null inside the quiet minute of repeated sample failures.
      const line = meaningStepFailureLog("GetSearchData", error);
      if (line) LogServerError({ country, ...line });
    } else {
      LogServerError({
        country,
        error: errorSummary(error),
        scenario: "GetSearchData: the meaning search failed, words search only",
      });
    }
    return none("failed-search");
  }
}

type AnalysedText = {
  name?: string;
  colors?: string[];
  sizes?: string[];
  isAnalyzed: any;
};

/** What the text analyser read in a search of two words or more. Never throws:
 *  the search then runs on the shopper's own words. */
async function analyseText(text: string | undefined): Promise<AnalysedText> {
  if (!text || text.split(" ").length < 2) return { isAnalyzed: false };
  const asList = (value: any): string[] | undefined =>
    !value ? undefined : Array.isArray(value) ? value : [value];
  try {
    const found = await AnalyzeSearchText(text);
    if (found?.error) {
      // The analyser's own text: the short form of a plain text would be empty.
      LogServerError({
        scenario: "GetSearchData: the search analyser refused the text",
        error: found.error,
      });
      return { isAnalyzed: publicAnalysis(found) };
    }
    return {
      name: found?.name || undefined,
      colors: asList(found?.color),
      sizes: asList(found?.size),
      isAnalyzed: publicAnalysis(found),
    };
  } catch (error) {
    LogServerError({
      scenario: "GetSearchData: the search analyser failed",
      error: errorSummary(error),
    });
    return { isAnalyzed: publicAnalysis({ error }) };
  }
}

/** The search box: one query for "matches the words OR is close in meaning", so
 *  the cards, the total and every chip describe the same products, and the
 *  listing page counts them the same way. */
export async function GetSearchData({
  language,
  country,
  filters,
  noProducts,
  filters_offset,
}) {
  try {
    // The one place in the app that may unfilter QA data, and only ever from
    // what the request proved — never from a literal. A literal `true` here
    // would show the QA shop to every customer who searched.
    //
    // The meaning list and the **results** query take it. The related-categories
    // conditions below keep the default, because their answer is a list of
    // category names: a QA product must not put a category tab on a shopper's
    // screen, and QA mode does not need one.
    const qaView = await qaMode();

    const [analysed, meaning] = await Promise.all([
      analyseText(filters.search_text),
      findMeaningList(filters.search_text, country, qaView),
    ]);
    // The words part searches the analyser's name when it gave one. `applied`
    // keeps the shopper's own input.
    const queryFilters = { ...filters, search_text: analysed.name ?? filters.search_text };

    const buildQuery = (meaningIds: number[]) => {
      // The analyser's colour and size narrow the words part only: a product
      // close in meaning may have no stored colour.
      const textMatch = { colors: analysed.colors, sizes: analysed.sizes, meaningIds };
      const { must, must_not, query } = buildBaseConditions(queryFilters, country, qaView, textMatch);
      const related = buildBaseConditions(
        { ...queryFilters, categories: [], related_categories: [] },
        country,
        false,
        textMatch,
      );
      return {
        index: catalog_index,
        _source: BOX_SOURCE,
        track_scores: true,
        track_total_hits: true,
        query,
        // "Load More" and the first open read the chips only.
        ...(noProducts ? { size: 0 } : { size: 20, sort: buildMeaningFirstSort(meaningIds.slice(0, BOX_MEANING_FIRST)) }),
        aggs: {
          ...buildAggregations(
            must,
            must_not,
            language,
            filters_offset * 10,
            related.must,
            related.must_not,
          ),
          // The sub-category chips ride in the same query, as on the listing.
          child_categories: {
            filter: { bool: { must, must_not } },
            aggs: buildChildCategoryAggregations(language),
          },
        },
      };
    };

    let { ids: meaningIds, outcome } = meaning;
    let response: any;
    try {
      response = await client.search(buildQuery(meaningIds) as any);
    } catch (error) {
      // Only when the index refused this query, and only once. A slow or busy
      // index gets no second query: it would double the wait and the load.
      const status = (error as any)?.meta?.statusCode;
      if (!meaningIds.length || (status !== 400 && status !== 500)) throw error;
      LogServerError({
        language,
        country,
        error: errorSummary(error),
        scenario: "GetSearchData: the joined query was refused, words search only",
      });
      meaningIds = [];
      outcome = "failed-search";
      response = await client.search(buildQuery(meaningIds) as any);
    }

    const customProducts = (response.hits?.hits || []).map((hit: any) => hit._source);
    const productsWithFilters: any = extractFilters(customProducts, language, false, country);

    // The colour rule first (the shopper's chips, then the analyser's colours).
    // The photo nearest in meaning then goes before it, but never against a
    // colour chip, as on the listing.
    const colours = {
      ...filters,
      colors: [...new Set([...(filters.colors || []), ...(analysed.colors || [])])] as string[],
    };
    if (colours.colors.length) {
      productsWithFilters.custom_products = sortSyncColorImagesByFilteredColor(
        productsWithFilters.custom_products,
        colours,
      );
      sortColorsByFilteredColor(productsWithFilters.custom_products, colours);
    }
    const pageIds = customProducts
      .map((product: any) => Number(product?.id))
      .filter((id: number) => Number.isFinite(id));
    let photoHits: any[] = [];
    if (meaning.vector && meaningIds.length && pageIds.length && !filters.colors?.length) {
      try {
        const photos: any = await client.search(
          buildPhotoPickQuery(meaning.vector, pageIds) as any,
          MEANING_SEARCH_LIMITS,
        );
        photoHits = photos?.hits?.hits || [];
      } catch (error) {
        // The products stay; each card keeps its first photo.
        LogServerError({
          language,
          country,
          error: errorSummary(error),
          scenario: "GetSearchData: the photo pick failed, first photos kept",
        });
      }
    }
    if (photoHits.length) {
      productsWithFilters.custom_products = putMatchedPhotoFirst(
        productsWithFilters.custom_products,
        photoHits,
      );
    }
    const normalizedProducts = normalizeCustomProducts(productsWithFilters);

    // The same chip rules as photo search (services/elastic/similarProducts.ts).
    const chips = shapeSearchChips({
      aggregations: response.aggregations?.filtered_results || {},
      childAggregations: response.aggregations?.child_categories || {},
      relatedAggregations:
        response.aggregations?.global_related_scope?.related_filtered_results || {},
      selectedCategories: filters?.categories,
      filtersOffset: filters_offset,
    });
    const closeInMeaning = new Set(meaningIds.map(String));
    return {
      total_size: response.hits?.total?.value,
      products: normalizedProducts?.custom_products?.map((s: any) => ({
        product_id: s.product_id,
        categroy: s.category,
        name: s.name,
        slug: s.slug,
        images: [s.sync_color_images?.[0]?.images?.[0] ?? s.images?.[0]],
        color: s.sync_color_images?.[0]?.color_name,
        price: s.price,
        offer_price: s.offer_price,
        brand: s.brand,
        // The AI mark on the card (components/products/MeaningBadge).
        ...(closeInMeaning.has(String(s.product_id)) ? { found_by_meaning: true } : {}),
      })),
      related_categories: chips.related_categories,
      brands: chips.brands,
      boutiques: chips.boutiques,
      categories: chips.categories,
      isAnalyzed: analysed.isAnalyzed,
      applied: filters,
      /** Meaning or a colour picked the photos, so a card opens on its photo's
       *  colour. */
      colorSearched: photoHits.length > 0 || colours.colors.length > 0,
      /** What search by meaning did (services/elastic/meaningOutcome.ts). */
      meaning: outcome,
    };
  } catch (error) {
    LogServerError({
      language,
      country,
      error: errorSummary(error),
      scenario: "Error In GetSearchData in serverRequest/Search",
    });
    // One fixed sentence: the index's own message must not reach the browser.
    throw new Error("Search failed");
  }
}
