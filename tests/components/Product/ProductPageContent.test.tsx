// The product page body. It starts the product, price, setting and currency
// reads once, and hands the same promises to every streamed section, so a
// product page makes each request one time only.
import { beforeEach, describe, expect, it, vi } from "vitest";

const GetGlobalProduct = vi.fn();
const GetProductPriceQtyDetails = vi.fn();
const GetStarttingSetting = vi.fn();
const getCurrency = vi.fn();

// The body renders per request; outside a request `connection` throws.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<any>()),
  connection: async () => {},
}));
vi.mock("serverRequests/product", () => ({
  GetSocialInfoForProduct: async () => null,
  GetProductStoriesData: async () => null,
  GetProductGeneralData: async () => null,
  GetGlobalProduct: (...args: any[]) => GetGlobalProduct(...args),
  GetProductPriceQtyDetails: (...args: any[]) => GetProductPriceQtyDetails(...args),
}));
vi.mock("serverRequests/listing", () => ({
  GetRelatedProducts: vi.fn(async () => ({ products: [], offset: [] })),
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

import ProductPageContent from "components/Product/ProductPageContent";
import NotFoundRedirect from "components/global/NotFoundRedirect";
import { navigationSpies } from "../../mocks/nextNavigation";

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

/** The page shows a skeleton at once; the product is the async part inside. */
const drawBody = (props: any) => {
  const { type, props: inner } = (ProductPageContent(props) as any).props.children;
  return type(inner);
};

describe("the product page body", () => {
  beforeEach(() => {
    GetGlobalProduct.mockReset().mockReturnValue("global");
    GetProductPriceQtyDetails.mockReset().mockReturnValue("prices");
    GetStarttingSetting.mockReset().mockReturnValue("setting");
    getCurrency.mockReset().mockReturnValue("currency");
  });

  it("starts each read once for the product and locale, and hands the colour and size on", async () => {
    const tree = await drawBody({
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
    expect(GetGlobalProduct, "the product must be read one time only").toHaveBeenCalledTimes(1);
    expect(findProp(tree, "serverColor"), "the chosen colour should reach the product screen").toBe("red");
    expect(findProp(tree, "serverSize"), "the chosen size should reach the product screen").toBe("M");
  });

  // The metadata and the product record are cached under separate keys. For a
  // product just deleted the metadata can still say "found" while the record
  // read already gets the 404, and the page drew an empty product.
  describe("a deleted product whose metadata is still cached", () => {
    const body = (intercepted: boolean) => {
      GetGlobalProduct.mockResolvedValue({ productNotFound: true });
      const { type, props }: any = (
        ProductPageContent({
          params: { lang: "sy-en", productId: "shoe" },
          searchParams: {},
          meta: Promise.resolve({ title: "Shoe" }),
          intercepted,
        }) as any
      ).props.children;
      return type(props);
    };

    it("in the overlay, sends the shopper home from the browser", async () => {
      const decision: any = await body(true);
      expect(decision?.type, "a deleted product was drawn as an empty product").toBe(NotFoundRedirect);
      expect(decision?.props?.href, "the browser redirect goes to the wrong place").toBe("/sy-en?message=product_not_found");
    });

    it("on the full page, redirects on the server", async () => {
      navigationSpies.redirect.mockClear();
      await expect(body(false), "a deleted product did not redirect").rejects.toThrow();
      expect(navigationSpies.redirect, "the redirect goes to the wrong place").toHaveBeenCalledWith("/sy-en?message=product_not_found");
    });
  });

  // The two product pages only start the check and hand it over: this body acts on it.
  it("sends the shopper home when the product check says the product does not exist", async () => {
    GetGlobalProduct.mockResolvedValue({ id: 1 });
    const props = {
      params: { lang: "sy-en", productId: "shoe" },
      searchParams: {},
      meta: Promise.resolve({ productNotFound: true }),
    };

    const overlay: any = await drawBody({ ...props, intercepted: true });
    expect(overlay?.type, "in the overlay, a missing product was drawn as an empty product").toBe(NotFoundRedirect);

    navigationSpies.redirect.mockClear();
    await expect(drawBody(props), "on the full page, a missing product did not redirect").rejects.toThrow();
    expect(navigationSpies.redirect, "the redirect goes to the wrong place").toHaveBeenCalledWith("/sy-en?message=product_not_found");
  });

  it("works without any query values", async () => {
    const tree = await drawBody({
      params: { lang: "sy-en", productId: "shoe" },
      searchParams: undefined as any,
    });
    expect(findProp(tree, "serverColor"), "no colour should be passed when none was chosen").toBeUndefined();
  });
});
