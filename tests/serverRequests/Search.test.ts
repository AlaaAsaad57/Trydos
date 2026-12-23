// @vitest-environment node
//
// The search box's server actions (serverRequests/Search.tsx).
//
//   GetSearchSuggestion — the grey "ghost text" completion while the shopper
//                         types. Best effort: it never throws.
//   GetSearchData       — the search results panel: the text analyser first
//                         (for searches of two words or more), then one search
//                         query, then the filter lists built from its
//                         aggregations.
//
// The search backend, the text analyser and the QA-mode header read are
// replaced, and so are the AI model and the vector cache. The query builders and
// the aggregation readers are the real ones, except logSearchTerm, which writes
// to the search backend. By default the model refuses, so a case that does not
// ask for search by meaning gets the word search alone.
import { beforeEach, describe, expect, it, vi } from "vitest";

const io = vi.hoisted(() => ({
  search: vi.fn(),
  analyze: vi.fn(),
  qaMode: vi.fn(),
  logServerError: vi.fn(),
  logSearchTerm: vi.fn(),
  embed: vi.fn(),
}));

vi.mock("services/elastic/elasticsearch.config", () => ({
  elasticSearchClient: { search: io.search },
  elasticSearchComment: {},
}));
vi.mock("services/elastic/analyzeSearchText", () => ({ default: io.analyze }));
vi.mock("utils/server/imageEmbedding", () => ({ embedSearchText: io.embed }));
vi.mock("serverRequests/radis", () => ({
  getCachedVector: vi.fn(async () => null),
  setCachedVector: vi.fn(async () => undefined),
  fixedWindowRateLimit: vi.fn(),
}));
vi.mock("utils/server/qaMode", () => ({ qaMode: io.qaMode }));
vi.mock("utils/serverErrorReporter", () => ({ LogServerError: io.logServerError }));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("services/elastic/helpers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("services/elastic/helpers")>()),
  logSearchTerm: io.logSearchTerm,
}));

import { GetSearchData, GetSearchSuggestion } from "serverRequests/Search";
import { qaShopMustNot } from "services/elastic/qaFilter";
import { forgetTextVectorCalls } from "services/elastic/semanticTextSearch";

const scenarios = () => io.logServerError.mock.calls.map((call: any[]) => call[0]?.scenario);

beforeEach(() => {
  vi.clearAllMocks();
  io.search.mockReset();
  io.analyze.mockReset();
  io.embed.mockReset().mockRejectedValue(new Error("the model is not part of this case"));
  io.qaMode.mockResolvedValue(false);
  forgetTextVectorCalls();
});

describe("the ghost-text completion (GetSearchSuggestion)", () => {
  /** A product hit whose matching names came back as inner hits. */
  const hit = (names: { name?: string; language_code: string }[]) => ({
    inner_hits: {
      custom_products: { hits: { hits: names.map((n) => ({ _source: n })) } },
    },
  });

  it("suggests nothing, and asks nobody, for an empty box", async () => {
    expect(
      await GetSearchSuggestion({ language: "en", country: "sy", search_text: "   " }),
      "an empty search box got a suggestion",
    ).toEqual({ suggestion: "" });
    expect(io.search, "the search backend was asked about an empty box").not.toHaveBeenCalled();
  });

  it("prefers a name in the shopper's language that starts with what was typed", async () => {
    io.search.mockResolvedValue({
      hits: {
        hits: [
          hit([
            { name: "Big red dress", language_code: "ar" },
            { name: "Red dress", language_code: "en" },
            { language_code: "ar" },
          ]),
          { inner_hits: {} },
          hit([{ name: "red فستان", language_code: "ar" }]),
        ],
      },
    });

    const result = await GetSearchSuggestion({
      language: "ar",
      country: "sy",
      search_text: " Red ",
      filters: { search_text: "old text", brands: ["acme"] },
    });

    expect(result, "the completion did not prefer the shopper's language").toEqual({
      suggestion: "red فستان",
    });
    const sent = JSON.stringify(io.search.mock.calls[0][0].query);
    expect(sent, "the applied brand filter did not scope the completion").toContain("acme");
    expect(sent, "the old search text leaked into the completion query").not.toContain("old text");
    expect(sent, "the completion did not match on the start of the name").toContain(
      '"custom_products.name.exact":{"query":"Red"}',
    );
  });

  it("falls back to English, then to any language", async () => {
    io.search.mockResolvedValue({
      hits: { hits: [hit([{ name: "Red hat", language_code: "tr" }, { name: "Red shoe", language_code: "en" }])] },
    });
    expect(
      await GetSearchSuggestion({ language: "ku", country: "sy", search_text: "red" }),
      "the completion did not fall back to English",
    ).toEqual({ suggestion: "Red shoe" });

    io.search.mockResolvedValue({ hits: { hits: [hit([{ name: "Red hat", language_code: "tr" }])] } });
    expect(
      await GetSearchSuggestion({ language: "ku", country: "sy", search_text: "red" }),
      "the completion did not fall back to any language",
    ).toEqual({ suggestion: "Red hat" });

    io.search.mockResolvedValue({ hits: { hits: [hit([{ name: "Blue hat", language_code: "en" }])] } });
    expect(
      await GetSearchSuggestion({ language: "en", country: "sy", search_text: "red" }),
      "a name that does not start with the typed text was suggested",
    ).toEqual({ suggestion: "" });
  });

  it("suggests nothing, and reports it, when the search fails", async () => {
    io.search.mockRejectedValue(new Error("down"));

    expect(
      await GetSearchSuggestion({ language: "en", country: "sy", search_text: "red" }),
      "a failed completion search broke typing",
    ).toEqual({ suggestion: "" });
    expect(scenarios(), "the failed completion search was not reported").toContain(
      "Error In GetSearchSuggestion in serverRequest/Search",
    );
  });
});

