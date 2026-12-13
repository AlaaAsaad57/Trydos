// Semantic text search: the shopper's words become one vector, and the
// catalogue finds the products whose texts (`text_vectors`) are nearest in
// meaning. Spec: text-search-frontend-guide.md (from the backend team).
//
// The search overlay runs it only when the shopper ticks the "search by
// meaning" test switch. The flow below was checked on staging on 2026-12-11
// with 12 searches in Arabic and English. It sends three requests:
//
// 0. The noise floor. kNN always returns its top `k`, even for words the
//    catalogue does not sell, so far products must be cut. One fixed cut does
//    not work: on 2026-12-12, 31 searches on staging had their unrelated
//    products at 0.60–0.66 cosine, and that band moves with the words. So
//    this request reads the cosine of the 20th nearest product (the floor),
//    with the visibility rules only, and step 1 keeps the products at least
//    `TEXT_SEARCH_NOISE_MARGIN` (default 0.05) above it. In that test the
//    rule kept 61 of 64 right products and dropped 4 of 5 searches for
//    things the catalogue does not sell. A fixed 0.68 kept 59 and let twice
//    as many wrong products through. The numbers come from a catalogue of
//    96 products. A bigger catalogue lifts the floor, so measure again.
// 1. kNN on `text_vectors.vector` gives the products and their order. The
//    shopper's filters go inside `knn.filter`, as the guide says, and the cut
//    goes in `knn.similarity` (a raw cosine, checked on staging), so the chips
//    count the kept products only.
// 2. kNN on `color_image_vectors.vector` with the SAME vector, limited to the
//    products of step 1, picks the photo of each product. The text vectors
//    hold no colour, but the photo vectors do. So "فستان أحمر" got the red
//    photo of a dress, and "عباية سوداء" the black photo of the same dress.
//    The model and the size are the same for both fields, so one vector
//    serves all the requests.
//
// Step 2 never changes the order and never drops a product. A product with no
// photo vector keeps its first colour, as in keyword search. No analyser call
// is needed, and `text_colors` is not read (that field misses colours that
// have photos; a backend data problem).
//
// The caller falls back to keyword search when this returns null or throws.
// So a cut that keeps no product runs the keyword search.
import crypto from "crypto";
import { RedisGet, RedisSet } from "serverRequests/radis";
import { embedSearchText } from "utils/server/imageEmbedding";
import { LogServerError } from "utils/serverErrorReporter";
import { elasticSearchClient } from "./elasticsearch.config";
import { buildBaseConditions } from "./helpers";
import { catalog_index } from "./INDEXES";
import {
  buildPhotoChipAggregations,
  SIMILAR_PRODUCT_FIELDS,
  toPhotoSearchChips,
  toSimilarProducts,
  type PhotoSearchFilters,
} from "./similarProducts";

/** Products per search, as in keyword search and photo search. */
const RESULTS = 20;
/** Vector rows each kNN looks at, for every step. The guide says 10 × `k`
 *  (200), but on staging (2026-12-13) some products had hundreds of copies
 *  of the same vector. With 200 the search found 2 wrong products in 8 of 12
 *  searches. With 1000 it found the same 20 products as a full search in
 *  12 of 12. */
const CANDIDATES = 1000;
const CHIPS_PER_PAGE = 10;

/** The floor is the cosine of this nearest product. The margin below was
 *  measured with the 20th, so keep 20 even if `RESULTS` changes. */
const FLOOR_RANK = 20;
export const DEFAULT_NOISE_MARGIN = 0.05;

/** How far above the floor a product must be. `TEXT_SEARCH_NOISE_MARGIN`
 *  changes it without a code change; an empty or wrong value means 0.05. */
export const noiseMargin = () => {
  const raw = process.env.TEXT_SEARCH_NOISE_MARGIN;
  const value = Number(raw);
  return raw && Number.isFinite(value) && value >= 0 && value <= 1
    ? value
    : DEFAULT_NOISE_MARGIN;
};

/** The guide's limits on the text sent to the model. */
const MIN_TEXT = 2;
const MAX_TEXT = 200;

/** The shopper's text, trimmed, with spaces folded and cut at 200
 *  characters. Null when it is shorter than 2 characters. */
export function cleanSearchText(text: unknown): string | null {
  if (typeof text !== "string") return null;
  const clean = text.trim().replace(/\s+/g, " ").slice(0, MAX_TEXT);
  return clean.length >= MIN_TEXT ? clean : null;
}

const CACHE_PREFIX = "search:text-vector:v1:";
const CACHE_SECONDS = 24 * 60 * 60;
// Hashed, so the shopper's words never become a Redis key.
const cacheKey = (text: string) =>
  CACHE_PREFIX + crypto.createHash("sha1").update(text).digest("hex");

/** The vector of a cleaned text. The same text gives the same vector, so it
 *  is kept for a day: one Gemini call per text, not one per shopper and not
 *  one per page of chips. */
async function searchTextVector(text: string): Promise<number[]> {
  const key = cacheKey(text);
  const cached = await RedisGet(key);
  if (Array.isArray(cached) && cached.length > 0) return cached;
  const vector = await embedSearchText(text);
  await RedisSet(key, vector, CACHE_SECONDS);
  return vector;
}

type TextSearchFilters = PhotoSearchFilters & { search_text?: string };

/** Step 0: the nearest products with the visibility rules only (active, the
 *  shopper's country), as in the measurement. The shopper's filters stay
 *  out: a narrow filter has fewer than 20 products, so it has no floor. Only
 *  the scores come back. */
