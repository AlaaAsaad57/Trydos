// The two intercepted routes in the @modal slot: the filters overlay and the
// product overlay.
import { beforeEach, describe, expect, it, vi } from "vitest";

const spies = vi.hoisted(() => ({
  GetProductMeta: vi.fn(),
  GetGlobalProduct: vi.fn(),
  GetProductPriceQtyDetails: vi.fn(),
}));

vi.mock("next/root-params", () => ({ lang: async () => "sy-en" }));
vi.mock("serverRequests/product", () => ({
  GetProductMeta: (...a: unknown[]) => spies.GetProductMeta(...a),
  GetGlobalProduct: (...a: unknown[]) => spies.GetGlobalProduct(...a),
  GetProductPriceQtyDetails: (...a: unknown[]) => spies.GetProductPriceQtyDetails(...a),
}));
vi.mock("components/Listing/FiltersPageContent", () => ({ default: () => null }));
vi.mock("components/Product/ProductPageContent", () => ({ default: () => null }));
vi.mock("components/global/NotFoundRedirect", () => ({ default: () => null }));

import FiltersPageContent from "components/Listing/FiltersPageContent";
import ProductPageContent from "components/Product/ProductPageContent";
import InterceptedFiltersPage from "app/(client)/[lang]/@modal/(.)filters/[[...filters]]/page";
import InterceptedProductPage from "app/(client)/[lang]/@modal/(.)products/[productId]/page";

beforeEach(() => {
  vi.clearAllMocks();
  spies.GetProductMeta.mockResolvedValue({ title: "Shoe" });
  spies.GetGlobalProduct.mockResolvedValue({ id: 1 });
  spies.GetProductPriceQtyDetails.mockResolvedValue({ id: 1 });
});

describe("the filters overlay", () => {
  it("renders the filters content marked as intercepted, with the sort and search", async () => {
    const tree: any = await InterceptedFiltersPage({
      params: Promise.resolve({ filters: ["colors", "red"] }),
      searchParams: Promise.resolve({ sort: "new", search: "shoe" }),
    });

    expect(tree.type, "the overlay does not render the filters content").toBe(FiltersPageContent);
    expect(tree.props, "the overlay did not pass the filters, sort, search and intercepted flag").toEqual({
      params: { filters: ["colors", "red"] },
      sort: "new",
      search: "shoe",
      intercepted: true,
    });
  });

  it("passes no sort or search when there is no query", async () => {
    const tree: any = await InterceptedFiltersPage({ params: Promise.resolve({}), searchParams: Promise.resolve(null) });

    expect(tree.props.sort, "a missing sort was passed on").toBeUndefined();
    expect(tree.props.search, "a missing search was passed on").toBeUndefined();
  });
});

// A tap used to wait for the meta read before this page rendered anything, and
// only then start the product reads inside the content: three server round
// trips in a row before the URL could change. The page now starts the three
// reads together and renders at once; the content checks the meta read before
// it draws (see ProductPageContent), so a missing product still never paints.
describe("the product overlay", () => {
  const args = (searchParams: Record<string, unknown> | null = { color: "red" }) => ({
    params: Promise.resolve({ productId: "shoe" }),
    searchParams: Promise.resolve(searchParams),
  });

  it("renders the product content at once and hands it the running product check", async () => {
    const tree: any = await InterceptedProductPage(args());

    expect(spies.GetProductMeta, "the product was not checked in the locale").toHaveBeenCalledWith({
      country: "sy",
      language: "en",
      slug: "shoe",
      searchParams: { color: "red" },
    });
    expect(tree.type, "the overlay does not render the product content").toBe(ProductPageContent);
    expect(tree.props.searchParams, "the query was not passed on").toEqual({ color: "red" });
    expect(tree.props.intercepted, "the content was not told it sits in the overlay slot, so it would try a server redirect that cannot move the browser").toBe(true);
    await expect(tree.props.meta, "the content was not handed the product check").resolves.toEqual({ title: "Shoe" });
  });

  it("starts the product reads beside the product check, in the locale", async () => {
    const tree: any = await InterceptedProductPage(args());

    const read = { slug: "shoe", language: "en", country: "sy" };
    expect(spies.GetGlobalProduct, "the product record read did not start with the page").toHaveBeenCalledWith(read);
    expect(spies.GetProductPriceQtyDetails, "the price read did not start with the page").toHaveBeenCalledWith(read);
    await expect(tree.props.globalPromise, "the content was not handed the product record read").resolves.toEqual({ id: 1 });
    await expect(tree.props.qtyPromise, "the content was not handed the price read").resolves.toEqual({ id: 1 });
  });

  it("does not wait for the product check before rendering", async () => {
    // A check that never answers. The page must still render.
    spies.GetProductMeta.mockReturnValue(new Promise(() => {}));

    const tree: any = await Promise.race([
      InterceptedProductPage(args()),
      new Promise((resolve) => setTimeout(() => resolve("still waiting"), 300)),
    ]);

    expect(tree, "the overlay waited for the product check before rendering its frame, so the URL cannot change until the server has answered").not.toBe("still waiting");
    expect(tree.type, "the overlay does not render the product content").toBe(ProductPageContent);
  });

  it("uses an empty query when there is none", async () => {
    const tree: any = await InterceptedProductPage(args(null));

    expect(tree.props.searchParams, "a missing query was not replaced by an empty one").toEqual({});
  });
});
