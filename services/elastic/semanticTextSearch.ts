// Search by meaning: the shopper's words become one vector, and the catalogue
// finds the products whose texts (`text_vectors`) are nearest in meaning.
// Spec: text-search-frontend-guide.md (from the backend team). Decisions:
// docs/search-by-meaning-decisions.md.
//
// This file holds the parts. The listing (services/elastic/elasticSearch.ts)
// and the search box (serverRequests/Search.tsx) put them together the same way:
//
// 1. `searchTextVector` (listing: `listingTextVector`): the words → a vector.
// 2. `buildMeaningListQuery` + `keptMeaningIds`: the vector → the ids of the
//    products close in meaning, nearest first.
//    kNN always returns its top `k`, even for words the catalogue does not
//    sell, so far products must be cut. One fixed cut does not work: on
//    2026-12-12, 31 searches on staging had their unrelated products at
//    0.60–0.66 cosine, and that band moves with the words. So the cut is the
//    cosine of the 20th nearest product (the floor) plus
//    `TEXT_SEARCH_NOISE_MARGIN` (default 0.05). In that test the rule kept 61
//    of 64 right products and dropped 4 of 5 searches for things the catalogue
//    does not sell. A fixed 0.68 kept 59 and let twice as many wrong products
//    through. The numbers come from a catalogue of 96 products. A bigger
//    catalogue lifts the floor, so measure again.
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
import { buildBaseConditions } from "./helpers";
import { catalog_index } from "./INDEXES";
import type { MeaningOutcome } from "./meaningOutcome";
import { colorOfImage } from "./similarProducts";

/** Vector rows each kNN looks at, for every step. The guide says 10 × `k`
 *  (200), but on staging (2026-12-13) some products had hundreds of copies
 *  of the same vector. With 200 the search found 2 wrong products in 8 of 12
 *  searches. With 1000 it found the same 20 products as a full search in
 *  12 of 12. */
const CANDIDATES = 1000;

/** The floor is the cosine of this nearest product. The margin below was
 *  measured with the 20th, so keep 20. */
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

/** Products the listing's meaning kNN may return. */
export const MEANING_K = 200;

/** The meaning list of the listing and of the search box: the products nearest
 *  in meaning, with the visibility rules only. QA shops are hidden, unless
 *  `qaView` (the box in QA mode; its value comes only from `qaMode()`). No source: the product id is the hit's `_id` (checked on
 *  staging 2026-12-13, 99 of 99), and a `_source` filter would still load
 *  each product's stored vectors. */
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
    _source: false,
    knn: {
      field: "text_vectors.vector",
      query_vector: vector,
      k: MEANING_K,
      num_candidates: CANDIDATES,
      filter: { bool: { must, must_not } },
    },
  };
}

/** The product ids of the meaning kNN that pass the noise floor (the 20th
 *  hit's cosine plus the margin), in kNN order. All of them when there are
 *  fewer than 20 hits. */
export function keptMeaningIds(hits: any[], margin = noiseMargin()): number[] {
  const cut = noiseCut(hits || [], margin);
  return (hits || [])
    .filter((hit) => cut === null || 2 * (hit?._score ?? 0) - 1 >= cut)
    .map((hit) => Number(hit?._id))
    .filter((id) => Number.isFinite(id));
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

/** The lowest cosine a product may have: the floor plus the margin. Null,
 *  so no cut, when fewer than 20 products have a text vector. The `_score`
 *  of a cosine field is (1 + cosine) / 2, but `similarity` takes the
 *  cosine. */
export function noiseCut(floorHits: any[], margin = noiseMargin()): number | null {
  const floorScore = floorHits?.[FLOOR_RANK - 1]?._score;
  if (typeof floorScore !== "number") return null;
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
