// Pure helpers shared by server and client code. This file must stay free of
// the statically-imported translation tables (utils/server/index.tsx) — client
// components import from here so anything added below ships in client bundles.
import { getMediaImageBaseUrl, getMediaVideoBaseUrl, replaceOldMediaHost, toMediaUrl } from "utils/mediaUrl";

export const getConfiguredImage = ({
  src,
  width = null,
  height,
  c_pad = false,
  q = "auto:good",
}) => {
  if(!src) return "";
  // One rule for both shapes. The two branches used to cut the address at
  // different points — "/upload" for text and "/upload/" for an upload record —
  // so a record came back with the version glued to the end of the settings
  // ("…/so_0v1/a.jpg") while the same picture as text came back correct.
  const path = typeof src === "string" ? src : src?.file_path;
  if (typeof path !== "string") return src?.file_path || src || "";
  if (typeof src !== "string" && !path.includes("media_server")) {
    return path || src || "";
  }
  // c_lpad, not c_pad: the media server keeps the box shape but never makes a
  // small photo bigger, so the file holds no made-up pixels.
  // Two sides can leave bars, filled with a blurred copy of the photo. One side
  // never does, so it keeps b_auto and the copies already saved under it.
  return replaceOldMediaHost(path).replace(
    "/upload",
    `/upload/h_${height}${width ? `,w_${width}` : ""},${
      c_pad ? "w_800,c_lpad" : `c_lpad,${width ? "b_blur" : "b_auto"}`
    }/f_auto/q_${q}/fl_lossy/so_0`,
  );
};

export const GetImageUrl = (url) => {
  if(!url) return url;

  if (url?.file_path) {
    if (url?.file_path?.includes("media_server")) {
      return replaceOldMediaHost(url.file_path);
    }
    // The same joining rule as the text route below. This branch used to
    // concatenate the media address and the path with nothing between them, so a
    // path with no leading slash produced
    // "https://media.example.comcustomers/a.jpg" — a picture that cannot load.
    return (
      getMediaImageBaseUrl() +
      (url.file_path.startsWith("/") ? url.file_path : "/" + url.file_path)
    );
  }

  const path = url;
  if (typeof path !== "string") return url;
  if (path.includes("http")) return replaceOldMediaHost(path);
  // The gateway returns a bare sub_path (e.g. "customers/profile/x.jpg") with no
  // leading slash, whereas the core backend returned a full URL / leading-slash
  // path. Ensure exactly one slash between the media base and a relative path so
  // both forms resolve correctly.
  return (
    getMediaImageBaseUrl() +
    (path.startsWith("/") ? path : "/" + path)
  );
};

export const configureImageForBoutique = (src) => {
  if(!src) return "";

  // No upscaling (c_lpad) and good quality: banners were 74% of the home
  // page's image bytes, and many originals are far narrower than 1356 px.
  return src.replace(
    "/upload",
    `/upload/w_1356,c_lpad,b_auto/f_auto/q_auto:good/fl_lossy/so_0`,
  );
};


export const buildOgImageUrl = (rawUrl: string | null | undefined): string | null => {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const normalizedUrl = replaceOldMediaHost(rawUrl);
  if (!normalizedUrl?.includes("/upload/")) return normalizedUrl;
  // Keeps c_pad on purpose: social sites expect exactly 1200x630.
  return normalizedUrl.replace(
    "/upload/",
    "/upload/w_1200,h_630,c_pad/f_jpg/q_90/",
  );
};

export const getBrandIconImageUrl = (
  url: string | { file_path?: string } | null | undefined,
  options?: { width?: number; height?: number },
): string => {
  const baseUrl = GetImageUrl(url);
  if (!baseUrl || typeof baseUrl !== "string") return baseUrl ?? "";
  // Any media host: the staging server's host is new-mediav3.…, so a test for
  // "media_server" here sent every logo there at full size.
  if (!baseUrl?.includes("/upload/")) return baseUrl;
  const width = options?.width ?? 60;
  const height = options?.height ?? 30;
  // c_limit: fit in the box, never bigger than the original (SVG may grow).
  const transform = `w_${width},h_${height},c_limit,f_auto,q_auto:good`;
  return baseUrl.replace("/upload/", `/upload/${transform}/`);
};

