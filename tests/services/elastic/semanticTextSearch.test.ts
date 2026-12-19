// @vitest-environment node
//
// Semantic text search (the "search by meaning" test switch): the shopper's
// words become one vector (Gemini), a kNN reads the noise floor (the 20th
// nearest product), a kNN on the product texts gives the order with a cut
// above that floor, and a kNN on the photos with the same vector picks each
// card's photo. The search backend, the model call and Redis are replaced. The
// query builders and the card shaping are the real ones.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const io = vi.hoisted(() => ({
  search: vi.fn(),
  embed: vi.fn(),
  redisGet: vi.fn(),
  redisSet: vi.fn(),
  rateLimit: vi.fn(),
  logServerError: vi.fn(),
}));

vi.mock("services/elastic/elasticsearch.config", () => ({
  elasticSearchClient: { search: io.search },
  elasticSearchComment: {},
}));
vi.mock("utils/server/imageEmbedding", () => ({ embedSearchText: io.embed }));
// The vector cache. `redisGet` answers getCachedVector(key, 768) and `redisSet`
// records setCachedVector(key, vector, seconds); the byte form itself is tested
// in tests/serverRequests/radis/index.test.ts.
vi.mock("serverRequests/radis", () => ({
  getCachedVector: io.redisGet,
  setCachedVector: io.redisSet,
  fixedWindowRateLimit: io.rateLimit,
}));
vi.mock("utils/serverErrorReporter", () => ({ LogServerError: io.logServerError }));
vi.mock("next/headers", () => ({ headers: vi.fn() }));

import { buildBaseConditions } from "services/elastic/helpers";
import { qaShopMustNot } from "services/elastic/qaFilter";
import {
  buildMeaningListQuery,
  buildNoiseFloorQuery,
  buildPhotoPickQuery,
  buildTextKnnQuery,
  cleanSearchText,
  forgetTextVectorCalls,
  keptMeaningIds,
  listingTextVector,
  noiseCut,
  noiseMargin,
  putMatchedPhotoFirst,
  searchTextVector,
  semanticTextSearch,
} from "services/elastic/semanticTextSearch";

const vector = Array.from({ length: 768 }, (_, i) => (i === 0 ? 1 : 0));

const sync = JSON.stringify([
  { color_name: "Black", images: ["black-1.jpg"] },
  { color_name: "Red", images: ["red-1.jpg"] },
]);

/** A product found by the text kNN (search backend). */
const textHit = (id: number, score: number) => ({
  _id: String(id),
  _score: score,
  _source: {
    id,
    images: JSON.stringify(["black-1.jpg"]),
    colors: [{ name: "Black" }, { name: "Red" }],
    sync_color_images: sync,
    offered_price: 10,
    unit_price: 12,
    custom_products: [{ product_id: id, name: `product ${id}`, slug: `product-${id}`, language_code: "en" }],
  },
});

/** The answer of the floor kNN (search backend): `count` products, the
 *  20th at `score20`. A cosine field's `_score` is (1 + cosine) / 2. */
const floorAnswer = (count = 20, score20 = 0.8) => ({
  hits: {
    hits: Array.from({ length: count }, (_, i) => ({ _id: String(100 + i), _score: i === 19 ? score20 : 0.9 })),
  },
});

/** The photo of a product picked by the photo kNN (search backend). */
const photoHit = (id: number, image: string) => ({
  _id: String(id),
  inner_hits: { color_image_vectors: { hits: { hits: [{ _source: { image } }] } } },
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  io.search.mockReset();
  io.embed.mockReset().mockResolvedValue(vector);
  io.redisGet.mockReset().mockResolvedValue(null);
  forgetTextVectorCalls();
});

describe("cleanSearchText", () => {
  it("trims, folds the spaces, cuts at 200 characters, and refuses less than 2", () => {
    expect(cleanSearchText("  red   dress "), "the text was not trimmed and folded").toBe("red dress");
    expect(cleanSearchText("x".repeat(250))?.length, "the text was not cut at 200 characters").toBe(200);
    expect(cleanSearchText(" a "), "a one-letter text was sent to the model").toBeNull();
    expect(cleanSearchText(undefined), "no text was sent to the model").toBeNull();
  });
});

