// @vitest-environment node
//
// The product page's server-side data reader — all nine exports of
// serverRequests/product.tsx, which no test executed before this file.
//
// Everything a product page shows comes through here: which backend is asked,
// what the price and stock payload carries, what the page does when a backend
// refuses, and the search-engine metadata. A break used to render an empty page
// with nothing to say where it came from.
//
// HOW THIS FILE IS BUILT, and why each piece is the way it is:
//
//   * The module is loaded with `await import()`, never statically. A static
//     import runs the next/headers mock factory before `headers` below has
//     initialised — a TDZ ReferenceError, not a slow test. tests/setup.ts:30-32
//     documents the same hazard.
//   * `vi.resetModules()` is never called, so that import is cached and the
//     heavy utils/server barrel loads once.
//   * NEXT_PUBLIC_SITE_URL is set in `vi.hoisted()`, above the imports.
//     General_Site_Data freezes it at module load, so a beforeEach stub would be
//     dead code and the REAL staging host would end up asserted — and a failure
//     diff from this suite is copied into the CI report and sent to the team
//     chat, so a real host must never reach an assertion.
//   * The backend chooser is deliberately NOT stood in. Standing it in would
//     reduce the routing case to "the reader joins two strings". The shopper's
//     profile is seeded through the cookie stand-in instead and the real chooser
//     decides. Side effect: getMarketFetchBase prints a [MarketRouting] line per
//     call outside production. That is noise, not a fault.
//   * The search stand-in answers by INDEX, never by call order: one client.get
//     spy serves two different queries inside a single GetProductGeneralData
//     call, and one client.search spy serves two inside GetSocialInfoForProduct.
//   * The cache stand-in is swept with mockReset(), which is the only call that
//     drains a queued mockResolvedValueOnce. mockClear() does not, and neither
//     does re-applying a default.
//
// Every host here is a `.invalid` name — reserved, cannot resolve, so a request
// that escapes a stand-in dies on this machine instead of leaving it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  comments_index,
  product_interactions_index,
  share_index,
  user_interactions_index,
  views_index,
} from "services/elastic/INDEXES";
import { COOKIE_NAMES } from "utils/cookies/cookie-manager";

import { buildGlobalProduct, buildQtyPriceProduct } from "../fixtures/product";
import { makeNextHeadersMock } from "../mocks/nextHeaders";
import { cacheSpies } from "../mocks/serverRequests";

vi.setConfig({ testTimeout: 5000, hookTimeout: 5000 });

const SITE = "https://site.invalid";
const CORE = "https://core.invalid";
const GATEWAY = "https://gateway.invalid";
const STORIES = "https://stories.invalid";

// Must beat Constants.ts, which freezes the site origin at module load.
vi.hoisted(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://site.invalid");
});

const headers = makeNextHeadersMock();
vi.mock("next/headers", () => headers);

// Answers keyed by index, refilled per case. The reader is `vi.fn`'s own
// argument, so mockReset() restores the dispatcher rather than wiping it.
let esGetAnswers: Record<string, unknown> = {};
let esSearchAnswers: Record<string, unknown> = {};
let esCountAnswer: unknown = { count: 0 };
let lastCountQuery: any = null;
let lastUserInteractionQuery: any = null;

const answerFor = (table: Record<string, unknown>, index: string, call: string) => {
  const answer = table[index];
  if (answer === undefined) {
    throw new Error(`no stand-in answer for ${call} on index "${index}"`);
  }
  if (answer instanceof Error) throw answer;
  return answer;
};

const esGet = vi.fn(async ({ index }: any) => answerFor(esGetAnswers, index, "get"));
const esSearch = vi.fn(async (query: any) => {
  if (query?.index === user_interactions_index) lastUserInteractionQuery = query;
  return answerFor(esSearchAnswers, query?.index, "search");
});
const esCount = vi.fn(async (query: any) => {
  lastCountQuery = query;
  if (esCountAnswer instanceof Error) throw esCountAnswer;
  return esCountAnswer;
});

vi.mock("services/elastic/elasticsearch.config", () => ({
  elasticSearchClient: {
    get: (...args: any[]) => esGet(...(args as [any])),
    search: (...args: any[]) => esSearch(...(args as [any])),
    count: (...args: any[]) => esCount(...(args as [any])),
  },
  elasticSearchComment: {},
}));

const LogServerError = vi.fn(async () => undefined);
vi.mock("utils/serverErrorReporter", () => ({
  LogServerError: (...args: any[]) => LogServerError(...(args as [])),
  default: (...args: any[]) => LogServerError(...(args as [])),
}));

const fetchServerData = vi.fn(async (_options: any) => ({ data: { data: {} } }) as any);
vi.mock("serverRequests/ServerFetch", () => ({
  fetchServerData: (...args: any[]) => fetchServerData(...(args as [any])),
}));

const load = () => import("serverRequests/product");

/** What the fetch layer returns when a backend refuses. It never raises. */
const refusedEnvelope = (status = 500) => ({
  data: null,
  error: `HTTP ${status} refused`,
  status,
  isError: true,
  url: `${CORE}/web/product/globalDetails/test-product`,
});

/** Store a profile the way the app stores it: URL-encoded JSON. */
const seedVerifiedShopper = () =>
  headers.__reset({
    cookies: {
      // Any non-empty value that is not "0" counts as verified, so no phone
      // number is needed here and none is used.
      [COOKIE_NAMES.USER_DATA]: encodeURIComponent(
        JSON.stringify({ phone: "verified-shopper" }),
      ),
    },
  });

const recommendationAggs = (recommend: number, notRecommend: number) => ({
  aggregations: {
    recommendation_status: {
      buckets: {
        recommend: { doc_count: recommend },
        not_recommend: { doc_count: notRecommend },
      },
    },
  },
});