function preciseMultiply(a, b) {
  const aStr = a?.toString();
  const bStr = b?.toString();

  // عدد الأرقام بعد الفاصلة في كل رقم
  const aDecimals = (aStr.split(".")[1] || "").length;
  const bDecimals = (bStr.split(".")[1] || "").length;

  // نحذف الفواصل ونحول الأرقام لأعداد صحيحة
  const intA = Number(aStr.replace(".", ""));
  const intB = Number(bStr.replace(".", ""));

  // نضرب الأعداد الصحيحة
  const resultInt = intA * intB;

  // نعيد الفاصلة لمكانها الصحيح
  const decimals = aDecimals + bDecimals;
  return resultInt / Math.pow(10, decimals);
}
function toFixedUp(decimalDigits, number) {
  const factor = 10 ** decimalDigits;
  // Clear the arithmetic noise before rounding up: 8.3 × 100 is
  // 830.0000000000001 in JavaScript, and rounded up blindly that is 831, so
  // 8.3 was shown as 8.31.
  const multiplied = Number((Number(number) * factor).toFixed(12));
  return (Math.ceil(multiplied) / factor).toFixed(decimalDigits);
}

/** The one price rule, for the server and the browser alike.
 *  `utils/functions.tsx > RoundPrice` fills a left-out rate, decimals and
 *  language from the shopper's saved currency (in the browser only) and then
 *  calls this, so the two can never drift apart again.
 *
 *  Two rules, both rounding up to the currency's decimal points:
 *  - `charged: true` — multiply by the rate first, then round. This is what
 *    the backend charges, so the bag, checkout and orders use it
 *    (69.9998 at rate 100, 2 decimals → 6999.98).
 *  - otherwise — round first, then multiply. Every other screen keeps this
 *    (→ 7000). _specs/round-price-convert-then-round. */
export const RoundPrice = ({
  num,
  rate,
  returnNumber,
  language,
  points,
  charged,
}: {
  num?: number | string;
  rate?: number;
  returnNumber?: boolean;
  language?: string;
  points?: any;
  charged?: boolean;
}): number | string => {
  let price_num = Number(num);
  // A missing or unreadable price becomes NaN, which fails every band test
  // below and lands in the millions branch — the shopper was shown "NaNM".
  // Treat it as nothing instead.
  if (!Number.isFinite(price_num)) price_num = 0;

  // A missing rate — or a rate of 0 — counts as 1, as it always did in the
  // browser copy.
  let rateVariable = Number(rate) || 1;
  // Callers pass `points: currency?.decimal_digits`, which is undefined until
  // the currency request lands. `10 ** undefined` is NaN, so the whole price
  // collapsed and the shopper was shown "NaNM" while the page was still
  // loading. Zero decimals is the fallback.
  let deciaml_points = Number(points) || 0;
  let number = charged
    ? Number(toFixedUp(deciaml_points, preciseMultiply(price_num, rateVariable)))
    : preciseMultiply(Number(toFixedUp(deciaml_points, price_num)), rateVariable);

  if (returnNumber) {
    return number;
  }

  // Return raw converted number if requested
  let languageCode = language ?? "en";

  // Dart's formatNumber logic
  const thousand = languageCode !== "ar" ? "K" : "أ";
  const million = languageCode !== "ar" ? "M" : "م";

  if (number >= 1e5 && number < 1e6) {
    const result = Math.floor((number + 999) / 1000);
    return `${result}${thousand}`;
  } else if (number === 0) {
    return "0";
  } else if (number < 1e5) {
    return number;
  } else {
    let result = Math.floor((number + 999) / 1000) / 1000;

    return `${result}${million}`;
  }
};