export function buildNoiseFloorQuery({
  vector,
  country,
  qaView = false,
}: {
  vector: number[];
  country: string;
  qaView?: boolean;
}) {
  const { must, must_not } = buildBaseConditions({}, country, qaView);
  return {
    index: catalog_index,
    size: FLOOR_RANK,
    _source: false,
    knn: {
      field: "text_vectors.vector",
      query_vector: vector,
      k: FLOOR_RANK,
      num_candidates: CANDIDATES,
      filter: { bool: { must, must_not } },
    },
  };
}

/** The lowest cosine a product may have: the floor plus the margin. Null,
 *  so no cut, when fewer than 20 products have a text vector. The `_score`
 *  of a cosine field is (1 + cosine) / 2, but `similarity` takes the
 *  cosine. */
export function noiseCut(floorHits: any[], margin = noiseMargin()): number | null {
  const floorScore = floorHits?.[FLOOR_RANK - 1]?._score;
  if (typeof floorScore !== "number") return null;
  return Math.min(2 * floorScore - 1 + margin, 1);
}

/** Step 1: the products nearest in meaning, with the chip aggregations. */
export function buildTextKnnQuery({
  vector,
  country,
  language,
  qaView = false,
  filters = {},
  filtersOffset = 1,
  similarity = null,
}: {
  vector: number[];
  country: string;
  language: string;
  qaView?: boolean;
  filters?: TextSearchFilters;
  filtersOffset?: number;
  /** The lowest cosine a product may have (`noiseCut`). Null: no cut. */
  similarity?: number | null;
}) {
  // The vector is the search, so the words are not a condition here.
  const { search_text: _words, ...shopperFilters } = filters;
  const { must, must_not } = buildBaseConditions(shopperFilters, country, qaView);
  return {
    index: catalog_index,
    size: RESULTS,
    // Never the vectors: each product carries dozens of 768-number lists.
    _source: SIMILAR_PRODUCT_FIELDS,
    knn: {
      field: "text_vectors.vector",
      query_vector: vector,
      k: RESULTS,
      num_candidates: CANDIDATES,
      ...(similarity === null ? {} : { similarity }),
      // No language filter: the vectors are multilingual.
      filter: { bool: { must, must_not } },
    },
    // With a top-level `knn`, the aggregations count the top `k` products
    // only, so the chips are what the shown products have.
    aggs: buildPhotoChipAggregations(
      language,
      country,
      shopperFilters,
      filtersOffset * CHIPS_PER_PAGE,
    ),
  };
}

/** Step 2: the photo of each found product that is nearest to the same
 *  vector. Only the photo name comes back. */
export function buildPhotoPickQuery(vector: number[], productIds: number[]) {
  return {
    index: catalog_index,
    size: productIds.length,
    _source: false,
    knn: {
      field: "color_image_vectors.vector",
      query_vector: vector,
      k: productIds.length,
      num_candidates: CANDIDATES,
      // These products already passed the shopper rules in step 1.
      filter: { terms: { id: productIds } },
      inner_hits: { size: 1, _source: ["color_image_vectors.image"] },
    },
  };
}

/** The text hits in their own order, each with the photo match of step 2.
 *  `toSimilarProducts` reads the photo from `inner_hits`. */
export function withPhotoMatches(textHits: any[], photoHits: any[]) {
  const photoOf = new Map(
    (photoHits || []).map((hit) => [String(hit._id), hit.inner_hits]),
  );
  return (textHits || []).map((hit) => ({
    ...hit,
    inner_hits: photoOf.get(String(hit._id)),
  }));
}

/** Null when there is nothing to search by meaning, or nothing was found.
 *  Throws when the model or the catalogue fails. */
export async function semanticTextSearch({
  text,
  language,
  country,
  filters = {},
  filtersOffset = 1,
  qaView = false,
}: {
  text: unknown;
  language: string;
  country: string;
  filters?: TextSearchFilters;
  filtersOffset?: number;
  qaView?: boolean;
}) {
  const clean = cleanSearchText(text);
  if (!clean) return null;

  const vector = await searchTextVector(clean);
  const floor: any = await elasticSearchClient.search(
    buildNoiseFloorQuery({ vector, country, qaView }) as any,
  );
  const similarity = noiseCut(floor?.hits?.hits || []);
  const found: any = await elasticSearchClient.search(
    buildTextKnnQuery({
      vector,
      country,
      language,
      qaView,
      filters,
      filtersOffset,
      similarity,
    }) as any,
  );
  const textHits: any[] = found?.hits?.hits || [];
  // No hit: no product is near enough to the words (the catalogue may not
  // sell them), the texts are not embedded yet, or the filters are too
  // narrow. The keyword search runs instead.
  if (textHits.length === 0) return null;

  const productIds = textHits
    .map((hit) => Number(hit._source?.id ?? hit._id))
    .filter((id) => Number.isFinite(id));
  let photoHits: any[] = [];
  try {
    const photos: any = await elasticSearchClient.search(
      buildPhotoPickQuery(vector, productIds) as any,
    );
    photoHits = photos?.hits?.hits || [];
  } catch (error) {
    // The products are still right; each card keeps its first colour.
    LogServerError({
      error,
      country,
      scenario: "semanticTextSearch: the photo pick failed, first colours shown",
    });
  }

  return {
    products: toSimilarProducts(withPhotoMatches(textHits, photoHits), language, country),
    chips: toPhotoSearchChips(found?.aggregations, filters, filtersOffset),
  };
}
