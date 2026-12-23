// Search by meaning: the shopper's words become one vector, and the catalogue
// finds the products whose texts (`text_vectors`) are nearest in meaning.
// Spec: text-search-frontend-guide.md (from the backend team). Decisions:
// docs/search-by-meaning-decisions.md.
//
// This file holds the parts. The listing (services/elastic/elasticSearch.ts)
// and the search box (serverRequests/Search.tsx) put them together the same way:
//
// 1. `searchTextVector` (listing: `listingTextVector`): the words → a vector.
// 2. `runMeaningStep`: the vector → the ids of the products close in meaning,
//    nearest first. It sends three requests: the meaning kNN, and beside it
//    the sample request and then the sample kNN.
//    kNN always returns its top `k`, even for words the catalogue does not
//    sell, so far products must be cut. One fixed cut does not work: on
//    2026-12-12, 31 searches on staging had their unrelated products at
//    0.60–0.66 cosine, and that band moves with the words. So the floor is
//    measured for each search: the same vector is compared with a random
//    sample of 1,000 visible products, and the floor is the cosine where the
//    closest fifth of that sample ends. The cut is the floor plus
//    `TEXT_SEARCH_NOISE_MARGIN` (default 0.05).
//    The floor cannot come from the kNN list itself. In a big catalogue the
//    20th nearest product is a right product, not an unrelated one. On a copy
//    with 10,080 products (2026-12-23) that old rule kept 0 products in 18 of
//    18 searches; the sample rule kept 271 dresses for "فستان".
// 3. One query, "matches the words OR is in that list" (`buildBaseConditions`).
// 4. `buildPhotoPickQuery` + `putMatchedPhotoFirst`: the SAME vector against
//    `color_image_vectors`, for the products of the page, picks the photo of
//    each card. The text vectors hold no colour, but the photo vectors do. So
//    "فستان أحمر" got the red photo of a dress, and "عباية سوداء" the black
//    photo of the same dress. The model and the size are the same for both
//    fields, so one vector serves both. This step never changes the order and
//    never drops a product.
//
// Any failure gives the word search alone. `meaningOutcomeOfError` says why.
import crypto from "crypto";
import { fixedWindowRateLimit, getCachedVector, setCachedVector } from "serverRequests/radis";
import { embedSearchText } from "utils/server/imageEmbedding";
import { hashKey, normalizeIp } from "utils/server/otpIdentity";
import { errorSummary } from "./errorSummary";
import { buildBaseConditions } from "./helpers";
import { catalog_index } from "./INDEXES";
import type { MeaningOutcome } from "./meaningOutcome";
import { colorOfImage } from "./similarProducts";

/** Vector rows the sample kNN and the photo pick look at. The guide says
 *  10 × `k` (200), but on staging (2026-12-13) some products had hundreds of
 *  copies of the same vector. With 200 the search found 2 wrong products in 8
 *  of 12 searches. With 1000 it found the same 20 products as a full search in
 *  12 of 12. */
const CANDIDATES = 1000;

/** Vector rows the meaning kNN looks at for its 1,000 products. On a copy of
 *  the catalogue with 10,080 products (2026-12-23), 1,000 to 3,000 rows lost
 *  86 of the 259 products of "dress". 5,000 and 10,000 rows gave one list. */
const MEANING_CANDIDATES = 10000;

/** Products in the random sample that gives the noise floor. A sample of 200
 *  gave an unsteady number of kept products on that copy; 1,000 was steadier. */
export const SAMPLE_SIZE = 1000;
/** The seed of the sample. It is fixed, so every request and every page of
 *  one search get the same sample, and so the same floor. */
const SAMPLE_SEED = 42;
/** A kNN list with fewer hits is kept whole. A sample with fewer products
 *  gives no floor. */
const MIN_FOR_CUT = 20;
/** The floor is the cosine of the sample product at this position, closest
 *  first: the closest fifth ends here. `n / 5`, not `n * 0.2`: in JavaScript
 *  `35 * 0.2` is a little above 7, so it would round up to 8. */
const floorPosition = (sampleSize: number) => Math.ceil(sampleSize / 5);
export const DEFAULT_NOISE_MARGIN = 0.05;

/** How far above the floor a product must be. `TEXT_SEARCH_NOISE_MARGIN`
 *  changes it without a code change; an empty or wrong value means 0.05. A
 *  value of 1 cuts every list of 20 or more products to nothing. A list under
 *  20 products has no cut, so it is still kept whole. */
