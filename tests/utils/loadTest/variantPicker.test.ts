import { describe, expect, it } from "vitest";
import {
  extractProductSlug,
  pickVariantForAddToCart,
} from "utils/loadTest/variantPicker";

describe("extractProductSlug", () => {
  it("extracts slug from full URLs, locale paths, and raw slugs", () => {
    expect(
      extractProductSlug(
        "https://staging.trydos.com/sy-en/products/nike-shoe-123?color=red#top",
      ),
    ).toBe("nike-shoe-123");
    expect(extractProductSlug("/sy-ar/products/summer-dress-55")).toBe(
      "summer-dress-55",
    );
    expect(extractProductSlug("plain-slug-99")).toBe("plain-slug-99");
    expect(extractProductSlug("   ")).toBe("");
  });
});

describe("pickVariantForAddToCart (all 4 Trydos variant shapes)", () => {
  it("1) handles color + size products and picks the first in-stock variation", () => {
    const product = {
      id: 101,
      slug: "sneaker-pro",
      name: "Sneaker Pro",
      is_active: true,
      is_country_restricted: false,
      packed_after_ordering: 0,
      price: 50,
      offer_price: 42,
      sync_color_images: [
        {
          color_name: "Red",
          color_option: "Red",
          images: [{ file_path: "/uploads/products/red-shoe.webp?v=2" }],
        },
        {
          color_name: "Blue",
          color_option: "Blue",
          images: [{ file_path: "/uploads/products/blue-shoe.webp" }],
        },
      ],
      choice_options: [{ options: [{ option: "41" }, { option: "42" }] }],
      variation: [
        {
          id: 9001,
          product_variation_id: 9001,
          color: { name: "Red" },
          size: "41",
          qty: 0,
          price: 50,
          offer_price: 40,
        },
        {
          id: 9002,
          product_variation_id: 9002,
          color: { name: "Blue" },
          size: "42",
          qty: 3,
          price: 50,
          offer_price: 42.5,
        },
      ],
    };

    const res = pickVariantForAddToCart(product);
    expect(res).not.toBeNull();
    expect(res!.summary.variantKind).toBe("color_and_size");
    expect(res!.summary.colorName).toBe("Blue");
    expect(res!.summary.sizeName).toBe("42");
    expect(res!.summary.variationId).toBe(9002);
    expect(res!.summary.stockBeforeAdd).toBe(3);
    expect(res!.hasStock).toBe(true);
    expect(res!.inStockVariations).toBe(1);
    expect(res!.totalVariations).toBe(2);
    expect(res!.payload).toEqual({
      product_id: 101,
      id: 101,
      image: "blue-shoe.webp",
      quantity: 1,
      product_variation_id: 9002,
      is_luck: false,
      showed_price: 42.5,
    });
  });

  it("2) handles color-only products", () => {
    const product = {
      id: 202,
      slug: "leather-bag",
      name: "Leather Bag",
      sync_color_images: [
        { color_name: "Black", images: ["https://cdn.example/bag-black.jpg"] },
      ],
      variation: [
        {
          id: 801,
          color: { name: "Black" },
          size: "",
          qty: 1,
          price: 30,
          offer_price: 25,
        },
      ],
    };

    const res = pickVariantForAddToCart(product);
    expect(res!.summary.variantKind).toBe("color_only");
    expect(res!.summary.colorName).toBe("Black");
    expect(res!.summary.sizeName).toBeNull();
    expect(res!.summary.variationId).toBe(801);
    expect(res!.summary.stockBeforeAdd).toBe(1);
    expect(res!.payload.image).toBe("bag-black.jpg");
    expect(res!.payload.showed_price).toBe(25);
  });

  it("3) handles size-only products", () => {
    const product = {
      id: 303,
      slug: "cotton-shirt",
      name: "Cotton Shirt",
      images: ["https://cdn.example/shirt.png"],
      sizes: ["M", "L"],
      variation: [
        { id: 701, size: "M", qty: 0, price: 20, offer_price: 18 },
        { id: 702, size: "L", qty: 4, price: 20, offer_price: 18 },
      ],
    };

    const res = pickVariantForAddToCart(product);
    expect(res!.summary.variantKind).toBe("size_only");
    expect(res!.summary.colorName).toBeNull();
    expect(res!.summary.sizeName).toBe("L");
    expect(res!.summary.variationId).toBe(702);
    expect(res!.payload.image).toBe("shirt.png");
    expect(res!.payload.product_variation_id).toBe(702);
  });

  it("4) handles simple products (no color, no size -> product_variation_id: null) with available_quantity precedence", () => {
    const product = {
      id: 404,
      slug: "perfume-100ml",
      name: "Perfume 100ml",
      available_quantity: 5,
      current_stock: 0, // stale field should NOT override live available_quantity
      price: 60,
      offer_price: 55,
      image: "/media/perfume.webp",
      variation: [],
    };

    const res = pickVariantForAddToCart(product);
    expect(res!.summary.variantKind).toBe("simple");
    expect(res!.summary.variationId).toBeNull();
    expect(res!.summary.stockBeforeAdd).toBe(5);
    expect(res!.hasStock).toBe(true);
    expect(res!.payload).toEqual({
      product_id: 404,
      id: 404,
      image: "perfume.webp",
      quantity: 1,
      product_variation_id: null,
      is_luck: false,
      showed_price: 55,
    });
  });

  it("marks inactive or country-restricted products as non-addable (hasStock: false)", () => {
    const inactive = pickVariantForAddToCart({
      id: 501,
      slug: "inactive-item",
      is_active: false,
      available_quantity: 10,
      price: 10,
    });
    expect(inactive!.isActive).toBe(false);
    expect(inactive!.hasStock).toBe(false);

    const restricted = pickVariantForAddToCart({
      id: 502,
      slug: "restricted-item",
      is_active: true,
      is_country_restricted: true,
      available_quantity: 10,
      price: 10,
    });
    expect(restricted!.isCountryRestricted).toBe(true);
    expect(restricted!.hasStock).toBe(false);
  });

  it("treats packed_after_ordering=1 as in-stock even when qty=0", () => {
    const res = pickVariantForAddToCart({
      id: 601,
      slug: "made-to-order",
      packed_after_ordering: 1,
      available_quantity: 0,
      price: 15,
    });
    expect(res!.summary.packedAfterOrdering).toBe(true);
    expect(res!.hasStock).toBe(true);
  });
});
