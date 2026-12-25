// @vitest-environment node
//
// The search execution layer: the request the app sends to the search server,
// the answer it builds from the reply, and what it does when the server refuses.
//
// Three exported entry points, nine callers between them, and no test until now.
// Everything here drives the real code — the query-building helpers stay real,
// because half the criteria are about a decision those helpers encode. Only four
// seams are stood in: the search client, the text analyzer, the error reporter,
// and the one helper that reaches for request headers.
//
// NOTES THAT COST TIME TO LEARN. Read these before changing anything.
//
//   * The answers are routed PER CALL, not per index. Three flows read the
//     catalog index more than once, and the main listing query and the related
//     search differ only by `track_total_hits` (`elasticSearch.ts:309` vs
//     `:1109`). `markerOf` below is the whole of that decision. An unrouted call
//     throws by name, so a wrong marker fails as itself instead of as
//     "Search failed:".
//   * Both replies AND queries are deep-copied. The unit writes INTO the reply
//     it is given — the card builder assigns the fixture's own brand object and
//     then sets `is_verified` on it (`helpers.ts:466-470`) — and it mutates the
//     query after the call on the retry path (`:204`).
//   * `beforeEach` resets the answer tables as well as the spies. `mockReset()`
//     only restores `vi.fn`'s own argument; a leftover answer would serve a call
//     the current case never routed, and the cases would depend on their order.
//   * The environment is pinned in `vi.hoisted()`. The two listing flags are read
//     ONCE at module load (`:151`, `:159`) and are `true` in `.env.development`.
//     The runner does not load that file today, so the pin is what stops that
//     from being luck. NEVER add `vi.resetModules()` — it would re-read the flags
//     after the stubs are gone.
//   * This file deliberately differs from its model, `tests/serverRequests/
//     product.test.ts`, in two places: it pins a closed loopback port rather than
//     a reserved `.invalid` host (faster behind a proxy, and this machine has
//     one), and it does NOT call `vi.unstubAllEnvs()` (the flags are read at
//     module load, so the pin only has to survive the first import). Do not
//     "fix" either to match the model.
//   * If the `logSearchTerm` stand-in ever stops applying, the real one runs,
//     `client.index` is missing from the stand-in, and it rethrows out of an
//     un-awaited call (`helpers.ts:2958-2960`) — an unhandled rejection charged
//     to whichever case happens to be running. That is the shape of the failure;
//     it is not a flake.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  catalog_index,
  recommendation_cold_index,
  recommendation_index,
} from "services/elastic/INDEXES";
import { qaShopMustNot } from "services/elastic/qaFilter";

vi.setConfig({ testTimeout: 5000, hookTimeout: 5000 });

// Above the imports on purpose: the unit reads both flags at module load.
vi.hoisted(() => {
  vi.stubEnv("ELASTIC_LISTING_PIT", "false");
  vi.stubEnv("LISTING_PRICE_AGG_ENABLED", "false");
  // Closed loopback port: if the client stand-in ever misses, the call fails at
  // once and locally instead of reaching a real cluster. The search client's own
  // transport is not global `fetch`, so the fake network may not catch it.
  vi.stubEnv("ELASTICSEARCH_NODE", "http://127.0.0.1:1");
  vi.stubEnv("ELASTICSEARCH_USERNAME", "not-a-real-user");
  vi.stubEnv("ELASTICSEARCH_PASSWORD", "not-a-real-password");
  vi.stubEnv("GEMINI_API_KEY", "not-a-real-key");
});

// The real helpers module imports next/headers at its second line. The
// listing also reads the caller's address from it (search by meaning).
const requestHeaders = vi.fn(async () => new Map<string, string>());
vi.mock("next/headers", () => ({ headers: () => requestHeaders() }));

// The shared test setup's `unstable_rethrow` re-throws EVERY error. The real
// one re-throws only Next.js's own signals, which carry a `digest`; the
// listing relies on that to turn a vector failure into "words search only".
vi.mock("next/navigation", () => ({
  unstable_rethrow: (error: any) => {
    if (typeof error?.digest === "string") throw error;
  },
}));

// Search by meaning: the model call and Redis. By default the cache is empty
// and the model refuses, so every case that does not ask for search by
// meaning stays on the words path, as before.
const embed = vi.fn(async (_text: string): Promise<number[]> => {
  throw new Error("the model is not part of this case");
});
vi.mock("utils/server/imageEmbedding", () => ({
  embedSearchText: (...args: any[]) => embed(...(args as [string])),
}));
const redisGet = vi.fn(async (_key: string): Promise<any> => null);
const redisSet = vi.fn(async (..._args: any[]) => undefined);
const rateLimit = vi.fn(async (..._args: any[]) => ({ allowed: true, remaining: 19, ttl: 60 }));
// The vector cache goes through getCachedVector / setCachedVector; the same
// two spies stand in for them, so a case reads one cache whichever helper the
// code under test calls.
vi.mock("serverRequests/radis", () => ({
  RedisGet: (...args: any[]) => redisGet(...(args as [string])),
  RedisSet: (...args: any[]) => redisSet(...args),
  getCachedVector: (...args: any[]) => redisGet(...(args as [string])),
  setCachedVector: (...args: any[]) => redisSet(...args),
  fixedWindowRateLimit: (...args: any[]) => rateLimit(...args),
}));

// ---------------------------------------------------------------- the client

/** Answers for this case, keyed by the marker `markerOf` gives a query. */
let answers: Record<string, unknown> = {};
/** The query each marker was actually sent, deep-copied at the moment of the call. */
let sent: Record<string, any> = {};
/** Every marker, in the order the calls were made. */
let order: string[] = [];

/**
 * Which call this is. Index alone cannot tell three of the flows apart, and
 * `size` collides too — for a facets-only request the main query is `size: 0`
 * like the children query. These are the fields that really separate them.
 */
function markerOf(query: any): string {
  // The requests of search by meaning. Checked before the index rule, because
  // a request inside a snapshot carries no index. The sample request is the
  // only one with a random order; the sample kNN is the text kNN that runs
  // over a fixed id list.
  if (query?.query?.function_score?.random_score) return "sample-ids";
  if (query?.knn?.field === "text_vectors.vector" && query?.knn?.filter?.terms?.id) return "sample-knn";
  if (query?.knn?.field === "text_vectors.vector") return "meaning-knn";
  if (query?.knn?.field === "color_image_vectors.vector") return "photo-pick";
  // The one read of the records the filter menu's lookups picked.
  if (query?.query?.ids) return "facet-records";
  const index = query?.index;
  if (index === recommendation_index) return "rec-user";
  if (index === recommendation_cold_index) return "rec-cold";
  if (index !== catalog_index) return `unrouted-index:${String(index)}`;

  // `{ index, size: 1, query: { term: { id } } }` — the related-products lookup.
  if (query?.query?.term?.id !== undefined) return "related-lookup";
  // The related search asks for a real total; the listing sends false or 10000.
  if (query?.track_total_hits === true) return "related-search";
  // The children aggregation carries no track_scores, no sort and no _source.
  if (query?.aggs && query?.track_scores === undefined) return "children";
  // The recommendation batch asks for a fixed id list and nothing else.
  const must = query?.query?.bool?.must;
  if (Array.isArray(must) && must.some((c: any) => c?.terms?.id)) return "rec-batch";
  return "listing";
}

const esSearch = vi.fn(async (query: any) => {
  const marker = markerOf(query);
  order.push(marker);
  sent[marker] = structuredClone(query);
  if (!(marker in answers)) {
    throw new Error(`no stand-in answer for ${marker}`);
  }
  let answer = answers[marker];
  // A function answers each call in turn (see `inTurn`).
  if (typeof answer === "function") answer = answer(query);
  if (answer instanceof Error) throw answer;
  return structuredClone(answer);
});

const esOpenPit = vi.fn(async (_options?: any) => ({ id: "pit-should-not-be-used" }));

vi.mock("services/elastic/elasticsearch.config", () => ({
  elasticSearchClient: {
    search: (...args: any[]) => esSearch(...(args as [any])),
    openPointInTime: (...args: any[]) => esOpenPit(...(args as [any])),
  },
  elasticSearchComment: {},
}));

// ------------------------------------------------------------ the other seams

const analyze = vi.fn(async (_text: string) => ({}) as any);
vi.mock("services/elastic/analyzeSearchText", () => ({
  default: (...args: any[]) => analyze(...(args as [string])),
}));

const LogServerError = vi.fn(async (_payload?: any) => undefined);
vi.mock("utils/serverErrorReporter", () => ({
  LogServerError: (...args: any[]) => LogServerError(...(args as [any])),
  default: (...args: any[]) => LogServerError(...(args as [any])),
}));

// Only the recorder is replaced. Every other helper stays real. (The sub-category
// facets ride in the main search since 2026-12-02; the "children" marker below
// now only catches the price histogram request, which has the same shape.)
const logSearchTerm = vi.fn(async (_payload?: any) => undefined);
vi.mock("services/elastic/helpers", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logSearchTerm: (...args: any[]) => logSearchTerm(...(args as [any])),
}));

// --------------------------------------------------------------- the fixtures

/** One product document, in the shape the index really returns. */
const product = (over: Record<string, any> = {}) => ({
  id: 11,
  unit_price: 120,
  offered_price: 100,
  current_stock: "5",
  boutique_id: 9,
  images: ["a.jpg"],
  colors: [],
  sync_color_images: [],
  thumbnail: "t.jpg",
  custom_products: [
    { id: 501, product_id: 11, language_code: "en", name: "Blue shirt", slug: "blue-shirt" },
  ],
  ...over,
});

const hit = (source: any, sort: any[] = [1]) => ({ _source: source, sort });

/** A grid-only reply: hits and a total, no aggregations. */
const gridReply = (hits: any[] = [hit(product())], total = 1) => ({
  hits: { hits, total: { value: total } },
});

/**
 * A facet reply. Built fresh per case on purpose — the unit writes into it.
 *
 * `categories_by_id.buckets` must be PRESENT: it is the one bucket array read
 * with no guard (`elasticSearch.ts:559-563`). Empty is fine and is what we want,
 * because a half-built bucket would throw inside processCategoriesAggregation
 * (`helpers.ts:2585`) and every facet case would fail as "Search failed:"
 * instead of by its own name. Keeping the related list empty also keeps the
 * unguarded enum reads at `:704-705` from ever running.
 */
const facetReply = (hits: any[] = [hit(product())], total = 1) => ({
  hits: { hits, total: { value: total } },
  aggregations: {
    filtered_results: {
      top_categories: { filtered_categories: { categories_by_id: { buckets: [] } } },
    },
  },
});

const load = async () => await import("services/elastic/elasticSearch");

/** A search vector (the model's answer). */
const VECTOR = Array.from({ length: 768 }, (_, i) => (i === 0 ? 1 : 0));

/** The meaning kNN's answer (search backend), in the id-only form: the id
 *  comes in `fields.id` and there is no `_id`. Fewer than 20 hits, so the
 *  noise floor keeps all of them. */
const knnReply = (ids: number[]) => ({
  hits: { hits: ids.map((id, i) => ({ fields: { id: [id] }, _score: 0.95 - i * 0.001 })) },
});