export const noiseMargin = () => {
  const raw = process.env.TEXT_SEARCH_NOISE_MARGIN?.trim();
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

// v2: the vector is stored as 4-byte numbers (3,072 bytes), not JSON text. The
// new name keeps an old JSON entry from ever being read as bytes; the old v1
// entries expire on their own within 24 hours.
const CACHE_PREFIX = "search:text-vector:v2:";
const CACHE_SECONDS = 24 * 60 * 60;
/** The numbers in one vector (the catalogue index stores `dims: 768`). */
const VECTOR_LENGTH = 768;
// Hashed, so the shopper's words never become a Redis key.
const cacheKey = (text: string) =>
  CACHE_PREFIX + crypto.createHash("sha1").update(text).digest("hex");

/** The whole vector step (Redis read + every Gemini try) gives up after this
 *  (owner decision 14). The word search then runs alone. */
const VECTOR_DEADLINE_MS = 1500;
/** How long a failed Gemini call for one text is remembered. During an
 *  outage, the next pages of that text skip the model at once. */
const FAILURE_MEMORY_MS = 60_000;
/** The most texts the memory below holds; the oldest goes first. */
const MAX_REMEMBERED_TEXTS = 10_000;

type TextVectorCall = {
  call?: Promise<number[]>;
  failedUntil?: number;
  /** The failed call was a 429 (busy), not a real break. */
  wasQuota?: boolean;
};

/** Per text hash: the Gemini call in flight, or the time until which a failed
 *  call is remembered. One process, no sharing between servers. An entry is
 *  deleted when its call settles with a vector, or when it is read after its
 *  60 s. */
const textVectorCalls = new Map<string, TextVectorCall>();

type SkipReason = "recent-quota" | "recent-failure" | "limit" | "limiter-down" | "deadline";

/** Why the vector step gave up without asking the model. */
export class TextVectorSkipped extends Error {
  constructor(public reason: SkipReason) {
    super(`The text vector was skipped: ${reason}`);
    this.name = "TextVectorSkipped";
  }
}

const OUTCOME_OF_KIND: Record<string, MeaningOutcome> = {
  quota: "skipped-quota",
  "no-key": "failed-no-key",
  refused: "failed-refused",
  "bad-vector": "failed-bad-vector",
};

/** The header value for an error of the vector step. Always one of the fixed
 *  values, never a text from the error. */
export function meaningOutcomeOfError(error: any): MeaningOutcome {
  if (error instanceof TextVectorSkipped) return `skipped-${error.reason}`;
  if (Object.hasOwn(OUTCOME_OF_KIND, error?.kind)) return OUTCOME_OF_KIND[error.kind];
  return error?.name === "TimeoutError" ? "failed-timeout" : "failed-network";
}

const remember = (key: string, entry: TextVectorCall) => {
  textVectorCalls.delete(key);
  textVectorCalls.set(key, entry);
  while (textVectorCalls.size > MAX_REMEMBERED_TEXTS) {
    textVectorCalls.delete(textVectorCalls.keys().next().value as string);
  }
};

/** Tests only: forget every call in flight and every remembered failure. */
export function forgetTextVectorCalls() {
  textVectorCalls.clear();
  sampleLogQuietUntil = 0;
}

async function fetchTextVector(
  text: string,
  refuseNewCall?: () => Promise<SkipReason | null>,
): Promise<number[]> {
  const key = cacheKey(text);
  const known = textVectorCalls.get(key);
  if (known?.call) return known.call;
  if (known?.failedUntil !== undefined) {
    if (known.failedUntil > Date.now()) {
      throw new TextVectorSkipped(known.wasQuota ? "recent-quota" : "recent-failure");
    }
    textVectorCalls.delete(key);
  }

  const cached = await getCachedVector(key, VECTOR_LENGTH);
  if (cached) return cached;

  // Another request for the same text may have started the call meanwhile.
  const started = textVectorCalls.get(key);
  if (started?.call) return started.call;
  // Without a limit there must be no `await` here: two requests for one new
  // text would both pass the check above and make two model calls.
  if (refuseNewCall) {
    const refusal = await refuseNewCall();
    if (refusal) throw new TextVectorSkipped(refusal);
  }

  const call = embedSearchText(text).then(
    (vector) => {
      textVectorCalls.delete(key);
      // Not awaited: the shopper does not wait for the cache write.
      // setCachedVector logs its own errors.
      void setCachedVector(key, vector, CACHE_SECONDS);
      return vector;
    },
    (error) => {
      remember(key, {
        failedUntil: Date.now() + FAILURE_MEMORY_MS,
        wasQuota: error?.kind === "quota",
      });
      throw error;
    },
  );
  remember(key, { call });
  return call;
}

/** The vector of a cleaned text. The same text gives the same vector, so it
 *  is kept for a day: one Gemini call per text, not one per shopper and not
 *  one per page of chips. Two requests for the same new text share one call.
 *
 *  One 1.5 s deadline covers the Redis read and the model. On the deadline
 *  the caller gets `TextVectorSkipped("deadline")`, but the model call goes
 *  on: a vector that arrives later is still saved for the next request.
 *
 *  The text is turned into small letters first, so "Dress" and "dress" share
 *  one saved vector and one model call.
 *
 *  `refuseNewCall` runs only when a NEW model call is needed (a Redis miss, no
 *  call in flight, no failure in memory); a reason skips the model. */
export function searchTextVector(
  text: string,
  { refuseNewCall }: { refuseNewCall?: () => Promise<SkipReason | null> } = {},
): Promise<number[]> {
  const work = fetchTextVector(text.toLowerCase(), refuseNewCall);
  // The losing side of the race must not become an unhandled rejection.
  work.catch(() => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TextVectorSkipped("deadline")), VECTOR_DEADLINE_MS);
  });
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
}

