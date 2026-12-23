// The real order details (Stage 7e part 3, components/DemoApp1/screens/
// AppOrderDetail): the design's details on the market backend's order group,
// "Order Not Found", the pack and item actions, the returns, the rating, and
// the forms that load on first need (F-2).
import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { motionValue } from "framer-motion";

const api = vi.hoisted(() => ({
  getOrderDetails: vi.fn(),
  GetReturnDetailsForOrderGroup: vi.fn(),
  RateOrderWithhComment: vi.fn(async () => undefined),
  CancelOrderItem: vi.fn(async () => ({ success: true })),
  CreateReturnRequest: vi.fn(async () => 900),
  getReturnRequestDetails: vi.fn(async () => ({ order_details: [{ detail_id: 21 }] })),
}));
const fetchData = vi.hoisted(() => vi.fn());
const track = vi.hoisted(() => vi.fn());
const search = vi.hoisted(() => ({ value: new URLSearchParams() }));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }));
const forms = vi.hoisted(() => ({ loaded: false }));

vi.mock("services/order", () => ({ default: api }));
vi.mock("services/auth", () => ({ default: { UserID: () => 42, User: () => ({}) } }));
vi.mock("utils/fetchData", () => ({ fetchData }));
vi.mock("utils/orderFunnel", async (load) => ({
  ...(await load<typeof import("utils/orderFunnel")>()),
  trackOrderMgmt: track,
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => search.value,
  usePathname: () => "/sy-en/settings/orders/G-1",
  useRouter: () => router,
  useParams: () => ({ lang: "sy-en" }),
}));
// The forms are their own chunk: this stand-in says when its code was loaded.
vi.mock("components/DemoApp1/screens/OrderFormSheets", () => {
  forms.loaded = true;
  return {
    default: ({ form }: { form: { kind: string } | null }) =>
      form ? <div data-testid={`form-${form.kind}`} /> : null,
  };
});
vi.mock("components/DemoApp1/screens/CartAddressSheet", () => ({ default: () => null }));
// next/dynamic as in the app: the chunk loads when the component first draws.
vi.mock("next/dynamic", async () => {
  const React = await import("react");
  return {
    default: (load: () => Promise<{ default: React.ComponentType<any> }>, opts: { loading: () => React.ReactNode }) =>
      function Dynamic(props: any) {
        const [View, setView] = React.useState<React.ComponentType<any> | null>(null);
        React.useEffect(() => {
          load().then((m) => setView(() => m.default));
        }, []);
        return View ? <View {...props} /> : <>{opts.loading()}</>;
      },
  };
});

import { NavCtx, type DemoNav } from "components/DemoApp1/screenNav";
import AppOrderDetail from "components/DemoApp1/screens/AppOrderDetail";
import { useAppStore } from "store";
import { useNotificationStore } from "store/notifications/reducer";

const line = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  product_id: id * 10,
  product_variation_id: 1,
  qty: 1,
  price: 12,
  offer_price: 10,
  image: `p${id}.jpg`,
  variation: [{ id: 1, color: { name: "Red" }, size: "M" }],
  product_details: { id: id * 10, name: `Shirt ${id}`, count_of_pieces: 1, unit: "pc", shipping_days: 2 },
  ...extra,
});

const pack = (id: number, status: string, lines: unknown[], extra: Record<string, unknown> = {}) => ({
  id,
  order_group_id: "G-1",
  order_status: { value: status, label: status },
  order_group_status: { value: status, label: status },
  order_amount: 10,
  created_at: "2030-01-10T09:30:15",
  currency: { code: "USD", exchange_rate: 1, symbol: "USD", decimal_digits: 2 },
  payment_method: { value: "card" },
  shipping_address: 1,
  shipping_address_data: { contact_person_name: "Sara Ali", phone: "+963 900", country: "Syria", city: "Damascus" },
  can_cancele_order: true,
  details: lines,
  ...extra,
});

let nav: DemoNav;
const draw = (id = "G-1") => {
  nav = {
    shown: `settings/orders/${id}`,
    navigate: vi.fn(),
    back: vi.fn(),
    locale: "sy-en",
    t: (key) => key,
    barShrink: motionValue(1),
  };
  return render(
    <NavCtx.Provider value={nav}>
      <AppOrderDetail />
    </NavCtx.Provider>,
  );
};

const pw = (id: string) => document.querySelector(`[data-pw="${id}"]`) as HTMLElement | null;
const loaded = () =>
  waitFor(() => expect(pw("demo-order-items-card"), "the details should show once the market backend answers").not.toBeNull());