describe("the text kNN query (step 1: the order)", () => {
  const query = buildTextKnnQuery({
    vector,
    country: "sy",
    language: "en",
    filters: { search_text: "red dress", brands: ["acme"] },
    filtersOffset: 2,
  }) as any;
  const filter = JSON.stringify(query.knn.filter);

  it("searches the product text vectors with the shopper's vector, as the guide says", () => {
    expect(query.knn.field, "the query does not search the text vectors").toBe("text_vectors.vector");
    expect(query.knn.query_vector, "the shopper's vector was not sent").toBe(vector);
    expect(query.knn.k, "kNN must return as many products as the page shows").toBe(query.size);
    expect(
      query.knn.num_candidates,
      "the text kNN must look at 1000 candidates: with 200, repeated vectors hid the right product (staging, 2026-12-13)",
    ).toBe(1000);
    expect(query.knn.similarity, "a cut was sent when none was given").toBeUndefined();
  });

  it("sends the noise cut as the kNN similarity, so the chips count the kept products only", () => {
    const cut = buildTextKnnQuery({ vector, country: "sy", language: "en", similarity: 0.67 }) as any;
    expect(cut.knn.similarity, "the noise cut did not reach the text kNN").toBe(0.67);
  });

  it("filters during the search with the shopper rules and filters, but never by the words or the language", () => {
    expect(filter, "inactive products are not filtered out").toContain('"status":1');
    expect(filter, "products blocked in the shopper's country are not filtered out").toContain('"countries_iso.iso":"SY"');
    expect(filter, "the shopper's brand filter was dropped").toContain("acme");
    expect(filter, "the words became a keyword condition").not.toContain("red dress");
    expect(filter, "the guide forbids a language filter").not.toContain("text_vectors.language_code");
    expect(query.post_filter, "a post_filter drops results after the top k were picked").toBeUndefined();
  });

  it("never downloads the vectors, and pages the chips", () => {
    expect(query._source.some((f: string) => f.includes("vectors")), "the vectors are in _source").toBe(false);
    expect(
      JSON.stringify(query.aggs.filtered_results),
      "chip page 2 must count 20 chips per list",
    ).toContain('"size":20');
  });
});

describe("the noise floor query (step 0)", () => {
  const query = buildNoiseFloorQuery({ vector, country: "sy" }) as any;
  const filter = JSON.stringify(query.knn.filter);

  it("reads the 20 nearest product texts with the same vector", () => {
    expect(query.knn.field, "the floor does not read the text vectors").toBe("text_vectors.vector");
    expect(query.knn.query_vector, "the floor did not use the shopper's vector").toBe(vector);
    expect(query.knn.k, "the margin was measured on the 20th nearest product").toBe(20);
    expect(query.size, "the floor does not return the 20th product").toBe(20);
    expect(
      query.knn.num_candidates,
      "the floor kNN must look at 1000 candidates: with 200 it found only 2 products, so no cut was made (staging, 2026-12-13)",
    ).toBe(1000);
  });

  it("uses the visibility rules only, and downloads no product", () => {
    expect(filter, "inactive products count in the floor").toContain('"status":1');
    expect(filter, "products blocked in the shopper's country count in the floor").toContain('"countries_iso.iso":"SY"');
    expect(query._source, "the floor downloads the products").toBe(false);
    expect(query.aggs, "the floor counts chips").toBeUndefined();
  });
});

describe("the noise cut", () => {
  it("is the 20th product's cosine plus 0.05 by default", () => {
    // _score 0.8 = cosine 0.6, so the cut is 0.65.
    expect(noiseCut(floorAnswer(20, 0.8).hits.hits), "the cut is not floor cosine + 0.05").toBeCloseTo(0.65, 6);
  });

  it("is off when fewer than 20 products have a text vector", () => {
    expect(noiseCut(floorAnswer(19).hits.hits), "a cut was made with no 20th product").toBeNull();
  });

  it("never asks for more than a cosine of 1", () => {
    expect(noiseCut(floorAnswer(20, 1).hits.hits, 0.5), "the cut is above the highest cosine").toBe(1);
  });

  it("takes the margin from TEXT_SEARCH_NOISE_MARGIN, and 0.05 for an empty or wrong value", () => {
    vi.stubEnv("TEXT_SEARCH_NOISE_MARGIN", "0.08");
    expect(noiseMargin(), "the env margin was ignored").toBe(0.08);
    vi.stubEnv("TEXT_SEARCH_NOISE_MARGIN", "");
    expect(noiseMargin(), "an empty env margin did not give 0.05").toBe(0.05);
    vi.stubEnv("TEXT_SEARCH_NOISE_MARGIN", "abc");
    expect(noiseMargin(), "a wrong env margin did not give 0.05").toBe(0.05);
    vi.stubEnv("TEXT_SEARCH_NOISE_MARGIN", "2");
    expect(noiseMargin(), "a margin above 1 was used").toBe(0.05);
  });
});