/** An id-only hit with a cosine. A cosine field's `_score` is (1 + cosine) / 2. */
const cosineHit = (id: number, cosine: number) => ({ fields: { id: [id] }, _score: (1 + cosine) / 2 });
/** The products a big shop has close to the search: ids 400 … 429. */
const CLOSE_IDS = Array.from({ length: 30 }, (_, i) => 400 + i);
/** 25 products far from the search (cosine near 0.63): ids 600 … 624. */
const farHits = () => Array.from({ length: 25 }, (_, i) => cosineHit(600 + i, 0.632 - 0.0001 * i));
/** A full meaning kNN answer (search backend): the 30 close products
 *  (cosine 0.81 … 0.781), then the 25 far ones. */
const fullKnnReply = () => ({
  hits: { hits: [...CLOSE_IDS.map((id, i) => cosineHit(id, 0.81 - 0.001 * i)), ...farHits()] },
});
/** The sample request's answer (search backend): `count` sample ids. */
const sampleIdsReply = (count: number) => ({
  hits: { hits: Array.from({ length: count }, (_, i) => ({ fields: { id: [5000 + i] } })) },
});
/** The sample kNN's answer (search backend) for a sample of `count`: its
 *  closest fifth, ending at `lastCosine`, which is the noise floor. */
const sampleKnnReply = (count: number, lastCosine = 0.63) => {
  const asked = Math.ceil(count / 5);
  return {
    hits: {
      hits: Array.from({ length: asked }, (_, i) => cosineHit(9000 + i, i === asked - 1 ? lastCosine : 0.7)),
    },
  };
};
/** The `terms` text the listing query holds for a meaning list. */
const termsTextOf = (ids: number[]) => `"terms":{"id":[${ids.join(",")}]}`;
/** The log texts that name the sample, in the order they were logged. */
const sampleLogTexts = () =>
  LogServerError.mock.calls.map((call) => String(call[0]?.scenario)).filter((text) => text.includes("sample"));

/** A product with two colours and a photo group for each. */
const twoColourProduct = (id = 11) =>
  product({
    id,
    colors: [
      { name: "Black", color: "#000000" },
      { name: "Red", color: "#ff0000" },
    ],
    sync_color_images: [
      { color_name: "Black", images: ["black-1.jpg"] },
      { color_name: "Red", images: ["red-1.jpg", "red-2.jpg"] },
    ],
    custom_products: [
      { id: 500 + id, product_id: id, language_code: "en", name: "Dress", slug: `dress-${id}` },
    ],
  });

/** The photo pick's answer (search backend): the matched photo of a product. */
const photoReply = (id: number, image: string) => ({
  hits: {
    hits: [{ _id: String(id), inner_hits: { color_image_vectors: { hits: { hits: [{ _source: { image } }] } } } }],
  },
});