/** No idle prefetch unless a case runs it, so a case sees when the forms load. */
let idle: (() => void)[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  api.getOrderDetails.mockReset();
  idle = [];
  vi.stubGlobal("requestIdleCallback", (cb: () => void) => idle.push(cb));
  search.value = new URLSearchParams();
  fetchData.mockResolvedValue({ success: true, data: { comments: [] } });
  useAppStore.setState({
    currency: { exchange_rate: 1, symbol: "USD", decimal_digits: 2 },
    settings: { starting_setting: { shipping_duration_days: 1 } },
    showNotificaionCircle: [],
    shouldUpdateOrders: 0,
  } as any);
});
afterEach(() => vi.unstubAllGlobals());

describe("the order details on real data", () => {
  it("shows the details skeleton while the order loads", async () => {
    api.getOrderDetails.mockReturnValue(new Promise(() => {}));
    draw();
    expect(pw("app-order-detail-loading"), "the details skeleton should show while the market backend reads the order").not.toBeNull();
    expect(pw("demo-back"), "the real header should show over the skeleton, so its words paint at once").not.toBeNull();
  });

  it("shows every item of two packs with each item's status", async () => {
    api.getOrderDetails.mockResolvedValue([pack(1, "preparing", [line(11)]), pack(2, "shipped", [line(21)])]);
    draw();
    await loaded();
    expect(pw("demo-order-item-status-11")?.textContent, "the first pack's item should show its own status").toContain("Preparing");
    expect(pw("demo-order-item-status-21")?.textContent, "the second pack's item should show its own status").toContain("Shipped");
  });

  it("the header tiles show the real number, date and total", async () => {
    api.getOrderDetails.mockResolvedValue([pack(1, "preparing", [line(11)]), pack(2, "shipped", [line(21)], { order_amount: 5 })]);
    draw();
    await loaded();
    expect(pw("demo-order-detail-number")?.textContent, "Order Number should be the real order group").toContain("# G-1");
    expect(pw("demo-order-detail-date")?.textContent, "Order Date should be the order's time").toContain("09:30:15");
    expect(pw("demo-order-detail-invoice")?.textContent, "Order Invoice should be both packs' total in the paid currency").toContain("15 USD");
    expect(pw("demo-order-recipient")?.textContent, "the recipient should come from the shipping address").toBe("Sara Ali");
  });

  it("an empty order group shows Order Not Found, and Go to My Orders opens the list", async () => {
    api.getOrderDetails.mockResolvedValue([]);
    draw();
    await waitFor(() => expect(pw("order-not-found"), "an empty order group should say Order Not Found").not.toBeNull());
    fireEvent.click(pw("order-not-found-list")!);
    expect(nav.navigate, "Go to My Orders should open the list").toHaveBeenCalledWith("settings/orders", -1);
  });

  it("an unknown id or a failed read shows Order Not Found", async () => {
    api.getOrderDetails.mockResolvedValue(null);
    draw("a%20b");
    await waitFor(() => expect(pw("order-not-found"), "a failed read (null) should say Order Not Found").not.toBeNull());
    expect(api.getOrderDetails, "the id from the path should be decoded once before the service encodes it (S-6)").toHaveBeenCalledWith("a b");

    api.getOrderDetails.mockRejectedValue(new Error("offline"));
    draw("%E0%A4%A");
    await waitFor(() =>
      expect(document.querySelectorAll('[data-pw="order-not-found"]').length === 2, "a read error should say Order Not Found too").toBe(true),
    );
    expect(api.getOrderDetails, "a bad % sequence should be sent as written, not throw").toHaveBeenCalledWith("%E0%A4%A");
  });

  it("opens the start pack from order_id and the chat from chat_id", async () => {
    search.value = new URLSearchParams("order_id=2&chat_id=2");
    api.getOrderDetails.mockResolvedValue([pack(1, "preparing", [line(11)]), pack(2, "out_for_delivery", [line(21)])]);
    fetchData.mockImplementation(async ({ url }: { url: string }) =>
      url.includes("get-recipient")
        ? { success: true, data: { recipient: { id: 9 }, chat_participant: { id: 5 } } }
        : { success: true, data: { comments: [] } },
    );
    draw();
    await loaded();
    expect(
      track.mock.calls.find(([e]) => e === "order_details_viewed")?.[1],
      "order_id should make pack 2 the start pack",
    ).toMatchObject({ order_id: 2 });
    await waitFor(() =>
      expect(
        fetchData.mock.calls.find(([a]) => String(a.url).includes("get-recipient"))?.[0]?.body,
        "chat_id should open pack 2's delivery chat on the chat backend",
      ).toContain('"order_id":2'),
    );
    await waitFor(() =>
      expect(
        String(useAppStore.getState().activeChat?.id),
        "the new delivery chat (participant 5) must not be named ch-5: a reload on that address reads 5 as a contact's user id and opens that person's chat",
      ).toBe("ch-order-5"),
    );
  });

  it("fires order_details_viewed once", async () => {
    api.getOrderDetails.mockResolvedValue([pack(1, "preparing", [line(11)])]);
    draw();
    await loaded();
    act(() => useAppStore.setState({ shouldUpdateOrders: 1 } as any));
    await waitFor(() => expect(api.getOrderDetails, "the store's refresh should read the order again").toHaveBeenCalledTimes(2));
    expect(
      track.mock.calls.filter(([e]) => e === "order_details_viewed").length === 1,
      "a refresh should not fire order_details_viewed again",
    ).toBe(true);
  });

  it("the chosen pack stays after a refresh", async () => {
    api.getOrderDetails.mockResolvedValue([pack(1, "preparing", [line(11)]), pack(2, "preparing", [line(21)])]);
    draw();
    await loaded();
    fireEvent.click(pw("demo-orders-more")!);
    fireEvent.click(await waitFor(() => pw("app-order-pack-2")!));
    act(() => useAppStore.setState({ shouldUpdateOrders: 1 } as any));
    await waitFor(() => expect(api.getOrderDetails, "the refresh should read the order again").toHaveBeenCalledTimes(2));
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(pw("demo-orders-more")!);
    await waitFor(() =>
      expect(pw("app-order-pack-2")?.getAttribute("aria-current"), "pack 2 should still be the chosen pack after the refresh").toBe("true"),
    );
  });

  it("an item's cancel and return use the item's own pack", async () => {
    api.getOrderDetails.mockResolvedValue([pack(1, "preparing", [line(11)]), pack(2, "preparing", [line(21)])]);
    draw();
    await loaded();
    fireEvent.click(document.querySelector('[data-order-item="21"]')!);
    fireEvent.click(await waitFor(() => pw("cancel-line-option")!));
    fireEvent.click(await waitFor(() => pw("cancel-line-reason")!));
    fireEvent.click(pw("cancel-line-submit")!);
    fireEvent.click(await waitFor(() => within(pw("app-order-cancel-confirm")!).getByRole("checkbox")));
    fireEvent.click(pw("cancel-order-confirm")!);
    await waitFor(() =>
      expect(api.CancelOrderItem, "the item's cancel should go to its own pack (2), not the active one").toHaveBeenCalledWith({
        order_id: 2,
        item_id: 21,
        qty: 1,
      }),
    );
  });

  it("a pack with a return request shows status, confirm, cancel, returned quantity and refund line", async () => {
    const returned = { detail_id: 11, already_return: true, return_request_id: 900, return_request_product_id: 5, return_request_product_quantity: 1 };
    api.getOrderDetails.mockResolvedValue([
      pack(1, "delivered", [line(11)], { return_request_id: 900, edit_return_request: true, order_has_return_request: true }),
    ]);
    api.GetReturnDetailsForOrderGroup.mockResolvedValue({
      return_requests_data: [{ order_id: 1, return_request_id: 900, status: { value: "pending", name: "draft" }, order_details: [returned] }],
    });
    const first = draw();
    await waitFor(() => expect(pw("app-order-return-1"), "a pack with a return request should show its return part").not.toBeNull());
    expect(pw("app-order-return-status-1")?.textContent, "the return part should show the request's step").toBe("Product Return Has Been Requested");
    expect(pw("app-order-return-confirm-1"), "a draft request should offer Confirm Return Request").not.toBeNull();
    expect(pw("app-order-return-cancel-1"), "an open request should offer Cancel Return Request").not.toBeNull();
    first.unmount();

    api.GetReturnDetailsForOrderGroup.mockResolvedValue({
      return_requests_data: [{ order_id: 1, return_request_id: 900, status: { value: "returned_to_location", name: "returned" }, order_details: [returned] }],
    });
    draw();
    await waitFor(() => expect(pw("app-order-line-note-11"), "a returned item should show its note").not.toBeNull());
    expect(pw("app-order-line-note-11")?.textContent, "the note should show the returned quantity").toContain("Returned: 1");
    // English shows every word with a capital (titleCaseWords).
    expect(pw("app-order-line-note-11")?.textContent, "a returned item should say its money is back in the wallet").toContain("Back To Your Wallet");
    expect(pw("app-order-return-1")?.textContent, "the return part should show the refund line").toContain("Back To Your Wallet 10 USD");
  });

  it("a star tap saves the rating", async () => {
    api.getOrderDetails.mockResolvedValue([pack(1, "delivered", [line(11)], { owner_id: 3, owner_type: "shop" })]);
    draw();
    await loaded();
    fireEvent.click(pw("demo-order-star-11-4")!);
    await waitFor(() =>
      expect(api.RateOrderWithhComment, "a star tap should save 4 stars on the comments backend").toHaveBeenCalledWith(
        expect.objectContaining({ star_rating: 4, order_detail_id: 11 }),
      ),
    );
    expect(pw("demo-order-star-11-4")?.querySelector("img")?.getAttribute("src"), "the 4th star should show filled").toContain("orderStarFilled");
    expect(document.querySelector('[data-pw^="app-order-line-menu"]'), "a star tap should not open the item's actions (S-2)").toBeNull();
  });

  it("a failed save puts the stars back and shows the error", async () => {
    api.getOrderDetails.mockResolvedValue([pack(1, "delivered", [line(11)])]);
    api.RateOrderWithhComment.mockRejectedValueOnce(new Error("comments backend refused"));
    draw();
    await loaded();
    fireEvent.click(pw("demo-order-star-11-3")!);
    await waitFor(() =>
      expect(
        pw("demo-order-star-11-3")?.querySelector("img")?.getAttribute("src"),
        "a refused save should put the stars back",
      ).toContain("orderStarOutline"),
    );
    expect(
      useNotificationStore.getState().notifications.map((n: { type: string; message: string }) => `${n.type}: ${n.message}`),
      "a refused save should show the error notice",
    ).toContain("error: Something Went Wrong");
  });

  it("Rate & Get Money moves to the first unrated item", async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    api.getOrderDetails.mockResolvedValue([pack(1, "delivered", [line(11), line(12)])]);
    fetchData.mockResolvedValue({ success: true, data: { comments: [{ id: "c1", product_id: "110", order_details_id: "11", star_rating: 5 }] } });
    draw();
    await waitFor(() => expect(pw("demo-order-star-11-5")?.querySelector("img")?.getAttribute("src"), "item 11 is rated").toContain("Filled"));
    fireEvent.click(pw("demo-order-rate-cta")!);
    expect(scroll, "Rate & Get Money should scroll to an item").toHaveBeenCalled();
    expect(scroll.mock.contexts[0], "it should be item 12, the first with no rating").toBe(document.querySelector('[data-order-item="12"]'));
  });

  it("Show In Map, the QR mark, Pickup Now and Add Authorized Recipient each say Soon available", async () => {
    api.getOrderDetails.mockResolvedValue([pack(1, "shipped", [line(11)])]);
    draw();
    await loaded();
    for (const id of ["demo-order-show-map", "demo-order-shipment-qr", "demo-order-add-recipient"]) {
      fireEvent.click(pw(id)!);
      expect(screen.queryByText("Soon available"), `${id} should say Soon available`).not.toBeNull();
    }
    expect(pw("demo-order-pickup-now"), "Pickup Now is drawn only on the pickup board, which a real order never reaches").toBeNull();
  });

  it("the real screen has no stage menu, and ?stage and ?sheet change nothing", async () => {
    search.value = new URLSearchParams("stage=shipped&sheet=pickup");
    api.getOrderDetails.mockResolvedValue([pack(1, "preparing", [line(11)])]);
    draw();
    await loaded();
    fireEvent.click(pw("demo-orders-more")!);
    expect(pw("demo-order-stage-menu"), "the three dots should not open the demo's stage menu").toBeNull();
    expect(pw("demo-order-pickup-sheet"), "?sheet=pickup should not open the pickup sheet").toBeNull();
    expect(pw("demo-order-item-status-11")?.textContent, "?stage=shipped should not change the real status").toContain("Preparing");
  });

  it("the form sheets are not loaded before the first tap", async () => {
    forms.loaded = false;
    api.getOrderDetails.mockResolvedValue([pack(1, "delivered", [line(11)])]);
    draw();
    await loaded();
    expect(idle.length > 0, "the details should ask for the forms' code in idle time (F-2)").toBe(true);
    expect(forms.loaded, "the forms' code should not be in the details' first load").toBe(false);
    fireEvent.click(pw("demo-order-comment-11")!);
    await waitFor(() => expect(screen.queryByTestId("form-comment"), "Add Comment… should open the comment form").not.toBeNull());
    expect(forms.loaded, "the first tap should load the forms' code").toBe(true);
    expect(document.querySelector('[data-pw="app-order-line-menu"]'), "Add Comment… should not open the item's actions (S-2)").toBeNull();
  });
});