/** New texts one caller (one client address) may send to the model per
 *  minute from the listing. Cached texts are never counted. The overlay is
 *  not limited (owner, 2026-12-13). */
export const MEANING_EMBEDS_PER_CALLER = 20;
const EMBED_LIMIT_WINDOW_SECONDS = 60;

/** The listing's vector step: `searchTextVector` with the per-caller limit
 *  on new model calls. Over the limit, or with Redis missing (the shared
 *  limiter answers `ttl: 0`), the model is skipped and the word search runs. */
export function listingTextVector(text: string, callerAddress: string) {
  return searchTextVector(text, {
    refuseNewCall: async () => {
      const limit = await fixedWindowRateLimit(
        `search:text-embed:rl:${hashKey(normalizeIp(callerAddress))}`,
        MEANING_EMBEDS_PER_CALLER,
        EMBED_LIMIT_WINDOW_SECONDS,
      );
      if (limit.ttl === 0) return "limiter-down";
      return limit.allowed ? null : "limit";
    },
  });
}

/** Products the meaning kNN may return. */
export const MEANING_K = 1000;

/** The three requests of the meaning step open no stored product: the product
 *  id comes from the `id` field's own column. Such an answer has no `_id`.
 *  Checked on staging (2026-12-23): the same ids, order and scores as the
 *  `_source: false` form in 18 of 18 searches, in a fifth of the time. */
const ID_ONLY = { stored_fields: "_none_", docvalue_fields: ["id"] };

/** The product ids of id-only hits, in order. A hit with no readable id is
 *  dropped. */
export function idsOfHits(hits: any[]): number[] {
  return (hits || []).map((hit) => Number(hit?.fields?.id?.[0])).filter((id) => Number.isFinite(id));
}

/** The meaning list of the listing and of the search box: the products nearest
 *  in meaning, with the visibility rules only. QA shops are hidden, unless
 *  `qaView` (the box in QA mode; its value comes only from `qaMode()`). */
export function buildMeaningListQuery({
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
    size: MEANING_K,
    ...ID_ONLY,
    knn: {
      field: "text_vectors.vector",
      query_vector: vector,
      k: MEANING_K,
      num_candidates: MEANING_CANDIDATES,
      filter: { bool: { must, must_not } },
    },
  };
}

const HAS_TEXT_VECTOR = {
  nested: { path: "text_vectors", query: { exists: { field: "text_vectors.vector" } } },
};

/** The sample of the noise floor: up to 1,000 random products that the
 *  meaning kNN could return (the same visibility rules, and a text vector).
 *  The rules sit in `filter`, so nothing is scored but the random order. */
export function buildSampleIdsQuery({ country, qaView = false }: { country: string; qaView?: boolean }) {
  const { must, must_not } = buildBaseConditions({}, country, qaView);
  return {
    index: catalog_index,
    size: SAMPLE_SIZE,
    ...ID_ONLY,
    track_total_hits: false,
    query: {
      function_score: {
        query: { bool: { filter: [...must, HAS_TEXT_VECTOR], must_not } },
        random_score: { seed: SAMPLE_SEED, field: "id" },
        boost_mode: "replace",
      },
    },
  };
}

