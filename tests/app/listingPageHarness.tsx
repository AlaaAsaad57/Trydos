// Shared cases for the two listing pages that differ only in which flag they
// set: /featured (featured: true) and /flashDeals (flashdeal: true).
//
// This file holds the cases, not the mocks. `vi.mock` is hoisted per test file,
// so each test file registers the same mocks itself (see featured/page.test.tsx)
// and hands its spies in here.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { cacheSpies } from "../mocks/serverRequests";
import { navigationSpies } from "../mocks/nextNavigation";

export type ListingSpies = {
  /** What the page handed to the filter sheet and to the listing screen. */
  props: Record<string, any>;
  getProductsAndFiltersFromElastic: ReturnType<typeof vi.fn>;
  fetchCurrency: ReturnType<typeof vi.fn>;
  generateMetadataForListing: ReturnType<typeof vi.fn>;
  LogServerError: ReturnType<typeof vi.fn>;
  parseFiltersFromParams: ReturnType<typeof vi.fn>;
  lang: { current: string };
};

type PageModule = {
  default: (args: any) => Promise<any>;
  generateMetadata: (args: any) => Promise<any>;
};

/** The first element anywhere in a returned tree that was given this prop. */
function withProp(node: any, name: string): any {
  if (!node || typeof node !== "object") return undefined;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = withProp(child, name);
      if (found) return found;
    }
    return undefined;
  }
  if (!node.props) return undefined;
  return name in node.props ? node : withProp(Object.values(node.props), name);
}

