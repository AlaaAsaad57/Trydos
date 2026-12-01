// The request `getSellerProducts` sends for the seller's product list, with the
// "in customers' carts" filter. Contract:
// docs/api-requirements/shop-products-in-carts.md R3 — GET /shop/products,
// optional `in_cart` (any | old_price) and `page`.

import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchData = vi.fn().mockResolvedValue({ isSuccessful: true });

vi.mock("utils/fetchData", () => ({
  default: (...args: unknown[]) => fetchData(...args),
  fetchData: (...args: unknown[]) => fetchData(...args),
}));

vi.mock("services/auth", () => ({ default: { RefreshSession: vi.fn() } }));

import sellerDashboard from "services/sellerDashboard";

/** The url the service actually asked the core backend for. */
const sentUrl = () => (fetchData.mock.calls.at(-1)?.[0] as { url?: string })?.url;

describe("getSellerProducts — GET /shop/products with the in_cart filter", () => {
  beforeEach(() => fetchData.mockClear());

  it("sends no query for page 1 of all products", async () => {
    await sellerDashboard.getSellerProducts("77");
    expect(sentUrl(), "page 1 of all products must send no query string").toBe("/shop/products");
  });

  it("keeps the page for all products", async () => {
    await sellerDashboard.getSellerProducts("77", 3, "all");
    expect(sentUrl(), "page 3 of all products must send only the page").toBe("/shop/products?page=3");
  });

  it("sends in_cart=any with the page", async () => {
    await sellerDashboard.getSellerProducts("77", 2, "any");
    expect(sentUrl(), "page 2 of products in carts must send in_cart=any and page=2").toBe(
      "/shop/products?in_cart=any&page=2",
    );
  });

  it("sends in_cart=old_price on page 1 with no page", async () => {
    await sellerDashboard.getSellerProducts("77", 1, "old_price");
    expect(sentUrl(), "page 1 of products at the old price must send only in_cart=old_price").toBe(
      "/shop/products?in_cart=old_price",
    );
  });
});
