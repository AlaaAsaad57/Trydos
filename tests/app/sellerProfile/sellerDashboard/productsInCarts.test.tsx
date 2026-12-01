// The seller's product list and customers' carts: the "in carts" filter and
// the cart counts on each product card. Contract:
// docs/api-requirements/shop-products-in-carts.md R3 — GET /shop/products
// gets `carts_count`, `old_price_carts_count` (null without READ_CARTS) and an
// `in_cart` filter. The setup below is the one listRefresh.test.tsx uses.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useEffect } from "react";

import { act, fireEvent, renderWithProviders, screen, waitFor, within } from "../../../render";
import { routerSpies } from "../../../mocks/nextNavigation";

/* ------------------------------ the backends ----------------------------- */

const getSellerProducts = vi.fn();
const getSellerBoutiques = vi.fn();
const getSellerPermissions = vi.fn();
const getRoles = vi.fn();
const getUsers = vi.fn();
const getShopes = vi.fn();
const leaveShop = vi.fn();
const addUserToShop = vi.fn();
const deleteUser = vi.fn();
const updateUserRole = vi.fn();
const GetProductsSocial = vi.fn();
const getSellerCarts = vi
  .fn()
  .mockResolvedValue({ success: true, isSuccessful: true, data: { carts: [], meta: { total: 0 } } });
const getSellerStories = vi.fn();
const getSellerOldCarts = vi
  .fn()
  .mockResolvedValue({ success: true, isSuccessful: true, data: { old_carts: [], meta: { total: 0 } } });

vi.mock("services/sellerDashboard", () => ({
  default: {
    getSellerProducts: (...a: unknown[]) => getSellerProducts(...a),
    getSellerBoutiques: (...a: unknown[]) => getSellerBoutiques(...a),
    getSellerCarts: (...a: unknown[]) => getSellerCarts(...a),
    getSellerOldCarts: (...a: unknown[]) => getSellerOldCarts(...a),
    getSellerStories: (...a: unknown[]) => getSellerStories(...a),
    getSellerPermissions: (...a: unknown[]) => getSellerPermissions(...a),
    getRoles: (...a: unknown[]) => getRoles(...a),
    getUsers: (...a: unknown[]) => getUsers(...a),
    getShopes: (...a: unknown[]) => getShopes(...a),
    getShopInfo: vi.fn(),
    leaveShop: (...a: unknown[]) => leaveShop(...a),
    addUserToShop: (...a: unknown[]) => addUserToShop(...a),
    deleteUser: (...a: unknown[]) => deleteUser(...a),
    updateUserRole: (...a: unknown[]) => updateUserRole(...a),
    changeUserRole: vi.fn(),
    removeUserFromShop: vi.fn(),
  },
}));

vi.mock("services/sellerDashboard/comments", () => ({
  default: { GetProductsSocial: (...a: unknown[]) => GetProductsSocial(...a) },
}));

const LogError = vi.fn();
vi.mock("utils/functions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("utils/functions")>()),
  LogError: (...a: unknown[]) => LogError(...a),
}));

vi.mock("services/auth", () => ({ default: { UserID: () => 1 } }));

// The tabs this file never opens. They pull in maps, image cropping and the
// media server, none of which this behaviour depends on.
vi.mock("components/SellerDashboard/GalleryTab", () => ({ default: () => null }));
// The Stories tab stand-in exposes the total hand-off as a button, so a test can
// play "the tab loaded 4 stories" without the real tab and its stories server.
vi.mock("components/SellerDashboard/StoriesTab", () => ({
  default: ({ onTotalChange }: { onTotalChange?: (total: number) => void }) => (
    <button data-pw="stories-stub-total" onClick={() => onTotalChange?.(4)} />
  ),
}));
vi.mock("components/SellerDashboard/CommentsTab", () => ({ default: () => null }));
vi.mock("components/SellerDashboard/ExcelUploadTab", () => ({ default: () => null }));
vi.mock("components/SellerDashboard/locations/LocationsTab", () => ({ default: () => null }));
// The carts tab is a stand-in unless a test sets `cartsTab.real`. The carts
// tests need the real tab, because the bugs they cover sit between the page and
// the tab: which request each one sends, and what the tab shows before the
// permissions arrive.
const cartsTab = vi.hoisted(() => ({ real: false }));
vi.mock("components/SellerDashboard/carts/CartsTab", async (importOriginal) => {
  const actual = await importOriginal<typeof import("components/SellerDashboard/carts/CartsTab")>();
  const RealCartsTab = actual.default;
  return {
    default: (props: React.ComponentProps<typeof RealCartsTab>) =>
      cartsTab.real ? <RealCartsTab {...props} /> : null,
  };
});
vi.mock("components/SellerDashboard/carts/ProductCartsModal", () => ({ default: () => null }));
// The orders tab hands the page a way to change tab; the stand-in exposes it as
// a button so the hand-off can be pressed.
vi.mock("components/SellerDashboard/orders", () => ({
  default: ({ setActiveTab }: { setActiveTab: (t: string) => void }) => (
    <button data-pw="orders-stub-home" onClick={() => setActiveTab("none")} />
  ),
}));
vi.mock("components/SellerDashboard/ShopInfo", () => ({
  default: ({
    onShopInfoUpdated,
  }: {
    onShopInfoUpdated?: (info: { name: string; image?: string | null }) => void;
  }) => (
    <div data-testid="shop-info-stub">
      <button
        data-testid="shop-info-update-btn"
        onClick={() =>
          onShopInfoUpdated?.({
            name: "Updated Shop Directly",
            image: "https://example.com/updated-live.jpg",
          })
        }
      />
    </div>
  ),
}));