export const getVideoUrl = (
  input: string,
  options?: {
    start?: number | string;
    end?: number | string;
    width?: number | string;
    height?: number | string;
  },
): string => {
  if(!input) return "";
  // Build transformation string
  let transformations = [];

  const transformStr = transformations.join(",");
  // Nothing is ever put in the list above, so an empty settings block used to be
  // inserted anyway and an already-hosted video came back with a doubled slash
  // ("/video/upload//v123/a.mp4"). Insert the block only when there is one.
  const transformSegment = transformStr ? `${transformStr}/` : "";


  if (input.startsWith("http") && input?.includes("/video/upload/")) {
    return input.replace(
      /\/video\/upload\/(v\d+)?/,
      `/video/upload/${transformSegment}$1`,
    );
  }

  // Otherwise, treat input as public ID and build the correct format
  const mediaBase = getMediaVideoBaseUrl();
  // const version = "v1";
  const folder = "product/videos";

  // Remove any leading slash and ensure .mp4 extension
  let filename = input.replace(/^\//, "");
  if (!filename.endsWith(".mp4")) {
    filename = `${filename}.mp4`;
  }


  // `options` is optional in the signature, so it has to be read as optional —
  // reading it straight threw for a caller that left it out.
  return `${mediaBase}/${folder}/${filename}?${options?.end ? "target=preview" : ""}`;
};

export const getUrlofProduct = (
  color_name?: string,
  language?: string,
  country?: string,
  slug?: string,
) => {
  if (color_name)
    return `/${country}-${language}/products/${slug}?color=${encodeURIComponent(
      color_name,
    )}`;
  if (!color_name) {
    return `/${country}-${language}/products/${slug}`;
  }
};
type parsedFilters = {
  boutiques?: string[];
  brands?: string[];
  categories?: string[];
  related_categories?: string[];
  colors?: string[];
  tags_names?: string[];
  sizes?: string[];
  search_text?: string[];
  search?: string[];
  prices?: any[];
};
export const parseFiltersFromParams = (
  params: string[] = [],
): parsedFilters => {
  const filters: Record<string, string[]> = {};

  if (!params || params.length === 0) return filters;

  // Handle potential encoding issues in the entire params array
  const cleanParams = params.map((param) => {
    try {
      // First try to decode in case the entire param is encoded
      return decodeURIComponent(param);
    } catch (e) {
      // If that fails, just return the original
      return param;
    }
  });

  let currentIndex = 0;
  const filterOrder = [
    "boutiques",
    "categories",
    "related_categories",
    "brands",
    "colors",
    "sizes",
    "prices",
    "search",
    "tags_names",
  ];

  while (currentIndex < cleanParams.length) {
    const filterType = cleanParams[currentIndex];

    if (!filterOrder?.includes(filterType)) {
      currentIndex++;
      continue;
    }

    // Get the values for this filter (next segment)
    if (currentIndex + 1 < cleanParams.length) {
      let values = cleanParams[currentIndex + 1];

      // Handle URL encoded commas (%2C) and other encoded characters
      try {
        values = decodeURIComponent(values);
      } catch (e) {
        // If decoding fails, use the original value
        // A value that will not decode falls through to the raw one below. Not a
        // fault, and it printed on ordinary addresses.
      }

      if (filterType === "search") {
        // Search is a single value, not comma-separated
        filters.search_text = [values];
      } else if (filterType === "colors") {
        // Colors are hex values - ensure they have # prefix for internal use
        filters[filterType] = values.split(",").map((color) => {
          // Handle potential double encoding
          let cleanColor = color;
          try {
            cleanColor = decodeURIComponent(color);
          } catch (e) {
            // If decoding fails, use original
          }
          return cleanColor.startsWith("#") ? cleanColor : `#${cleanColor}`;
        });
      } else {
        // Other filters are comma-separated
        filters[filterType] = values.split(",").map((value) => {
          // Handle potential double encoding of individual values
          try {
            return decodeURIComponent(value);
          } catch (e) {
            return value;
          }
        });
      }

      currentIndex += 2; // Skip the filter type and its values
    } else {
      currentIndex++;
    }
  }

  if (filters.related_categories?.length) {
    filters.categories = Array.from(
      new Set([...(filters.categories || []), ...filters.related_categories]),
    );
    delete filters.related_categories;
  }

  return filters;
};

function decodeValue(value: string | null): string {
  if (!value) return "";
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function parseArrayParam(value: string | null): string[] {
  const decoded = decodeValue(value);
  if (!decoded) return [];
  return decoded
    .replace(/^\[|\]$/g, "")
    .split(",")
    .map((s) => s.replace(/(^"|"$)/g, "").trim())
    .filter(Boolean);
}
function parseNumberArrayOfPrices(value: string | null): number[] {
  const decoded = decodeValue(value);

  if (!decoded) return [];
  return decoded
    .replace(/^\[|\]$/g, "")
    .replaceAll('"', "")
    .split("-")
    .map((n) => Number(n.trim()));
}
export function parseNumberArray(value: string | null): number[] {
  const decoded = decodeValue(value);

  if (!decoded) return [];
  return decoded
    .replace(/^\[|\]$/g, "")
    .split(",")
    .map((n) => Number(n.trim()))
    .filter((n) => !isNaN(n));
}

function stripQuotes(value: string | null): string | undefined {
  const decoded = decodeValue(value);
  if (!decoded) return undefined;
  return decoded.replace(/^"|"$/g, "");
}

function stripExtraQuotes(value: string): string {
  return value.replace(/^['"]+|['"]+$/g, "");
}

export function NormalizeSearchParamsForSearchRequest({
  searchParams,
  isFeatured,
  isFlashDeal,
}) {
  let filters: any = {};
  if (searchParams.category_slugs) {
    filters.categories = parseArrayParam(searchParams.category_slugs);
  }
  if (searchParams.related_category_slugs) {
    filters.categories = Array.from(
      new Set([
        ...(filters.categories || []),
        ...parseArrayParam(searchParams.related_category_slugs),
      ]),
    );
  }
  if (searchParams.boutique_slugs) {
    filters.boutiques = parseArrayParam(searchParams.boutique_slugs);
  }
  if (searchParams.brand_slugs) {
    filters.brands = parseArrayParam(searchParams.brand_slugs);
  }
  if (searchParams.colors) {
    filters.colors = parseArrayParam(searchParams.colors);
  }
  if (searchParams.tags_names) {
    filters.tags_names = parseArrayParam(searchParams.tags_names);
  }
  if (searchParams.price) {
    filters.priceRange = parseNumberArrayOfPrices(searchParams.price);
    filters.prices = parseNumberArrayOfPrices(searchParams.price);
  }
  if (searchParams.flash_deal || isFlashDeal) {
    filters.flashdeal = searchParams.flash_deal === "true" || isFlashDeal;
  }
  if (searchParams.search_text) {
    filters.search_text = stripQuotes(searchParams.search_text);
  }
  if (searchParams.attributes) {
    const decoded = decodeValue(searchParams.attributes);

    const clean = stripExtraQuotes(decoded);

    filters.sizes = JSON.parse(clean)?.[0]?.options;
  }
  if (isFeatured) filters.featured = true;
  return filters;
}

// Indexing is opt-in via NEXT_PUBLIC_ALLOW_INDEXING so only the real production
// domain is crawlable. dev/preview deployments are themselves production Next
// builds (NODE_ENV === "production"), so checking NODE_ENV alone would index them.
export const isIndexingAllowed = () =>
  process.env.NEXT_PUBLIC_ALLOW_INDEXING === "true";

export function getRobotsConfig(productionRobots) {
  if (!isIndexingAllowed()) {
    return {
      index: false,
      follow: false,
      nocache: true,
      googleBot: {
        index: false,
        follow: false,
      },
    };
  }
  return productionRobots;
}



export const HandleIsActive = ({ values, item }) => {
  return values?.includes(item);
};
export interface FilterParams {
  boutiques?: string[];
  categories?: string[];
  related_categories?: string[];
  brands?: string[];
  colors?: string[];
  sizes?: string[];
  prices?: string[];
  search_text?: string[];
}

export const pollinateInput = (value: string): string => {
  if (typeof value !== "string") return "";
  let input = value.replace(/[<>,#$%^&*()]/g, "");
  if (input.length > 90) {
    input = input.slice(0, 90);
  }
  return input;
};
export const buildParamsFromFilters = (
  filters: Record<string, string[]>,
): string[] => {
  const params: string[] = [];
  const filterOrder = [
    "boutiques",
    "tags_names",
    "categories",
    "brands",
    "colors",
    "sizes",
    "prices",
  ];

  filterOrder.forEach((filterType) => {
    const values = filters[filterType];
    if (values && values.length > 0) {
      // Add filter type
      params.push(filterType);

      // Add values
      if (filterType === "colors") {
        // Colors should be hex without #
        const colorValues = values.map((color) =>
          color.startsWith("#") ? color.substring(1) : color,
        );
        params.push(colorValues.join(","));
      } else {
        // Other filters are comma-separated
        params.push(values.join(","));
      }
    }
  });

  return params;
};

export interface FilterItemProps {
  term: string;
  item: any;
  filterParams: FilterParams | any;
  isUsingParsedFilters: boolean;
  currency: any;
  params: any;
  isRtl?: boolean;
  baseUrlOfFiltersPage: string;
}

const collectCategorySlugs = (
  categories: Array<{ slug?: string; childes?: any[] }> = [],
  slugs: Set<string> = new Set(),
): Set<string> => {
  categories.forEach((category) => {
    if (category?.slug) {
      slugs.add(category.slug);
    }
    if (Array.isArray(category?.childes) && category.childes.length > 0) {
      collectCategorySlugs(category.childes, slugs);
    }
  });

  return slugs;
};

const removeDuplicatedCategoryTree = (
  categories: Array<{ slug?: string; childes?: any[] }> = [],
  duplicatedSlugs: Set<string>,
) => {
  return categories
    .filter((category) => category?.slug && !duplicatedSlugs.has(category.slug))
    .map((category) => {
      if (!Array.isArray(category?.childes) || category.childes.length === 0) {
        return category;
      }

      return {
        ...category,
        childes: removeDuplicatedCategoryTree(
          category.childes,
          duplicatedSlugs,
        ),
      };
    });
};

const markRelatedCategoriesTree = (categories: Array<any> = []): Array<any> => {
  return categories.map((category) => ({
    ...category,
    is_related_category: true,
    childes: markRelatedCategoriesTree(category?.childes || []),
  }));
};

export const combineCategoriesWithRelated = (
  categories: Array<{ slug?: string; childes?: any[] }> = [],
  relatedCategories: Array<any> = [],
) => {
  if (!relatedCategories?.length) {
    return categories;
  }

  const relatedCategorySlugs = collectCategorySlugs(relatedCategories);

  // Keep duplicates for now. Set to false later to re-enable deduplication.
  const allowDuplicatedCategories = true;

  // Disable dedupe for now.
  // const baseCategories = removeDuplicatedCategoryTree(
  //   categories,
  //   relatedCategorySlugs,
  // );
  const baseCategories = allowDuplicatedCategories
    ? categories
    : removeDuplicatedCategoryTree(categories, relatedCategorySlugs);
  const relatedCategoriesWithFlag =
    markRelatedCategoriesTree(relatedCategories);

  return [...baseCategories, ...relatedCategoriesWithFlag];
};

export interface FilterState {
  isFiltered: boolean;
  href: string;
}

export function stripHtml(html: string) {
  if (html) {
    return html.replace(/<[^>]*>/g, "").trim();
  }
  return "";
}

export function getThumb(url, isVideo) {
  if (url) {
    // A story saved as a path loads from the media base (_specs/media-paths-without-host).
    url = toMediaUrl(url);
    if (isVideo) {
      return url.replace("/upload", "/upload/h_194/f_webp/q_auto:good");
    } else return url.replace("/upload", "/upload/h_194/f_webp/q_auto:good");
  }
}

export function convertTextToXFormat(input) {
  if (!input) return "";
  // Split the input text into words
  const words = input.split(" ");

  // Transform each word
  const transformedWords = words.map((word) => {
    // If the word is empty, return it as is
    if (word.length === 0) return word;

    // Get the first letter and replace the rest with 'x'
    return word.charAt(0) + "x".repeat(word.length - 1);
  });

  // Join the transformed words back into a string and return
  return transformedWords.join(" ");
}
