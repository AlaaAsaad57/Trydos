// The product page loader. It shows the product the shopper tapped (name,
// brand, first photo) while the real page streams in, so the first photo must
// be the same one the gallery will show.
import { describe, expect, it } from "vitest";

import ProductLoader from "components/skeleton/loaders/ProductLoader";
import { toProductView } from "components/Product/productView";

import { renderWithProviders } from "../../../render";

describe("the product page loader", () => {
  it("shows the first colour photo, the brand logo and the name, left to right", async () => {
    const { container } = await renderWithProviders(
      <ProductLoader
        product={{
          name: "Red Shoe",
          brand: { icon: "brand.png", name: "Nike" },
          sync_color_images: [{ images: ["/upload/red.png"] }],
          images: ["/upload/other.png"],
        }}
      />,
    );
    const photo = container.querySelector('img[alt="Red Shoe"]');
    expect(photo, "the loader did not show the product's first photo").not.toBeNull();
    expect(
      decodeURIComponent(photo?.getAttribute("src") ?? ""),
      "the loader must show the first colour photo, the same one the gallery shows first",
    ).toContain("red.png");
    expect(container.querySelector('img[alt="Nike"]'), "the brand logo is missing").not.toBeNull();
    expect(
      container.querySelector('[data-pw="productName_skeleton"]')?.textContent,
      "the product name is missing",
    ).toBe("Red Shoe");
    expect(
      container.querySelector('[data-pw="productName_skeleton"]')?.closest("[dir]")?.getAttribute("dir"),
      "an English page should read left to right",
    ).toBe("ltr");
  });

  it("draws the brand logo from the same address as the product page, so it does not load twice", async () => {
    const brand = { icon: "/upload/brand.png", name: "Nike" };
    const { container } = await renderWithProviders(
      <ProductLoader product={{ name: "Red Shoe", brand }} />,
    );
    const pageLogo = toProductView({
      global: { id: 1, name: "Red Shoe", brand },
      qty: null,
      general: null,
      reviews: [],
      questions: [],
      language: "en",
    }).mark.logo?.src;
    expect(pageLogo, "the product page should draw the brand logo").toBeTruthy();
    expect(
      container.querySelector('img[alt="Nike"]')?.getAttribute("src"),
      "the loader's brand logo must use the page's address (a small copy from the media server), not the original file",
    ).toBe(pageLogo);
  });

  it("draws a photo placeholder when the product has no photo, right to left in Arabic", async () => {
    const { container } = await renderWithProviders(
      <ProductLoader product={{ name: "Shoe" }} />,
      { language: "ar" },
    );
    expect(
      container.querySelector('img[alt="Shoe"]'),
      "a product with no photo must not show a broken image",
    ).toBeNull();
    expect(
      container.querySelector('[data-pw="productName_skeleton"]')?.closest("[dir]")?.getAttribute("dir"),
      "the name should read right to left in Arabic",
    ).toBe("rtl");
  });

  // A tap can draw this loader while the page is still coming. If it carried
  // the real title's id, a browser test waiting for the page title would pass
  // on a placeholder.
  it("does not carry the product page's own name id, so the loader is never mistaken for the page", async () => {
    const { container } = await renderWithProviders(
      <ProductLoader product={{ name: "Red Shoe", images: ["/upload/red.png"] }} />,
    );
    expect(
      container.querySelector('[data-pw="productName_productPage"]'),
      "the loader's name uses the product page's own test id (productName_productPage); a test waiting for the page title would match the loader instead",
    ).toBeNull();
  });
});
