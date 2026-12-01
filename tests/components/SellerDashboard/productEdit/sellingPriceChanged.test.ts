// Which product edits change a price a shopper pays. Only those make the
// editor check customers' carts before the save (design:
// docs/superpowers/specs/2026-12-01-product-carts-price-warning-design.md).
import { describe, expect, it } from "vitest";

import {
  emptyProductForm,
  emptyVariantRow,
  sellingPriceChanged,
  type ProductForm,
} from "components/SellerDashboard/productEdit/helpers";

const base = (): ProductForm => ({
  ...emptyProductForm(),
  name: "Suede Boot",
  unit_price: "100",
  discount_price: "90",
  purchase_price: "50",
  luck_price: "80",
  tax: "5",
  extra_price_for_country: [{ country_iso: "sy", extra_price: "3" }],
  variations: { "Red-M": { ...emptyVariantRow(), price: "100", discount: "90", luck: "80" } },
});

const change = (over: Partial<ProductForm>) => sellingPriceChanged(base(), { ...base(), ...over });

describe("sellingPriceChanged", () => {
  it("answers no when nothing changed", () => {
    expect(sellingPriceChanged(base(), base()), "an unchanged form was read as a price change").toBe(false);
  });

  it.each([
    ["unit price", { unit_price: "120" }],
    ["discount price", { discount_price: "85" }],
    ["luck price", { luck_price: "70" }],
  ] as const)("answers yes when the %s changes", (field, over) => {
    expect(change(over as Partial<ProductForm>), `a change to the ${field} was not read as a price change`).toBe(true);
  });

  it("answers yes when a per-country extra price changes", () => {
    expect(
      change({ extra_price_for_country: [{ country_iso: "sy", extra_price: "4" }] }),
      "a new extra price for Syria was not read as a price change",
    ).toBe(true);
  });

  it("answers yes when a per-country extra price is added", () => {
    expect(
      change({
        extra_price_for_country: [
          { country_iso: "sy", extra_price: "3" },
          { country_iso: "iq", extra_price: "2" },
        ],
      }),
      "an added extra price for Iraq was not read as a price change",
    ).toBe(true);
  });

  it.each([
    ["price", { price: "110" }],
    ["discount", { discount: "85" }],
    ["luck", { luck: "75" }],
  ] as const)("answers yes when a variant's %s changes", (cell, over) => {
    const variations = { "Red-M": { ...base().variations["Red-M"], ...over } };
    expect(change({ variations }), `a change to the Red-M variant's ${cell} was not read as a price change`).toBe(true);
  });

  it("answers yes when a variant is added with a price", () => {
    const variations = {
      ...base().variations,
      "Blue-M": { ...emptyVariantRow(), price: "100" },
    };
    expect(change({ variations }), "a new priced variant was not read as a price change").toBe(true);
  });

  it("answers no when only the purchase price changes", () => {
    expect(change({ purchase_price: "60" }), "the purchase price is a cost, not a price a shopper pays").toBe(false);
  });

  it("answers no when only the tax changes", () => {
    expect(change({ tax: "8" }), "a tax change must not trigger the carts check").toBe(false);
  });

  it("answers no when only a variant's stock changes", () => {
    const variations = { "Red-M": { ...base().variations["Red-M"], qty: "9" } };
    expect(change({ variations }), "a stock change was read as a price change").toBe(false);
  });

  it("answers no when only the name changes", () => {
    expect(change({ name: "Suede Boot 2" }), "a name change was read as a price change").toBe(false);
  });
});
