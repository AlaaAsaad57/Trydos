// The real orders list (Stage 7e part 3, components/DemoApp1/screens/AppOrders):
// the design's list on the market backend's orders, its tabs, paging, empty
// and error states, "Hidden Orders", and the old list events.
import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { motionValue } from "framer-motion";

const api = vi.hoisted(() => ({
  fetchOrders: vi.fn(),
  fetchHiddenOrders: vi.fn(),
  HideOrder: vi.fn(async () => ({ success: true })),
  HideOrderDetail: vi.fn(async () => ({ success: true })),
}));
const track = vi.hoisted(() => vi.fn());

vi.mock("services/orders", () => ({
  fetchOrders: api.fetchOrders,
  fetchHiddenOrders: api.fetchHiddenOrders,
}));
vi.mock("services/order", () => ({ default: { HideOrder: api.HideOrder, HideOrderDetail: api.HideOrderDetail } }));
vi.mock("utils/orderFunnel", async (load) => ({
  ...(await load<typeof import("utils/orderFunnel")>()),
  trackOrderMgmt: track,
}));

import { NavCtx, type DemoNav } from "components/DemoApp1/screenNav";
import AppOrders from "components/DemoApp1/screens/AppOrders";
import { useAppStore } from "store";

/** The end of the list: tests reach it by calling the observer's callback. */
let reachEnd: (() => void) | null = null;
class FakeObserver {
  constructor(cb: (entries: { isIntersecting: boolean }[]) => void) {
    reachEnd = () => cb([{ isIntersecting: true }]);
  }
  observe() {}
  disconnect() {}
}

const nav: DemoNav = {
  shown: "settings/orders",
  navigate: vi.fn(),
  back: vi.fn(),
  locale: "sy-en",
  t: (key) => key,
  barShrink: motionValue(1),
};

const row = (id: number, group: string, status = "pending") => ({
  id,
  order_group_id: group,
  order_status: { value: status, label: status },
  order_group_status: { value: status, label: `group ${status}` },
  order_amount: 10,
  created_at: `2030-01-${String(30 - id).padStart(2, "0")}T10:00:00`,
  details: [{ id: id * 10, image: "p.jpg", qty: 1 }],
});

/** A page answer of the market backend's order list. */
const page = (rows: unknown[], total: number) => ({ success: true, isSuccessful: true, data: { orders: rows, total } });

const draw = () =>
  render(
    <NavCtx.Provider value={nav}>
      <AppOrders />
    </NavCtx.Provider>,
  );

const card = (group: string) => document.querySelector(`[data-pw="demo-order-card-${group}"]`);

beforeEach(() => {
  vi.clearAllMocks();
  // An answer queued by one case must not reach the next.
  api.fetchOrders.mockReset();
  reachEnd = null;
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  useAppStore.setState({ currency: { exchange_rate: 1, symbol: "USD", decimal_digits: 2 } } as any);
  api.fetchOrders.mockResolvedValue(page([row(1, "G-1")], 1));
});
afterEach(() => vi.unstubAllGlobals());