beforeEach(() => {
  headers.__reset();
  Object.values(cacheSpies).forEach((spy) => spy.mockReset());
  fetchServerData.mockReset();
  fetchServerData.mockResolvedValue({ data: { data: {} } } as any);
  esGet.mockReset();
  esSearch.mockReset();
  esCount.mockReset();
  LogServerError.mockReset();
  esGetAnswers = {};
  esSearchAnswers = {};
  esCountAnswer = { count: 0 };
  lastCountQuery = null;
  lastUserInteractionQuery = null;
  vi.stubEnv("BACKEND_URL", CORE);
  vi.stubEnv("GO_BACKEND_URL", GATEWAY);
  vi.stubEnv("STORIES_BACKEND_URL", STORIES);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

// ---------------------------------------------------------------------------
describe("GetCountries", () => {
  it("AC-1 serves a cached list without asking a backend", async () => {
    const cached = [{ id: 1, name: "Syria" }];
    cacheSpies.RedisGet.mockResolvedValueOnce(cached as any);

    const { GetCountries } = await load();
    const result = await GetCountries({ language: "en", country: "sy" });

    expect(result, "the cached country list was not returned").toEqual(cached);
    expect(
      fetchServerData,
      "a country list was already cached, but a backend was asked anyway",
    ).not.toHaveBeenCalled();
  });

  it("AC-2 asks the backend on a miss and keeps the answer for the next reader", async () => {
    const countries = [{ id: 1, name: "Syria" }];
    fetchServerData.mockResolvedValueOnce({ data: { data: { countries } } } as any);

    const { GetCountries } = await load();
    const result = await GetCountries({ language: "en", country: "sy" });

    expect(result, "the country list the backend sent was not returned").toEqual(
      countries,
    );
    expect(
      cacheSpies.RedisSet,
      "the country list was fetched but never written to the cache",
    ).toHaveBeenCalledWith("countries-sy-en", countries);
  });

  it("AC-3 gives an empty list when the reply carries none, and the backend was asked", async () => {
    fetchServerData.mockResolvedValueOnce({ data: { data: {} } } as any);

    const { GetCountries } = await load();
    const result = await GetCountries({ language: "en", country: "sy" });

    expect(result, "a reply with no country list did not give an empty list").toEqual(
      [],
    );
    // Without this the case passes with the stand-in never configured: the
    // reader uses full optional chaining, so `undefined` also yields [].
    expect(
      fetchServerData.mock.calls[0]?.[0]?.url,
      "the country list endpoint was never asked — the empty list proves nothing",
    ).toBe(`${CORE}/countries`);
  });
});

// ---------------------------------------------------------------------------
describe("GetGlobalProduct", () => {
  const args = { slug: "test-product", country: "sy", language: "en" };
  const slugKey = "product-slug:test-product:en:sy";
  const recordKey = "product-id-1001-sy-en-global";

  it("AC-4 serves a cached record and says it came from the cache", async () => {
    const product = buildGlobalProduct();
    cacheSpies.GetFromRedis.mockResolvedValueOnce("1001" as any);
    cacheSpies.RedisGet.mockResolvedValueOnce(product as any);

    const { GetGlobalProduct } = await load();
    const result = await GetGlobalProduct(args);

    expect(result.id, "the cached product record was not returned").toBe(1001);
    expect(
      (result as any).globalFromRedis,
      "a cached record was served but reported as a fresh read",
    ).toBe(true);
    expect(
      fetchServerData,
      "the record was already cached, but a backend was asked anyway",
    ).not.toHaveBeenCalled();
  });

  it("AC-5 reads fresh when nothing is cached and says so", async () => {
    const product = buildGlobalProduct();
    cacheSpies.GetFromRedis.mockResolvedValueOnce(null as any);
    fetchServerData.mockResolvedValueOnce({ data: { data: product } } as any);

    const { GetGlobalProduct } = await load();
    const result = await GetGlobalProduct(args);

    expect(result.id, "the product the backend sent was not returned").toBe(1001);
    expect(
      (result as any).globalFromRedis,
      "a fresh read was reported as having come from the cache",
    ).toBe(false);
  });

  it("AC-6 writes both the slug key and the record key after a fresh read", async () => {
    const product = buildGlobalProduct();
    cacheSpies.GetFromRedis.mockResolvedValueOnce(null as any);
    fetchServerData.mockResolvedValueOnce({ data: { data: product } } as any);

    const { GetGlobalProduct } = await load();
    await GetGlobalProduct(args);

    expect(
      cacheSpies.RedisSet,
      "the slug-to-id key was not written, so the next read cannot find the record",
    ).toHaveBeenCalledWith(slugKey, 1001);
    expect(
      cacheSpies.RedisSet,
      "the product record itself was not written to the cache",
    ).toHaveBeenCalledWith(recordKey, product);
  });

  it("AC-7 skips the cache read when asked, and still writes the result back", async () => {
    const product = buildGlobalProduct();
    fetchServerData.mockResolvedValueOnce({ data: { data: product } } as any);

    const { GetGlobalProduct } = await load();
    await GetGlobalProduct({ ...args, noCache: true });

    expect(
      cacheSpies.GetFromRedis,
      "skipping the cache should skip the READ, and the read happened",
    ).not.toHaveBeenCalled();
    expect(
      cacheSpies.RedisSet,
      "skipping the cache read must still keep the cache warm, and nothing was written",
    ).toHaveBeenCalledWith(recordKey, product);
  });

  it("country SY, sy, ' sy ' and an encoded or plain name use one cache entry; the backend request keeps the raw values", async () => {
    // One product, four ways to ask for it: the web sends "sy" and may send
    // the name encoded; the mobile app sends the country header as it gets it.
    const plain = "Roman\u00e9e-293";
    const encoded = "Roman%C3%A9e-293";
    const cleanSlugKey = `product-slug:${plain}:en:sy`;
    const cleanRecordKey = "product-id-1001-sy-en-global";
    const variants = [
      { slug: plain, country: "sy" },
      { slug: plain, country: "SY" },
      { slug: encoded, country: " sy " },
      { slug: encoded, country: "SY" },
    ];
    const { GetGlobalProduct } = await load();

    for (const variant of variants) {
      cacheSpies.GetFromRedis.mockReset();
      cacheSpies.RedisGet.mockReset();
      cacheSpies.RedisSet.mockReset();
      fetchServerData.mockReset();
      const label = `slug ${JSON.stringify(variant.slug)} with country ${JSON.stringify(variant.country)}`;

      // The read side: every variant looks up the one clean entry.
      cacheSpies.GetFromRedis.mockResolvedValueOnce("1001" as any);
      cacheSpies.RedisGet.mockResolvedValueOnce(buildGlobalProduct() as any);
      await GetGlobalProduct({ ...variant, language: "en" });
      expect(cacheSpies.GetFromRedis, `${label} did not read the shared entry`).toHaveBeenCalledWith(cleanSlugKey);
      expect(cacheSpies.RedisGet, `${label} did not read the shared record`).toHaveBeenCalledWith(
        `${cleanRecordKey}`,
      );

      // The write side: every variant fills the one clean entry, and the
      // backend still gets exactly what the caller sent.
      const product = buildGlobalProduct();
      cacheSpies.GetFromRedis.mockResolvedValueOnce(null as any);
      fetchServerData.mockResolvedValueOnce({ data: { data: product } } as any);
      await GetGlobalProduct({ ...variant, language: "en" });
      expect(cacheSpies.RedisSet, `${label} did not write the shared slug entry`).toHaveBeenCalledWith(
        cleanSlugKey,
        1001,
      );
      expect(cacheSpies.RedisSet, `${label} did not write the shared record`).toHaveBeenCalledWith(
        cleanRecordKey,
        product,
      );
      const request = (fetchServerData.mock.calls as any[][])[0]?.[0];
      expect(request?.url, `${label}: the backend did not get the name as the caller sent it`).toMatch(
        new RegExp(`/web/product/globalDetails/${variant.slug.replace(/[%]/g, "%")}$`),
      );
      expect(request?.headers?.country, `${label}: the backend did not get the country as the caller sent it`).toBe(
        variant.country,
      );
    }
  });

  it("AC-8 sends a guest to the gateway", async () => {
    cacheSpies.GetFromRedis.mockResolvedValueOnce(null as any);
    fetchServerData.mockResolvedValueOnce({
      data: { data: buildGlobalProduct() },
    } as any);

    const { GetGlobalProduct } = await load();
    await GetGlobalProduct(args);

    expect(
      fetchServerData.mock.calls[0]?.[0]?.url,
      "a guest's product request did not go to the gateway",
    ).toBe(`${GATEWAY}/web/product/globalDetails/test-product`);
  });

  it("AC-8 sends a verified shopper to the core backend", async () => {
    seedVerifiedShopper();
    cacheSpies.GetFromRedis.mockResolvedValueOnce(null as any);
    fetchServerData.mockResolvedValueOnce({
      data: { data: buildGlobalProduct() },
    } as any);

    const { GetGlobalProduct } = await load();
    await GetGlobalProduct(args);

    expect(
      fetchServerData.mock.calls[0]?.[0]?.url,
      "a verified shopper's product request did not go to the core backend",
    ).toBe(`${CORE}/web/product/globalDetails/test-product`);
  });

  it("AC-9 reports a raising cache and re-raises it", async () => {
    cacheSpies.GetFromRedis.mockRejectedValueOnce(new Error("cache is down"));

    const { GetGlobalProduct } = await load();

    await expect(
      GetGlobalProduct(args),
      "a raising cache was swallowed — the caller was told nothing went wrong",
    ).rejects.toThrow("cache is down");
    expect(
      LogServerError,
      "a raising cache was re-raised but never reported",
    ).toHaveBeenCalled();
  });

  // The page's "does this product exist" check used to read only the metadata,
  // which is cached under its own key. A product just deleted passed the check,
  // this read got a fresh 404, and the page drew an empty product. So this read
  // must say "not found" itself.
  it("reports a product the backend does not have as not found", async () => {
    cacheSpies.GetFromRedis.mockResolvedValueOnce(null as any);
    fetchServerData.mockResolvedValueOnce(refusedEnvelope(404) as any);

    const { GetGlobalProduct } = await load();
    const result = await GetGlobalProduct(args);

    expect(
      (result as any)?.productNotFound,
      "a 404 from the product backend (gateway for a guest) was not reported as a missing product",
    ).toBe(true);
    expect(
      cacheSpies.RedisSet,
      "a product the backend does not have was written to the cache",
    ).not.toHaveBeenCalled();
  });

  it("AC-37 BUG-2: a refused request returns a record with no id and no signal the caller can read", async () => {
    cacheSpies.GetFromRedis.mockResolvedValueOnce(null as any);
    fetchServerData.mockResolvedValueOnce(refusedEnvelope() as any);

    const { GetGlobalProduct } = await load();
    const result = await GetGlobalProduct(args);

    // BUG-2. What SHOULD happen: the caller learns the backend refused, so it
    // can tell a dead backend from a product that does not exist. What happens:
    // the refusal envelope is never inspected, its empty data is spread, and an
    // object shaped like a product comes back carrying neither an id nor an
    // error. GetProductMeta, in this same file, checks the envelope correctly.
    // Fixed in its own ticket; if either assertion below starts failing, BUG-2
    // is fixed and this case must be updated.
    expect(
      (result as any).id,
      "BUG-2 appears fixed: a refused product read now carries an id",
    ).toBeUndefined();
    expect(
      (result as any).error,
      "BUG-2 appears fixed: a refused product read now carries an error the caller can read",
    ).toBeUndefined();
    expect(
      (result as any).globalFromRedis,
      "a refused read was not even reported as a fresh read attempt",
    ).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("GetProductPriceQtyDetails", () => {
  const args = { slug: "test-product", country: "sy", language: "en" };

  it("AC-10 serves a cached payload and says it came from the cache", async () => {
    const payload = buildQtyPriceProduct();
    cacheSpies.GetFromRedis.mockResolvedValueOnce("1001" as any);
    cacheSpies.RedisGet.mockResolvedValueOnce(payload as any);

    const { GetProductPriceQtyDetails } = await load();
    const result = await GetProductPriceQtyDetails(args);

    expect(
      (result as any).qtyPricesDataFromRedis,
      "a cached price payload was served but reported as a fresh read",
    ).toBe(true);
    expect(
      fetchServerData,
      "the price payload was already cached, but a backend was asked anyway",
    ).not.toHaveBeenCalled();
  });

  it("country SY and an encoded name share the price entry with sy and the plain name", async () => {
    const payload = buildQtyPriceProduct();
    cacheSpies.GetFromRedis.mockResolvedValueOnce(null as any);
    fetchServerData.mockResolvedValueOnce({ data: { data: payload } } as any);

    const { GetProductPriceQtyDetails } = await load();
    await GetProductPriceQtyDetails({ slug: "Roman%C3%A9e-293", country: "SY", language: "en" });

    expect(cacheSpies.GetFromRedis, "the price read did not use the shared entry").toHaveBeenCalledWith(
      "product-slug:Roman\u00e9e-293:en:sy",
    );
    expect(
      (cacheSpies.RedisSet.mock.calls as any[][]).map(([key]) => key),
      "the price write did not use the shared entries",
    ).toEqual(["product-slug:Roman\u00e9e-293:en:sy", `product-id-${(payload as any).id}-sy-en-qtyPrices`]);
  });

  it("AC-11 keeps price, offer price, variants and available quantity on a fresh read", async () => {
    const payload = buildQtyPriceProduct();
    cacheSpies.GetFromRedis.mockResolvedValueOnce(null as any);
    fetchServerData.mockResolvedValueOnce({ data: { data: payload } } as any);

    const { GetProductPriceQtyDetails } = await load();
    const result = await GetProductPriceQtyDetails(args);

    expect(result.price, "the price the backend sent did not survive the read").toBe(
      100,
    );
    expect(
      result.offer_price,
      "the offer price the backend sent did not survive the read",
    ).toBe(80);
    expect(
      result.available_quantity,
      "the available quantity did not survive the read — stock would be shown wrong",
    ).toBe(5);
    expect(
      result.variations,
      "the variant list did not survive the read",
    ).toEqual(payload.variations);
  });

  it("AC-12 reports a raising cache and returns nothing, unlike the main record read", async () => {
    cacheSpies.GetFromRedis.mockRejectedValueOnce(new Error("cache is down"));

    const { GetProductPriceQtyDetails } = await load();
    const result = await GetProductPriceQtyDetails(args);

    expect(
      result,
      "a raising cache should leave the price read with nothing to return",
    ).toBeUndefined();
    expect(
      LogServerError,
      "a raising cache was swallowed by the price read and never reported",
    ).toHaveBeenCalled();
  });

  it("AC-38 BUG-2: a refused request returns the price payload hollow, with no signal", async () => {
    cacheSpies.GetFromRedis.mockResolvedValueOnce(null as any);
    fetchServerData.mockResolvedValueOnce(refusedEnvelope() as any);

    const { GetProductPriceQtyDetails } = await load();
    const result = await GetProductPriceQtyDetails(args);

    // BUG-2, on the payload that carries the price. See AC-37.
    //
    // This positive assertion comes first on purpose: the three below all check
    // for `undefined`, and every one of them would also pass if the reader had
    // returned nothing at all. Proving an object came back is what stops this
    // case passing for the wrong reason.
    expect(
      (result as any)?.qtyPricesDataFromRedis,
      "no price payload came back at all, so the three checks below prove nothing",
    ).toBe(false);
    expect(
      (result as any).id,
      "BUG-2 appears fixed: a refused price read now carries an id",
    ).toBeUndefined();
    expect(
      (result as any).price,
      "BUG-2 appears fixed: a refused price read now carries a price",
    ).toBeUndefined();
    expect(
      (result as any).error,
      "BUG-2 appears fixed: a refused price read now carries an error the caller can read",
    ).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
describe("GetProductMeta", () => {
  const args = {
    slug: "test-product",
    language: "en",
    country: "sy",
    searchParams: {} as any,
  };

  const metaProduct = (overrides: Record<string, unknown> = {}) => ({
    name: "Test Product",
    details: "A short one.",
    images: [],
    ...overrides,
  });

  it("AC-13 reports a product the backend does not have as not found", async () => {
    fetchServerData.mockResolvedValueOnce({ status: 404 } as any);

    const { GetProductMeta } = await load();
    const result = await GetProductMeta(args);

    expect(
      (result as any)?.productNotFound,
      "a 404 from the metadata backend was not reported as a missing product",
    ).toBe(true);
  });

  it("AC-14 does not report a refused request as not found", async () => {
    fetchServerData.mockResolvedValueOnce(refusedEnvelope() as any);

    const { GetProductMeta } = await load();
    const result = await GetProductMeta(args);

    expect(
      (result as any)?.productNotFound,
      "the metadata backend refused, and a working product was reported as missing",
    ).toBeUndefined();
    expect(
      LogServerError,
      "the metadata backend refused and the fault was never reported",
    ).toHaveBeenCalled();
  });

  it("AC-15 puts a chosen colour and size in the title", async () => {
    fetchServerData.mockResolvedValueOnce({
      data: { data: metaProduct() },
    } as any);

    const { GetProductMeta } = await load();
    const result = await GetProductMeta({
      ...args,
      searchParams: { color: "black", size: "M" },
    });

    expect(
      String((result as any)?.title),
      "the chosen colour is missing from the metadata title",
    ).toContain("black");
    expect(
      String((result as any)?.title),
      "the chosen size is missing from the metadata title",
    ).toContain("M");
  });

  it("AC-16 appends brand and category to the title when the product has them", async () => {
    fetchServerData.mockResolvedValueOnce({
      data: { data: metaProduct({ brand: "Test Brand", category: "Shoes" }) },
    } as any);

    const { GetProductMeta } = await load();
    const result = await GetProductMeta(args);

    expect(
      String((result as any)?.title),
      "the brand was not appended to a bare product name",
    ).toContain("Test Brand");
    expect(
      String((result as any)?.title),
      "the category was not appended to a bare product name",
    ).toContain("Shoes");
  });

  it("AC-17 replaces a description too short to be useful", async () => {
    fetchServerData.mockResolvedValueOnce({
      data: { data: metaProduct({ details: "milk" }) },
    } as any);

    const { GetProductMeta } = await load();
    const result = await GetProductMeta(args);

    expect(
      String((result as any)?.description),
      "a one-word description was left as the metadata description",
    ).not.toBe("milk");
    expect(
      String((result as any)?.description),
      "the built fallback sentence does not name the product",
    ).toContain("Test Product");
  });

  it("AC-17 keeps a real description as it is", async () => {
    const real =
      "A properly written product description that runs well past the sixty " +
      "character mark and should therefore be kept exactly as it is.";
    fetchServerData.mockResolvedValueOnce({
      data: { data: metaProduct({ details: real }) },
    } as any);

    const { GetProductMeta } = await load();
    const result = await GetProductMeta(args);

    expect(
      (result as any)?.description,
      "a real product description was replaced by the built fallback sentence",
    ).toBe(real);
  });

  it("uses only the name, brand, category and boutique as keywords, even if the backend sends similar words", async () => {
    fetchServerData.mockResolvedValueOnce({
      data: {
        data: metaProduct({
          brand: "Test Brand",
          category: "Shoes",
          boutique: "Test Shop",
          similar_words: ["sneaker", "trainer"],
        }),
      },
    } as any);

    const { GetProductMeta } = await load();
    const result = await GetProductMeta(args);

    expect((result as any)?.keywords, "the page keywords are not the four product facts").toEqual([
      "Test Product",
      "Test Brand",
      "Shoes",
      "Test Shop",
    ]);
  });

  it("AC-18 falls back to the site image when the product has no picture", async () => {
    fetchServerData.mockResolvedValueOnce({
      data: { data: metaProduct({ images: [] }) },
    } as any);

    const { GetProductMeta } = await load();
    const result = await GetProductMeta(args);

    expect(
      (result as any)?.openGraph?.images?.[0]?.url,
      "a product with no picture did not fall back to the site image",
    ).toBe(`${SITE}/opengraph-image.png`);
  });

  // The metadata used to be kept for an hour while the product details and
  // prices are kept for PRODUCT_REDIS_TTL_SECONDS (2 minutes). A deleted or
  // renamed product kept its old metadata for up to an hour.
  it("keeps the metadata in the cache exactly as long as the product details", async () => {
    fetchServerData.mockResolvedValueOnce({
      data: { data: metaProduct() },
    } as any);

    const { GetProductMeta } = await load();
    await GetProductMeta(args);

    // The spy is typed with no arguments, so the calls are read as any[].
    const metaWrite = (cacheSpies.RedisSet.mock.calls as any[][]).find(
      ([key]) => key === "product-meta-v2-test-product-en-sy",
    );
    expect(metaWrite, "the metadata was not written to the cache").toBeDefined();
    expect(
      metaWrite?.[2],
      `the metadata got its own cache lifetime (${metaWrite?.[2]} s) instead of the product details' default`,
    ).toBeUndefined();
  });

  it("country SY and an encoded name share the metadata entry with sy and the plain name", async () => {
    cacheSpies.RedisGet.mockResolvedValueOnce({ title: "Cached Title" } as any);

    const { GetProductMeta } = await load();
    await GetProductMeta({ ...args, slug: "Roman%C3%A9e-293", country: "SY" });

    expect(cacheSpies.RedisGet, "the metadata read did not use the shared entry").toHaveBeenCalledWith(
      "product-meta-v2-Roman\u00e9e-293-en-sy",
    );
  });

  it("AC-19 serves cached metadata without asking the backend", async () => {
    cacheSpies.RedisGet.mockResolvedValueOnce({ title: "Cached Title" } as any);

    const { GetProductMeta } = await load();
    const result = await GetProductMeta(args);

    expect((result as any)?.title, "the cached metadata was not returned").toBe(
      "Cached Title",
    );
    expect(
      (result as any)?.metaFromRedis,
      "cached metadata was served but reported as freshly built",
    ).toBe(true);
    expect(
      fetchServerData,
      "metadata was already cached, but the backend was asked anyway",
    ).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
describe("GetProductGeneralData", () => {
  it("AC-20 returns the empty shape without asking anything when there is no product id", async () => {
    const { GetProductGeneralData } = await load();
    const result = await GetProductGeneralData({ id: undefined });

    expect(
      result?.total_views,
      "a request with no product id did not return the empty shape",
    ).toBe(0);
    expect(
      esGet,
      "a request with no product id still went to the search server",
    ).not.toHaveBeenCalled();
  });

  // The empty shape must have the same type as the full one. It used to give
  // `recommendation_stats: { stats: [] }` (an object) where the full answer gives
  // an array, so `ProductGeneralProperties` crashed on `.find`, and `tsc` failed
  // on this file.
  it("returns the recommendation stats as an empty list when there is no product id", async () => {
    const { GetProductGeneralData } = await load();
    const result = await GetProductGeneralData({ id: undefined });

    expect(
      result?.recommendation_stats,
      "with no product id the recommendation stats are not a list, so the product page cannot read them",
    ).toEqual([]);
  });

  it("AC-21 turns the star spread into rating groups with their counts", async () => {
    esGetAnswers[product_interactions_index] = {
      _source: { final_rating: 4.5, star_distribution: { star_1: 2, star_5: 7 } },
    };
    esGetAnswers[views_index] = { _source: { view_count: 9 } };
    esSearchAnswers[comments_index] = recommendationAggs(3, 1);

    const { GetProductGeneralData } = await load();
    const result = await GetProductGeneralData({ id: "1001" });

    expect(
      result?.ratingDetails,
      "the star spread was not turned into rating groups with their counts",
    ).toEqual([
      { ratingGroup: "1", count: 2 },
      { ratingGroup: "5", count: 7 },
    ]);
  });

  it("AC-22 counts a product with no view record as zero views, and does not report it", async () => {
    esGetAnswers[product_interactions_index] = {
      _source: { final_rating: 4, star_distribution: {} },
    };
    // A missing view record is an ordinary state. The reader suppresses the
    // report only for a 404, so the rejection has to carry that status —
    // a plain Error would still be reported and this case would fail for the
    // wrong reason.
    esGetAnswers[views_index] = Object.assign(new Error("not found"), {
      statusCode: 404,
    });
    esSearchAnswers[comments_index] = recommendationAggs(0, 0);

    const { GetProductGeneralData } = await load();
    const result = await GetProductGeneralData({ id: "1001" });

    expect(
      result?.total_views,
      "a product with no view record did not count as zero views",
    ).toBe(0);
    expect(
      LogServerError,
      "a product simply having no view record yet was reported as a fault",
    ).not.toHaveBeenCalled();
  });

  it("AC-23 BUG-1: a failed ratings query leaves the fallback figures unreachable", async () => {
    // The ratings query fails while views and recommendations succeed — which
    // is why the search stand-in answers by index rather than by call order.
    esGetAnswers[product_interactions_index] = new Error("search server is down");
    esGetAnswers[views_index] = { _source: { view_count: 9 } };
    esSearchAnswers[comments_index] = recommendationAggs(1, 1);

    const { GetProductGeneralData } = await load();
    const result = await GetProductGeneralData({ id: "1001" });

    // BUG-1. What SHOULD happen: the reader falls back to zeros, so
    // final_rating is 0 and size_analysis is null. What happens: the fallback
    // is built wrapped in a `_source` key while the caller reads the unwrapped
    // shape, so none of those values is reachable and undefined comes through.
    // Fixed in its own ticket; if these start failing, BUG-1 is fixed and this
    // case must be updated.
    expect(
      result?.final_rating,
      "BUG-1 appears fixed: the ratings fallback now reaches the caller as a rating",
    ).toBeUndefined();
    expect(
      result?.size_analysis,
      "BUG-1 appears fixed: the ratings fallback now reaches the caller as a size analysis",
    ).toBeUndefined();
    expect(
      result?.total_views,
      "the views query should be unaffected by a failed ratings query",
    ).toBe(9);
  });
});

// ---------------------------------------------------------------------------
describe("GetRecommendationCountForProduct", () => {
  it("AC-24 works the percentages out from the two totals", async () => {
    esSearchAnswers[comments_index] = recommendationAggs(3, 1);

    const { GetRecommendationCountForProduct } = await load();
    const result = await GetRecommendationCountForProduct({ product_id: "1001" });

    expect(
      result.stats.find((s: any) => s.category === "recommend")?.percentage,
      "the recommend share was not worked out from the two totals",
    ).toBe("75");
    expect(
      result.stats.find((s: any) => s.category === "not_recommend")?.percentage,
      "the not-recommend share was not worked out from the two totals",
    ).toBe("25");
    expect(
      result.total_buyers,
      "the buyer total is not the sum of the two totals",
    ).toBe(4);
  });

  it("AC-25 gives zero rather than dividing by zero when nobody has rated", async () => {
    esSearchAnswers[comments_index] = recommendationAggs(0, 0);

    const { GetRecommendationCountForProduct } = await load();
    const result = await GetRecommendationCountForProduct({ product_id: "1001" });

    expect(
      result.stats.find((s: any) => s.category === "recommend")?.percentage,
      "a product nobody rated did not give a zero recommend share",
    ).toBe("0");
    expect(
      result.total_buyers,
      "a product nobody rated did not give a zero buyer total",
    ).toBe(0);
  });
});

// ---------------------------------------------------------------------------
describe("GetSocialInfoForProduct", () => {
  it("AC-26 gathers likes, comments and shares from their three sources", async () => {
    esGetAnswers[product_interactions_index] = {
      _source: { total_likes: 12, total_comments: 4 },
    };
    esSearchAnswers[share_index] = {
      hits: { hits: [{ _source: { shared_count: 6 } }] },
    };
    esSearchAnswers[user_interactions_index] = { hits: { hits: [] } };
    esCountAnswer = { count: 4 };

    const { GetSocialInfoForProduct } = await load();
    const result = await GetSocialInfoForProduct({ productId: "1001", userId: undefined });

    expect(result.total_likes, "the like count did not come back").toBe(12);
    expect(
      result.total_shares,
      "the share count did not come back from the share index",
    ).toBe(6);
    expect(
      result.total_comments,
      "the comment count did not come back from the comment index",
    ).toBe(4);
  });

  it("AC-27 reads this shopper's like from their most recent interaction", async () => {
    esGetAnswers[product_interactions_index] = {
      _source: { total_likes: 12, total_comments: 4 },
    };
    esSearchAnswers[share_index] = { hits: { hits: [] } };
    // Newest first, as the sort asks for. The older one says the shopper had
    // unliked; only the newest may decide.
    esSearchAnswers[user_interactions_index] = {
      hits: {
        hits: [
          { _source: { status: "active" } },
          { _source: { status: "deleted" } },
        ],
      },
    };
    esCountAnswer = { count: 4 };

    const { GetSocialInfoForProduct } = await load();
    const result = await GetSocialInfoForProduct({ productId: "1001", userId: "77" });

    expect(
      result.is_liked,
      "the shopper's most recent interaction says liked, and the answer says otherwise",
    ).toBe(true);
    // A single-hit fixture would prove only "reads a hit". Newest-first has to
    // have been asked for, or "most recent" is not what was read.
    expect(
      lastUserInteractionQuery?.body?.sort,
      "the interaction search did not ask for newest first, so 'most recent' is not proved",
    ).toEqual([{ interaction_date: { order: "desc" } }]);
  });

  // The product slider and the product footer both await this. A failed
  // comment count used to throw out of it, and the page showed its error
  // screen. Seen on 2026-12-02: a search cluster with no comment index.
  it("still answers when the comment count fails, with zero comments and the other counts kept", async () => {
    esGetAnswers[product_interactions_index] = {
      _source: { total_likes: 12, total_comments: 4 },
    };
    esSearchAnswers[share_index] = {
      hits: { hits: [{ _source: { shared_count: 6 } }] },
    };
    esSearchAnswers[user_interactions_index] = { hits: { hits: [] } };
    esCountAnswer = new Error("index_not_found_exception: no such index [comment index]");

    const { GetSocialInfoForProduct } = await load();
    const result = await GetSocialInfoForProduct({ productId: "1001", userId: undefined }).catch(
      (error: Error) => ({ threw: error.message }),
    );

    expect(
      (result as any).threw,
      "the social info threw when the comment count failed, so the product page breaks",
    ).toBeUndefined();
    expect(
      (result as any).total_comments,
      "a failed comment count must show as zero comments",
    ).toBe(0);
    expect(
      (result as any).total_likes,
      "the like count was lost because the comment count failed",
    ).toBe(12);
    expect(
      (result as any).total_shares,
      "the share count was lost because the comment count failed",
    ).toBe(6);
    expect(
      LogServerError,
      "the failed comment count was not reported",
    ).toHaveBeenCalledWith(
      expect.objectContaining({ id: "1001", scenario: expect.stringContaining("GetSocialInfoForProduct") }),
    );
  });
});

// ---------------------------------------------------------------------------
describe("GetProductCommentsCount", () => {
  it("AC-28 leaves out deleted comments and order ratings, shown by the query sent", async () => {
    esCountAnswer = { count: 7 };

    const { GetProductCommentsCount } = await load();
    const result = await GetProductCommentsCount({ productId: "1001" });

    expect(result.total, "the comment count did not come back").toBe(7);
    // The count itself comes from the stand-in, so asserting 7 proves nothing
    // about what was excluded. The query is the only evidence.
    const mustNot = lastCountQuery?.query?.bool?.must_not ?? [];
    expect(
      mustNot,
      "the comment count did not exclude deleted comments",
    ).toContainEqual({ term: { status: "deleted" } });
    expect(
      mustNot,
      "the comment count did not exclude order ratings",
    ).toContainEqual({ exists: { field: "order_details_id" } });
    expect(
      lastCountQuery?.index,
      "the comment count asked the wrong index",
    ).toBe(comments_index);
  });
});

// ---------------------------------------------------------------------------
describe("GetProductStoriesData", () => {
  const storiesReply = (stories: any[]) => ({
    data: { data: { data: stories } },
  });

  // L-8 (stories readiness): the row guessed "no more pages" from a short page.
  // The QA filter can shorten a page, so the backend's own answer must decide.
  it("says whether the backend has another page of product stories", async () => {
    fetchServerData.mockResolvedValueOnce({
      data: { data: { data: [], next_page_url: "https://stories.example/p?page=2" } },
    } as any);
    fetchServerData.mockResolvedValueOnce({ data: { data: { data: [], next_page_url: null } } } as any);

    const { GetProductStoriesData } = await load();
    const first = await GetProductStoriesData({ page: 1, productId: "1001" });
    const last = await GetProductStoriesData({ page: 2, productId: "1001" });

    expect((first as any).has_more, "the backend has page 2, but the reader did not say so").toBe(true);
    expect((last as any).has_more, "the backend has no next page, but the reader said there is one").toBe(false);
  });

  it("AC-29 sends the stories credential when the shopper has one", async () => {
    headers.__reset({
      cookies: { [COOKIE_NAMES.STORIES_TOKEN]: "stories-credential-for-tests" },
    });
    fetchServerData.mockResolvedValueOnce(storiesReply([]) as any);

    const { GetProductStoriesData } = await load();
    await GetProductStoriesData({ page: 1, productId: "1001" });

    expect(
      fetchServerData.mock.calls[0]?.[0]?.headers?.Authorization,
      "a signed-in shopper's stories request went out with no credential",
    ).toBeDefined();
  });

  it("AC-29 sends no credential for a guest", async () => {
    fetchServerData.mockResolvedValueOnce(storiesReply([]) as any);

    const { GetProductStoriesData } = await load();
    await GetProductStoriesData({ page: 1, productId: "1001" });

    expect(
      fetchServerData.mock.calls[0]?.[0]?.headers?.Authorization,
      "a guest's stories request carried a credential it should not have",
    ).toBeUndefined();
  });

  // ── BUG-1 — the product page's story reader and the test-data filter ──────
  //
  // A story is marked as test data by its LINK HOST (`utils/qaStoryFilter.ts`),
  // and five readers in this app show story feeds. Four of them drop those
  // stories before anybody sees them:
  //
  //   components/Home/Stories/StoriesBarClient.tsx
  //   components/Home/Stories/StoriesPaginationWrapper.tsx
  //   serverRequests/stories.ts
  //   services/story.ts
  //
  // `GetProductStoriesData` was the fifth and did not, so a test story attached
  // to a product was served to every visitor of that product's page, a guest
  // included. Found by the seller-story browser journey.
  //
  // The viewer is read the same way `serverRequests/stories.ts` reads it: from
  // the HttpOnly `User-Data` cookie, which nothing in the page can forge.

  it("BUG-1 hides a test story from a viewer who is not on the allow-list", async () => {
    process.env.NEXT_PUBLIC_QA_STORY_VIEWER_PHONES = "999000000001";
    seedVerifiedShopper(); // phone "verified-shopper" — not on the list above

    fetchServerData.mockResolvedValueOnce(
      storiesReply([
        {
          id: 1,
          stories: [{ link: "https://qa-test.trydos.tech/e2e/x/photo" }],
        },
      ]) as any,
    );

    const { GetProductStoriesData } = await load();
    const result = await GetProductStoriesData({ page: 1, productId: "1001" });

    expect(
      result.data,
      "the product page served a test story to a viewer who is not on the QA allow-list, so test content reaches a real customer. Four other readers of a story feed drop it; this one did not",
    ).toEqual([]);
  });

  it("BUG-1 still shows a test story to a viewer who IS on the allow-list", async () => {
    process.env.NEXT_PUBLIC_QA_STORY_VIEWER_PHONES = "999000000001";
    headers.__reset({
      cookies: {
        [COOKIE_NAMES.USER_DATA]: encodeURIComponent(
          JSON.stringify({ phone: "999000000001" }),
        ),
      },
    });

    fetchServerData.mockResolvedValueOnce(
      storiesReply([
        {
          id: 1,
          stories: [{ link: "https://qa-test.trydos.tech/e2e/x/photo" }],
        },
      ]) as any,
    );

    const { GetProductStoriesData } = await load();
    const result = await GetProductStoriesData({ page: 1, productId: "1001" });

    // Without this the case above could be satisfied by dropping every story,
    // which would break the feature for the people who need to see it.
    expect(
      result.data,
      "an allow-listed tester can no longer see the test story on the product page, so the filter is dropping stories for everybody rather than hiding them from customers",
    ).toHaveLength(1);
  });

  it("BUG-1 leaves an ordinary story alone", async () => {
    process.env.NEXT_PUBLIC_QA_STORY_VIEWER_PHONES = "999000000001";
    seedVerifiedShopper();

    fetchServerData.mockResolvedValueOnce(
      storiesReply([
        { id: 7, stories: [{ link: "https://trydos.com/sale", photo_path: "a.jpg" }] },
      ]) as any,
    );

    const { GetProductStoriesData } = await load();
    const result = await GetProductStoriesData({ page: 1, productId: "1001" });

    expect(
      result.data,
      "a real seller's story was dropped from the product page, so the filter is catching more than test data",
    ).toHaveLength(1);
  });

  it("AC-30 gives empty lists when the stories request is refused", async () => {
    fetchServerData.mockResolvedValueOnce(refusedEnvelope() as any);

    const { GetProductStoriesData } = await load();
    const result = await GetProductStoriesData({ page: 1, productId: "1001" });

    expect(
      result.data,
      "a refused stories request did not give an empty list",
    ).toEqual([]);
    expect(
      result.stories,
      "a refused stories request did not give an empty story list",
    ).toEqual([]);
  });

  it("AC-31 marks a group as new when any story in it is unseen", async () => {
    fetchServerData.mockResolvedValueOnce(
      storiesReply([
        {
          id: 1,
          stories: [{ is_seen: true, photo_path: "a.jpg" }, { is_seen: false }],
        },
      ]) as any,
    );

    const { GetProductStoriesData } = await load();
    const result = await GetProductStoriesData({ page: 1, productId: "1001" });

    expect(
      result.stories[0]?.has_new,
      "a group holding an unseen story was not marked as new",
    ).toBe(true);
  });

  it("AC-31 leaves a group unmarked when every story in it is seen", async () => {
    fetchServerData.mockResolvedValueOnce(
      storiesReply([
        { id: 1, stories: [{ is_seen: true, photo_path: "a.jpg" }] },
      ]) as any,
    );

    const { GetProductStoriesData } = await load();
    const result = await GetProductStoriesData({ page: 1, productId: "1001" });

    expect(
      result.stories[0]?.has_new,
      "a group whose stories were all seen was still marked as new",
    ).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// The failure paths the cases above do not reach.
describe("the product readers when a search source fails", () => {
  it("reports a view-count failure that is not a missing record, and counts zero views", async () => {
    esGetAnswers[product_interactions_index] = { _source: { final_rating: 4, star_distribution: {} } };
    esGetAnswers[views_index] = Object.assign(new Error("cluster busy"), { meta: { statusCode: 503 } });
    esSearchAnswers[comments_index] = recommendationAggs(0, 0);

    const { GetProductGeneralData } = await load();
    const result = await GetProductGeneralData({ id: "1001" });

    expect(result?.total_views, "a failed view count did not count as zero").toBe(0);
    expect(
      LogServerError.mock.calls.map((call: any[]) => call[0]?.type),
      "a real view-count failure was not reported",
    ).toContain("getProductViewsQuery (elastic) failed");
  });

  it("answers zero recommendations, and reports it, when the recommendation count fails", async () => {
    esGetAnswers[product_interactions_index] = { _source: {} };
    esGetAnswers[views_index] = { _source: { view_count: 1 } };
    esSearchAnswers[comments_index] = new Error("comments index down");

    const { GetProductGeneralData } = await load();
    const result = await GetProductGeneralData({ id: "1001" });

    expect(result?.product_id, "a failed recommendation count removed the general data").toBe("1001");
    expect(
      result?.recommendation_stats?.map((s: any) => s.percentage),
      "a failed recommendation count should answer zero for both bars",
    ).toEqual(["0", "0"]);
    expect(result?.total_buyers, "a failed recommendation count should answer no buyers").toBe(0);
    expect(
      LogServerError.mock.calls.map((call: any[]) => call[0]?.scenario),
      "the failed recommendation count was not reported",
    ).toContain("Error In GetRecommendationCountForProduct in serverRequest/product");
  });

  it("treats an unreadable profile cookie as not a tester when reading product stories", async () => {
    headers.__reset({ cookies: { [COOKIE_NAMES.USER_DATA]: "%7Bnot-json" } });
    fetchServerData.mockResolvedValueOnce({ data: { data: { data: [] } } } as any);

    const { GetProductStoriesData } = await load();
    const result = await GetProductStoriesData({ page: 1, productId: "1001" });

    expect(result.stories, "an unreadable profile cookie broke the story reader").toEqual([]);
  });

  it("falls back to zero likes and no shares, and reports both, when those sources fail", async () => {
    esGetAnswers[product_interactions_index] = new Error("interactions down");
    esSearchAnswers[share_index] = new Error("shares down");
    esCountAnswer = { count: 2 };

    const { GetSocialInfoForProduct } = await load();
    const result = await GetSocialInfoForProduct({ productId: "1001", userId: undefined });

    expect(result, "the fallback social figures are wrong").toEqual({
      total_likes: 0,
      is_liked: false,
      total_comments: 2,
      total_shares: null,
    });
    const scenarios = LogServerError.mock.calls.map((call: any[]) => call[0]?.scenario);
    expect(scenarios, "the failed like read was not reported").toContain(
      "Error In getProductInteractions in serverRequest/product",
    );
    expect(scenarios, "the failed share read was not reported").toContain(
      "Error In getProductSharedCountFromElasticsearch in serverRequest/product",
    );
  });
});
