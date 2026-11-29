// The orders' action sheets (Stage 7e part 3, components/DemoApp1/screens/
// OrderActionSheets), as the real details screen opens them: the pack choice,
// the pack's actions with their old flags, the item's actions with their old
// rules, and the delivery chat row (CL-3).
import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { motionValue } from "framer-motion";

const api = vi.hoisted(() => ({
  getOrderDetails: vi.fn(),
  GetReturnDetailsForOrderGroup: vi.fn(async () => null),
}));
const fetchData = vi.hoisted(() => vi.fn(async () => ({ success: true, data: { comments: [] } })));
const track = vi.hoisted(() => vi.fn());

vi.mock("services/order", () => ({ default: api }));
vi.mock("services/auth", () => ({ default: { UserID: () => 42, User: () => ({}) } }));
vi.mock("utils/fetchData", () => ({ fetchData }));
vi.mock("utils/orderFunnel", async (load) => ({
  ...(await load<typeof import("utils/orderFunnel")>()),
  trackOrderMgmt: track,
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/sy-en/settings/orders/G-1",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  useParams: () => ({ lang: "sy-en" }),
}));
vi.mock("next/dynamic", () => ({ default: () => () => null }));

import { NavCtx, type DemoNav } from "components/DemoApp1/screenNav";
import AppOrderDetail from "components/DemoApp1/screens/AppOrderDetail";
import { useAppStore } from "store";

const line = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  product_id: id * 10,
  qty: 1,
  offer_price: 10,
  image: "p.jpg",
  variation: [],
  product_details: { id: id * 10, name: `Shirt ${id}`, count_of_pieces: 1 },
  ...extra,
});

const pack = (id: number, status: string, extra: Record<string, unknown> = {}) => ({
  id,
  order_group_id: "G-1",
  order_status: { value: status, label: status },
  order_group_status: { value: status, label: status },
  order_amount: 10,
  created_at: "2030-01-10T09:30:15",
  shipping_address_data: {},
  details: [line(id * 10 + 1)],
  ...extra,
});

const draw = async (packs: unknown[]) => {
  api.getOrderDetails.mockResolvedValue(packs);
  const nav: DemoNav = {
    shown: "settings/orders/G-1",
    navigate: vi.fn(),
    back: vi.fn(),
    locale: "sy-en",
    t: (key) => key,
    barShrink: motionValue(1),
  };
  render(
    <NavCtx.Provider value={nav}>
      <AppOrderDetail />
    </NavCtx.Provider>,
  );
  await waitFor(() => expect(pw("demo-order-items-card"), "the details should show").not.toBeNull());
};

const pw = (id: string) => document.querySelector(`[data-pw="${id}"]`) as HTMLElement | null;
const more = () => fireEvent.click(pw("demo-orders-more")!);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("requestIdleCallback", () => 0);
  useAppStore.setState({ currency: { exchange_rate: 1, symbol: "USD", decimal_digits: 2 }, showNotificaionCircle: [] } as any);
});