describe("the search results panel (GetSearchData)", () => {
  const categoryHit = (source: any) => ({ category_details: { hits: { hits: [{ _source: source }] } } });

  /** A search answer with one product, one brand, one boutique and categories. */
  const answer = (total = 3) => ({
    hits: {
      total: { value: total },
      hits: [
        {
          _source: {
            id: 1,
            unit_price: 20,
            offered_price: 15,
            images: ["a.jpg"],
            colors: [{ color: "#FF0000", name: "Red" }, { color: "#0000FF", name: "Blue" }],
            sync_color_images: [
              { color_name: "Blue", images: ["b.jpg"] },
              { color_name: "Red", images: ["r.jpg"] },
            ],
            custom_products: [{ language_code: "en", name: "Red dress", slug: "red-dress" }],
          },
        },
        { _source: { id: 2, images: [], custom_products: [{ language_code: "ar", name: "x" }] } },
      ],
    },
    aggregations: {
      filtered_results: {
        top_categories: {
          filtered_categories: {
            categories_by_id: {
              buckets: [
                { key: 10, ...categoryHit({ id: 110, category_id: 10, name: "Women", slug: "women" }) },
                { key: 11, ...categoryHit({ id: 111, category_id: 11, name: "Shoes", slug: "shoes" }) },
              ],
            },
          },
        },
        top_orig_categories: {
          orig_categories_by_id: {
            buckets: [
              { orig_category_details: { hits: { hits: [{ _source: { id: 10, gender: 2, group_age: 6 } }] } } },
              { orig_category_details: { hits: { hits: [{ _source: { id: 11, gender: 2, group_age: 6 } }] } } },
              // Not on the page itself, but its gender and age pair makes the
              // related category with the same pair eligible.
              { orig_category_details: { hits: { hits: [{ _source: { id: 12, gender: 7, group_age: 99 } }] } } },
            ],
          },
        },
        top_brands: {
          filtered_brands: {
            brands_by_id: {
              buckets: [{ key: 5, brand_details: { hits: { hits: [{ _source: { name: "Acme", slug: "acme" } }] } } }],
            },
          },
        },
        top_boutiques: {
          filtered_boutiques: {
            boutiques_by_id: {
              buckets: [{ key: 8, boutique_details: { hits: { hits: [{ _source: { name: "Shop", slug: "shop" } }] } } }],
            },
          },
        },
      },
      global_related_scope: {
        related_filtered_results: {
          related_categories: {
            categories_with_gender_age: {
              buckets: [
                categoryHit({ id: 10, gender: 2, group_age: 6 }),
                categoryHit({ id: 12, gender: 7, group_age: 99 }),
                categoryHit({ id: 13, gender: 99, group_age: 6 }),
              ],
            },
          },
          related_custom_categories: {
            filtered_categories: {
              categories_by_id: {
                buckets: [
                  { key: 10, ...categoryHit({ slug: "women", name: "Women" }) },
                  { key: 12, ...categoryHit({ slug: "odd-age", name: "Odd age" }) },
                  { key: 13, ...categoryHit({ name: "No slug" }) },
                ],
              },
            },
          },
        },
      },
    },
  });

  it("returns the cards and every filter list for a one-word search, and logs the search", async () => {
    io.search.mockResolvedValue(answer());
    io.qaMode.mockResolvedValue(true);

    const result: any = await GetSearchData({
      language: "en",
      country: "sy",
      filters: { search_text: "dress", colors: ["#ff0000"] },
      noProducts: false,
      filters_offset: 1,
    });

    expect(io.analyze, "a one-word search was sent to the text analyser").not.toHaveBeenCalled();
    expect(result.total_size, "the result count is wrong").toBe(3);
    expect(result.products, "the product cards are wrong").toEqual([
      expect.objectContaining({
        name: "Red dress",
        slug: "red-dress",
        color: "Red",
        images: [{ file_path: "/product/r.jpg" }],
        price: 20,
        offer_price: 15,
      }),
    ]);
    expect(result.brands.map((b: any) => b.slug), "the brand filter is wrong").toEqual(["acme"]);
    expect(result.boutiques.map((b: any) => b.slug), "the boutique filter is wrong").toEqual(["shop"]);
    expect(result.categories.map((c: any) => c.slug), "the category filter is wrong").toEqual(["women", "shoes"]);
    expect(result.related_categories, "the related categories are wrong").toEqual([
      expect.objectContaining({
        slug: "women",
        gender: "Female",
        group_age: "Adult (26-40 years)",
        realted: ["women", "shoes"],
      }),
      expect.objectContaining({ slug: "odd-age", gender: 7, group_age: 99, realted: [] }),
    ]);
    expect(result.isAnalyzed, "a one-word search claimed to be analysed").toBe(false);
    expect(io.logSearchTerm, "a search while typing wrote to the log").not.toHaveBeenCalled();
    expect(
      JSON.stringify(io.search.mock.calls[0][0].query),
      "QA mode did not reach the results query",
    ).not.toContain("trydos-qa-");
  });

  it("leaves a category the shopper already chose out of the related list", async () => {
    io.search.mockResolvedValue(answer());

    const result: any = await GetSearchData({
      language: "en",
      country: "sy",
      filters: { categories: ["women"] },
      noProducts: false,
      filters_offset: 1,
    });

    expect(
      result.related_categories.map((c: any) => c.slug),
      "a chosen category was offered again as related",
    ).toEqual(["odd-age"]);
    expect(io.logSearchTerm, "a search with no text was logged").not.toHaveBeenCalled();
  });

  it("answers empty lists for a text search that found nothing", async () => {
    // What the search backend sends for no match: the aggregations are there,
    // with no buckets in them.
    io.search.mockResolvedValue({
      hits: { total: { value: 0 }, hits: [] },
      aggregations: {
        filtered_results: {
          top_categories: { filtered_categories: { categories_by_id: { buckets: [] } } },
        },
        child_categories: {
          top_categories: { filtered_categories: { categories_by_id: { buckets: [] } } },
          top_orig_categories: { orig_categories_by_id: { buckets: [] } },
        },
      },
    });
    const result: any = await GetSearchData({
      language: "en",
      country: "sy",
      filters: { search_text: "zzz" },
      noProducts: false,
      filters_offset: 1,
    });

    expect(
      [result.total_size, result.products, result.categories, result.brands, result.related_categories],
      "a search that found nothing did not answer empty lists",
    ).toEqual([0, [], [], [], []]);
  });

  it("still searches, and reports it, when the analyser refuses or fails", async () => {
    io.search.mockResolvedValue(answer());
    io.analyze.mockResolvedValueOnce({ error: "rate limited" }).mockRejectedValueOnce(new Error("offline"));

    const refused: any = await GetSearchData({
      language: "en",
      country: "sy",
      filters: { search_text: "red dress" },
      noProducts: false,
      filters_offset: 1,
    });
    expect(refused.isAnalyzed, "the analyser's refusal was not passed back as one neutral sentence").toBe(
      "The text could not be analysed.",
    );
    expect(scenarios(), "the analyser's refusal was not reported").toContain(
      "GetSearchData: the search analyser refused the text",
    );

    const failed: any = await GetSearchData({
      language: "en",
      country: "sy",
      filters: { search_text: "red dress" },
      noProducts: false,
      filters_offset: 1,
    });
    expect(failed.products, "a failed analyser stopped the search").toHaveLength(1);
    expect(failed.isAnalyzed, "a failed analyser claimed an analysis").toBe("The text could not be analysed.");
  });

  it("a failed search throws one fixed sentence", async () => {
    io.search.mockRejectedValue(new Error("index down at 10.0.0.1"));

    const failure = await GetSearchData({
      language: "en",
      country: "sy",
      filters: { search_text: "velvet" },
      noProducts: false,
      filters_offset: 1,
    }).then(
      () => "answered",
      (error: Error) => error.message,
    );

    expect(failure, "a failed search was hidden, or told the browser what the index said").toBe("Search failed");
    expect(scenarios(), "the failed search was not reported").toContain(
      "Error In GetSearchData in serverRequest/Search",
    );
  });
});