/** The sample kNN: the same vector against the sample's products only. It
 *  asks for the closest fifth, so its last hit is the floor. */
export function buildSampleFloorQuery(vector: number[], sampleIds: number[]) {
  const k = floorPosition(sampleIds.length);
  return {
    index: catalog_index,
    size: k,
    ...ID_ONLY,
    knn: {
      field: "text_vectors.vector",
      query_vector: vector,
      k,
      num_candidates: CANDIDATES,
      // These products already passed the visibility rules.
      filter: { terms: { id: sampleIds } },
    },
  };
}

/** What the sample step gave: how many ids the sample request returned, and
 *  the sample kNN's hits. */
export type SampleFloor = { size: number; hits: any[] };

/** The product ids of the meaning kNN that pass the noise floor, in kNN
 *  order. A list under 20 hits is kept whole, and the sample is not read.
 *  Null: the list has 20 or more hits and the sample cannot give a cut (no
 *  sample, a sample under 20 products, a short sample kNN answer, or a last
 *  hit with no score). */
export function keptMeaningIds(
  hits: any[],
  sample: SampleFloor | null,
  margin = noiseMargin(),
): number[] | null {
  const list = hits || [];
  if (list.length < MIN_FOR_CUT) return idsOfHits(list);
  if (!sample || sample.size < MIN_FOR_CUT || sample.hits.length < floorPosition(sample.size)) return null;
  const cut = noiseCut(sample.hits, margin);
  if (cut === null) return null;
  return idsOfHits(list.filter((hit) => 2 * (hit?._score ?? 0) - 1 >= cut));
}

/** The time limit and the retries of one search request. */
export type SearchLimits = { requestTimeout: number; maxRetries: number };

/** The sample requests take 3 to 8 ms on the search backend. One slow sample
 *  must not hold the page, so each gets one short try. */
const SAMPLE_IDS_LIMITS: SearchLimits = { requestTimeout: 500, maxRetries: 0 };
const SAMPLE_FLOOR_LIMITS: SearchLimits = { requestTimeout: 1000, maxRetries: 0 };

/** Which part broke, when the meaning kNN itself answered. */
export type MeaningStepPart = "sample-ids" | "sample-floor" | "sample-broken" | "unreadable-ids";

/** The meaning step failed after the kNN answered. `cause` is the search
 *  backend's own error for "sample-ids" and "sample-floor", and undefined for
 *  the other two. The message is a fixed text plus `part`, never the cause's
 *  text: an Elasticsearch error can quote the request. */
export class MeaningStepFailed extends Error {
  constructor(
    public part: MeaningStepPart,
    public cause?: unknown,
  ) {
    super(`The meaning step failed: ${part}`);
    this.name = "MeaningStepFailed";
  }
}

/** The whole meaning step: the meaning kNN beside (the sample request, then
 *  the sample kNN), then the noise floor rule.
 *  - Resolves with the kept ids (maybe none) and the kNN's own answer.
 *  - Rejects with the kNN's own error when the kNN fails.
 *  - Rejects with `MeaningStepFailed` when the list has 20 or more hits and
 *    the sample gives no cut, or when hits came back and no id could be read.
 *  `send` gets no limits for the kNN (the caller picks them) and the fixed
 *  limits for the two sample requests. */
export async function runMeaningStep({
  vector,
  country,
  qaView = false,
  send,
}: {
  vector: number[];
  country: string;
  qaView?: boolean;
  send: (query: any, limits?: SearchLimits) => Promise<any>;
}): Promise<{ ids: number[]; answer: any }> {
  // The sample branch starts now, so it runs beside the kNN. It never
  // rejects: it hands its failure over as a value. So only a failed kNN
  // rejects below, and no late failure is left uncaught.
  const sampling = (async (): Promise<SampleFloor | MeaningStepFailed> => {
    let part: MeaningStepPart = "sample-ids";
    try {
      const sampleIds = idsOfHits(
        (await send(buildSampleIdsQuery({ country, qaView }), SAMPLE_IDS_LIMITS))?.hits?.hits,
      );
      if (!sampleIds.length) return new MeaningStepFailed("sample-broken");
      part = "sample-floor";
      const floor = await send(buildSampleFloorQuery(vector, sampleIds), SAMPLE_FLOOR_LIMITS);
      return { size: sampleIds.length, hits: floor?.hits?.hits || [] };
    } catch (error) {
      return new MeaningStepFailed(part, error);
    }
  })();
  const answer = await send(buildMeaningListQuery({ vector, country, qaView }));

  const hits = answer?.hits?.hits || [];
  if (hits.length && !idsOfHits(hits).length) throw new MeaningStepFailed("unreadable-ids");
  // A list under 20 products is kept whole, so it does not wait for the
  // sample: a slow sample must not hold a small shop.
  const sample = hits.length < MIN_FOR_CUT ? null : await sampling;
  const sampleFailed = sample instanceof MeaningStepFailed;
  const ids = keptMeaningIds(hits, sampleFailed ? null : sample);
  if (ids === null) throw sampleFailed ? sample : new MeaningStepFailed("sample-broken");
  return { ids, answer };
}

