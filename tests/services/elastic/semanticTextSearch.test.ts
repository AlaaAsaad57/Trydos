// @vitest-environment node
//
// Semantic text search (the "search by meaning" test switch): the shopper's
// words become one vector (Gemini), a kNN on the product texts gives the
// order, and a kNN on the photos with the same vector picks each card's
// photo. The search backend, the model call and Redis are replaced. The
// query builders and the card shaping are the real ones.
import { beforeEach, describe, expect, it, vi } from "vitest";

const io = vi.hoisted(() => ({
  search: vi.fn(),
  embed: vi.fn(),
  redisGet: vi.fn(),
  redisSet: vi.fn(),
  logServerError: vi.fn(),
}));

vi.mock("services/elastic/elasticsearch.config", () => ({
  elasticSearchClient: { search: io.search },
  elasticSearchComment: {},
}));
vi.mock("utils/server/imageEmbedding", () => ({ embedSearchText: io.embed }));
vi.mock("serverRequests/radis", () => ({ RedisGet: io.redisGet, RedisSet: io.redisSet }));
vi.mock("utils/serverErrorReporter", () => ({ LogServerError: io.logServerError }));
vi.mock("next/headers", () => ({ headers: vi.fn() }));

import {
  buildPhotoPickQuery,
  buildTextKnnQuery,
  cleanSearchText,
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

/** The photo of a product picked by the photo kNN (search backend). */
const photoHit = (id: number, image: string) => ({
  _id: String(id),
  inner_hits: { color_image_vectors: { hits: { hits: [{ _source: { image } }] } } },
});

beforeEach(() => {
  vi.clearAllMocks();
  io.search.mockReset();
  io.embed.mockReset().mockResolvedValue(vector);
  io.redisGet.mockReset().mockResolvedValue(null);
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
    expect(query.knn.num_candidates, "the guide asks for num_candidates = 10 × k").toBe(query.size * 10);
    expect(query.knn.similarity, "the guide says no text threshold is measured yet").toBeUndefined();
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

describe("the photo pick query (step 2: the picture)", () => {
  const query = buildPhotoPickQuery(vector, [7, 3]) as any;

  it("compares the same vector with the photos of the found products only", () => {
    expect(query.knn.field, "the query does not search the photo vectors").toBe("color_image_vectors.vector");
    expect(query.knn.query_vector, "the text vector was not reused").toBe(vector);
    expect(query.knn.filter, "the photos of other products can come back").toEqual({ terms: { id: [7, 3] } });
    expect(query.knn.k, "every found product must get its photo").toBe(2);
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
      .mockResolvedValueOnce({ hits: { hits: [textHit(7, 0.9), textHit(3, 0.8)] }, aggregations: {} })
      .mockResolvedValueOnce({ hits: { hits: [photoHit(3, "red-1.jpg")] } });

    const found = await ask();

    expect(io.embed, "the model did not get the cleaned text").toHaveBeenCalledWith("red dress");
    expect(io.redisSet, "the vector was not kept for a day").toHaveBeenCalledWith(
      expect.stringMatching(/^search:text-vector:v1:/),
      vector,
      86400,
    );
    expect(io.search.mock.calls[1][0].knn.filter, "step 2 did not look at the found products").toEqual({ terms: { id: [7, 3] } });
    expect(found?.products.map((p) => p.product_id), "the photo pick changed the text order").toEqual([7, 3]);
    expect(found?.products[1].images[0]?.file_path, "the card does not show the matched photo").toBe("/product/red-1.jpg");
    expect(found?.products[1].color, "the card does not open on the matched photo's color").toBe("Red");
    expect(found?.products[0].color, "a product with no matched photo lost its first color").toBe("Black");
  });

  it("reuses a kept vector with no model call", async () => {
    io.redisGet.mockResolvedValue(vector);
    io.search.mockResolvedValueOnce({ hits: { hits: [textHit(7, 0.9)] } }).mockResolvedValueOnce({ hits: { hits: [] } });
    await ask();
    expect(io.embed, "the model was called for a text it already answered").not.toHaveBeenCalled();
  });

  it("answers null, with no catalogue read, for a text under 2 characters", async () => {
    expect(await ask("a"), "a one-letter search ran by meaning").toBeNull();
    expect(io.embed, "the model was called for a one-letter search").not.toHaveBeenCalled();
    expect(io.search, "the catalogue was read for a one-letter search").not.toHaveBeenCalled();
  });

  it("answers null when the text kNN finds nothing, so the keyword search runs", async () => {
    io.search.mockResolvedValueOnce({ hits: { hits: [] } });
    expect(await ask(), "an empty answer did not hand over to the keyword search").toBeNull();
    expect(io.search, "the photo pick ran with no products").toHaveBeenCalledTimes(1);
  });

  it("keeps the products, with their first colors, when the photo pick fails", async () => {
    io.search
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
