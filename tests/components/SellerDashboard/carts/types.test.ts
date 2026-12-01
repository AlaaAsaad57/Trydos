// The cart line helpers the "products in customers' carts" feature reads.
// Contract: docs/api-requirements/shop-products-in-carts.md (R1 and R2).
import { describe, expect, it } from "vitest";

import {
  CartLine,
  getCartLineCurrentPrice,
  readProductCartsSummary,
} from "components/SellerDashboard/carts/types";

const line = (over: Partial<CartLine> = {}): CartLine => ({
  id: 1,
  cart_group_id: "g-1",
  product_id: 2310,
  product_variation_id: null,
  name: "Azure Silk Slip",
  cart_image: "",
  color: null,
  size: null,
  quantity: 2,
  available_stock: null,
  unit_price: 25,
  offer_price: 20,
  unit_price_in_currency: 1062.5,
  offer_price_in_currency: 850,
  currency: { code: "TRY", name: "Turkish Lira" },
  ...over,
});

describe("getCartLineCurrentPrice", () => {
  it("answers the shop-currency price now, and the normal price when the offer is 0", () => {
    const now = getCartLineCurrentPrice(
      line({
        is_old_price: true,
        current_unit_price: 30,
        current_offer_price: 0,
        current_unit_price_in_currency: 1275,
        current_offer_price_in_currency: 0,
      }),
    );
    expect(now?.effectivePrice, "an old-price line must show the normal price now (1275 TRY) when there is no offer").toBe(1275);
    expect(now?.currencyCode, "the price now must be in the shop currency (TRY) when the backend sent it").toBe("TRY");
  });

  it("answers the offer price now when the offer is below the normal price", () => {
    const now = getCartLineCurrentPrice(
      line({
        is_old_price: true,
        current_unit_price_in_currency: 1275,
        current_offer_price_in_currency: 1100,
      }),
    );
    expect(now?.effectivePrice, "an old-price line with an offer now must show the offer price (1100)").toBe(1100);
  });

  it("answers the USD price now when the shop-currency price is missing", () => {
    const now = getCartLineCurrentPrice(
      line({
        is_old_price: true,
        current_unit_price: 30,
        current_offer_price: 0,
        current_unit_price_in_currency: null,
        current_offer_price_in_currency: null,
      }),
    );
    expect(now?.effectivePrice, "without a shop-currency price the price now must be the USD one (30)").toBe(30);
    expect(now?.currencyCode, "the USD price now must be labelled USD").toBe("USD");
  });

  it("answers nothing for a line that is not at the old price", () => {
    const now = getCartLineCurrentPrice(
      line({ is_old_price: false, current_unit_price: 25, current_unit_price_in_currency: 1062.5 }),
    );
    expect(now, "a line at the current price must not get a 'price now'").toBeNull();
  });

  it("answers nothing when the backend sent no price now", () => {
    const now = getCartLineCurrentPrice(line({ is_old_price: true }));
    expect(now, "an old-price line with no current price fields must not invent a price now").toBeNull();
  });
});

describe("readProductCartsSummary", () => {
  const answer = (summary: unknown, over: Record<string, unknown> = {}) => ({
    success: true,
    isSuccessful: true,
    data: { items: [], meta: {}, summary },
    ...over,
  });

  it("reads both counts from a good answer", () => {
    expect(
      readProductCartsSummary(answer({ carts_count: 37, old_price_carts_count: 12 })),
      "the summary of GET /shop/products/{id}/carts (core backend) was not read",
    ).toEqual({ carts_count: 37, old_price_carts_count: 12 });
  });

  it("answers nothing when the answer has no summary", () => {
    expect(readProductCartsSummary(answer(undefined)), "an answer without summary must read as no summary").toBeNull();
  });

  it("answers nothing for a failed call", () => {
    expect(
      readProductCartsSummary(answer({ carts_count: 1, old_price_carts_count: 0 }, { success: false })),
      "a failed call must never be read as a summary",
    ).toBeNull();
    expect(
      readProductCartsSummary(answer({ carts_count: 1, old_price_carts_count: 0 }, { isSuccessful: false })),
      "an answer the core backend marked unsuccessful must never be read as a summary",
    ).toBeNull();
  });

  it("answers nothing when a count is not a number", () => {
    expect(
      readProductCartsSummary(answer({ carts_count: "37", old_price_carts_count: 0 })),
      "a count sent as a string must not be trusted",
    ).toBeNull();
  });
});
