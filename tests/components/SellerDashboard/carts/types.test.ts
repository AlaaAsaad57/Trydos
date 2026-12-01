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

// The backend sends the price now in USD only (R1). The shop-currency price is
// worked out here: the line already holds its saved price in USD
// (`unit_price`) and in the shop currency (`unit_price_in_currency`), so the
// shop rate is one divided by the other. The fixture line: 25 USD = 1062.5 TRY,
// so the rate is 42.5.
describe("getCartLineCurrentPrice", () => {
  it("converts the normal price now with the rate of the saved price, when the offer is 0", () => {
    const now = getCartLineCurrentPrice(line({ is_old_price: true, current_unit_price: 30, current_offer_price: 0 }));
    expect(now?.effectivePrice, "30 USD now at the line's rate (42.5) must show 1275 TRY").toBe(1275);
    expect(now?.currencyCode, "the price now must be in the shop currency of the line (TRY)").toBe("TRY");
  });

  it("converts the offer price now when the offer is below the normal price", () => {
    const now = getCartLineCurrentPrice(line({ is_old_price: true, current_unit_price: 30, current_offer_price: 26 }));
    expect(now?.effectivePrice, "an offer of 26 USD now at the line's rate (42.5) must show 1105 TRY").toBe(1105);
  });

  it("answers the USD price now when the line has no shop-currency price", () => {
    const now = getCartLineCurrentPrice(
      line({
        is_old_price: true,
        current_unit_price: 30,
        current_offer_price: 0,
        unit_price_in_currency: null,
        offer_price_in_currency: null,
      }),
    );
    expect(now?.effectivePrice, "with no shop rate on the line the price now must stay 30 USD").toBe(30);
    expect(now?.currencyCode, "the USD price now must be labelled USD").toBe("USD");
  });

  it("answers the USD price now when the saved price is 0, so no rate can be worked out", () => {
    const now = getCartLineCurrentPrice(
      line({ is_old_price: true, unit_price: 0, offer_price: 0, current_unit_price: 30, current_offer_price: 0 }),
    );
    expect(now?.effectivePrice, "a saved price of 0 gives no rate, so the price now must stay 30 USD").toBe(30);
    expect(now?.currencyCode, "the USD price now must be labelled USD").toBe("USD");
  });

  it("answers nothing for a line that is not at the old price", () => {
    const now = getCartLineCurrentPrice(line({ is_old_price: false, current_unit_price: 25 }));
    expect(now, "a line at the current price must not get a 'price now'").toBeNull();
  });

  it("answers nothing when the backend sent no price now", () => {
    const now = getCartLineCurrentPrice(line({ is_old_price: true }));
    expect(now, "an old-price line with no current price must not invent a price now").toBeNull();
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