export function listingPageCases(
  route: "featured" | "flashDeals",
  load: () => Promise<PageModule>,
  spies: ListingSpies,
) {
  const flags =
    route === "featured"
      ? { featured: true, flashdeal: false }
      : { featured: false, flashdeal: true };

  const args = (filters?: string[], searchParams: Record<string, unknown> | null = {}) => ({
    params: Promise.resolve({ filters }),
    searchParams: Promise.resolve(searchParams),
  });

  /** The page hands its work to the shared listing content; this runs that content. */
  const content = async (filters?: string[], searchParams: Record<string, unknown> | null = {}) => {
    const { default: Page } = await load();
    const page = await Page(args(filters, searchParams));
    return page.type(page.props);
  };

  const renderPage = async (filters?: string[], searchParams: Record<string, unknown> | null = {}) => {
    const tree = await content(filters, searchParams);
    spies.props.sheet = withProp(tree, "filtersPromise").props;
    const body = withProp(tree, "filtersDataPromise");
    spies.props.listing = withProp(await body.type(body.props), "serverSort").props;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of Object.keys(spies.props)) delete spies.props[key];
    spies.lang.current = "sy-en";
    spies.getProductsAndFiltersFromElastic.mockResolvedValue({ products: [] });
    spies.fetchCurrency.mockResolvedValue({ data: { code: "USD", exchange_rate: 1 } });
    spies.generateMetadataForListing.mockResolvedValue({ title: "Listing" });
    cacheSpies.getCurrencyFromCache.mockResolvedValue(null);
  });

  describe(`the ${route} page metadata`, () => {
    it("returns the listing metadata for the search text", async () => {
      const { generateMetadata } = await load();

      const metadata = await generateMetadata(args(["colors", "red"], { search: "shoe" }));

      expect(metadata, "the listing metadata was not returned").toEqual({ title: "Listing" });
      expect(spies.generateMetadataForListing.mock.calls[0][0], "the metadata was not built for this route and search").toMatchObject({
        routeBase: route,
        searchText: "shoe",
      });
    });

    it("returns an empty list and reports when the metadata cannot be built", async () => {
      spies.generateMetadataForListing.mockRejectedValue(new Error("meta down"));
      const { generateMetadata } = await load();

      const metadata = await generateMetadata(args(undefined, null));

      expect(metadata, "a failed metadata build did not fall back to an empty list").toEqual([]);
      expect(spies.LogServerError, "the failed metadata build was not reported").toHaveBeenCalled();
    });
  });

  describe(`the ${route} page`, () => {
    it("moves a legacy search path to ?search= with a permanent redirect", async () => {
      const { default: Page } = await load();

      await expect(Page(args(["search", "red"], { sort: "new" })), "the legacy search path was not redirected").rejects.toThrow();
      expect(navigationSpies.permanentRedirect, "the legacy search path went to the wrong place").toHaveBeenCalledWith(
        `/sy-en/${route}?sort=new&search=red`,
      );
    });

    it(`asks Elasticsearch for ${route} products only, with the sort and search`, async () => {
      await renderPage(["boutiques", "b1", "prices", "10-20,30"], { sort: "price_asc", search: "shoe" });

      const asked = spies.getProductsAndFiltersFromElastic.mock.calls[0][0];
      expect(asked, "the listing was not asked for this route's products").toMatchObject({
        country: "sy",
        language_code: "en",
        limit: 10,
        sort: "price_asc",
        filters: { ...flags, search_text: "shoe", boutiques: ["b1"], prices: [10, 20, 30] },
      });
      expect(spies.props.listing, "the listing screen did not get the sort, the search and this route's filters").toMatchObject({
        kind: route,
        lang: "sy-en",
        serverSort: "price_asc",
        serverSearch: "shoe",
        filters: { ...flags, search_text: "shoe", boutiques: ["b1"], prices: [10, 20, 30] },
      });
      expect(spies.props.sheet.parsedFilters, "the filter widget did not get this route's flags").toMatchObject(flags);
    });

    it("ignores a search that is not text, and hands the Arabic address and words to the screen", async () => {
      spies.lang.current = "iq-ar";
      await renderPage(["colors", "red"], { search: ["not", "a", "string"] });

      expect(spies.props.listing.lang, "the screen did not get the Arabic address, which turns it right to left").toBe("iq-ar");
      expect(Object.keys(spies.props.listing.dictionary), "the Arabic screen got no translated words").not.toEqual([]);
      expect(
        spies.getProductsAndFiltersFromElastic.mock.calls[0][0].filters.search_text,
        "a page with no search text still sent one",
      ).toBeUndefined();
    });

    it("takes the search from a search_text path filter when there is no ?search=", async () => {
      spies.parseFiltersFromParams.mockReturnValueOnce({ search_text: ["bag"] });

      await renderPage(["x"]);

      expect(spies.props.listing.serverSearch, "the path search text was not used").toBe("bag");
    });

    it("reads the currency from the cache when it is stored as text", async () => {
      cacheSpies.getCurrencyFromCache.mockResolvedValue(JSON.stringify({ code: "IQD" }) as any);

      await renderPage();

      await expect(spies.props.sheet.currencyPromise, "the cached text currency was not used").resolves.toMatchObject({
        code: "IQD",
        redis: true,
      });
    });

    it("reads the currency from the cache when it is stored as an object", async () => {
      cacheSpies.getCurrencyFromCache.mockResolvedValue({ code: "TRY", exchange_rate: 30 } as any);

      await renderPage();

      await expect(spies.props.sheet.currencyPromise, "the cached currency was not used").resolves.toMatchObject({
        code: "TRY",
        exchange_rate: 30,
        redis: true,
      });
      expect(spies.fetchCurrency, "the currency was fetched although it was cached").not.toHaveBeenCalled();
    });

    it("fetches and stores the currency when the cache has none", async () => {
      await renderPage();

      await expect(spies.props.sheet.currencyPromise, "the fetched currency was not used").resolves.toMatchObject({
        code: "USD",
        exchange_rate: 1,
        redis: false,
      });
      expect(cacheSpies.StoreCurrency, "the fetched currency was not stored").toHaveBeenCalledWith("sy", {
        code: "USD",
        exchange_rate: 1,
      });
    });

    it("gives no currency and reports when the currency cannot be read", async () => {
      spies.fetchCurrency.mockRejectedValue(new Error("currency down"));

      await renderPage();

      await expect(spies.props.sheet.currencyPromise, "a failed currency read did not give nothing").resolves.toBeUndefined();
      expect(spies.LogServerError, "the failed currency read was not reported").toHaveBeenCalled();
    });

    it("reports and rethrows an error while building the page", async () => {
      spies.parseFiltersFromParams.mockImplementationOnce(() => {
        throw new Error("bad filters");
      });

      await expect(content(["x"]), "a page build error was swallowed").rejects.toThrow("bad filters");
      expect(spies.LogServerError, "the page build error was not reported").toHaveBeenCalled();
    });

    it("wraps a thrown value that is not an Error", async () => {
      spies.parseFiltersFromParams.mockImplementationOnce(() => {
        throw "plain";
      });

      await expect(content(["x"]), "a thrown string was not turned into an Error").rejects.toThrow("plain");
    });
  });
}