describe("the three dots", () => {
  it("one pack: the pack actions open at once", async () => {
    await draw([pack(1, "pending", { can_cancele_order: true })]);
    more();
    await waitFor(() => expect(pw("hide-order-option"), "with one pack the pack's actions should open at once").not.toBeNull());
    expect(pw("app-order-pack-choice"), "with one pack there is no pack choice").toBeNull();
    expect(
      track.mock.calls.find(([e]) => e === "order_options_opened")?.[1],
      "opening the pack's actions should fire order_options_opened",
    ).toEqual({ order_id: 1, order_group_id: "G-1", order_status: "pending" });
  });

  it("two packs: the pack choice comes first", async () => {
    await draw([pack(1, "pending"), pack(2, "pending")]);
    more();
    await waitFor(() => expect(pw("app-order-pack-2"), "with two packs a pack choice should come first").not.toBeNull());
    expect(pw("hide-order-option"), "no pack action before a pack is chosen").toBeNull();
    fireEvent.click(pw("app-order-pack-2")!);
    await waitFor(() => expect(pw("hide-order-option"), "the chosen pack's actions should open").not.toBeNull());
    expect(pw("app-order-pack-menu")?.textContent, "the actions should name the chosen pack").toContain("Pack 2");
  });

  it("each pack action shows only with its flag", async () => {
    await draw([pack(1, "pending", { can_update_address: false, can_cancele_order: false })]);
    more();
    await waitFor(() => expect(pw("hide-order-option"), "Hide This Pack always shows").not.toBeNull());
    expect(pw("change-address-option"), "no address change without can_update_address").toBeNull();
    expect(pw("cancel-order-option"), "no cancel without can_cancele_order").toBeNull();
  });

  it("the address change and the cancel show with their flags", async () => {
    await draw([pack(1, "pending", { can_update_address: true, can_cancele_order: true })]);
    more();
    await waitFor(() => expect(pw("change-address-option"), "can_update_address should show the address change").not.toBeNull());
    expect(pw("cancel-order-option")?.textContent, "can_cancele_order should show the cancel with the pack id").toContain("Cancel This Pack 1");
  });

  it("an out for delivery pack offers the delivery chat row", async () => {
    await draw([pack(1, "out_for_delivery")]);
    more();
    await waitFor(() => expect(pw("app-order-delivery-chat"), "an out for delivery pack should offer the delivery chat").not.toBeNull());
  });

  it("a pack still preparing offers no delivery chat", async () => {
    await draw([pack(1, "preparing")]);
    more();
    await waitFor(() => expect(pw("hide-order-option"), "the pack's actions should open").not.toBeNull());
    expect(pw("app-order-delivery-chat"), "no delivery chat before the pack is out for delivery").toBeNull();
  });
});

describe("the item's actions", () => {
  const openItem = async (packs: unknown[], lineId: number) => {
    await draw(packs);
    fireEvent.click(document.querySelector(`[data-order-item="${lineId}"]`)!);
    await waitFor(() => expect(pw("hide-line-option"), "a tap on an item should open its actions").not.toBeNull());
  };

  it("each item action shows only when the old rules allow it", async () => {
    // A pending pack that can change and cancel: change and cancel, no return, no report.
    await openItem([pack(1, "pending", { can_change_variant: true, can_cancele_order: true })], 11);
    expect(pw("change-line-option"), "a not delivered pack that can change shows Change Product Request").not.toBeNull();
    expect(pw("cancel-line-option"), "a pack that can cancel shows Cancel This Product").not.toBeNull();
    expect(pw("return-line-option"), "a not delivered item cannot be returned").toBeNull();
    expect(pw("report-line-option"), "a not delivered item cannot be reported").toBeNull();
    expect(
      track.mock.calls.find(([e]) => e === "order_item_options_opened")?.[1],
      "opening the item's actions should fire order_item_options_opened",
    ).toEqual({ order_id: 1, item_id: 11, product_id: 110, order_status: "pending" });
  });

  it("a delivered item offers return and report, and a reported one says so", async () => {
    await openItem(
      [
        pack(1, "delivered", {
          details: [line(11, { can_return_product: true, return_days_limit: 1 })],
        }),
      ],
      11,
    );
    expect(pw("return-line-option")?.textContent, "a returnable delivered item should offer the return with its window").toContain(
      "Return This Product In 24 Hours",
    );
    expect(pw("report-line-option"), "a delivered item should offer the report").not.toBeNull();
    expect(pw("change-line-option"), "a delivered item cannot change").toBeNull();
  });

  it("a reported item shows the report answer and no report", async () => {
    await openItem([pack(1, "delivered", { details: [line(11, { is_reported: true })] })], 11);
    expect(pw("reported-line-option")?.textContent, "a reported item should say the report was received").toContain("We received your report");
    expect(pw("report-line-option"), "a reported item cannot be reported again").toBeNull();
    expect(pw("return-line-option"), "an item with no can_return_product gets no return option").toBeNull();
  });
});