describe("the real orders list", () => {
  it("shows the list skeleton first", async () => {
    let answer: (v: unknown) => void = () => {};
    api.fetchOrders.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    draw();
    expect(document.querySelector('[data-pw="app-orders-loading"]'), "the skeleton cards should show while the first page loads").not.toBeNull();
    await act(async () => answer(page([row(1, "G-1")], 1)));
    expect(card("G-1"), "the card should replace the skeleton once the market backend answers").not.toBeNull();
  });

  it("shows five tabs with no number", async () => {
    draw();
    await waitFor(() => expect(card("G-1"), "the first page should show").not.toBeNull());
    for (const [tab, word] of [
      ["all", "All"],
      ["in_progress", "In Progress"],
      ["delivered", "Delivered"],
      ["returned", "Returned"],
      ["cancelled", "Cancelled"],
    ]) {
      expect(
        document.querySelector(`[data-pw="demo-orders-filter-${tab}"]`)?.textContent,
        `the ${word} tab should show its word and no count (FR-5)`,
      ).toBe(word);
    }
  });

  it("a tab reads only its statuses", async () => {
    draw();
    await waitFor(() => expect(api.fetchOrders, "All should read with no status").toHaveBeenCalledWith(1, 10, ""));
    api.fetchOrders.mockClear();
    fireEvent.click(document.querySelector('[data-pw="demo-orders-filter-in_progress"]')!);
    await waitFor(() => expect(api.fetchOrders, "In Progress should make three reads").toHaveBeenCalledTimes(3));
    expect(
      api.fetchOrders.mock.calls.map((call) => call[2]),
      "In Progress should read pending, preparing and shipped, each from page 1",
    ).toEqual(["pending", "preparing", "shipped"]);
    api.fetchOrders.mockClear();
    fireEvent.click(document.querySelector('[data-pw="demo-orders-filter-returned"]')!);
    await waitFor(() =>
      expect(api.fetchOrders, "Returned should read partial_return only").toHaveBeenCalledWith(1, 10, "partial_return"),
    );
  });

  it("a card tap opens that order", async () => {
    draw();
    await waitFor(() => expect(card("G-1"), "the card should show").not.toBeNull());
    fireEvent.click(card("G-1")!.querySelector('[role="button"]')!);
    expect(nav.navigate, "the tap should open the order's details in the mount").toHaveBeenCalledWith("settings/orders/G-1");
  });

  it("loads the next page at the end and stops after the last", async () => {
    // 11 orders: two pages of 10.
    api.fetchOrders
      .mockResolvedValueOnce(page([row(1, "G-1")], 11))
      .mockResolvedValueOnce(page([row(2, "G-2"), row(1, "G-1")], 11));
    draw();
    await waitFor(() => expect(card("G-1"), "the first page should show").not.toBeNull());
    expect(reachEnd, "the end of a list with more pages should be watched").not.toBeNull();
    await act(async () => reachEnd!());
    await waitFor(() => expect(card("G-2"), "the second page should add its card").not.toBeNull());
    expect(api.fetchOrders, "the second read should ask page 2").toHaveBeenLastCalledWith(2, 10, "");
    expect(
      document.querySelectorAll('[data-pw="demo-order-card-G-1"]').length === 1,
      "a pack sent again on the next page should not draw a second card",
    ).toBe(true);
    expect(
      document.querySelector('[data-pw="app-orders-next-page"]'),
      "after the last page the list should stop watching its end",
    ).toBeNull();
  });

  it("an empty tab shows the empty state words", async () => {
    api.fetchOrders.mockResolvedValue(page([], 0));
    draw();
    await waitFor(() =>
      expect(
        document.querySelector('[data-pw="app-orders-empty"]')?.textContent,
        "an empty tab should say the old empty words",
      ).toContain("No orders found for this status."),
    );
  });

  it("a failed read shows the retry, which reads again", async () => {
    api.fetchOrders.mockResolvedValueOnce(undefined);
    draw();
    await waitFor(() =>
      expect(document.querySelector('[data-pw="app-orders-error"]'), "a failed read of the market backend should show the error").not.toBeNull(),
    );
    fireEvent.click(document.querySelector('[data-pw="app-orders-retry"]')!);
    await waitFor(() => expect(card("G-1"), "Try Again should read the list again and show it").not.toBeNull());
  });

  it("fires order_history_viewed and order_history_filtered at the old moments", async () => {
    draw();
    await waitFor(() =>
      expect(
        track.mock.calls.find(([e]) => e === "order_history_viewed")?.[1],
        "the first page should fire order_history_viewed with the old properties",
      ).toEqual({ status_filter: "all", order_count: 1, page: 1 }),
    );
    fireEvent.click(document.querySelector('[data-pw="demo-orders-filter-delivered"]')!);
    expect(
      track.mock.calls.find(([e]) => e === "order_history_filtered")?.[1],
      "a tab change should fire order_history_filtered",
    ).toEqual({ from_status: "all", to_status: "delivered" });
    track.mockClear();
    fireEvent.click(document.querySelector('[data-pw="demo-orders-filter-delivered"]')!);
    expect(
      track.mock.calls.find(([e]) => e === "order_history_filtered"),
      "a tap on the tab on show should fire nothing (the old rule)",
    ).toBeUndefined();
  });

  it("Hidden Orders lists hidden packs and products, and a restore brings the order back", async () => {
    api.fetchHiddenOrders.mockResolvedValue({
      data: [
        { ...row(5, "G-5"), is_hidden: true },
        { ...row(6, "G-6"), details: [{ id: 61, image: "p.jpg", is_hidden: true }, { id: 62, image: "q.jpg" }] },
      ],
    });
    draw();
    await waitFor(() => expect(card("G-1"), "the list should show").not.toBeNull());
    fireEvent.click(document.querySelector('[data-pw="demo-orders-more"]')!);
    fireEvent.click(await screen.findByText("Hidden Orders"));
    await waitFor(() =>
      expect(
        document.querySelectorAll('[data-pw="hidden-order-card"]').length === 2,
        "Hidden Orders should list one card per hidden order group",
      ).toBe(true),
    );
    expect(track.mock.calls.some(([e]) => e === "hidden_orders_opened"), "opening Hidden Orders should fire its event").toBe(true);
    expect(document.querySelector('[data-pw="restore-hidden-product"]'), "a hidden product of a shown order should have its own restore").not.toBeNull();

    api.fetchOrders.mockClear();
    fireEvent.click(document.querySelector('[data-pw="restore-hidden-order"]')!);
    fireEvent.click(await screen.findByText("Confirm"));
    await waitFor(() =>
      expect(api.HideOrder, "the restore should unhide the pack on the market backend").toHaveBeenCalledWith({ order_id: 5, is_hidden: false }),
    );
    await waitFor(() => expect(api.fetchOrders, "a restored order should make the list read again").toHaveBeenCalled());
  });
});
