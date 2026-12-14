// The product page body. It starts the product, price, setting and currency
// reads once, and hands the same promises to every streamed section, so a
// product page makes each request one time only.
import { beforeEach, describe, expect, it, vi } from "vitest";

const GetGlobalProduct = vi.fn();
const GetProductPriceQtyDetails = vi.fn();
const GetStarttingSetting = vi.fn();
const getCurrency = vi.fn();

vi.mock("serverRequests/product", () => ({
  GetGlobalProduct: (...args: any[]) => GetGlobalProduct(...args),
  GetProductPriceQtyDetails: (...args: any[]) => GetProductPriceQtyDetails(...args),
}));
vi.mock("serverRequests", () => ({
  GetStarttingSetting: (...args: any[]) => GetStarttingSetting(...args),
  getCurrency: (...args: any[]) => getCurrency(...args),
}));

// Every section is its own unit with its own test; here they only receive props.
vi.mock("components/products/ProductBackButton", () => ({ default: () => null }));
vi.mock("components/Server/product/ProductPhotoSliderWrapper", () => ({ default: () => null }));
vi.mock("components/Server/product/ProductExtendedSliderWrapper", () => ({ default: () => null }));
vi.mock("components/Server/product/ProductNameAndBrand", () => ({ default: () => null }));
vi.mock("components/Server/product/ProductDetailsTextWrapper", () => ({ default: () => null }));
vi.mock("components/Server/product/ProductGeneralPropertiesWrapper", () => ({ default: () => null }));
vi.mock("components/Server/product/ProductFeaturesWrapper", () => ({ default: () => null }));
vi.mock("components/Server/product/ProductDescriptorsWrapper", () => ({ default: () => null }));
vi.mock("components/Server/product/ProductColorsWrapper", () => ({ default: () => null }));
vi.mock("components/Server/product/ProductExpectedDeleiveryWrapper", () => ({ default: () => null }));
vi.mock("components/products/FreeShippingOption", () => ({ default: () => null }));
vi.mock("components/products/FreeReturnBadge", () => ({ default: () => null }));
vi.mock("components/Server/product/ProductStoriesWrapper", () => ({ default: () => null }));
vi.mock("components/Server/product/ProductBuyersComment/ProductBuyersCommentsWrapper", () => ({ default: () => null }));
vi.mock("components/Server/product/ProductSizesWrapper", () => ({ default: () => null }));
vi.mock("components/Server/product/ProductSizeReviews", () => ({ default: () => null }));
vi.mock("components/Server/product/ProductFAQSection/ProductFaqSectionWrapper", () => ({ default: () => null }));
vi.mock("components/Product/ProductFooter", () => ({ default: () => null }));
vi.mock("components/Server/product/RelatedProductsSection", () => ({ default: () => null }));
vi.mock("components/Product/ProductTapSkeleton", () => ({ default: () => null }));

import NotFoundRedirect from "components/global/NotFoundRedirect";
import ProductPageContent from "components/Product/ProductPageContent";
import { navigationSpies } from "../../mocks/nextNavigation";

/** The first element anywhere in the returned tree that the test is asked about. */
function findElement(node: any, matches: (element: any) => boolean): any {
  if (!node || typeof node !== "object") return undefined;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child, matches);
      if (found) return found;
    }
    return undefined;
  }
  if (!node.props) return undefined;
  if (matches(node)) return node;
  return findElement(Object.values(node.props), matches);
}

/** The first value of a prop with this name anywhere in the returned tree. */
function findProp(node: any, name: string): any {
  if (!node || typeof node !== "object") return undefined;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findProp(child, name);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  if (!node.props) return undefined;
  if (name in node.props) return node.props[name];
  return findProp(Object.values(node.props), name);
}

describe("the product page body", () => {
  beforeEach(() => {
    GetGlobalProduct.mockReset().mockReturnValue("global");
    GetProductPriceQtyDetails.mockReset().mockReturnValue("prices");
    GetStarttingSetting.mockReset().mockReturnValue("setting");
    getCurrency.mockReset().mockReturnValue("currency");
  });

  it("starts each read once for the product and locale, and hands the colour and size on", async () => {
    const tree = await ProductPageContent({
      params: { lang: "sy-ar", productId: "red-shoe" },
      searchParams: { color: "red", size: "M" },
    });
    expect(GetGlobalProduct, "the product must be read once for its slug and locale").toHaveBeenCalledWith({
      slug: "red-shoe",
      language: "ar",
      country: "sy",
    });
    expect(GetProductPriceQtyDetails, "the prices must be read once").toHaveBeenCalledTimes(1);
    expect(GetStarttingSetting, "the setting must be read for the locale").toHaveBeenCalledWith({ language: "ar", country: "sy" });
    expect(getCurrency, "the currency must be read for the locale").toHaveBeenCalledWith("sy", "ar");
    expect(findProp(tree, "globalPromise"), "sections should share the one product read").toBe("global");
    expect(findProp(tree, "color"), "the chosen colour should reach the sections").toBe("red");
    expect(findProp(tree, "activeSize"), "the chosen size should reach the sizes section").toBe("M");
  });

  it("works without any query values", async () => {
    const tree = await ProductPageContent({
      params: { lang: "sy-en", productId: "shoe" },
      searchParams: undefined as any,
    });
    expect(findProp(tree, "color"), "no colour should be passed when none was chosen").toBeUndefined();
  });

  it("uses the reads the page already started instead of starting its own", async () => {
    const globalPromise = Promise.resolve("page-global");
    const qtyPromise = Promise.resolve("page-prices");

    const tree = await ProductPageContent({
      params: { lang: "sy-en", productId: "shoe" },
      searchParams: {},
      globalPromise,
      qtyPromise,
    });

    expect(GetGlobalProduct, "the product was read a second time although the page had already started that read").not.toHaveBeenCalled();
    expect(GetProductPriceQtyDetails, "the prices were read a second time although the page had already started that read").not.toHaveBeenCalled();
    expect(findProp(tree, "globalPromise"), "the sections did not get the page's product read").toBe(globalPromise);
    expect(findProp(tree, "qtyPromise"), "the sections did not get the page's price read").toBe(qtyPromise);
  });
});