import SellerDashBoard from "app/(client)/[lang]/sellerProfile/sellerDashboard/[sellerId]/page";
import {
  SellerProfileProvider,
  useSellerProfile,
} from "app/(client)/[lang]/sellerProfile/SellerProfileContext";

/* -------------------------------- fixtures -------------------------------- */

const SELLER_ID = "77";
const ALL_PERMISSIONS = ["SUPER_ADMIN"];

const product = (id: number, name: string, price = 1000) => ({
  product_id: id,
  name,
  unit_price: price,
  status: 1,
  images: [],
  categories: [],
});

const boutique = (id: number, name: string) => ({ id, name, status: 1, icon: null });

const productsPayload = (items: any[]) => ({
  success: true,
  data: { products: items, meta: { total: items.length, last_page: 1, current_page: 1 } },
});

const boutiquesPayload = (items: any[]) => ({
  success: true,
  data: { boutiques: items },
});

const permissionsPayload = {
  success: true,
  data: [{ seller_id: Number(SELLER_ID), shop_name: "A Shop", permissions: ALL_PERMISSIONS }],
};

/* -------------------------------- harness --------------------------------- */

/**
 * The real topology: the provider is the layout, the dashboard is the page.
 * Toggling `mounted` unmounts and remounts the PAGE only — which is what
 * pressing back from a product editor does.
 */
function Harness({ mounted }: { mounted: boolean }) {
  return (
    <SellerProfileProvider>{mounted ? <SellerDashBoard /> : null}</SellerProfileProvider>
  );
}

async function openDashboard(tab: "products" | "boutiques" | "users" = "products") {
  const result = await renderWithProviders(<Harness mounted />, {
    path: `/sellerProfile/sellerDashboard/${SELLER_ID}`,
    params: { lang: "sy-en", sellerId: SELLER_ID },
    search: `tab=${tab}`,
  });
  await settle();
  return result;
}

/** Let every promise the mount started run to the end. */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** Leave to a detail route and come back: the page remounts, the provider does not. */
async function arriveAgain(rerender: (ui: React.ReactElement) => void) {
  await act(async () => {
    rerender(<Harness mounted={false} />);
  });
  await act(async () => {
    rerender(<Harness mounted />);
  });
  await settle();
}

beforeEach(() => {
  vi.clearAllMocks();
  // The page remembers in sessionStorage that it pushed a section entry.
  sessionStorage.clear();
  cartsTab.real = false;
  getSellerPermissions.mockResolvedValue(permissionsPayload);
  getShopes.mockResolvedValue({ success: true, data: [] });
  getRoles.mockResolvedValue({ success: true, data: { shop_roles: [] } });
  getUsers.mockResolvedValue({ success: true, data: { users: [] } });
  getSellerProducts.mockResolvedValue(productsPayload([]));
  getSellerBoutiques.mockResolvedValue(boutiquesPayload([]));
  GetProductsSocial.mockResolvedValue({ success: true, data: {} });
  // The real shape: a Laravel paginator, `total` on `data`, no `meta`.
  getSellerStories.mockResolvedValue({ success: true, data: { data: [], total: 0 } });
});

/* --------------------------------- tests ---------------------------------- */

const pw = (id: string) => document.querySelector(`[data-pw="${id}"]`) as HTMLElement | null;
const filterTab = (name: RegExp) =>
  within(pw("seller-products-cart-filter")!).getByRole("tab", { name });
/** The filter the page last asked the core backend for (3rd argument). */
const lastFilter = () => getSellerProducts.mock.calls.at(-1)?.[2] ?? "all";
const lastPage = () => getSellerProducts.mock.calls.at(-1)?.[1] ?? 1;

const permissionsWith = (permissions: string[]) => ({
  success: true,
  data: [{ seller_id: Number(SELLER_ID), shop_name: "A Shop", permissions }],
});