describe("the photo pick query (step 2: the picture)", () => {
  const query = buildPhotoPickQuery(vector, [7, 3]) as any;

  it("compares the same vector with the photos of the found products only", () => {
    expect(query.knn.field, "the query does not search the photo vectors").toBe("color_image_vectors.vector");
    expect(query.knn.query_vector, "the text vector was not reused").toBe(vector);
    expect(query.knn.filter, "the photos of other products can come back").toEqual({ terms: { id: [7, 3] } });
    expect(query.knn.k, "every found product must get its photo").toBe(2);
    expect(
      query.knn.num_candidates,
      "the photo kNN must look at 1000 candidates, as the text kNN does",
    ).toBe(1000);
  });

  it("asks only for the photo name", () => {
    expect(query._source, "step 2 downloads the products again").toBe(false);
    expect(query.knn.inner_hits._source, "inner_hits must return the photo name only").toEqual(["color_image_vectors.image"]);
  });
});

describe("semanticTextSearch", () => {
  const ask = (text: unknown = "  red   dress ") =>
    semanticTextSearch({ text, language: "en", country: "sy", filters: { search_text: String(text) } });

  it("keeps the text order and shows the photo that matched the words", async () => {
    io.search
      .mockResolvedValueOnce(floorAnswer())
      .mockResolvedValueOnce({ hits: { hits: [textHit(7, 0.9), textHit(3, 0.8)] }, aggregations: {} })
      .mockResolvedValueOnce({ hits: { hits: [photoHit(3, "red-1.jpg")] } });

    const found = await ask();

    expect(io.embed, "the model did not get the cleaned text").toHaveBeenCalledWith("red dress");
    expect(io.redisSet, "the vector was not kept for a day").toHaveBeenCalledWith(
      expect.stringMatching(/^search:text-vector:v2:/),
      vector,
      86400,
    );
    expect(io.search.mock.calls[0][0].knn.k, "the floor was not read first").toBe(20);
    expect(io.search.mock.calls[1][0].knn.similarity, "the text kNN did not get the noise cut").toBeCloseTo(0.65, 6);
    expect(io.search.mock.calls[2][0].knn.filter, "step 2 did not look at the found products").toEqual({ terms: { id: [7, 3] } });
    expect(found?.products.map((p) => p.product_id), "the photo pick changed the text order").toEqual([7, 3]);
    expect(found?.products[1].images[0]?.file_path, "the card does not show the matched photo").toBe("/product/red-1.jpg");
    expect(found?.products[1].color, "the card does not open on the matched photo's color").toBe("Red");
    expect(found?.products[0].color, "a product with no matched photo lost its first color").toBe("Black");
  });

  it("reuses a kept vector with no model call", async () => {
    io.redisGet.mockResolvedValue(vector);
    io.search
      .mockResolvedValueOnce(floorAnswer())
      .mockResolvedValueOnce({ hits: { hits: [textHit(7, 0.9)] } })
      .mockResolvedValueOnce({ hits: { hits: [] } });
    await ask();
    expect(io.embed, "the model was called for a text it already answered").not.toHaveBeenCalled();
  });

  it("answers null, with no catalogue read, for a text under 2 characters", async () => {
    expect(await ask("a"), "a one-letter search ran by meaning").toBeNull();
    expect(io.embed, "the model was called for a one-letter search").not.toHaveBeenCalled();
    expect(io.search, "the catalogue was read for a one-letter search").not.toHaveBeenCalled();
  });

  it("answers null when no product passes the cut, so the keyword search runs", async () => {
    io.search.mockResolvedValueOnce(floorAnswer()).mockResolvedValueOnce({ hits: { hits: [] } });
    expect(await ask(), "an empty answer did not hand over to the keyword search").toBeNull();
    expect(io.search, "the photo pick ran with no products").toHaveBeenCalledTimes(2);
  });

  it("searches with no cut when fewer than 20 products have a text vector", async () => {
    io.search
      .mockResolvedValueOnce(floorAnswer(5))
      .mockResolvedValueOnce({ hits: { hits: [textHit(7, 0.9)] } })
      .mockResolvedValueOnce({ hits: { hits: [] } });
    await ask();
    expect(io.search.mock.calls[1][0].knn.similarity, "a cut was made with no 20th product").toBeUndefined();
  });

  it("keeps the products, with their first colors, when the photo pick fails", async () => {
    io.search
      .mockResolvedValueOnce(floorAnswer())
      .mockResolvedValueOnce({ hits: { hits: [textHit(7, 0.9)] } })
      .mockRejectedValueOnce(new Error("search backend down"));
    const found = await ask();
    expect(found?.products.map((p) => p.color), "a failed photo pick lost the products").toEqual(["Black"]);
    expect(
      io.logServerError.mock.calls.map((c: any[]) => c[0]?.scenario),
      "the failed photo pick was not reported",
    ).toContain("semanticTextSearch: the photo pick failed, first colours shown");
  });

  it("throws when the model fails, so the caller runs the keyword search", async () => {
    io.embed.mockRejectedValue(new Error("quota"));
    await expect(ask(), "a model failure was hidden from the caller").rejects.toThrow("quota");
  });
});

