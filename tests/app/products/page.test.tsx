// The product page (server component) and its metadata.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { navigationSpies } from "../../mocks/nextNavigation";
import { cacheSpies } from "../../mocks/serverRequests";

const spies = vi.hoisted(() => ({
  GetProductMeta: vi.fn(),
  GetGlobalProduct: vi.fn(),
  GetProductPriceQtyDetails: vi.fn(),
  LogServerError: vi.fn(),
}));

vi.mock("next/root-params", () => ({ lang: async () => "sy-en" }));
vi.mock("serverRequests/product", () => ({
  GetProductMeta: (...a: unknown[]) => spies.GetProductMeta(...a),
  GetGlobalProduct: (...a: unknown[]) => spies.GetGlobalProduct(...a),
  GetProductPriceQtyDetails: (...a: unknown[]) => spies.GetProductPriceQtyDetails(...a),
}));
vi.mock("utils/serverErrorReporter", () => ({ LogServerError: (...a: unknown[]) => spies.LogServerError(...a) }));
vi.mock("components/Product/ProductPageContent", () => ({ default: () => null }));

import ProductPageContent from "components/Product/ProductPageContent";
import Page, { generateMetadata } from "app/(client)/[lang]/products/[productId]/page";

const args = (searchParams: Record<string, unknown> | null = { color: "red" }) => ({
  params: Promise.resolve({ productId: "shoe" }),
  searchParams: Promise.resolve(searchParams),
});

beforeEach(() => {
  vi.clearAllMocks();
  spies.GetProductMeta.mockResolvedValue({ title: "Shoe" });
});

describe("the product page metadata", () => {
  it("returns the product metadata and writes no left-over copy", async () => {
    const metadata = await generateMetadata(args());

    expect(metadata, "the product metadata was not returned").toEqual({ title: "Shoe" });
    expect(spies.GetProductMeta, "the metadata was not asked for this product and locale").toHaveBeenCalledWith({
      country: "sy",
      language: "en",
      slug: "shoe",
      searchParams: { color: "red" },
    });
    // The product reader already caches the metadata under its own name. The
    // page's second copy ("<slug>-<locale>") has had no reader since 2026-01-03.
    expect(
      cacheSpies.RedisSet,
      "the page still wrote the left-over metadata copy that nothing reads",
    ).not.toHaveBeenCalled();
  });

  it("returns empty metadata for a product that does not exist", async () => {
    spies.GetProductMeta.mockResolvedValue({ productNotFound: true });

    expect(await generateMetadata(args()), "a missing product did not get empty metadata").toEqual({});
    expect(cacheSpies.RedisSet, "a missing product was cached").not.toHaveBeenCalled();
  });

  it.each([
    ["an error answer", { error: "backend down" }],
    ["no answer", undefined],
  ])("returns empty metadata and reports for %s", async (_label, answer) => {
    spies.GetProductMeta.mockResolvedValue(answer);

    expect(await generateMetadata(args()), `${_label} did not get empty metadata`).toEqual({});
    expect(spies.LogServerError, `${_label} was not reported`).toHaveBeenCalled();
  });

  // The error is filed under the /featured page, copied from the listing
  // pages: a product metadata failure is reported against the wrong route.
  it("BUG-app-3: a product metadata failure is reported against the product route", async () => {
    spies.GetProductMeta.mockResolvedValue({ error: "backend down" });

    await generateMetadata(args());

    expect(spies.LogServerError.mock.calls[0][1], "the failure is not filed under the product route").toBe(
      "/sy-en/products/shoe",
    );
  });
});

describe("the product page", () => {
  beforeEach(() => {
    spies.GetGlobalProduct.mockResolvedValue({ id: 1 });
    spies.GetProductPriceQtyDetails.mockResolvedValue({ id: 1 });
  });

  it("renders the product content with the route and query", async () => {
    const tree: any = await Page(args());

    expect(tree.type, "the page did not render the product content").toBe(ProductPageContent);
    expect(tree.props, "the product content did not get the route and query").toMatchObject({
      params: { productId: "shoe" },
      searchParams: { color: "red" },
    });
    expect(tree.props.meta, "the page checked the product itself, so the content must not be handed a second check").toBeUndefined();
  });

  // The product record and price reads used to start inside the content, after
  // the meta check had answered: three server round trips in a row on every
  // direct visit. The page now starts them before it awaits the check.
  it("starts the product reads before the meta check has answered, and hands them on", async () => {
    let answerMeta: (value: unknown) => void = () => {};
    spies.GetProductMeta.mockReturnValue(new Promise((resolve) => { answerMeta = resolve; }));

    const pending = Page(args());
    await new Promise((resolve) => setTimeout(resolve, 0));

    const read = { slug: "shoe", language: "en", country: "sy" };
    expect(spies.GetGlobalProduct, "the product record read waited for the meta check").toHaveBeenCalledWith(read);
    expect(spies.GetProductPriceQtyDetails, "the price read waited for the meta check").toHaveBeenCalledWith(read);

    answerMeta({ title: "Shoe" });
    const tree: any = await pending;
    await expect(tree.props.globalPromise, "the content was not handed the product record read").resolves.toEqual({ id: 1 });
    await expect(tree.props.qtyPromise, "the content was not handed the price read").resolves.toEqual({ id: 1 });
  });

  it("still renders when the metadata read failed, with an empty query", async () => {
    spies.GetProductMeta.mockResolvedValue(undefined);

    const tree: any = await Page(args(null));

    expect(tree.props.searchParams, "a missing query was not replaced by an empty one").toEqual({});
    expect(spies.GetProductMeta.mock.calls[0][0].searchParams, "the metadata read did not get an empty query").toEqual({});
  });

  it("redirects home with a message when the product does not exist", async () => {
    spies.GetProductMeta.mockResolvedValue({ productNotFound: true });

    await expect(Page(args()), "a missing product did not redirect").rejects.toThrow();
    expect(navigationSpies.redirect, "a missing product went to the wrong place").toHaveBeenCalledWith(
      "/sy-en?message=product_not_found",
    );
  });

  // The metadata and the product record are cached under separate keys. For a
  // product just deleted, the metadata can still say "found" while the record
  // read already gets the backend's 404. The page drew an empty product.
  it("redirects home when the metadata is still cached but the product record is gone", async () => {
    spies.GetProductMeta.mockResolvedValue({ title: "Shoe" });
    spies.GetGlobalProduct.mockResolvedValue({ productNotFound: true });

    await expect(Page(args()), "a deleted product with cached metadata did not redirect").rejects.toThrow();
    expect(navigationSpies.redirect, "a deleted product with cached metadata went to the wrong place").toHaveBeenCalledWith(
      "/sy-en?message=product_not_found",
    );
  });

  it("still renders when the product record read raised, as it did before", async () => {
    spies.GetGlobalProduct.mockReturnValue(Promise.reject(new Error("cache is down")));

    const tree: any = await Page(args());

    expect(tree.type, "a raising product record read stopped the page from rendering").toBe(ProductPageContent);
    expect(navigationSpies.redirect, "a raising product record read was taken as a missing product").not.toHaveBeenCalled();
    await expect(tree.props.globalPromise, "the content was not handed the page's own product record read").rejects.toThrow("cache is down");
  });
});
