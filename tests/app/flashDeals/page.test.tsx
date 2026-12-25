// The /flashDeals listing page (server component) and its metadata.
// The cases are shared with /featured — see ../listingPageHarness.tsx.
import { vi } from "vitest";

import { listingPageCases, type ListingSpies } from "../listingPageHarness";

const spies = vi.hoisted(() => ({
  props: {} as Record<string, any>,
  getProductsAndFiltersFromElastic: vi.fn(),
  fetchCurrency: vi.fn(),
  generateMetadataForListing: vi.fn(),
  LogServerError: vi.fn(),
  parseFiltersFromParams: vi.fn(),
  lang: { current: "sy-en" },
}));

vi.mock("next/root-params", () => ({ lang: async () => spies.lang.current }));
// Server code (`server-only`): the listing screen calls it, and no case here does.
vi.mock("serverRequests/Search", () => ({ GetSearchSuggestion: vi.fn() }));
vi.mock("serverRequests", () => ({ fetchCurrency: (...a: unknown[]) => spies.fetchCurrency(...a) }));
vi.mock("services/elastic/elasticSearch", () => ({
  getListingPrices: async () => null,
  getProductsAndFiltersFromElastic: (...a: unknown[]) => spies.getProductsAndFiltersFromElastic(...a),
}));
vi.mock("serverRequests/meta/listing", () => ({
  generateMetadataForListing: (...a: unknown[]) => spies.generateMetadataForListing(...a),
}));
vi.mock("utils/serverErrorReporter", () => ({ LogServerError: (...a: unknown[]) => spies.LogServerError(...a) }));
vi.mock("utils/server", async () => {
  const helpers = await vi.importActual<typeof import("utils/server/helpers")>("utils/server/helpers");
  return { ...helpers, translateFunction: (key: string) => key };
});
vi.mock("utils/server/helpers", async (importOriginal) => {
  const helpers = await importOriginal<typeof import("utils/server/helpers")>();
  spies.parseFiltersFromParams.mockImplementation(helpers.parseFiltersFromParams);
  return { ...helpers, parseFiltersFromParams: (...a: [string[]]) => spies.parseFiltersFromParams(...a) };
});

listingPageCases(
  "flashDeals",
  () => import("app/(client)/[lang]/flashDeals/[[...filters]]/page") as any,
  spies as unknown as ListingSpies,
);