// With a running meta read handed in, the body goes out at once and a gate
// behind a Suspense boundary decides, once the check has answered, whether to
// draw the product or to send the shopper away. The URL can change before the
// server has answered, and a missing product still never paints an empty shell.
describe("the product page body with the product check still running", () => {
  const props = (over: Record<string, unknown> = {}) => ({
    params: { lang: "sy-en", productId: "shoe" },
    searchParams: { color: "red" },
    globalPromise: Promise.resolve("global"),
    qtyPromise: Promise.resolve("prices"),
    ...over,
  });
  const gateOf = (tree: any) => findElement(tree, (el) => "meta" in el.props);

  beforeEach(() => {
    GetStarttingSetting.mockReset().mockReturnValue("setting");
    getCurrency.mockReset().mockReturnValue("currency");
    navigationSpies.redirect.mockClear();
  });

  it("renders its frame without waiting for the check", async () => {
    const tree: any = await Promise.race([
      ProductPageContent(props({ meta: new Promise(() => {}), intercepted: true }) as any),
      new Promise((resolve) => setTimeout(() => resolve("still waiting"), 300)),
    ]);

    expect(tree, "the body waited for the product check, so nothing of the page can go out before the server has answered").not.toBe("still waiting");
    expect(gateOf(tree), "the body carries no gate that checks the product behind the frame").toBeDefined();
  });

  it("draws the product once the check says it exists", async () => {
    const tree: any = await ProductPageContent(props({ meta: Promise.resolve({ title: "Shoe" }), intercepted: true }) as any);
    const gate = gateOf(tree);

    const decision: any = await gate.type(gate.props);

    expect(decision?.type, "a product that exists was not drawn").not.toBe(NotFoundRedirect);
    expect(decision?.props?.params?.productId, "the body did not get the product's route").toBe("shoe");
    expect(decision?.props?.globalPromise, "the body did not get the page's product read").toBe(gate.props.globalPromise);
  });

  it("in the overlay, hands a missing product to the client-side redirect", async () => {
    const tree: any = await ProductPageContent(props({ meta: Promise.resolve({ productNotFound: true }), intercepted: true }) as any);
    const gate = gateOf(tree);

    const decision: any = await gate.type(gate.props);

    expect(decision?.type, "a missing product did not render the client redirect; the overlay slot cannot redirect from the server").toBe(NotFoundRedirect);
    expect(decision?.props?.href, "the client redirect goes to the wrong place").toBe("/sy-en?message=product_not_found");
    expect(navigationSpies.redirect, "a server redirect was tried inside the overlay slot, where it cannot move the browser").not.toHaveBeenCalled();
  });

  // The metadata is cached for an hour, the product record for two minutes. A
  // product deleted inside that hour passed the metadata check, and the overlay
  // drew an empty product. The record read's own 404 must send the shopper home.
  it("in the overlay, sends the shopper home when the metadata is still cached but the product record is gone", async () => {
    const tree: any = await ProductPageContent(
      props({
        meta: Promise.resolve({ title: "Shoe" }),
        globalPromise: Promise.resolve({ productNotFound: true }),
        intercepted: true,
      }) as any,
    );
    const gate = gateOf(tree);

    const decision: any = await gate.type(gate.props);

    expect(decision?.type, "a deleted product with cached metadata was drawn as an empty product").toBe(NotFoundRedirect);
    expect(decision?.props?.href, "the client redirect goes to the wrong place").toBe("/sy-en?message=product_not_found");
  });

  it("on the full page, redirects a missing product on the server", async () => {
    const tree: any = await ProductPageContent(props({ meta: Promise.resolve({ productNotFound: true }) }) as any);
    const gate = gateOf(tree);

    await expect(gate.type(gate.props), "a missing product did not redirect; the redirect stand-in throws exactly as the real one does").rejects.toThrow();
    expect(navigationSpies.redirect, "a missing product went to the wrong place").toHaveBeenCalledWith("/sy-en?message=product_not_found");
  });
});