describe("search by meaning in the box (GetSearchData)", () => {
  const VECTOR = Array.from({ length: 768 }, (_, i) => (i === 0 ? 1 : 0));
  /** The meaning search's answer (search backend), in the id-only form: the id
   *  comes in `fields.id` and there is no `_id`. Every product is close
   *  (cosine 0.9 and a little less). Under 20 products all are kept with no
   *  sample; from 20 on the case needs `workingSample`. */
  const listOf = (...ids: number[]) => ({
    hits: { hits: ids.map((id, i) => ({ fields: { id: [id] }, _score: 0.95 - i * 0.001 })) },
  });
  /** An id-only hit with a cosine. A cosine field's `_score` is (1 + cosine) / 2. */
  const cosineHit = (id: number, cosine: number) => ({ fields: { id: [id] }, _score: (1 + cosine) / 2 });
  /** The products a big shop has close to the search: ids 400 … 429. */
  const CLOSE_IDS = Array.from({ length: 30 }, (_, i) => 400 + i);
  /** A full meaning list (search backend): the 30 close products (cosine
   *  0.81 … 0.781), then 25 far ones (ids 600 … 624, cosine near 0.63). */
  const fullList = () => ({
    hits: {
      hits: [
        ...CLOSE_IDS.map((id, i) => cosineHit(id, 0.81 - 0.001 * i)),
        ...Array.from({ length: 25 }, (_, i) => cosineHit(600 + i, 0.632 - 0.0001 * i)),
      ],
    },
  });
  /** A sample of 1,000 products (search backend) whose closest fifth ends at
   *  cosine 0.63: the noise floor. */
  const workingSample = {
    sampleIds: { hits: { hits: Array.from({ length: 1000 }, (_, i) => ({ fields: { id: [5000 + i] } })) } },
    sampleKnn: { hits: { hits: Array.from({ length: 200 }, (_, i) => cosineHit(9000 + i, i === 199 ? 0.63 : 0.7)) } },
  };
  /** The `terms` text the results query holds for a meaning list. */
  const termsTextOf = (ids: number[]) => `"terms":{"id":[${ids.join(",")}]}`;
  const product = (id: number) => ({
    _source: {
      id,
      unit_price: 20,
      images: ["black-1.jpg"],
      colors: [{ name: "Black", color: "#000000" }, { name: "Red", color: "#ff0000" }],
      sync_color_images: [
        { color_name: "Black", images: ["black-1.jpg"] },
        { color_name: "Red", images: ["red-1.jpg"] },
      ],
      custom_products: [{ product_id: id, language_code: "en", name: `Dress ${id}`, slug: `dress-${id}` }],
    },
  });
  const resultsOf = (...ids: number[]) => ({
    hits: { total: { value: ids.length + 40 }, hits: ids.map(product) },
    aggregations: {},
  });
  const photoOf = (id: number, image: string) => ({
    hits: { hits: [{ _id: String(id), inner_hits: { color_image_vectors: { hits: { hits: [{ _source: { image } }] } } } }] },
  });
  /** A failure as the search backend's client gives it. */
  const refusal = (statusCode?: number, name = "ResponseError") =>
    Object.assign(new Error("velvet is in this message"), { name, ...(statusCode ? { meta: { statusCode } } : {}) });

  type Kind = "list" | "sampleIds" | "sampleKnn" | "photos" | "results";
  /** Which request this is. The sample request is the only one with a random
   *  order; the sample kNN is the text kNN that runs over a fixed id list. */
  const kindOf = (query: any): Kind => {
    if (query?.query?.function_score?.random_score) return "sampleIds";
    if (query?.knn?.field === "text_vectors.vector") return query.knn.filter?.terms?.id ? "sampleKnn" : "list";
    return query?.knn ? "photos" : "results";
  };
  /** Answers per kind of request (search backend): the meaning list, its two
   *  sample requests, the photo search, and the box's own results query. A
   *  function answers by query. With no answer given, a request finds nothing. */
  const backend = (answers: { list?: any; sampleIds?: any; sampleKnn?: any; photos?: any; results: any }) =>
    io.search.mockImplementation(async (query: any) => {
      const kind = answers[kindOf(query)];
      const answer = typeof kind === "function" ? kind(query) : (kind ?? { hits: { hits: [] } });
      if (answer instanceof Error) throw answer;
      return structuredClone(answer);
    });
  const callsOf = (kind: Kind) => io.search.mock.calls.filter(([query]: any[]) => kindOf(query) === kind);
  const ask = (search_text: string, over: Record<string, any> = {}): Promise<any> =>
    GetSearchData({
      language: "en",
      country: "sy",
      filters: { search_text, ...over.filters },
      noProducts: over.noProducts ?? false,
      filters_offset: 1,
    });

  beforeEach(() => {
    io.embed.mockResolvedValue(VECTOR);
  });

  it("one query sorts the meaning list first, in its order, then the words by score, each product once", async () => {
    backend({ list: listOf(9, 3), results: resultsOf(9, 3, 5) });

    const result = await ask("dress");

    expect(callsOf("results"), "the box did not send exactly one results query").toHaveLength(1);
    const query = callsOf("results")[0][0];
    expect(query.sort[0]._script, "the meaning list is not first, in its own order").toMatchObject({
      type: "number",
      order: "asc",
      script: { params: { ranks: { "9": 0, "3": 1 }, last: 2 } },
    });
    expect(query.sort.slice(1), "after the meaning list the order is not score, then id").toEqual([
      { _score: { order: "desc" } },
      { id: { order: "asc" } },
    ]);
    expect(JSON.stringify(query.query), "the results query is not 'words OR meaning list'").toContain('"terms":{"id":[9,3]}');
    expect(result.products.map((p: any) => p.product_id), "the box changed the order of the search backend").toEqual([9, 3, 5]);
    expect(result.meaning, "the box does not say that meaning was used").toBe("used");
  });

  it("with a list of 25, the sort holds the first 19 by name, the query holds all 25, and all 25 carry the mark", async () => {
    const ids = Array.from({ length: 25 }, (_, i) => 101 + i);
    backend({ list: listOf(...ids), ...workingSample, results: resultsOf(...ids) });

    const result = await ask("dress");

    const query = callsOf("results")[0][0];
    expect(
      query.sort[0]._script.script.params.ranks,
      "the sort does not put exactly the first 19 products of the meaning list first, in the list's order",
    ).toEqual(Object.fromEntries(ids.slice(0, 19).map((id, rank) => [String(id), rank])));
    expect(
      query.sort[0]._script.script.params.last,
      "a product outside the first 19 does not come after them",
    ).toBe(19);
    expect(JSON.stringify(query.query), "the results query does not hold all 25 products of the meaning list").toContain(
      termsTextOf(ids),
    );
    expect(
      result.products.map((p: any) => [p.product_id, p.found_by_meaning === true]),
      "a product of the meaning list lost the AI mark",
    ).toEqual(ids.map((id) => [id, true]));
  });

  it("a big shop: the box query holds exactly the close products", async () => {
    backend({ list: fullList(), ...workingSample, results: resultsOf(400) });

    const result = await ask("dress");

    expect(
      JSON.stringify(callsOf("results")[0][0].query),
      "the results query does not hold exactly the 30 close products of the meaning list",
    ).toContain(termsTextOf(CLOSE_IDS));
    expect(result.meaning, "the box does not say that meaning was used").toBe("used");
  });

  it("a failed sample with a full list gives the word results and failed-search", async () => {
    backend({ list: fullList(), sampleIds: refusal(503), results: resultsOf(5) });

    const result = await ask("dress");

    expect(result.meaning, "a failed sample request (search backend, 503) was not reported as failed-search").toBe(
      "failed-search",
    );
    expect(
      result.products.map((p: any) => p.product_id),
      "a failed sample request lost the word results",
    ).toEqual([5]);
    expect(
      JSON.stringify(callsOf("results")[0][0]),
      "with no noise floor the results query still holds the meaning list or its sort script",
    ).not.toMatch(/_script|"terms":\{"id"/);
    const logged = io.logServerError.mock.calls
      .map(([entry]: any[]) => entry)
      .find((entry: any) => /sample/.test(entry?.scenario));
    expect(logged?.scenario, "the failed sample request was not logged with its own fixed text").toBe(
      "GetSearchData: the meaning sample request failed, words search only",
    );
    expect(logged?.country, "the log of the failed sample request does not name the country").toBe("sy");
    expect(logged?.error?.status, "the log does not carry the status of the search backend's answer").toBe(503);
  });

  it("a failed sample with a short list keeps the list", async () => {
    backend({ list: listOf(9, 3), sampleIds: refusal(503), results: resultsOf(9, 3) });

    const result = await ask("dress");

    expect(result.meaning, "a short meaning list was lost because the sample request failed").toBe("used");
    expect(
      JSON.stringify(callsOf("results")[0][0].query),
      "the results query lost the short meaning list",
    ).toContain(termsTextOf([9, 3]));
  });

  it("the script text is the same for two lists", async () => {
    backend({ list: (q: any) => (io.embed.mock.calls.length === 1 ? listOf(9, 3) : listOf(4)), results: resultsOf(1) });
    await ask("dress");
    await ask("shoe");
    const [first, second] = callsOf("results").map(([q]: any[]) => q.sort[0]._script.script);
    expect(first.source, "the script text changes with the list, so the index compiles it for each search").toBe(second.source);
    expect(first.params, "the list is not in the script's params").not.toEqual(second.params);
  });

  it("the analyser's colour and size narrow the words part only", async () => {
    io.analyze.mockResolvedValue({ name: "dress", color: "#ff0000", size: ["M"], model: "some-model" });
    backend({ list: listOf(9), results: resultsOf(9) });

    const result = await ask("red dress medium", { filters: { brands: ["acme"] } });

    const query = callsOf("results")[0][0];
    const branches = query.query.bool.must[0].bool.should;
    expect(JSON.stringify(branches[0]), "the analyser's colour did not narrow the words part").toContain('"text_colors":"#ff0000"');
    expect(JSON.stringify(branches[0]), "the analyser's size did not narrow the words part").toContain('"available_size":"M"');
    expect(JSON.stringify(branches[1]), "a product close in meaning must not need the colour").not.toContain("text_colors");
    expect(JSON.stringify(query.query.bool.filter), "the analyser's colour filters every product").not.toContain("text_colors");
    expect(JSON.stringify(query.query.bool.filter), "the shopper's own brand no longer filters every product").toContain("acme");
    expect(
      JSON.stringify(query.aggs.global_related_scope),
      "the related categories do not use the same words-or-meaning rule",
    ).toContain('"terms":{"id":[9]}');
    expect(result.applied, "`applied` holds more than the shopper chose").toEqual({
      search_text: "red dress medium",
      brands: ["acme"],
    });
    expect(result.isAnalyzed, "the box names the AI model").toEqual({ name: "dress", color: "#ff0000", size: ["M"] });
  });

  it("only products in the meaning list carry the mark", async () => {
    backend({ list: listOf(9), results: resultsOf(9, 5) });
    const result = await ask("dress");
    expect(
      result.products.map((p: any) => [p.product_id, p.found_by_meaning === true]),
      "the AI mark is on the wrong products",
    ).toEqual([
      [9, true],
      [5, false],
    ]);
  });

  it("the total and every chip, sub-categories too, come from the one words-or-meaning query", async () => {
    backend({ list: listOf(9), results: resultsOf(9) });
    const result = await ask("dress");
    const { aggs, track_total_hits } = callsOf("results")[0][0];
    expect(result.total_size, "the count is not the search backend's own total").toBe(41);
    expect(track_total_hits, "the count on the Search button would not be exact").toBe(true);
    for (const part of ["filtered_results", "child_categories", "global_related_scope"]) {
      expect(JSON.stringify(aggs[part] ?? {}), `the chips of "${part}" do not count the meaning list`).toContain(
        '"terms":{"id":[9]}',
      );
    }
  });

  it("Load More asks for no products", async () => {
    backend({ list: listOf(9), results: resultsOf() });
    await ask("dress", { noProducts: true });
    const query = callsOf("results")[0][0];
    expect(query.size, "Load More loads products that nobody shows").toBe(0);
    expect(query.sort, "Load More sorts products that nobody shows").toBeUndefined();
    expect(JSON.stringify(query.query), "Load More pages other chips than the first page").toContain('"terms":{"id":[9]}');
    expect(callsOf("photos"), "Load More picks photos for no products").toHaveLength(0);
  });

  it("a normal request never sees QA shops in the list, the results or the chips", async () => {
    backend({ list: listOf(9), results: resultsOf(9) });
    await ask("dress");
    const hidden = JSON.stringify(qaShopMustNot());
    expect(JSON.stringify(callsOf("list")[0][0].knn.filter), "the meaning list shows QA shops").toContain(hidden);
    expect(JSON.stringify(callsOf("sampleIds")[0][0]), "the sample request shows QA shops").toContain(hidden);
    const query = callsOf("results")[0][0];
    expect(JSON.stringify(query.query), "the results show QA shops").toContain(hidden);
    for (const part of ["filtered_results", "child_categories", "global_related_scope"]) {
      expect(JSON.stringify(query.aggs[part]), `the chips of "${part}" count QA shops`).toContain(hidden);
    }

    io.search.mockClear();
    io.qaMode.mockResolvedValue(true);
    await ask("dress");
    expect(JSON.stringify(callsOf("list")[0][0].knn.filter), "in QA mode the meaning list hides the QA shop").not.toContain(hidden);
    expect(JSON.stringify(callsOf("sampleIds")[0][0]), "in QA mode the sample request hides the QA shop").not.toContain(hidden);
    expect(JSON.stringify(callsOf("results")[0][0].query), "in QA mode the results hide the QA shop").not.toContain(hidden);
  });

  it("a failed meaning step gives the word results and its reason", async () => {
    backend({ results: resultsOf(5) });
    io.embed.mockRejectedValue(Object.assign(new Error("busy"), { kind: "quota" }));
    const busy = await ask("dress");
    expect([busy.meaning, busy.products.map((p: any) => p.product_id)], "a busy AI model (429) lost the results or the reason").toEqual([
      "skipped-quota",
      [5],
    ]);
    expect(callsOf("results")[0][0].sort, "a sort script was sent with no meaning list").toEqual([
      { _score: { order: "desc" } },
      { id: { order: "asc" } },
    ]);

    io.embed.mockResolvedValue(VECTOR);
    backend({ list: refusal(503), results: resultsOf(5) });
    expect((await ask("hat")).meaning, "a failed meaning search (search backend) was not reported").toBe("failed-search");
    backend({ list: listOf(), results: resultsOf(5) });
    expect((await ask("cup")).meaning, "nothing close in meaning was reported as a failure").toBe("used-none-close");
    expect((await ask("x")).meaning, "one character was not reported as no text").toBe("skipped-no-text");
  });

  it("a refused joined query runs again with words only and says failed-search", async () => {
    for (const status of [400, 500]) {
      io.search.mockReset();
      backend({
        list: listOf(9),
        results: (q: any) => (JSON.stringify(q.query).includes('"terms":{"id"') ? refusal(status) : resultsOf(5)),
      });
      const result = await ask("dress");
      expect(callsOf("results"), `status ${status}: the box did not try once more`).toHaveLength(2);
      const second = callsOf("results")[1][0];
      expect(JSON.stringify(second), `status ${status}: the second try still holds the list or the script`).not.toMatch(/_script|"terms":\{"id"/);
      expect([result.meaning, result.products.length], `status ${status}: the box did not show words only`).toEqual(["failed-search", 1]);
      expect(result.products[0].found_by_meaning, "a word result carries the AI mark").toBeUndefined();
    }
  });

  it("a timeout and a busy index (503) get no second try", async () => {
    for (const failure of [refusal(undefined, "TimeoutError"), refusal(undefined, "ConnectionError"), refusal(429), refusal(502), refusal(503), refusal(504)]) {
      io.search.mockReset();
      backend({ list: listOf(9), results: failure });
      await expect(ask("dress"), `${failure.name}: the failure was hidden`).rejects.toThrow("Search failed");
      expect(callsOf("results"), `${failure.name}: a slow or busy index got a second query`).toHaveLength(1);
    }
  });

  it("the meaning list and the photos get one try of 1.5 s, and the sample requests one shorter try", async () => {
    backend({ list: listOf(9), ...workingSample, photos: photoOf(9, "red-1.jpg"), results: resultsOf(9) });
    await ask("dress");
    const once = { requestTimeout: 1500, maxRetries: 0 };
    expect(callsOf("list")[0][1], "the meaning list can hold the box for longer than 1.5 s").toEqual(once);
    expect(callsOf("photos")[0][1], "the photo search can hold the box for longer than 1.5 s").toEqual(once);
    expect(callsOf("sampleIds")[0][1], "the sample request can hold the box for longer than 0.5 s").toEqual({
      requestTimeout: 500,
      maxRetries: 0,
    });
    expect(callsOf("sampleKnn")[0][1], "the sample kNN can hold the box for longer than 1 s").toEqual({
      requestTimeout: 1000,
      maxRetries: 0,
    });
  });

  it("a slow meaning list gives words only", async () => {
    backend({ list: refusal(undefined, "TimeoutError"), results: resultsOf(5) });
    const result = await ask("dress");
    expect([result.meaning, result.products.length], "a slow meaning list lost the word results").toEqual(["failed-search", 1]);
  });

  it("shows the photo nearest in meaning, and the first photo when that fails", async () => {
    backend({ list: listOf(9), photos: photoOf(9, "red-1.jpg"), results: resultsOf(9) });
    const found = await ask("dress");
    expect([found.products[0].color, found.products[0].images[0]?.file_path], "the card does not show the matched photo").toEqual([
      "Red",
      "/product/red-1.jpg",
    ]);
    expect(found.colorSearched, "the link would not open on the photo's colour").toBe(true);

    backend({ list: listOf(9), photos: refusal(500), results: resultsOf(9) });
    const plain = await ask("dress");
    expect([plain.products[0].color, plain.colorSearched], "a failed photo search changed the card").toEqual(["Black", false]);
  });

  it("without a meaning list, the analyser's colour picks the photo", async () => {
    io.embed.mockRejectedValue(new Error("offline"));
    io.analyze.mockResolvedValue({ name: "dress", color: ["#ff0000"] });
    backend({ results: resultsOf(5) });
    const result = await ask("red dress");
    expect([result.products[0].color, result.colorSearched], "the searched colour is not first on the card").toEqual(["Red", true]);
  });

  it("a failed analyser is logged with its reason", async () => {
    io.analyze.mockResolvedValue({ error: "AI quota reached" });
    backend({ results: resultsOf(5) });
    await ask("red dress");
    expect(
      io.logServerError.mock.calls.map(([entry]: any[]) => entry).find((e: any) => /analyser/.test(e.scenario))?.error,
      "the server log does not say why the text analyser failed",
    ).toBe("AI quota reached");
  });

  it("the logs never hold the shopper's words, for the completion text too", async () => {
    io.embed.mockRejectedValue(new Error("the text velvet failed"));
    io.analyze.mockRejectedValue(new Error("velvet"));
    io.search.mockRejectedValue(refusal(503));
    await ask("velvet dress").catch(() => undefined);
    await GetSearchSuggestion({ language: "en", country: "sy", search_text: "velvet" });
    // A failed sample with a full meaning list: its log line must not quote the failure.
    io.embed.mockResolvedValue(VECTOR);
    io.analyze.mockResolvedValue({ name: "coat" });
    backend({ list: fullList(), sampleIds: refusal(503), results: resultsOf(5) });
    await ask("velvet coat");
    expect(scenarios(), "the failed sample request was not logged, so this case does not cover it").toContain(
      "GetSearchData: the meaning sample request failed, words search only",
    );

    expect(scenarios().length > 0, "nothing was logged, so this case proves nothing").toBe(true);
    // An Error does not turn into text by itself, so its message is added.
    const logged = JSON.stringify(io.logServerError.mock.calls, (_key, v) => (v instanceof Error ? v.message : v));
    expect(logged, "a log line holds the shopper's words").not.toContain("velvet");
  });

  it("does not log an expected skip", async () => {
    io.embed.mockRejectedValueOnce(Object.assign(new Error("busy"), { kind: "quota" }));
    backend({ results: resultsOf(5) });
    await ask("dress");
    io.logServerError.mockClear();
    expect((await ask("dress")).meaning, "the repeat did not skip the model").toBe("skipped-recent-quota");
    expect(io.logServerError, "an expected skip fills the log").not.toHaveBeenCalled();
  });
});