// ===========================================================================
// The listing's parts (_specs/listing-search-by-meaning).
// ===========================================================================

describe("the listing's meaning list query", () => {
  it("asks for 200 products from 1000 candidates with the visibility rules only, QA shops hidden", () => {
    const query: any = buildMeaningListQuery({ vector, country: "sy" });
    const visibility = buildBaseConditions({}, "sy");

    expect([query.size, query.knn.k, query.knn.num_candidates], "the meaning kNN did not ask for 200 of 1000").toEqual([
      200, 200, 1000,
    ]);
    expect(query.knn.field, "the meaning kNN did not search the product texts").toBe("text_vectors.vector");
    expect(query.knn.filter, "the meaning kNN used more than the listing's visibility rules").toEqual({
      bool: { must: visibility.must, must_not: visibility.must_not },
    });
    expect(JSON.stringify(query.knn.filter), "the meaning kNN showed QA shops").toContain(
      JSON.stringify(qaShopMustNot()),
    );
    expect(query._source, "the meaning kNN loaded the stored product source").toBe(false);
  });
});

describe("the kept meaning ids", () => {
  /** 25 hits; hit n (1-based) has cosine 0.90 - 0.01 * (n - 1). */
  const hits = Array.from({ length: 25 }, (_, i) => ({ _id: String(300 + i), _score: (1 + (0.9 - 0.01 * i)) / 2 }));

  it("keeps exactly the ids at or above the 20th cosine plus the margin, and all ids under 20 hits", () => {
    // 20th cosine = 0.71, cut = 0.76: hits 1..15 (cosine 0.90..0.76) stay.
    expect(keptMeaningIds(hits, 0.05), "the noise floor kept the wrong products").toEqual(
      Array.from({ length: 15 }, (_, i) => 300 + i),
    );
    expect(keptMeaningIds(hits.slice(0, 19), 0.05), "with under 20 hits a product was cut").toEqual(
      Array.from({ length: 19 }, (_, i) => 300 + i),
    );
  });
});

describe("putMatchedPhotoFirst", () => {
  it("moves the matched colour group and photo to the front, and leaves unmatched products alone", () => {
    const dress = {
      product_id: 7,
      colors: [{ name: "Black" }, { name: "Red" }],
      sync_color_images: JSON.stringify([
        { color_name: "Black", images: ["black-1.jpg"] },
        { color_name: "Red", images: ["red-1.jpg", "red-2.jpg"] },
      ]),
    };
    const cup = { product_id: 8, colors: [{ name: "Pink" }], sync_color_images: [] };

    const [movedDress, sameCup] = putMatchedPhotoFirst([dress, cup], [photoHit(7, "red-2.jpg")]);

    expect(movedDress.sync_color_images[0], "the matched colour group and photo are not first").toEqual({
      color_name: "Red",
      images: ["red-2.jpg", "red-1.jpg"],
    });
    expect(movedDress.colors[0], "the matched colour is not first in the colour list").toEqual({ name: "Red" });
    expect(sameCup, "a product with no photo match was changed").toBe(cup);
  });
});