describe("the product list filter for customers' carts", () => {
  it("is hidden for a seller without READ_CARTS", async () => {
    getSellerPermissions.mockResolvedValue(permissionsWith(["READ_PRODUCTS"]));
    getSellerProducts.mockResolvedValue(productsPayload([product(1, "First Shirt")]));
    await openDashboard();
    expect(screen.queryByText("First Shirt"), "the product list did not load for a READ_PRODUCTS seller").not.toBeNull();
    expect(pw("seller-products-cart-filter"), "a seller without READ_CARTS was offered the carts filter").toBeNull();
  });

  it("asks the core backend for products in carts when the seller picks the filter", async () => {
    getSellerProducts.mockResolvedValue(productsPayload([product(1, "First Shirt")]));
    await openDashboard();
    fireEvent.click(filterTab(/in customers' carts/i));
    await settle();
    expect(lastFilter(), "picking 'In customers' carts' did not send in_cart=any").toBe("any");
    expect(lastPage(), "a new filter must start on page 1").toBe(1);

    fireEvent.click(filterTab(/old price in carts/i));
    await settle();
    expect(lastFilter(), "picking 'Old price in carts' did not send in_cart=old_price").toBe("old_price");
  });

  it("keeps the filter on the next page", async () => {
    getSellerProducts.mockResolvedValue({
      success: true,
      data: { products: [product(1, "First Shirt")], meta: { total: 30, last_page: 2, current_page: 1 } },
    });
    await openDashboard();
    fireEvent.click(filterTab(/in customers' carts/i));
    await settle();
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    await settle();
    expect(lastPage(), "the next-page button did not ask for page 2").toBe(2);
    expect(lastFilter(), "the next page lost the 'In customers' carts' filter").toBe("any");
  });

  it("says no product is in a cart, and keeps the filter, when the filtered list is empty", async () => {
    getSellerProducts.mockResolvedValue(productsPayload([product(1, "First Shirt")]));
    await openDashboard();
    getSellerProducts.mockResolvedValue(productsPayload([]));
    fireEvent.click(filterTab(/in customers' carts/i));
    await settle();
    expect(
      screen.queryByText(/no products in customers' carts/i),
      "an empty filtered list did not say that no product is in a customer's cart",
    ).not.toBeNull();
    expect(pw("seller-products-cart-filter"), "the filter disappeared, so the seller cannot go back to All").not.toBeNull();
    expect(screen.queryByText(/add your first product/i), "an empty filtered list offered 'Add your first product'").toBeNull();
  });
});

describe("the product list filter, when answers come late or fail", () => {
  it("shows the list of the filter picked last when an older answer arrives after it", async () => {
    getSellerProducts.mockResolvedValue(productsPayload([product(1, "First Shirt")]));
    await openDashboard();

    let answerAny: (v: unknown) => void = () => {};
    getSellerProducts.mockImplementationOnce(() => new Promise((r) => (answerAny = r)));
    fireEvent.click(filterTab(/in customers' carts/i));
    getSellerProducts.mockResolvedValueOnce(productsPayload([product(3, "Old Price Coat")]));
    fireEvent.click(filterTab(/old price in carts/i));
    await settle();
    await act(async () => answerAny(productsPayload([product(2, "Carted Dress")])));
    await settle();

    expect(screen.queryByText("Old Price Coat"), "the list of the last filter (Old price in carts) is not on screen").not.toBeNull();
    expect(
      screen.queryByText("Carted Dress"),
      "the late answer of an older filter (In customers' carts) replaced the list of the filter picked last",
    ).toBeNull();
    expect(
      filterTab(/old price in carts/i).getAttribute("aria-selected"),
      "the filter picked last is not the selected one",
    ).toBe("true");
  });

  it("keeps the old filter selected when the filtered list fails to load", async () => {
    getSellerProducts.mockResolvedValue(productsPayload([product(1, "First Shirt")]));
    await openDashboard();
    getSellerProducts.mockResolvedValueOnce({ success: false, message: "Server error" });
    fireEvent.click(filterTab(/in customers' carts/i));
    await settle();
    expect(
      filterTab(/^all$/i).getAttribute("aria-selected"),
      "a filter whose list failed to load (core backend refused) was shown as selected over the unfiltered list",
    ).toBe("true");
  });
});

describe("the cart counts on a product card", () => {
  it("shows how many carts hold the product and how many at the old price", async () => {
    getSellerProducts.mockResolvedValue(
      productsPayload([{ ...product(1, "First Shirt"), carts_count: 37, old_price_carts_count: 12 }]),
    );
    await openDashboard();
    expect(pw("seller-product-carts-btn")?.textContent, "the Carts button does not show 37 carts").toMatch(/carts · 37/i);
    expect(pw("seller-product-old-price-carts")?.textContent, "the card does not say 12 carts hold the old price").toMatch(
      /12 at the old price/i,
    );
  });

  it("shows no counts when the backend sends null counts", async () => {
    getSellerProducts.mockResolvedValue(
      productsPayload([{ ...product(1, "First Shirt"), carts_count: null, old_price_carts_count: null }]),
    );
    await openDashboard();
    expect(pw("seller-product-carts-btn")?.textContent, "the Carts button showed a count the seller may not see").not.toMatch(/·/);
    expect(pw("seller-product-old-price-carts"), "an old-price pill was drawn for a null count").toBeNull();
  });

  it("shows no old-price pill when no cart holds the old price", async () => {
    getSellerProducts.mockResolvedValue(
      productsPayload([{ ...product(1, "First Shirt"), carts_count: 4, old_price_carts_count: 0 }]),
    );
    await openDashboard();
    expect(pw("seller-product-carts-btn")?.textContent, "the Carts button does not show 4 carts").toMatch(/carts · 4/i);
    expect(pw("seller-product-old-price-carts"), "an old-price pill was drawn for 0 old-price carts").toBeNull();
  });
});
