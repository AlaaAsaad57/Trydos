// The product page loader. It shows the product the shopper tapped (name,
// brand, first photo) while the real page streams in, so the first photo must
// be the same one the gallery will show.
import { describe, expect, it } from "vitest";

import { render } from "@testing-library/react";

import ProductLoader from "components/skeleton/loaders/ProductLoader";
import ProductNameAndBrand from "components/Server/product/ProductNameAndBrand";

import { renderWithProviders, type Language } from "../../../render";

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
      container.querySelector(".product-info-section")?.className,
      "an English page should pad the info from the left",
    ).toContain("pl-[10px]");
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
      container.querySelector('[data-pw="productName_skeleton"]')?.className,
      "the name should be marked RTL in Arabic",
    ).toContain("dir-rtl");
  });
  // The gallery (ProductImageSlider) runs right to left in Arabic and Kurdish:
  // the first photo sits at the right edge. The loader must put the tapped
  // photo there too, not after its two placeholders.
  it.each<[Language, string]>([
    ["ar", "flex-row-reverse"],
    ["ku", "flex-row-reverse"],
    ["en", "flex-row"],
  ])("in %s, puts the tapped photo where the gallery puts its first photo", async (language, direction) => {
    const { container } = await renderWithProviders(
      <ProductLoader product={{ name: "Red Shoe", images: ["/upload/red.png"] }} />,
      { language },
    );
    const photo = container.querySelector('img[alt="Red Shoe"]');
    expect(photo, "the loader did not show the product's first photo").not.toBeNull();
    const row = photo?.parentElement;
    expect(
      row?.classList.contains(direction),
      `in "${language}" the row with the tapped photo and its placeholders must be "${direction}", so the photo is first in reading order like the gallery's first slide; its classes are "${row?.className}"`,
    ).toBe(true);
  });

  it("draws the brand logo from the same address as the product page, so it does not load twice", async () => {
    const brand = { icon: "/upload/brand.png", name: "Nike" };
    const { container } = await renderWithProviders(
      <ProductLoader product={{ name: "Red Shoe", brand }} />,
    );
    const page = render(
      await ProductNameAndBrand({
        globalPromise: Promise.resolve({ name: "Red Shoe", brand }),
        isRtl: false,
        color: null,
      }),
    );
    const pageLogo = page.container.querySelector('img[alt="Nike"]')?.getAttribute("src");
    expect(pageLogo, "the product page should draw the brand logo").toBeTruthy();
    expect(
      container.querySelector('img[alt="Nike"]')?.getAttribute("src"),
      "the loader's brand logo must use the page's address, or the logo loads again and flashes when the page comes",
    ).toBe(pageLogo);
  });

  // A product tap can draw this loader twice at once: the tap loader above the
  // page slots, and the page's own Suspense fallback (ProductTapSkeleton)
  // underneath. If the loader carried the real page's name id, a browser test
  // that waits for "the product page title" would find two placeholder names,
  // or pass on a placeholder before the page has come. Seen in E2E run
  // 50597647866: two "Fish Tank" names, both from this loader.
  it("does not carry the product page's own name id, so the loader is never mistaken for the page", async () => {
    const { container } = await renderWithProviders(
      <ProductLoader product={{ name: "Red Shoe", images: ["/upload/red.png"] }} />,
    );
    expect(
      container.querySelector('[data-pw="productName_productPage"]'),
      "the loader's name uses the product page's own test id (productName_productPage); a test waiting for the page title would match the loader instead",
    ).toBeNull();
    expect(
      container.querySelector('[data-pw="productName_skeleton"]')?.textContent,
      "the loader should still show the tapped product's name, under its own id (productName_skeleton)",
    ).toBe("Red Shoe");
  });

  // Measured on a local production build: the loader had no back bar and an
  // empty brand row, so at the swap the photo moved 50px down and the name 72px.
  it("leaves room for the page's back bar and brand row, so the photo and the name do not move", async () => {
    const { container } = await renderWithProviders(
      <ProductLoader product={{ name: "White Shirt", images: ["/upload/white.png"] }} />,
    );
    const bar = container.querySelector(".back-bar");
    expect(bar, "the product page opens with a back bar above the photos; the loader must draw it too").not.toBeNull();
    expect(bar?.className, "the back bar must be as high as the page's own bar").toContain("h-[50px]");
    expect(
      bar?.compareDocumentPosition(container.querySelector(".product-details-slider") as Node),
      "the back bar must come before the photos, as on the page",
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(
      container.querySelector(".product-brand-logo .react-loading-skeleton"),
      "with no brand logo on the tap, the brand row needs a placeholder as high as the logo the page will draw",
    ).not.toBeNull();
  });
});