describe("the vector step", () => {
  beforeEach(() => {
    io.rateLimit.mockReset().mockResolvedValue({ allowed: true, remaining: 19, ttl: 60 });
    io.redisSet.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("a new text over 20 Gemini calls per caller per minute, or with Redis missing, skips the model", async () => {
    io.rateLimit.mockResolvedValue({ allowed: false, remaining: 0, ttl: 30 });
    await expect(listingTextVector("red dress", "1.2.3.4"), "a caller over the limit reached the model").rejects.toMatchObject({
      reason: "limit",
    });
    expect(io.rateLimit.mock.calls[0]?.slice(1), "the limit is not 20 new texts per 60 s").toEqual([20, 60]);
    expect(io.rateLimit.mock.calls[0]?.[0], "the limiter key holds the raw address").not.toContain("1.2.3.4");

    io.rateLimit.mockResolvedValue({ allowed: true, remaining: 20, ttl: 0 });
    await expect(listingTextVector("blue dress", "1.2.3.4"), "with Redis missing the model was called uncapped").rejects.toMatchObject({
      reason: "limit",
    });
    expect(io.embed, "a skipped text reached the model").not.toHaveBeenCalled();
  });

  it("a cached text is never counted against the limit", async () => {
    io.redisGet.mockResolvedValue(vector);
    await expect(listingTextVector("red dress", "1.2.3.4"), "the cached vector was not returned").resolves.toEqual(vector);
    expect(io.rateLimit, "a cached text was counted against the per-caller limit").not.toHaveBeenCalled();
  });

  it("two calls for one new text share one model call", async () => {
    let answer: (v: number[]) => void = () => {};
    io.embed.mockImplementation(() => new Promise((resolve) => (answer = resolve)));

    const first = searchTextVector("red dress");
    const second = searchTextVector("red dress");
    await vi.waitFor(() => expect(io.embed, "the model was not called").toHaveBeenCalled());
    answer(vector);

    expect(await Promise.all([first, second]), "the two calls did not both get the vector").toEqual([vector, vector]);
    expect(io.embed, "two requests for one new text made two model calls").toHaveBeenCalledTimes(1);
  });

  it("after a model failure the same text skips the model for 60 s", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-13T10:00:00Z"));
    io.embed.mockRejectedValue(new Error("quota"));

    await expect(searchTextVector("red dress"), "the model failure was hidden").rejects.toThrow("quota");
    await expect(searchTextVector("red dress"), "a text that just failed was sent to the model again").rejects.toMatchObject({
      reason: "recent-failure",
    });
    expect(io.embed, "a text that just failed was sent to the model again").toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date("2026-12-13T10:01:01Z"));
    io.embed.mockResolvedValue(vector);
    await expect(searchTextVector("red dress"), "after 60 s the text did not reach the model again").resolves.toEqual(vector);
  });

  it("the vector is saved without waiting for the Redis write", async () => {
    io.redisSet.mockImplementation(() => new Promise(() => {}));
    await expect(searchTextVector("red dress"), "the shopper waited for the Redis write").resolves.toEqual(vector);
    expect(io.redisSet, "the vector was not saved for 24 hours (Redis)").toHaveBeenCalledWith(
      expect.stringMatching(/^search:text-vector:v2:/),
      vector,
      86400,
    );
  });

  it("the vector step gives up after 1.5 s in total, a slow cache included", async () => {
    vi.useFakeTimers();
    io.redisGet.mockImplementation(() => new Promise(() => {}));
    const step = searchTextVector("red dress");
    const outcome = step.then(
      () => "answered",
      (error) => error?.reason,
    );

    await vi.advanceTimersByTimeAsync(1499);
    await vi.advanceTimersByTimeAsync(1);

    expect(await outcome, "the vector step did not give up at 1.5 s with a slow cache").toBe("deadline");
  });

  it("a vector that arrives after the deadline is still saved for the next request", async () => {
    vi.useFakeTimers();
    io.embed.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve(vector), 2000)));

    const step = searchTextVector("red dress").catch((error) => error?.reason);
    await vi.advanceTimersByTimeAsync(1500);
    expect(await step, "the vector step did not give up at 1.5 s").toBe("deadline");
    expect(io.redisSet, "the vector was saved before the model answered").not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(500);
    expect(io.redisSet, "a vector that arrived after the deadline was not saved (Redis)").toHaveBeenCalledWith(
      expect.stringMatching(/^search:text-vector:v2:/),
      vector,
      86400,
    );
  });
});