const LOG_TEXT_OF_PART: Record<MeaningStepPart, string> = {
  "sample-ids": "the meaning sample request failed",
  "sample-floor": "the meaning sample kNN failed",
  "sample-broken": "the meaning sample gave no floor",
  "unreadable-ids": "the meaning kNN gave no readable product id",
};

/** Until this time, a sample time-out or a broken sample is not logged again.
 *  One process, no sharing between servers. */
let sampleLogQuietUntil = 0;

/** The log line for a failed meaning step: a fixed text and the short summary
 *  of the cause, never the shopper's words. `where` is the caller's own name
 *  in the log ("elasticSearch" or "GetSearchData").
 *  Null inside the quiet minute. A slow search backend makes every search
 *  time out on the sample, and a broken sample breaks every search the same
 *  way, so these two are logged at most once per minute. Every other failure
 *  is logged each time. */
export function meaningStepFailureLog(
  where: string,
  failure: MeaningStepFailed,
): { scenario: string; error: ReturnType<typeof errorSummary> } | null {
  const sampleTimedOut =
    (failure.part === "sample-ids" || failure.part === "sample-floor") &&
    (failure.cause as any)?.name === "TimeoutError";
  if (sampleTimedOut || failure.part === "sample-broken") {
    const now = Date.now();
    if (now < sampleLogQuietUntil) return null;
    sampleLogQuietUntil = now + FAILURE_MEMORY_MS;
  }
  return {
    scenario: `${where}: ${LOG_TEXT_OF_PART[failure.part]}, words search only`,
    error: errorSummary(failure.cause),
  };
}

const asList = (value: unknown): any[] => {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string") return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

/** For each product with a photo match, the colour group that holds the
 *  matched photo goes first in `sync_color_images`, the photo goes first in
 *  its group, and that colour goes first in `colors`. A product with no match
 *  is left as it is. `photoHits` is the answer of `buildPhotoPickQuery`. */
export function putMatchedPhotoFirst<T extends Record<string, any>>(products: T[], photoHits: any[]): T[] {
  const imageOf = new Map<string, string>();
  for (const hit of photoHits || []) {
    const image = hit?.inner_hits?.color_image_vectors?.hits?.hits?.[0]?._source?.image;
    if (image) imageOf.set(String(hit._id), image);
  }
  return (products || []).map((product) => {
    const image = imageOf.get(String(product?.product_id ?? product?.id));
    const color = colorOfImage(product?.sync_color_images, image);
    if (!image || !color) return product;

    const groups = asList(product.sync_color_images).map((group) => {
      if (group?.color_name !== color) return group;
      const images = asList(group.images);
      return { ...group, images: [image, ...images.filter((x) => x !== image)] };
    });
    const first = (list: any[], isMatch: (x: any) => boolean) => [
      ...list.filter(isMatch),
      ...list.filter((x) => !isMatch(x)),
    ];
    return {
      ...product,
      sync_color_images: first(groups, (g) => g?.color_name === color),
      ...(Array.isArray(product.colors)
        ? { colors: first(product.colors, (c) => c?.name === color) }
        : {}),
    };
  });
}

/** The lowest cosine a product may have: the floor plus the margin, never
 *  above 1. The floor is the cosine of the LAST hit of the sample kNN. Null
 *  when that hit has no number as its score. The `_score` of a cosine field
 *  is (1 + cosine) / 2. */
export function noiseCut(sampleHits: any[], margin = noiseMargin()): number | null {
  const floorScore = sampleHits?.[sampleHits.length - 1]?._score;
  if (!Number.isFinite(floorScore)) return null;
  return Math.min(2 * floorScore - 1 + margin, 1);
}

/** The photo of each found product that is nearest to the same vector. Only the
 *  photo name comes back. */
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
      // These products already passed the shopper rules.
      filter: { terms: { id: productIds } },
      inner_hits: { size: 1, _source: ["color_image_vectors.image"] },
    },
  };
}