beforeEach(async () => {
  // The sample request of search by meaning finds no product by default. An
  // empty sample sends no sample kNN, and a meaning list under 20 products
  // never reads the sample, so a case with a short list needs no sample.
  answers = { "sample-ids": { hits: { hits: [] } } };
  sent = {};
  order = [];
  embed.mockReset();
  embed.mockImplementation(async () => {
    throw new Error("the model is not part of this case");
  });
  redisGet.mockReset();
  redisGet.mockImplementation(async () => null);
  redisSet.mockReset();
  rateLimit.mockReset();
  rateLimit.mockImplementation(async () => ({ allowed: true, remaining: 19, ttl: 60 }));
  requestHeaders.mockClear();
  (await import("services/elastic/semanticTextSearch")).forgetTextVectorCalls();
  esSearch.mockReset();
  esOpenPit.mockReset();
  analyze.mockReset();
  LogServerError.mockReset();
  logSearchTerm.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ===========================================================================
// FR-1, FR-2, FR-3 — the request matches the ask
// ===========================================================================

describe("the request the listing search sends", () => {
  it("AC-1 asks the catalog index", async () => {
    answers.listing = gridReply();
    const { getProductsAndFiltersFromElastic } = await load();

    await getProductsAndFiltersFromElastic({ noFilters: true });

    expect(
      sent.listing.index,
      "the listing search did not ask the catalog index the app imports",
    ).toBe(catalog_index);
  });

  it("AC-2 sends the page size that was asked for", async () => {
    answers.listing = gridReply();
    const { getProductsAndFiltersFromElastic } = await load();

    // 7, not the default 10, so a dropped argument cannot pass.
    await getProductsAndFiltersFromElastic({ noFilters: true, limit: 7 });

    expect(
      sent.listing.size,
      "the search server was asked for a different number of products than the caller wanted",
    ).toBe(7);
  });

  it("AC-3 sends the order the shopper chose", async () => {
    answers.listing = gridReply();
    const { getProductsAndFiltersFromElastic } = await load();

    await getProductsAndFiltersFromElastic({ noFilters: true, sort: "price_asc" });
    const chosen = sent.listing.sort[0];

    expect(
      chosen?.offered_price?.order,
      "the shopper asked for cheapest first and the search server was not told to order by price",
    ).toBe("asc");
    // The relevance fallback is a different rule, so "an order was sent" is not
    // enough on its own.
    expect(
      chosen?._score,
      "the chosen order was thrown away and the search server got the relevance fallback",
    ).toBeUndefined();
  });

  it("AC-4 forwards a page cursor, and sends none on the first page", async () => {
    answers.listing = gridReply();
    const { getProductsAndFiltersFromElastic } = await load();

    await getProductsAndFiltersFromElastic({ noFilters: true, search_after: [42] });
    expect(
      sent.listing.search_after,
      "the page cursor the caller gave was not forwarded to the search server",
    ).toEqual([42]);

    sent = {};
    answers.listing = gridReply();
    await getProductsAndFiltersFromElastic({ noFilters: true });
    expect(
      "search_after" in sent.listing,
      "the first page sent a cursor, which the search server reads as a real position",
    ).toBe(false);
  });

  it("AC-5 hands back the last hit's sort value, and an empty cursor with no hits", async () => {
    answers.listing = gridReply(
      [hit(product({ id: 1 }), [10]), hit(product({ id: 2 }), [20]), hit(product({ id: 3 }), [30])],
      3,
    );
    const { getProductsAndFiltersFromElastic } = await load();

    const many = await getProductsAndFiltersFromElastic({ noFilters: true });
    expect(
      many.offset,
      "the next-page cursor is not the sort value of the last hit the search server returned",
    ).toEqual([30]);

    // Re-point the answer table: the router is a marker-to-answer map, not a
    // queue, so the second drive would otherwise read the three-hit reply.
    answers.listing = gridReply([], 0);
    const none = await getProductsAndFiltersFromElastic({ noFilters: true });
    expect(
      none.offset,
      "with no hits the next-page cursor was not empty",
    ).toEqual([]);
  });

  it("AC-6 a grid-only request sends no facet work and no bounded total", async () => {
    answers.listing = gridReply();
    const { getProductsAndFiltersFromElastic } = await load();

    await getProductsAndFiltersFromElastic({ noFilters: true });

    expect(
      "aggs" in sent.listing,
      "a products-only request still asked the search server to build the facets",
    ).toBe(false);
    expect(
      sent.listing.track_total_hits,
      "a products-only request still asked the search server for a bounded total",
    ).toBe(false);
  });

  it("AC-7 a facets-only request asks for zero products", async () => {
    answers.listing = facetReply();
    const { getProductsAndFiltersFromElastic } = await load();

    await getProductsAndFiltersFromElastic({ noProducts: true, noFilters: false });

    expect(
      sent.listing.size,
      "a facets-only request still asked the search server for product hits",
    ).toBe(0);
    expect(
      "aggs" in sent.listing,
      "a facets-only request dropped the facets it exists to fetch",
    ).toBe(true);
  });

  // The sub-category facets used to be a second search, sent after the main one
  // had answered, although it depends on nothing the main search returns: one
  // extra round trip to the search server on every listing. They now ride in
  // the main request as their own aggregation, and are read from its answer.
  it("AC-7b the sub-category facets ride in the main search, not in a second one", async () => {
    answers.listing = {
      ...facetReply(),
      aggregations: {
        filtered_results: {
          top_categories: { filtered_categories: { categories_by_id: { buckets: [] } } },
        },
        child_categories: {
          top_categories: {
            filtered_categories: {
              categories_by_id: {
                buckets: [
                  {
                    key: 77,
                    doc_count: 1,
                    category_details: {
                      hits: { hits: [{ _source: { id: 77, category_id: 77, name: "Jackets", slug: "jackets" } }] },
                    },
                  },
                ],
              },
            },
          },
        },
      },
    };
    // No stand-in answer for a "children" search on purpose: sending one fails.
    const { getProductsAndFiltersFromElastic } = await load();

    const result = await getProductsAndFiltersFromElastic({ noFilters: false });

    expect(
      esSearch,
      "the listing sent a second search for the sub-categories; they must travel in the main request",
    ).toHaveBeenCalledTimes(1);
    expect(
      sent.listing.aggs?.child_categories?.aggs?.top_categories,
      "the main request does not carry the sub-category aggregation",
    ).toBeDefined();
    expect(
      JSON.stringify(result.categories),
      "the sub-categories answered in the main search did not reach the category facets",
    ).toContain("Jackets");
  });

  // A lookup that opens a record costs the search server about 5 ms, and an
  // "all products" page has about 500 of them: 2.7 s of a 2.8 s request
  // (staging, 2026-12-25). The lookups now only pick; one more request reads
  // the picked records. See services/elastic/facetDetails.ts.
  it("the filter menu's lookups open no product record; one more request reads the picked records", async () => {
    answers.listing = {
      ...facetReply(),
      aggregations: {
        filtered_results: {
          top_categories: { filtered_categories: { categories_by_id: { buckets: [] } } },
          top_brands: {
            filtered_brands: {
              brands_by_id: {
                buckets: [
                  {
                    key: 7,
                    doc_count: 2,
                    // The pick: entry 0 of the brand list, in record 41. Nothing is read yet.
                    brand_details: { hits: { hits: [{ _nested: { field: "custom_brands", offset: 0 }, _score: 1 }] } },
                    brand_details__record: { doc_count: 2, pick: { top: [{ sort: [1], metrics: { id: 41 } }] } },
                  },
                ],
              },
            },
          },
        },
      },
    };
    answers["facet-records"] = {
      hits: {
        hits: [
          {
            _id: "41",
            _source: { custom_brands: [{ id: 7, name: "Acme", slug: "acme", icon: { file_path: "/acme.svg" } }] },
          },
        ],
      },
    };
    const { getProductsAndFiltersFromElastic } = await load();

    const result = await getProductsAndFiltersFromElastic({ noFilters: false });

    const lookups: any[] = [];
    const collect = (aggs: any) => {
      for (const [name, part] of Object.entries<any>(aggs || {})) {
        if (part.top_hits) lookups.push({ name, ...part.top_hits });
        collect(part.aggs);
      }
    };
    collect(sent.listing.aggs);
    expect(
      lookups.map((lookup) => lookup.name),
      "the listing's request must still hold the brand lookup",
    ).toContain("brand_details");
    for (const lookup of lookups) {
      expect(
        lookup._source,
        `the lookup "${lookup.name}" opens a product record inside the listing's request (search backend)`,
      ).toBe(false);
    }
    expect(
      sent["facet-records"]?.query?.ids?.values,
      "the picked record 41 was not read from the search backend in a second request",
    ).toEqual(["41"]);
    expect(
      JSON.stringify(result.brands),
      "the brand's name, read from record 41, did not reach the brand filter",
    ).toContain("Acme");
  });

  it("AC-8 asking for snapshot paging while the setting is off changes nothing", async () => {
    answers.listing = gridReply();
    const { getProductsAndFiltersFromElastic } = await load();

    // The case asks for it on purpose, so the setting is seen to refuse rather
    // than the feature simply going unused.
    await getProductsAndFiltersFromElastic({ noFilters: true, usePit: true });

    expect(
      esOpenPit,
      "snapshot paging is switched off, but the app still opened a snapshot",
    ).not.toHaveBeenCalled();
    expect(
      sent.listing.index,
      "the request lost its index, which only a snapshot search may do",
    ).toBe(catalog_index);
    expect(
      "pit" in sent.listing,
      "the request carried a snapshot while snapshot paging was off",
    ).toBe(false);
  });
});

// ===========================================================================
// FR-4, FR-5 — the search text
// ===========================================================================

describe("analysing the search text", () => {
  it("AC-9 a one-word search text does not reach the analyzer", async () => {
    answers.listing = gridReply();
    const { getProductsAndFiltersFromElastic } = await load();

    await getProductsAndFiltersFromElastic({
      noFilters: true,
      filters: { search_text: "shirt" },
    });

    expect(
      analyze,
      "a single-word search was sent to the text analyzer, which costs a paid call",
    ).not.toHaveBeenCalled();
  });

  it("AC-10 a multi-word search reaches the analyser once; the words part uses its name and `applied` keeps the shopper's text", async () => {
    analyze.mockResolvedValue({ name: "blue shirt" });
    answers.listing = gridReply();
    const { getProductsAndFiltersFromElastic } = await load();

    const result = await getProductsAndFiltersFromElastic({
      noFilters: true,
      filters: { search_text: "a blue shirt" },
    });

    expect(
      analyze,
      "a multi-word search never reached the text analyzer",
    ).toHaveBeenCalledWith("a blue shirt");
    // A call that was made and then ignored is still a failure.
    expect(
      JSON.stringify(sent.listing.query),
      "the text analyzer answered and the words search (search backend) did not use its name",
    ).toContain('"query":"blue shirt"');
    expect(
      result.applied.search_text,
      "`applied` held the analyser's name instead of the shopper's own text (later pages would send it)",
    ).toBe("a blue shirt");
  });

  it("AC-11 the analyser's colour joins the words part only: a meaning product without that colour is still asked for", async () => {
    analyze.mockResolvedValue({ color: "#ff0000" });
    embed.mockResolvedValue(VECTOR);
    answers["meaning-knn"] = knnReply([21]);
    answers.listing = gridReply();
    const { getProductsAndFiltersFromElastic } = await load();

    await getProductsAndFiltersFromElastic({
      noFilters: true,
      filters: { search_text: "a red shirt" },
    });

    const [wordsBranch, idBranch] = sent.listing.query.bool.must[0].bool.should;
    expect(
      JSON.stringify(wordsBranch),
      "the analyser's colour did not narrow the words matches (search backend query)",
    ).toContain('"text_colors":"#ff0000"');
    expect(
      JSON.stringify(idBranch),
      "the analyser's colour was put on the products found by meaning, which would drop them",
    ).not.toContain("text_colors");
    expect(
      idBranch?.constant_score?.filter?.terms?.id,
      "the product found by meaning was not asked for (search backend query)",
    ).toEqual([21]);
    expect(
      JSON.stringify(sent.listing.query.bool.filter),
      "the analyser's colour became a hard filter on every product",
    ).not.toContain("#ff0000");
  });

  it("AC-12 a failing analyzer still returns a result, and the search is not reported as failed", async () => {
    const noisy = vi.spyOn(console, "error").mockImplementation(() => {});
    analyze.mockResolvedValue({ error: "the analyzer is over its quota" });
    answers.listing = gridReply();
    const { getProductsAndFiltersFromElastic } = await load();

    const result = await getProductsAndFiltersFromElastic({
      noFilters: true,
      filters: { search_text: "a blue shirt" },
    });

    expect(
      analyze,
      "the analyzer was never called, so this case did not reach the failure it is about",
    ).toHaveBeenCalled();
    expect(
      result.products,
      "the analyzer failed and the whole search was lost with it",
    ).toHaveLength(1);
    // The analyzer failure IS reported; a search failure is not.
    const scenarios = LogServerError.mock.calls.map((c) => (c[0] as any)?.scenario);
    expect(
      scenarios,
      "the search itself was reported as failed, although only the text analyzer failed",
    ).not.toContain("getProductAndFilters in elasticSearch");
    noisy.mockRestore();
  });
});

// ===========================================================================
// FR-6, FR-7 — turning the reply into cards
// ===========================================================================

describe("turning the reply into cards", () => {
  it("AC-13 a product with no row in the language asked for gives no card", async () => {
    // The product HAS rows — just not in the language asked for.
    answers.listing = gridReply([
      hit(
        product({
          custom_products: [
            { id: 501, product_id: 11, language_code: "tr", name: "Mavi gomlek", slug: "mavi" },
          ],
        }),
      ),
    ]);
    const { getProductsAndFiltersFromElastic } = await load();

    const result = await getProductsAndFiltersFromElastic({
      noFilters: true,
      language_code: "en",
    });

    expect(
      result.products,
      "a product with no row in the shopper's language was still turned into a card",
    ).toEqual([]);
  });

  it("AC-14 two rows for one language give exactly one card", async () => {
    answers.listing = gridReply([
      hit(
        product({
          custom_products: [
            { id: 501, product_id: 11, language_code: "en", name: "First row", slug: "first" },
            { id: 502, product_id: 11, language_code: "en", name: "Second row", slug: "second" },
          ],
        }),
      ),
    ]);
    const { getProductsAndFiltersFromElastic } = await load();

    const result = await getProductsAndFiltersFromElastic({ noFilters: true });

    // Name the card that survived: a count of one would pass even if the wrong
    // row won.
    expect(
      result.products?.map((p: any) => p.name),
      "a product document with two rows for one language did not give exactly the first card",
    ).toEqual(["First row"]);
  });

  it("AC-15 the total is the search server's own", async () => {
    answers.listing = facetReply([hit(product())], 87);
    const { getProductsAndFiltersFromElastic } = await load();

    // The facet request is the only shape that asks for a total at all.
    const result = await getProductsAndFiltersFromElastic({ noFilters: false });

    expect(
      result.total_size,
      "the total came from somewhere other than the search server's own count",
    ).toBe(87);
  });
});

// ===========================================================================
// FR-8 — recording the search term
// ===========================================================================

describe("recording the search term", () => {
  it("AC-16 a term that found products is recorded", async () => {
    answers.listing = facetReply([hit(product())], 12);
    const { getProductsAndFiltersFromElastic } = await load();

    // One word: a multi-word term would reach the analyzer, which can replace
    // the term before the recorder ever sees it.
    await getProductsAndFiltersFromElastic({
      noFilters: false,
      filters: { search_text: "shirt" },
    });

    const recorded = logSearchTerm.mock.calls[0]?.[0] as any;
    expect(
      recorded?.searchText,
      "a search that found products was not recorded against the shopper",
    ).toBe("shirt");
    expect(
      recorded?.productsCount,
      "the recorded search carried a different result count than the search returned",
    ).toBe(12);
  });

  it("AC-17 a term that found nothing is still recorded, with a count of 0", async () => {
    // The total is PRESENT and zero. A missing total would skip the recorder,
    // and this case would then fail for the wrong reason.
    answers.listing = facetReply([], 0);
    const { getProductsAndFiltersFromElastic } = await load();

    await getProductsAndFiltersFromElastic({
      noFilters: false,
      filters: { search_text: "shirt" },
    });

    const recorded = logSearchTerm.mock.calls[0]?.[0] as any;
    expect(
      recorded?.searchText,
      "a search that found nothing was not recorded as a search term",
    ).toBe("shirt");
    expect(
      recorded?.productsCount,
      "the recorded search did not carry a count of 0",
    ).toBe(0);
  });
});

// ===========================================================================
// FR-9 — what each entry point does when the search server refuses
// ===========================================================================

describe("when the search server refuses", () => {
  it("AC-18 the listing search raises, naming the failure", async () => {
    answers.listing = new Error("the search server refused the listing query");
    const { getProductsAndFiltersFromElastic } = await load();

    await expect(
      getProductsAndFiltersFromElastic({ noFilters: true }),
      "a refused listing search did not raise, or did not carry the search server's own words",
    ).rejects.toThrow("the search server refused the listing query");
  });

  it("AC-19 a refused recommendation read returns an empty list and raises nothing", async () => {
    // A ROUTED refusal on the index this userId selects — not an absent route.
    // The router's own throw is caught in the same place and gives the same
    // empty list, so only the reported message tells them apart.
    answers["rec-user"] = new Error("the search server refused the recommendation read");
    const { GetRecomendationsForUser } = await load();

    const result = await GetRecomendationsForUser({
      userId: 7,
      language: "en",
      country: "",
    });

    expect(
      result.products,
      "a refused recommendation read did not answer with an empty product list",
    ).toEqual([]);
    const reported = LogServerError.mock.calls.map((c) => c[0] as any);
    expect(
      reported.map((r) => r?.scenario),
      "the recommendation failure was not reported under its own name",
    ).toContain("getRecomendationsForUser in elasticSearch");
    expect(
      reported.map((r) => r?.error),
      "the reported failure did not carry the search server's own words, so a forgotten route would look the same",
    ).toContain("the search server refused the recommendation read");
  });

  it("AC-20 a refused related search raises, naming the failure", async () => {
    // The lookup answers; only the second search refuses. Otherwise the case
    // would pass on the lookup and never reach the related search at all.
    answers["related-lookup"] = {
      hits: { hits: [hit(product({ categories: [{ gender: 1, group_age: 2 }] }))] },
    };
    answers["related-search"] = new Error("the search server refused the related query");
    const { getRelatedProducts } = await load();

    await expect(
      getRelatedProducts({ productId: 11 }),
      "a refused related search did not raise, or did not carry the search server's own words",
    ).rejects.toThrow("the search server refused the related query");

    expect(
      sent["related-lookup"],
      "the product lookup never happened, so the refusal was not the related search's",
    ).toBeDefined();
    expect(
      sent["related-search"],
      "the related search never happened, so the case passed on the lookup instead",
    ).toBeDefined();
  });
});

// ===========================================================================
// FR-10 — related products
// ===========================================================================

describe("related products", () => {
  it("reads only the category pair of the current product, never its photo vectors", async () => {
    // Each catalogue product now carries one 768-number vector per photo.
    // Measured on staging: a full read of one product was 85-166 KB, and
    // 20-35 KB without them. This lookup needs the category pair only.
    answers["related-lookup"] = { hits: { hits: [] } };
    const { getRelatedProducts } = await load();

    await getRelatedProducts({ productId: 11 });

    expect(
      sent["related-lookup"]?._source,
      "the product lookup downloads the whole product, photo vectors included",
    ).toEqual(["categories.gender", "categories.group_age"]);
  });

  it("AC-21 an unknown product id gives an empty result and stops", async () => {
    answers["related-lookup"] = { hits: { hits: [] } };
    const { getRelatedProducts } = await load();

    const result = await getRelatedProducts({ productId: 999 });

    expect(
      result.products,
      "an unknown product id did not give an empty related list",
    ).toEqual([]);
    expect(
      sent["related-search"],
      "the app went on to ask the search server for related products for a product that does not exist",
    ).toBeUndefined();
  });

  it("AC-22 a product with no gender-and-age pair gives an empty result and stops", async () => {
    // The product HAS categories — they just carry no pair.
    answers["related-lookup"] = {
      hits: { hits: [hit(product({ categories: [{ gender: null, group_age: null }] }))] },
    };
    const { getRelatedProducts } = await load();

    const result = await getRelatedProducts({ productId: 11 });

    expect(
      result.products,
      "a product whose categories carry no gender-and-age pair did not give an empty related list",
    ).toEqual([]);
    expect(
      sent["related-search"],
      "the app asked for related products with nothing to match them on",
    ).toBeUndefined();
  });

  it("AC-23 the related search excludes the product being viewed", async () => {
    answers["related-lookup"] = {
      hits: { hits: [hit(product({ categories: [{ gender: 1, group_age: 2 }] }))] },
    };
    answers["related-search"] = { hits: { hits: [], total: { value: 0 } } };
    const { getRelatedProducts } = await load();

    await getRelatedProducts({ productId: 11 });

    const excluded = sent["related-search"].query.bool.must_not;
    expect(
      excluded,
      "the related search did not tell the search server to leave out the product being viewed",
    ).toContainEqual({ term: { id: 11 } });
  });

  it("AC-24 the related search asks for each gender-and-age pair once", async () => {
    answers["related-lookup"] = {
      hits: {
        hits: [
          hit(
            product({
              categories: [
                { gender: 1, group_age: 2 },
                { gender: 1, group_age: 2 },
                { gender: 3, group_age: 4 },
              ],
            }),
          ),
        ],
      },
    };
    answers["related-search"] = { hits: { hits: [], total: { value: 0 } } };
    const { getRelatedProducts } = await load();

    await getRelatedProducts({ productId: 11 });

    // The base conditions already push nested boutique and brand filters
    // (`helpers.ts:1333-1334`), so the first `nested` entry is not this one.
    const nested = sent["related-search"].query.bool.must.find(
      (c: any) =>
        c?.nested?.path === "categories" &&
        c?.nested?.query?.bool?.minimum_should_match === 1,
    );
    const pairs = nested?.nested?.query?.bool?.should;
    expect(
      pairs,
      "the repeated gender-and-age pair was asked for twice instead of once",
    ).toHaveLength(2);
  });
});

// ===========================================================================
// FR-11 — recommendations
// ===========================================================================

describe("recommendations", () => {
  const candidates = (rows: { product_id: string; score: number }[]) => ({
    hits: { hits: [{ _source: { recommended_products: rows } }] },
  });

  /**
   * A batch reply. The card is a spread of the localized row, so `product_id`
   * lives on that row. The row's own `id` must appear nowhere in the candidate
   * list, or the in-loop sort restores the order and the final sort — the thing
   * AC-27 is about — becomes a no-op. The ids are digit-only strings, because a
   * non-numeric id is filtered out before the sort ever sees it.
   */
  const batch = (productIds: string[]) => ({
    hits: {
      hits: productIds.map((pid) =>
        hit(
          product({
            id: Number(pid),
            custom_products: [
              {
                id: 9000 + Number(pid),
                product_id: pid,
                language_code: "en",
                name: `Product ${pid}`,
                slug: `p-${pid}`,
              },
            ],
          }),
        ),
      ),
    },
  });

  it("AC-25 a visitor with no account reads the cold-start list", async () => {
    answers["rec-cold"] = candidates([{ product_id: "1", score: 9 }]);
    answers["rec-batch"] = batch(["1"]);
    const { GetRecomendationsForUser } = await load();

    const result = await GetRecomendationsForUser({
      userId: null,
      language: "en",
      country: "",
    });

    expect(
      sent["rec-cold"],
      "a visitor with no account was not served from the cold-start list",
    ).toBeDefined();
    expect(
      sent["rec-user"],
      "a visitor with no account had their own recommendation row looked up",
    ).toBeUndefined();
    // The reader swallows every error into an empty list, so a request-only
    // check would pass even when the flow broke after the call.
    expect(
      result.products?.length,
      "the recommendation flow answered with nothing, so something failed after the request",
    ).toBeGreaterThan(0);
    expect(
      LogServerError.mock.calls.map((c) => (c[0] as any)?.scenario),
      "the recommendation flow reported a failure",
    ).not.toContain("getRecomendationsForUser in elasticSearch");
  });

  it("AC-26 an account with no recommendation row falls back to the cold-start list", async () => {
    answers["rec-user"] = { hits: { hits: [] } };
    answers["rec-cold"] = candidates([{ product_id: "1", score: 9 }]);
    answers["rec-batch"] = batch(["1"]);
    const { GetRecomendationsForUser } = await load();

    const result = await GetRecomendationsForUser({
      userId: 7,
      language: "en",
      country: "",
    });

    // Order comes from the spy's own call list; the router is a map and has none.
    const order = esSearch.mock.calls.map((c) => markerOf(c[0]));
    expect(
      order.indexOf("rec-user"),
      "the account's own recommendation row was never asked for",
    ).toBeGreaterThanOrEqual(0);
    expect(
      order.indexOf("rec-user") < order.indexOf("rec-cold"),
      "the cold-start list was read before the account's own row, not as a fallback",
    ).toBe(true);
    expect(
      result.products?.length,
      "the fallback answered with nothing, so something failed after the request",
    ).toBeGreaterThan(0);
    expect(
      LogServerError.mock.calls.map((c) => (c[0] as any)?.scenario),
      "the recommendation flow reported a failure",
    ).not.toContain("getRecomendationsForUser in elasticSearch");
  });

  it("AC-27 candidates come back in score order, highest first", async () => {
    answers["rec-cold"] = candidates([
      { product_id: "1", score: 1 },
      { product_id: "2", score: 9 },
      { product_id: "3", score: 5 },
    ]);
    // The search server answers in its own order, which is NOT the score order.
    answers["rec-batch"] = batch(["1", "2", "3"]);
    const { GetRecomendationsForUser } = await load();

    const result = await GetRecomendationsForUser({
      userId: null,
      language: "en",
      country: "",
      limit: 3,
    });

    expect(
      result.products?.map((p: any) => p.product_id),
      "the recommended products did not come back with the highest score first",
    ).toEqual(["2", "3", "1"]);
  });

  it("AC-28 the cursor moves past every candidate looked at, not only those kept", async () => {
    // "9x" is not a number, so it is dropped before the details are fetched —
    // which makes "looked at" and "kept" different numbers.
    answers["rec-cold"] = candidates([
      { product_id: "1", score: 9 },
      { product_id: "9x", score: 8 },
    ]);
    answers["rec-batch"] = batch(["1"]);
    const { GetRecomendationsForUser } = await load();

    const result = await GetRecomendationsForUser({
      userId: null,
      language: "en",
      country: "",
      limit: 2,
    });

    expect(
      result.products,
      "the candidate with a real id was not kept",
    ).toHaveLength(1);
    expect(
      result.offset,
      "the cursor stopped at what was kept instead of moving past everything that was looked at",
    ).toEqual([2]);
  });
});

// ---------------------------------------------------------------------------
// The QA lock, at the level that matters most: the query that actually leaves
// the app.
//
// `helpers.test.ts` proves the clause is built. These two prove it survives all
// the way into the request the listing and the recommendation batch send —
// which is a different claim, because both flows assemble their own query
// around what the builder returned.
// ---------------------------------------------------------------------------

describe("the QA lock in the queries that leave the app", () => {
  /** Every QA clause inside a query's `must_not`, wherever it sits. */
  const qaClausesIn = (query: any): any[] => {
    const found: any[] = [];
    const walk = (node: any): void => {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      if (node?.nested?.path === "custom_boutiques" && node?.nested?.query?.prefix) {
        found.push(node);
      }
      Object.values(node).forEach(walk);
    };
    walk(query?.query?.bool?.must_not);
    return found;
  };

  it("listing hides the QA shop", async () => {
    answers.listing = gridReply();
    const { getProductsAndFiltersFromElastic } = await load();

    await getProductsAndFiltersFromElastic({ noFilters: true });

    const clauses = qaClausesIn(sent.listing);
    expect(
      clauses.length,
      "the listing query the app sent carried no clause excluding QA shops, so a shop created by the e2e suite would fill a real listing page",
    ).toBeGreaterThan(0);
    expect(
      clauses[0].nested.query.prefix["custom_boutiques.slug.keyword"].value,
      "the listing query excludes shops by a prefix that is not the QA mark",
    ).toBe("trydos-qa-");
  });

  it("recommended excludes the QA shop", async () => {
    answers["rec-cold"] = {
      hits: {
        hits: [
          {
            _source: {
              recommended_products: [
                { product_id: "1", score: 9 },
                { product_id: "2", score: 8 },
              ],
            },
          },
        ],
      },
    };
    answers["rec-batch"] = {
      hits: {
        hits: ["1", "2"].map((pid) =>
          hit(
            product({
              id: Number(pid),
              custom_products: [
                {
                  id: 9000 + Number(pid),
                  product_id: pid,
                  language_code: "en",
                  name: `Product ${pid}`,
                  slug: `p-${pid}`,
                },
              ],
            }),
          ),
        ),
      },
    };
    const { GetRecomendationsForUser } = await load();

    const result = await GetRecomendationsForUser({
      userId: null,
      language: "en",
      country: "",
    });

    // Two real products come back, so an empty answer cannot make this pass by
    // accident.
    expect(
      result.products?.length,
      "the recommendation flow answered with nothing, so the query check below would be reading a flow that broke",
    ).toBeGreaterThan(0);

    const clauses = qaClausesIn(sent["rec-batch"]);
    expect(
      clauses.length,
      "the recommendation batch query carried no clause excluding QA shops, so a test product could be recommended to a real customer on the home page",
    ).toBeGreaterThan(0);
  });
});

// ===========================================================================
// The rest of the listing flow: sizes from the analyser, the old price-band
// name, the category and related-category lists, and the related-products
// cursor.
// ===========================================================================

describe("the listing flow's remaining inputs and filter lists", () => {
  it("the analyser's sizes, as a list or a single size, join the words part and stay out of `applied`", async () => {
    answers.listing = gridReply();
    const { getProductsAndFiltersFromElastic } = await load();

    analyze.mockResolvedValue({ size: ["M", "L"] });
    const list = await getProductsAndFiltersFromElastic({
      noFilters: true,
      filters: { search_text: "a medium shirt", sizes: ["M"] },
    });
    expect(
      JSON.stringify(sent.listing.query),
      "the analyser's list of sizes did not reach the words part (search backend query)",
    ).toContain('"available_size":"L"');
    expect(list.applied.sizes, "the analyser's sizes were added to the shopper's own sizes").toEqual(["M"]);

    answers.listing = gridReply();
    analyze.mockResolvedValue({ size: "S" });
    const single = await getProductsAndFiltersFromElastic({
      noFilters: true,
      filters: { search_text: "a small shirt" },
    });
    expect(
      JSON.stringify(sent.listing.query),
      "the analyser's single size did not reach the words part (search backend query)",
    ).toContain('"available_size":"S"');
    expect(single.applied.sizes, "the analyser's single size became a shopper's size").toBeUndefined();
  });

  it("reads the old `prices` filter as the price band", async () => {
    answers.listing = gridReply();
    const { getProductsAndFiltersFromElastic } = await load();

    const result = await getProductsAndFiltersFromElastic({
      noFilters: true,
      filters: { prices: [10, 50] } as any,
    });

    expect((result.applied as any).priceRange, "the old prices filter was not used as the price band").toEqual([
      10, 50,
    ]);
  });

  it("builds the category tree and the related categories, leaving out what is already shown or chosen", async () => {
    const categoryHit = (source: any) => ({ category_details: { hits: { hits: [{ _source: source }] } } });
    const origHit = (source: any) => ({ orig_category_details: { hits: { hits: [{ _source: source }] } } });
    answers.listing = {
      hits: { hits: [hit(product())], total: { value: 1 } },
      aggregations: {
        filtered_results: {
          top_categories: {
            filtered_categories: {
              categories_by_id: {
                buckets: [{ key: 10, ...categoryHit({ id: 110, category_id: 10, name: "Women", slug: "women" }) }],
              },
            },
          },
          top_orig_categories: {
            orig_categories_by_id: { buckets: [origHit({ id: 10, gender: 2, group_age: 6 })] },
          },
          top_colors: { colors_by_color: { buckets: [{ key: "#fff" }] } },
          top_sizes: { available_size_as_json_by_size: { buckets: [{ key: "M" }] } },
        },
        global_related_scope: {
          related_filtered_results: {
            related_categories: {
              categories_with_gender_age: {
                buckets: [
                  categoryHit({ id: 10, gender: 2, group_age: 6 }),
                  categoryHit({ id: 30, gender: 2, group_age: 6 }),
                  categoryHit({ id: 31, gender: 2, group_age: 6, parent_id: 30 }),
                  categoryHit({ id: 40, gender: 2, group_age: 6 }),
                ],
              },
            },
            related_custom_categories: {
              filtered_categories: {
                categories_by_id: {
                  buckets: [
                    { key: 10, ...categoryHit({ slug: "women-again" }) },
                    { key: 30, ...categoryHit({ slug: "shoes" }) },
                    { key: 31, ...categoryHit({ slug: "heels" }) },
                    { key: 40, ...categoryHit({ slug: "picked" }) },
                  ],
                },
              },
            },
          },
        },
      },
    };
    // The sub-category facets ride in the main search, as `child_categories`.
    (answers.listing as any).aggregations.child_categories = {
          top_categories: {
            filtered_categories: {
              categories_by_id: {
                buckets: [{ key: 20, ...categoryHit({ id: 120, category_id: 20, name: "Dresses", slug: "dresses" }) }],
              },
            },
          },
          top_orig_categories: {
            orig_categories_by_id: { buckets: [origHit({ id: 20, parent_id: 10, gender: 2, group_age: 6 })] },
          },
    };
    const { getProductsAndFiltersFromElastic } = await load();

    const result: any = await getProductsAndFiltersFromElastic({
      noFilters: false,
      filters: { categories: ["picked"] },
    });

    expect(result.categories.map((c: any) => c.slug), "the top-level categories are wrong").toEqual(["women"]);
    expect(
      result.categories[0].childes.map((c: any) => c.slug),
      "the child category from the children query was not nested under its parent",
    ).toEqual(["dresses"]);
    expect(
      result.related_categories.map((c: any) => c.slug),
      "the related list repeats a shown category or the chosen one",
    ).toEqual(["shoes", "heels"]);
    expect(result.related_categories[0], "the related category's labels are wrong").toMatchObject({
      gender: "Female",
      group_age: "Adult (26-40 years)",
      realted: ["women"],
    });
    expect(
      result.related_categories[0].childes.map((c: any) => c.slug),
      "the related category lost its own child",
    ).toEqual(["heels"]);
    expect(result.colors, "the colour filter is wrong").toEqual(["#fff"]);
    expect(result.attributes, "the size filter is wrong").toEqual([{ id: 1, name: "Size", options: ["M"] }]);
  });

  it("sends the related-products cursor and reads a plain-number total", async () => {
    answers["related-lookup"] = {
      hits: { hits: [hit(product({ categories: [{ gender: 1, group_age: 2 }] }))] },
    };
    answers["related-search"] = { hits: { hits: [hit(product(), [7])], total: 5 } };
    const { getRelatedProducts } = await load();

    const result = await getRelatedProducts({ productId: 11, search_after: [3] } as any);

    expect(sent["related-search"].search_after, "the related-products cursor was not sent").toEqual([3]);
    expect(result.total_size, "a plain-number total was not read").toBe(5);
  });
});

// ===========================================================================
// Search by meaning on the listing (_specs/listing-search-by-meaning). The
// model and Redis are stand-ins; the search backend answers per marker.
// ===========================================================================

describe("search by meaning on the listing", () => {
  it("AC-1 a search text sends one meaning kNN of 1,000 products before the listing query", async () => {
    embed.mockResolvedValue(VECTOR);
    answers["meaning-knn"] = knnReply([21, 22]);
    answers.listing = gridReply();
    const { getProductsAndFiltersFromElastic } = await load();

    await getProductsAndFiltersFromElastic({ noFilters: true, filters: { search_text: "shirt" } });

    expect(
      order.filter((m) => m === "meaning-knn" || m === "listing"),
      "the search backend did not get exactly one meaning kNN, before the listing query",
    ).toEqual(["meaning-knn", "listing"]);
    expect(sent["meaning-knn"].knn.k, "the meaning kNN did not ask for 1,000 products").toBe(1000);
  });

  it("a big shop: the listing query holds exactly the close products", async () => {
    embed.mockResolvedValue(VECTOR);
    answers["meaning-knn"] = fullKnnReply();
    answers["sample-ids"] = sampleIdsReply(1000);
    answers["sample-knn"] = sampleKnnReply(1000);
    answers.listing = gridReply();
    const { getProductsAndFiltersFromElastic } = await load();

    await getProductsAndFiltersFromElastic({ noFilters: true, filters: { search_text: "dress" } });

    expect(
      JSON.stringify(sent.listing.query),
      "the listing query does not hold exactly the 30 close products of the meaning list",
    ).toContain(termsTextOf(CLOSE_IDS));
    expect(
      sent["meaning-knn"].knn.num_candidates,
      "the meaning kNN (search backend) did not look at 10,000 candidates",
    ).toBe(10000);
    expect(
      sent["sample-knn"].knn.filter.terms.id,
      "the sample kNN (search backend) did not run over the ids of the sample request",
    ).toEqual(Array.from({ length: 1000 }, (_, i) => 5000 + i));
  });

  it("the listing gives each sample request its own short limits, and the kNN the client's own", async () => {
    embed.mockResolvedValue(VECTOR);
    answers["meaning-knn"] = fullKnnReply();
    answers["sample-ids"] = sampleIdsReply(1000);
    answers["sample-knn"] = sampleKnnReply(1000);
    answers.listing = gridReply();
    const { getProductsAndFiltersFromElastic } = await load();

    await getProductsAndFiltersFromElastic({ noFilters: true, filters: { search_text: "dress" } });

    /** The limits the search client got with the request of this marker. */
    const limitsOf = (marker: string) =>
      (esSearch.mock.calls as any[][]).find((call) => markerOf(call[0]) === marker)?.[1];
    expect(
      limitsOf("sample-ids"),
      "the sample request (search backend) can hold the listing for longer than one try of 0.5 s",
    ).toEqual({ requestTimeout: 500, maxRetries: 0 });
    expect(
      limitsOf("sample-knn"),
      "the sample kNN (search backend) can hold the listing for longer than one try of 1 s",
    ).toEqual({ requestTimeout: 1000, maxRetries: 0 });
    expect(
      limitsOf("meaning-knn"),
      "the listing's meaning kNN did not keep the search client's own limits",
    ).toBeUndefined();
  });

  it("a list under 20 products is kept when the sample request fails, with no log line", async () => {
    embed.mockResolvedValue(VECTOR);
    answers["meaning-knn"] = knnReply([21]);
    answers["sample-ids"] = new Error("down");
    answers.listing = gridReply();
    const { getProductsAndFiltersFromElastic } = await load();

    await getProductsAndFiltersFromElastic({ noFilters: true, filters: { search_text: "shirt" } });

    expect(
      JSON.stringify(sent.listing.query),
      "a short meaning list was lost because the sample request (search backend) failed",
    ).toContain(termsTextOf([21]));
    expect(sampleLogTexts(), "a sample failure that changed nothing was logged").toEqual([]);
  });

  it("the listing's sample request hides the QA shop", async () => {
    embed.mockResolvedValue(VECTOR);
    answers["meaning-knn"] = knnReply([21]);
    answers.listing = gridReply();
    const { getProductsAndFiltersFromElastic } = await load();

    await getProductsAndFiltersFromElastic({ noFilters: true, filters: { search_text: "shirt" } });

    expect(JSON.stringify(sent["sample-ids"]), "the listing's sample request showed QA shops").toContain(
      JSON.stringify(qaShopMustNot()),
    );
  });

  describe("a full meaning list with a sample that fails", () => {
    const words = "zqx velvet";
    const refused = () => Object.assign(new Error("refused"), { name: "ResponseError", meta: { statusCode: 503 } });
    const timedOut = () => Object.assign(new Error("slow"), { name: "TimeoutError" });
    /** One search with a full meaning list; the caller sets the sample answers first. */
    const run = async () => {
      embed.mockResolvedValue(VECTOR);
      answers["meaning-knn"] = fullKnnReply();
      answers.listing = facetReply();
      const { getProductsAndFiltersFromElastic } = await load();
      const told: string[] = [];
      await getProductsAndFiltersFromElastic({
        filters: { search_text: words },
        onMeaning: (value) => told.push(value),
      });
      return { query: JSON.stringify(sent.listing.query), told };
    };
    /** The checks every failure shares, then its own log text. */
    const expectWordsOnly = (result: { query: string; told: string[] }, failure: string, logText: string) => {
      expect(result.query, `${failure}: the listing query still asked for a meaning list`).not.toContain(
        '"terms":{"id"',
      );
      expect(result.told, `${failure}: the outcome was not 'failed-search'`).toEqual(["failed-search"]);
      expect(sampleLogTexts(), `${failure}: the log does not hold its own fixed text, once`).toEqual([logText]);
      expect(
        JSON.stringify(LogServerError.mock.calls),
        `${failure}: a log line sent the shopper's words to the error reporter`,
      ).not.toContain("zqx");
    };

    it("a failed sample request gives today's words query and its own log text", async () => {
      answers["sample-ids"] = refused();
      expectWordsOnly(
        await run(),
        "a refused sample request (search backend, 503)",
        "elasticSearch: the meaning sample request failed, words search only",
      );
      expect(
        LogServerError.mock.calls.find((call) => String(call[0]?.scenario).includes("sample"))?.[0]?.error?.status,
        "the log does not carry the status of the refused sample request (search backend)",
      ).toBe(503);
    });

    it("a failed sample kNN gives today's words query and its own log text", async () => {
      answers["sample-ids"] = sampleIdsReply(1000);
      answers["sample-knn"] = refused();
      expectWordsOnly(
        await run(),
        "a refused sample kNN (search backend, 503)",
        "elasticSearch: the meaning sample kNN failed, words search only",
      );
    });

    it("a sample time-out gives today's words query, and two within a minute give one log line", async () => {
      answers["sample-ids"] = sampleIdsReply(1000);
      answers["sample-knn"] = timedOut();
      expectWordsOnly(
        await run(),
        "a sample kNN time-out (search backend)",
        "elasticSearch: the meaning sample kNN failed, words search only",
      );

      const second = await run();
      expect(second.told, "the second time-out did not give 'failed-search'").toEqual(["failed-search"]);
      expect(sampleLogTexts(), "two sample time-outs within a minute gave two log lines").toEqual([
        "elasticSearch: the meaning sample kNN failed, words search only",
      ]);
    });

    it("a sample under 20 products turns the meaning list off", async () => {
      answers["sample-ids"] = sampleIdsReply(19);
      answers["sample-knn"] = sampleKnnReply(19);
      expectWordsOnly(
        await run(),
        "a sample of 19 products",
        "elasticSearch: the meaning sample gave no floor, words search only",
      );
    });
  });

  it("AC-2 a listing with no search text, or one character, sends no kNN, calls no model and reads no headers", async () => {
    embed.mockResolvedValue(VECTOR);
    answers.listing = gridReply();
    const { getProductsAndFiltersFromElastic } = await load();

    await getProductsAndFiltersFromElastic({ noFilters: true });
    await getProductsAndFiltersFromElastic({ noFilters: true, filters: { search_text: "x" } });

    expect(order, "a listing with no usable search text sent a meaning kNN to the search backend").toEqual([
      "listing",
      "listing",
    ]);
    expect(embed, "a listing with no usable search text called the model").not.toHaveBeenCalled();
    expect(requestHeaders, "a listing with no usable search text read the request headers").not.toHaveBeenCalled();
  });

  it("AC-3 the listing reads the overlay's cached vector for the shopper's raw text, and calls the model only when it is missing", async () => {
    const crypto = await import("crypto");
    const overlayKey = "search:text-vector:v2:" + crypto.createHash("sha1").update("a blue shirt").digest("hex");
    analyze.mockResolvedValue({ name: "blue shirt" });
    answers["meaning-knn"] = knnReply([21]);
    answers.listing = gridReply();
    const { getProductsAndFiltersFromElastic } = await load();

    redisGet.mockImplementation(async (key: string) => (key === overlayKey ? VECTOR : null));
    await getProductsAndFiltersFromElastic({ noFilters: true, filters: { search_text: "  a  blue shirt " } });
    expect(embed, "the model was called although Redis held the vector of the cleaned raw text").not.toHaveBeenCalled();
    expect(sent["meaning-knn"]?.knn?.query_vector, "the cached vector was not used for the meaning kNN").toEqual(VECTOR);

    redisGet.mockImplementation(async () => null);
    embed.mockResolvedValue(VECTOR);
    await getProductsAndFiltersFromElastic({ noFilters: true, filters: { search_text: "a blue shirt" } });
    expect(embed, "the model was not asked for the shopper's raw text on a cache miss").toHaveBeenCalledWith(
      "a blue shirt",
    );
    expect(redisSet, "the new vector was not saved for 24 hours under the overlay's key (Redis)").toHaveBeenCalledWith(
      overlayKey,
      VECTOR,
      86400,
    );
  });

  it("AC-9 a price sort with a meaning list sends today's sort clause and the plain OR condition, not the scoring form", async () => {
    embed.mockResolvedValue(VECTOR);
    answers["meaning-knn"] = knnReply([21]);
    answers.listing = gridReply();
    const { getProductsAndFiltersFromElastic } = await load();

    await getProductsAndFiltersFromElastic({ noFilters: true, sort: "price_asc", filters: { search_text: "shirt" } });

    expect(sent.listing.sort[0]?.offered_price?.order, "the price sort changed with search by meaning").toBe("asc");
    const or = sent.listing.query.bool.must.find((c: any) => c?.bool?.should?.some((x: any) => x?.terms?.id));
    expect(or?.bool?.should?.[1], "the price-sorted listing did not ask for words OR the meaning list").toEqual({
      terms: { id: [21] },
    });
    expect(JSON.stringify(sent.listing.query), "the price sort got the scoring form it never reads").not.toContain(
      "constant_score",
    );
  });

  it("AC-10 the facets and the related scope use the same OR condition as the grid", async () => {
    embed.mockResolvedValue(VECTOR);
    answers["meaning-knn"] = knnReply([21]);
    answers.listing = facetReply();
    const { getProductsAndFiltersFromElastic } = await load();

    await getProductsAndFiltersFromElastic({ noFilters: false, filters: { search_text: "shirt" } });

    const or = { bool: { should: [expect.anything(), { terms: { id: [21] } }], minimum_should_match: 1 } };
    expect(
      sent.listing.aggs.child_categories.filter.bool.must,
      "the sub-category facets did not count words OR the meaning list",
    ).toContainEqual(or);
    expect(
      JSON.stringify(sent.listing.aggs.global_related_scope),
      "the related categories did not count the meaning list",
    ).toContain('"terms":{"id":[21]}');
    expect(
      JSON.stringify(sent.listing.aggs.filtered_results),
      "the main facets did not count the meaning list",
    ).toContain('"terms":{"id":[21]}');
  });

  it("AC-12 with no colour chip the listing runs the photo pick on this page's products and shows the matched photo first", async () => {
    embed.mockResolvedValue(VECTOR);
    answers["meaning-knn"] = knnReply([11]);
    answers.listing = gridReply([hit(twoColourProduct(11))]);
    answers["photo-pick"] = photoReply(11, "red-2.jpg");
    const { getProductsAndFiltersFromElastic } = await load();

    const result: any = await getProductsAndFiltersFromElastic({ noFilters: true, filters: { search_text: "red dress" } });

    expect(sent["photo-pick"]?.knn?.filter, "the photo pick was not limited to this page's products").toEqual({
      terms: { id: [11] },
    });
    const card = result.products[0];
    expect(card.sync_color_images[0]?.color_name, "the colour of the matched photo is not first on the card").toBe("Red");
    expect(card.sync_color_images[0]?.images?.[0]?.file_path, "the matched photo is not first in its colour").toBe(
      "/product/red-2.jpg",
    );
    expect(card.colors[0]?.name, "the matched colour is not first in the colour list").toBe("Red");
  });

  it("AC-13 with a colour chip picked, the listing sends no photo pick and keeps the chip colour first", async () => {
    embed.mockResolvedValue(VECTOR);
    answers["meaning-knn"] = knnReply([11]);
    answers.listing = gridReply([hit(twoColourProduct(11))]);
    const { getProductsAndFiltersFromElastic } = await load();

    const result: any = await getProductsAndFiltersFromElastic({
      noFilters: true,
      filters: { search_text: "dress", colors: ["#ff0000"] },
    });

    expect(order, "a photo pick was sent although the shopper picked a colour chip").not.toContain("photo-pick");
    expect(result.products[0].colors[0]?.name, "the chip colour is not first on the card").toBe("Red");
  });

  it("AC-16 a model error, a cache error, a kNN error, a limit hit or an empty list gives today's words query and result, and no log holds the words", async () => {
    const words = "zqx velvet";
    const { getProductsAndFiltersFromElastic } = await load();
    const forget = (await import("services/elastic/semanticTextSearch")).forgetTextVectorCalls;
    const run = async () => {
      forget();
      answers.listing = gridReply();
      const result = await getProductsAndFiltersFromElastic({ noFilters: true, filters: { search_text: words } });
      return { query: sent.listing.query, products: result.products };
    };

    // The model refuses (the default stand-in): today's words search.
    const today = await run();
    expect(JSON.stringify(today.query), "the model failed and the query still asked for a meaning list").not.toContain(
      '"terms":{"id"',
    );

    // Redis missing: the limiter answers ttl 0 and the model is skipped.
    embed.mockResolvedValue(VECTOR);
    answers["meaning-knn"] = knnReply([21]);
    rateLimit.mockImplementation(async () => ({ allowed: true, remaining: 20, ttl: 0 }));
    expect(await run(), "with Redis missing the listing did not fall back to today's words search").toEqual(today);

    // Over the per-caller limit.
    rateLimit.mockImplementation(async () => ({ allowed: false, remaining: 0, ttl: 30 }));
    expect(await run(), "over the per-caller limit the listing did not fall back to today's words search").toEqual(today);

    // The kNN fails (search backend).
    rateLimit.mockImplementation(async () => ({ allowed: true, remaining: 19, ttl: 60 }));
    answers["meaning-knn"] = new Error("illegal_argument_exception");
    expect(await run(), "a failed meaning kNN did not fall back to today's words search").toEqual(today);

    // The noise floor keeps nothing (an empty list).
    answers["meaning-knn"] = { hits: { hits: [] } };
    expect(await run(), "an empty meaning list did not fall back to today's words search").toEqual(today);

    expect(
      JSON.stringify(LogServerError.mock.calls),
      "a log line sent the shopper's words to the error reporter",
    ).not.toContain("zqx");
  });

  describe("the outcome handed to `onMeaning` (the x-search-meaning header)", () => {
    /** One search with chips, and the values it reported. */
    const outcomeOf = async (search_text: string | undefined, over: Record<string, any> = {}) => {
      const { getProductsAndFiltersFromElastic } = await load();
      const told: string[] = [];
      await getProductsAndFiltersFromElastic({
        filters: search_text === undefined ? {} : { search_text },
        onMeaning: (value) => told.push(value),
        ...over,
      });
      return told;
    };
    /** A listing answer that says how many products of the meaning list it holds. */
    const listingWithMatches = (doc_count: number) => {
      const reply: any = facetReply();
      reply.aggregations.meaning_matches = { doc_count };
      return reply;
    };

    it("reports what the meaning step did", async () => {
      embed.mockResolvedValue(VECTOR);
      answers["meaning-knn"] = knnReply([21]);
      answers.listing = listingWithMatches(1);
      expect(await outcomeOf("shirt"), "products by meaning are in the answer, but it did not say 'used'").toEqual(["used"]);
      expect(sent.listing.aggs.meaning_matches, "the proof of 'used' does not count the meaning list").toEqual({
        filter: { terms: { id: [21] } },
      });

      answers.listing = listingWithMatches(0);
      expect(await outcomeOf("shirt"), "the filters removed every product found by meaning, but it said 'used'").toEqual([
        "used-none-close",
      ]);

      answers["meaning-knn"] = { hits: { hits: [] } };
      expect(await outcomeOf("shirt"), "an empty meaning list was not 'used-none-close'").toEqual(["used-none-close"]);

      // A thing the shop does not sell: a full list of far products, and a working sample.
      answers["meaning-knn"] = { hits: { hits: farHits() } };
      answers["sample-ids"] = sampleIdsReply(1000);
      answers["sample-knn"] = sampleKnnReply(1000);
      expect(
        await outcomeOf("shirt"),
        "a full list of far products was not cut to nothing ('used-none-close')",
      ).toEqual(["used-none-close"]);
      expect(JSON.stringify(sent.listing.query), "a far product reached the listing query").not.toContain(
        '"terms":{"id"',
      );
      answers["sample-ids"] = { hits: { hits: [] } };

      answers["meaning-knn"] = new Error("illegal_argument_exception");
      expect(await outcomeOf("shirt"), "a failed meaning search (search backend) was not 'failed-search'").toEqual([
        "failed-search",
      ]);

      embed.mockRejectedValue(Object.assign(new Error("busy"), { kind: "quota" }));
      expect(await outcomeOf("a hat"), "a busy AI model (429) was not 'skipped-quota'").toEqual(["skipped-quota"]);
      expect(await outcomeOf("a hat"), "a repeat after a 429 was not 'skipped-recent-quota'").toEqual([
        "skipped-recent-quota",
      ]);

      rateLimit.mockImplementation(async () => ({ allowed: true, remaining: 20, ttl: 0 }));
      expect(await outcomeOf("a coat"), "a limiter that is down was not 'skipped-limiter-down'").toEqual([
        "skipped-limiter-down",
      ]);
    });

    it("no text, or 1 character, gives skipped-no-text", async () => {
      answers.listing = facetReply();
      expect(await outcomeOf(undefined), "a request with no text gave another value").toEqual(["skipped-no-text"]);
      expect(await outcomeOf("x"), "a 1-character text gave another value").toEqual(["skipped-no-text"]);
    });

    it("a request with no onMeaning gets no extra count", async () => {
      embed.mockResolvedValue(VECTOR);
      answers["meaning-knn"] = knnReply([21]);
      answers.listing = facetReply();
      await outcomeOf("shirt", { onMeaning: undefined });
      expect(sent.listing.aggs.meaning_matches, "a web listing request pays for a count nobody reads").toBeUndefined();
    });

    it("a failed search reports nothing, so the route keeps its own start value", async () => {
      embed.mockResolvedValue(VECTOR);
      answers["meaning-knn"] = knnReply([21]);
      answers.listing = new Error("down");
      const { getProductsAndFiltersFromElastic } = await load();
      const onMeaning = vi.fn();
      await getProductsAndFiltersFromElastic({ filters: { search_text: "shirt" }, onMeaning }).catch(() => undefined);
      expect(onMeaning, "a search that failed said what meaning did").not.toHaveBeenCalled();
    });
  });

  it("isAnalyzed names no model and holds no raw error", async () => {
    answers.listing = gridReply();
    const { getProductsAndFiltersFromElastic } = await load();
    const analysedAs = async (reply: any, params: any = {}) => {
      analyze.mockResolvedValueOnce(reply);
      const result = await getProductsAndFiltersFromElastic({ filters: { search_text: "a red shirt" }, noFilters: true, ...params });
      return result.isAnalyzed;
    };

    expect(await analysedAs({ name: "shirt", color: ["#ff0000"], model: "some-model", analyzeTime: 3 }), "the later-page answer names the AI model").toEqual({
      name: "shirt",
      color: ["#ff0000"],
    });
    expect(await analysedAs({ error: "Some AI: 500 raw" }), "the later-page answer holds the raw AI error").toBe(
      "The text could not be analysed.",
    );
    answers.listing = facetReply();
    expect(await analysedAs({ name: "shirt", model: "some-model" }, { noFilters: false }), "the answer with chips names the AI model").toEqual({
      name: "shirt",
    });
  });

  it("AC-16 a failed photo pick keeps the same products", async () => {
    embed.mockResolvedValue(VECTOR);
    answers["meaning-knn"] = knnReply([11]);
    answers.listing = gridReply([hit(twoColourProduct(11))]);
    answers["photo-pick"] = new Error("photo kNN refused");
    const { getProductsAndFiltersFromElastic } = await load();

    const result: any = await getProductsAndFiltersFromElastic({ noFilters: true, filters: { search_text: "dress" } });

    expect(result.products.map((p: any) => p.product_id), "a failed photo pick lost a product").toEqual([11]);
    expect(result.products[0].sync_color_images[0]?.color_name, "a failed photo pick changed the first photo").toBe(
      "Black",
    );
  });

  it("AC-18 `applied` holds the shopper's own colours and sizes, never the analyser's", async () => {
    analyze.mockResolvedValue({ color: "#ff0000", size: "L" });
    answers.listing = gridReply();
    const { getProductsAndFiltersFromElastic } = await load();

    const result: any = await getProductsAndFiltersFromElastic({
      noFilters: true,
      filters: { search_text: "a red shirt", colors: ["#0000ff"] },
    });

    expect(result.applied.colors, "the analyser's colour was handed back as a shopper's chip").toEqual(["#0000ff"]);
    expect(result.applied.sizes, "the analyser's size was handed back as a shopper's chip").toBeUndefined();
  });
});

// ===========================================================================
// Snapshot paging (ADR-009) and the whole-catalog price facet (ADR-010).
//
// Both are switched by settings the module reads ONCE, when it loads. The top of
// this file pins them off, and every case above runs against that load. This
// block is the one place that loads the module again with both switched on:
// it is last in the file, it takes its own copy through `vi.resetModules()`, and
// it puts the settings and the module registry back when it is done, so the
// earlier cases never see the switched-on copy.
// ===========================================================================

describe("with snapshot paging and the price facet switched on", () => {
  type Unit = typeof import("services/elastic/elasticSearch");
  let unit: Unit;

  beforeAll(async () => {
    vi.stubEnv("ELASTIC_LISTING_PIT", "true");
    vi.stubEnv("LISTING_PRICE_AGG_ENABLED", "true");
    vi.resetModules();
    unit = await import("services/elastic/elasticSearch");
  });

  afterAll(() => {
    vi.stubEnv("ELASTIC_LISTING_PIT", "false");
    vi.stubEnv("LISTING_PRICE_AGG_ENABLED", "false");
    vi.resetModules();
  });

  /** A snapshot search carries no index, so the router files it here. */
  const PIT_SEARCH = "unrouted-index:undefined";

  /** The search backend's "snapshot expired" answer (404, as on staging). */
  const snapshotMissing = () =>
    Object.assign(new Error("search_phase_execution_exception"), {
      meta: { statusCode: 404, body: { error: { root_cause: [{ type: "search_context_missing_exception" }] } } },
    });
  /** Answers in turn: the first call gets the first, and so on. */
  const inTurn = (...replies: unknown[]) => {
    let i = 0;
    return () => replies[Math.min(i++, replies.length - 1)];
  };

  it("page 1 opens the snapshot before the analyser answers, then runs the kNN in it, then the listing in it", async () => {
    let releaseAnalyser: () => void = () => {};
    analyze.mockImplementation(() => new Promise((resolve) => (releaseAnalyser = () => resolve({}))));
    esOpenPit.mockResolvedValueOnce({ id: "pit-1" });
    embed.mockResolvedValue(VECTOR);
    answers["meaning-knn"] = knnReply([21]);
    answers["sample-ids"] = sampleIdsReply(1000);
    answers["sample-knn"] = sampleKnnReply(1000);
    answers[PIT_SEARCH] = gridReply([], 0);

    const pending = unit.getProductsAndFiltersFromElastic({
      noFilters: true,
      usePit: true,
      filters: { search_text: "a blue shirt" },
    });
    await vi.waitFor(() =>
      expect(sent["meaning-knn"]?.pit?.id, "the meaning kNN waited for the analyser, or ran outside the new snapshot").toBe(
        "pit-1",
      ),
    );
    expect(order, "the listing query ran before the analyser answered").not.toContain(PIT_SEARCH);
    releaseAnalyser();
    await pending;

    expect(sent[PIT_SEARCH]?.pit?.id, "the listing did not run in the snapshot the kNN used").toBe("pit-1");
    expect("index" in sent["meaning-knn"], "the snapshot kNN still named an index").toBe(false);
    expect(sent["sample-ids"]?.pit?.id, "the sample request ran outside the snapshot of the kNN").toBe("pit-1");
    expect("index" in sent["sample-ids"], "the snapshot sample request still named an index").toBe(false);
    expect(sent["sample-knn"]?.pit?.id, "the sample kNN ran outside the snapshot of the kNN").toBe("pit-1");
    expect("index" in sent["sample-knn"], "the snapshot sample kNN still named an index").toBe(false);
  });

  it("a facets-only request runs the kNN on the index, with no snapshot", async () => {
    embed.mockResolvedValue(VECTOR);
    answers["meaning-knn"] = knnReply([21]);
    answers["sample-ids"] = sampleIdsReply(1000);
    answers["sample-knn"] = sampleKnnReply(1000);
    answers.listing = facetReply([], 0);

    await unit.getProductsAndFiltersFromElastic({ noProducts: true, filters: { search_text: "shirt" } });

    expect(sent["meaning-knn"]?.index, "the facets-only kNN did not search the index").toBe(catalog_index);
    expect(sent["meaning-knn"]?.pit, "the facets-only kNN used a snapshot").toBeUndefined();
    expect(sent["sample-ids"]?.index, "the facets-only sample request did not search the index").toBe(catalog_index);
    expect(sent["sample-ids"]?.pit, "the facets-only sample request used a snapshot").toBeUndefined();
    expect(sent["sample-knn"]?.index, "the facets-only sample kNN did not search the index").toBe(catalog_index);
    expect(sent["sample-knn"]?.pit, "the facets-only sample kNN used a snapshot").toBeUndefined();
    expect(JSON.stringify(sent.listing.query), "the facets-only request lost search by meaning").toContain(
      '"terms":{"id":[21]}',
    );
  });

  it("a kNN 'snapshot missing' error reopens once, the kNN runs again in the new snapshot, then the listing", async () => {
    embed.mockResolvedValue(VECTOR);
    answers["meaning-knn"] = inTurn(snapshotMissing(), knnReply([21]));
    esOpenPit.mockResolvedValueOnce({ id: "pit-new" });
    answers[PIT_SEARCH] = gridReply([], 0);

    const result: any = await unit.getProductsAndFiltersFromElastic({
      noFilters: true,
      usePit: true,
      pit_id: "pit-old",
      filters: { search_text: "dress" },
    });

    expect(sent["meaning-knn"]?.pit?.id, "the kNN was not run again in the reopened snapshot").toBe("pit-new");
    expect(sent[PIT_SEARCH]?.pit?.id, "the listing did not run in the reopened snapshot").toBe("pit-new");
    expect(JSON.stringify(sent[PIT_SEARCH].query), "the listing lost the meaning list after the reopen").toContain(
      '"terms":{"id":[21]}',
    );
    expect(result.pit_id, "the reopened snapshot id was not handed back").toBe("pit-new");
  });

  it("snapshot missing on the sample reopens once and runs the whole step again", async () => {
    embed.mockResolvedValue(VECTOR);
    answers["meaning-knn"] = fullKnnReply();
    answers["sample-ids"] = inTurn(snapshotMissing(), sampleIdsReply(1000));
    answers["sample-knn"] = sampleKnnReply(1000);
    esOpenPit.mockResolvedValueOnce({ id: "pit-new" });
    answers[PIT_SEARCH] = gridReply([], 0);

    const result: any = await unit.getProductsAndFiltersFromElastic({
      noFilters: true,
      usePit: true,
      pit_id: "pit-old",
      filters: { search_text: "dress" },
    });

    expect(sent["meaning-knn"]?.pit?.id, "the kNN was not run again in the reopened snapshot").toBe("pit-new");
    expect(sent["sample-ids"]?.pit?.id, "the sample request was not run again in the reopened snapshot").toBe(
      "pit-new",
    );
    expect(sent["sample-knn"]?.pit?.id, "the sample kNN did not run in the reopened snapshot").toBe("pit-new");
    expect(sent[PIT_SEARCH]?.pit?.id, "the listing did not run in the reopened snapshot").toBe("pit-new");
    expect(
      JSON.stringify(sent[PIT_SEARCH].query),
      "the listing lost the 30 close products of the meaning list after the reopen",
    ).toContain(termsTextOf(CLOSE_IDS));
    expect(result.pit_id, "the reopened snapshot id was not handed back").toBe("pit-new");
    expect(sampleLogTexts(), "a snapshot that was reopened with success was logged as a sample failure").toEqual([]);
  });

  it("an expired snapshot on the listing query reopens once and runs the kNN again in the new snapshot", async () => {
    embed.mockResolvedValue(VECTOR);
    answers["meaning-knn"] = inTurn(knnReply([21]), knnReply([22]));
    answers[PIT_SEARCH] = inTurn(snapshotMissing(), gridReply([], 0));
    esOpenPit.mockResolvedValueOnce({ id: "pit-new" });

    const result: any = await unit.getProductsAndFiltersFromElastic({
      noFilters: true,
      usePit: true,
      pit_id: "pit-old",
      filters: { search_text: "dress" },
    });

    expect(sent["meaning-knn"]?.pit?.id, "the kNN was not run again in the reopened snapshot").toBe("pit-new");
    expect(JSON.stringify(sent[PIT_SEARCH].query), "the retry did not use the id list built in the new snapshot").toContain(
      '"terms":{"id":[22]}',
    );
    expect(result.pit_id, "the reopened snapshot id was not handed back").toBe("pit-new");
  });

  it("after a reopen, the reported outcome comes from the rerun", async () => {
    embed.mockResolvedValue(VECTOR);
    answers["meaning-knn"] = inTurn(knnReply([21]), new Error("illegal_argument_exception"));
    answers[PIT_SEARCH] = inTurn(snapshotMissing(), facetReply([], 0));
    esOpenPit.mockResolvedValueOnce({ id: "pit-new" });
    const onMeaning = vi.fn();

    await unit.getProductsAndFiltersFromElastic({
      usePit: true,
      pit_id: "pit-old",
      filters: { search_text: "dress" },
      onMeaning,
    });

    expect(onMeaning.mock.calls, "the value is not the one of the run that made the answer").toEqual([["failed-search"]]);
  });

  it("after one reopen, a second failure is not retried", async () => {
    embed.mockResolvedValue(VECTOR);
    answers["meaning-knn"] = inTurn(snapshotMissing(), knnReply([21]));
    answers[PIT_SEARCH] = snapshotMissing();
    esOpenPit.mockResolvedValueOnce({ id: "pit-new" }).mockResolvedValueOnce({ id: "pit-third" });

    await expect(
      unit.getProductsAndFiltersFromElastic({
        noFilters: true,
        usePit: true,
        pit_id: "pit-old",
        filters: { search_text: "dress" },
      }),
      "a second snapshot failure was hidden",
    ).rejects.toThrow("Search failed");
    expect(sent[PIT_SEARCH]?.pit?.id, "a second snapshot was opened after the one reopen").toBe("pit-new");
  });

  it("a kNN error that is not 'snapshot missing' does not reopen, and the words search runs", async () => {
    embed.mockResolvedValue(VECTOR);
    answers["meaning-knn"] = Object.assign(new Error("illegal_argument_exception"), {
      meta: { statusCode: 400, body: { error: { root_cause: [{ type: "illegal_argument_exception" }] } } },
    });
    answers[PIT_SEARCH] = gridReply([], 0);

    await unit.getProductsAndFiltersFromElastic({
      noFilters: true,
      usePit: true,
      pit_id: "pit-old",
      filters: { search_text: "dress" },
    });

    expect(esOpenPit, "a kNN error that is not 'snapshot missing' reopened the snapshot").not.toHaveBeenCalled();
    expect(sent[PIT_SEARCH]?.pit?.id, "the listing left the snapshot it was sent").toBe("pit-old");
    expect(JSON.stringify(sent[PIT_SEARCH].query), "a failed kNN still sent a meaning list").not.toContain(
      '"terms":{"id"',
    );
  });

  it("the price histogram uses the same OR condition, and the photo pick is sent before it", async () => {
    embed.mockResolvedValue(VECTOR);
    answers["meaning-knn"] = knnReply([11]);
    answers.listing = {
      ...facetReply([hit(twoColourProduct(11))]),
      aggregations: {
        ...facetReply().aggregations,
        price_facet: { base_stats: { stats: { count: 4, min: 10, max: 50 } } },
      },
    };
    answers["photo-pick"] = photoReply(11, "red-1.jpg");
    answers.children = { aggregations: { price_facet_hist: { base_hist: { hist: { buckets: [] } } } } };

    await unit.getProductsAndFiltersFromElastic({ noFilters: false, filters: { search_text: "dress" } });

    expect(JSON.stringify(sent.children), "the price histogram did not count the meaning list").toContain(
      '"terms":{"id":[11]}',
    );
    expect(
      order.indexOf("photo-pick") >= 0 && order.indexOf("photo-pick") < order.indexOf("children"),
      `the photo pick was not sent before the price histogram (order: ${order.join(", ")})`,
    ).toBe(true);
  });

  it("opens a snapshot for the first page and hands back the id the server rotated to", async () => {
    esOpenPit.mockResolvedValueOnce({ id: "pit-1" });
    answers[PIT_SEARCH] = { ...gridReply(), pit_id: "pit-2" };

    const result = await unit.getProductsAndFiltersFromElastic({ noFilters: true, usePit: true });

    expect(sent[PIT_SEARCH]?.pit, "the first page did not search inside the new snapshot").toEqual({
      id: "pit-1",
      keep_alive: "2m",
    });
    expect("index" in sent[PIT_SEARCH], "a snapshot search still named an index").toBe(false);
    expect(result.pit_id, "the rotated snapshot id was not handed back").toBe("pit-2");
  });

  it("reopens an expired snapshot and retries once from the same cursor", async () => {
    esSearch.mockImplementationOnce(async () => {
      throw new Error("search_context_missing_exception");
    });
    esOpenPit.mockResolvedValueOnce({ id: "pit-3" });
    answers[PIT_SEARCH] = gridReply();

    const result = await unit.getProductsAndFiltersFromElastic({
      noFilters: true,
      usePit: true,
      pit_id: "pit-old",
      search_after: [9],
    });

    expect(sent[PIT_SEARCH]?.pit?.id, "the retry did not use the reopened snapshot").toBe("pit-3");
    expect(sent[PIT_SEARCH]?.search_after, "the retry lost the cursor").toEqual([9]);
    expect(result.pit_id, "the reopened snapshot id was not handed back").toBe("pit-3");
  });

  it("fails, and reports it, when an expired snapshot cannot be reopened", async () => {
    esSearch.mockImplementationOnce(async () => {
      throw new Error("search_context_missing_exception");
    });
    esOpenPit.mockRejectedValueOnce(new Error("pit refused"));

    await expect(
      unit.getProductsAndFiltersFromElastic({ noFilters: true, usePit: true, pit_id: "pit-old" }),
      "a snapshot that could not be reopened was hidden",
    ).rejects.toThrow("Search failed: search_context_missing_exception");
    expect(
      LogServerError.mock.calls.map((c) => (c[0] as any)?.type),
      "the failed snapshot reopen was not reported",
    ).toContain("openListingPit failed");
  });

  it("searches the index when the server gives no snapshot id", async () => {
    esOpenPit.mockResolvedValueOnce({} as any);
    answers.listing = gridReply();

    const result = await unit.getProductsAndFiltersFromElastic({ noFilters: true, usePit: true });

    expect(sent.listing?.index, "a missing snapshot id did not fall back to the index").toBe(catalog_index);
    expect(result.pit_id, "a snapshot id was invented").toBeNull();
  });

  it("builds the price slider and cards from the whole catalogue", async () => {
    answers.listing = {
      ...facetReply(),
      aggregations: {
        ...facetReply().aggregations,
        price_facet: { base_stats: { stats: { count: 4, min: 10, max: 50 } } },
      },
    };
    answers.children = {
      aggregations: {
        filtered_results: {},
        price_facet_hist: {
          base_hist: {
            hist: {
              buckets: [
                { key: 10, doc_count: 2 },
                { key: 40, doc_count: 2 },
              ],
            },
          },
        },
      },
    };

    const result: any = await unit.getProductsAndFiltersFromElastic({ noFilters: false, country: "sy" });

    expect(sent.listing.aggs.price_facet, "the price stats were not asked for").toBeDefined();
    expect([result.prices.min_price, result.prices.max_price, result.prices.total], "the slider bounds are wrong").toEqual([
      10, 50, 4,
    ]);
    expect(result.prices.histogram.length, "the price curve is empty").toBeGreaterThan(0);
    expect(result.prices.priceRanges.length, "no price cards were built").toBeGreaterThan(0);
  });

  it("offers one card when every product has the same price, and none when nothing matched", async () => {
    answers.listing = {
      ...facetReply(),
      aggregations: {
        ...facetReply().aggregations,
        price_facet: { base_stats: { stats: { count: 3, min: 20, max: 20 } } },
      },
    };

    const same: any = await unit.getProductsAndFiltersFromElastic({ noFilters: false });
    expect(same.prices.priceRanges, "one price did not give one card").toEqual([
      { min_price: 20, max_price: 20, products_count: 3 },
    ]);

    answers.listing = facetReply([], 0);
    const none: any = await unit.getProductsAndFiltersFromElastic({ noFilters: false });
    expect([none.prices.priceRanges, none.prices.histogram], "nothing matched but cards were built").toEqual([[], []]);
  });

  it("pages related products inside a snapshot too", async () => {
    esOpenPit.mockResolvedValueOnce({ id: "pit-r" });
    answers["related-lookup"] = {
      hits: { hits: [hit(product({ categories: [{ gender: 1, group_age: 2 }] }))] },
    };
    answers[PIT_SEARCH] = { hits: { hits: [], total: { value: 0 } } };

    const result: any = await unit.getRelatedProducts({ productId: 11, usePit: true } as any);

    expect(sent[PIT_SEARCH]?.pit?.id, "the related search did not use the snapshot").toBe("pit-r");
    expect(result.pit_id, "the related search did not hand back the snapshot id").toBe("pit-r");
  });
});
