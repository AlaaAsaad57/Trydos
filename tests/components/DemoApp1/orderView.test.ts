// The real orders mapped into the design views' data (Stage 7e part 3,
// components/DemoApp1/orderView.ts): the tabs, the In Progress merge, the
// CL-1 status table, the design stage, the dates and the amounts.
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  TAB_STATUSES,
  getExpectedDelivery,
  groupPacks,
  mergeStatusPages,
  orderCard,
  orderDetail,
  remainingText,
  stageOf,
  statusView,
  type OrderWords,
} from "components/DemoApp1/orderView";

afterEach(() => vi.useRealTimers());

const DAY = 24 * 60 * 60 * 1000;

/** The design's words come back as `t:<key>`, the old ones as `tr:<key>`, so a test sees which table a word came from. */
const words: OrderWords = {
  t: (key) => `t:${key}`,
  tr: (key) => `tr:${key}`,
  language: "en",
};

/** Paid in Syrian pounds at 100 per USD, with no decimals. */
const SYP = { code: "SYP", exchange_rate: 100, symbol: "SYP", decimal_digits: 0 };

const line = (id: number, extra: Record<string, unknown> = {}) =>
  ({
    id,
    product_id: id * 10,
    product_variation_id: 5,
    qty: 1,
    price: 12,
    offer_price: 10,
    image: `p${id}.jpg`,
    variation: [{ id: 5, color: { name: "Red" }, size: "M" }],
    product_details: { id: id * 10, name: `Shirt ${id}`, count_of_pieces: 2, unit: "pc", shipping_days: 3 },
    ...extra,
  }) as any;

const pack = (id: number, group: string, status: string, extra: Record<string, unknown> = {}) =>
  ({
    id,
    order_group_id: group,
    order_status: { value: status, label: `label:${status}` },
    order_group_status: { value: status, label: `group:${status}` },
    order_amount: 10,
    currency: SYP,
    created_at: "2030-01-10T09:30:15",
    details: [line(id)],
    shipping_address: 1,
    shipping_address_data: {
      contact_person_name: "Sara Ali",
      phone: "+963 900",
      country: "Syria",
      city: "Damascus",
      address: "Home",
    },
    ...extra,
  }) as any;

describe("the tabs", () => {
  it("maps each tab to its group statuses", () => {
    expect(TAB_STATUSES.all, "All should read with no status filter").toBeNull();
    expect(TAB_STATUSES.in_progress, "In Progress should read pending, preparing and shipped").toEqual([
      "pending",
      "preparing",
      "shipped",
    ]);
    expect(TAB_STATUSES.delivered, "Delivered should read delivered").toEqual(["delivered"]);
    expect(TAB_STATUSES.returned, "Returned should read partial_return").toEqual(["partial_return"]);
    expect(TAB_STATUSES.cancelled, "Cancelled should read canceled").toEqual(["canceled"]);
  });

  it("merges the In Progress reads with no duplicate and no later card above a shown one", () => {
    const at = (id: number, day: number, status: string) =>
      ({ ...pack(id, `g${id}`, status), created_at: `2030-01-${String(day).padStart(2, "0")}T10:00:00` }) as any;
    const rows = mergeStatusPages([
      // Pending still has pages; its oldest row so far is the 20th.
      { status: "pending", rows: [at(1, 25, "pending"), at(2, 20, "pending")], hasMore: true },
      // Preparing has no more pages: its row of the 5th is older than pending's
      // oldest, so a later pending page could still go above it. It waits.
      { status: "preparing", rows: [at(3, 22, "preparing"), at(4, 5, "preparing"), at(1, 25, "pending")], hasMore: false },
      { status: "shipped", rows: [], hasMore: false },
    ]);
    expect(rows.map((r) => r.id), "the rows should be newest first, each once, and none older than the 20th").toEqual([1, 3, 2]);
  });

  it("builds one card per order group with its total in the paid currency", () => {
    const [group] = groupPacks([
      pack(1, "G-1", "pending", { order_amount: 10 }),
      pack(2, "G-1", "pending", { order_amount: 2.5 }),
    ]);
    const card = orderCard(group, null, new Date("2030-01-10T12:00:00"), words);
    expect(card.id, "the card should open its order group").toBe("G-1");
    expect(card.itemCount, "the card should count the lines of both packs").toBe(2);
    expect(card.total, "the total should be both packs in Syrian pounds (12.5 USD x 100)").toBe("1250");
    expect(card.currency, "the total's word should be the paid currency").toBe("SYP");
    expect(card.kind, "a pending group is drawn as in progress").toBe("in_progress");
  });

  it("shows Today only for an order of today", () => {
    const today = orderCard(pack(1, "G-1", "delivered"), SYP, new Date("2030-01-10T23:00:00"), words);
    expect(today.dayText, "an order of today should say Today").toBe("t:Today");
    expect(today.timeText, "the time should be the order's time").toBe("09:30:15");
    const later = orderCard(pack(1, "G-1", "delivered"), SYP, new Date("2030-01-11T08:00:00"), words);
    expect(later.dayText, "an order of an earlier day should show its date, not Today").toBe("Jan 10");
    const lastYear = orderCard(pack(1, "G-1", "delivered"), SYP, new Date("2031-02-01T08:00:00"), words);
    expect(lastYear.dayText, "an order of another year should show its year too").toBe("Jan 10, 2030");
  });
});

describe("the status words (CL-1)", () => {
  it.each([
    ["pending", "preparing", "label:pending", "orderWorkSmall", "label:pending"],
    ["preparing", "preparing", "t:Preparing", "orderWorkSmall", "t:Packing"],
    ["shipping_center", "preparing", "t:Preparing", "orderWorkSmall", "t:Packing"],
    ["ready_to_shipping", "preparing", "t:Preparing", "orderWorkSmall", "t:Packing"],
    ["shipped", "shipped", "t:Shipped", "orderRocketUpSmall", "t:Shipping Operations"],
    ["in_delivery_center", "shipped", "t:Shipped", "orderRocketUpSmall", "t:Shipping Operations"],
    ["out_for_delivery", "shipped", "t:Shipped", "orderRocketDownSmall", "t:On Way"],
    ["delivered", "delivered", "t:Delivered", undefined, "t:Delivered"],
    ["canceled", null, "label:canceled", undefined, "label:canceled"],
    ["something_new", null, "label:something_new", undefined, "label:something_new"],
  ])("maps every real status to its step, item word and timeline line: %s", (value, step, word, icon, lineWord) => {
    const view = statusView({ value, label: `label:${value}` }, words);
    expect(view.step, `${value} should reach the step ${step}`).toBe(step);
    expect(view.word, `${value} should show the item word ${word}`).toBe(word);
    expect(view.icon, `${value} should show the icon ${icon}`).toBe(icon);
    expect(view.line, `${value} should give the timeline line ${lineWord}`).toBe(lineWord);
  });

  it("picks the design stage from the least advanced item", () => {
    expect(stageOf(["preparing", "preparing"]), "all preparing is the preparing board").toBe("preparing");
    expect(stageOf(["preparing", "shipped"]), "one preparing and one past it is the split board").toBe("split");
    expect(stageOf(["delivered", "shipped"]), "shipped as the least advanced is the shipped board").toBe("shipped");
    expect(stageOf(["delivered", null]), "a cancelled item does not hold back a delivered one").toBe("delivered");
  });

  it("an order with every item cancelled reaches no step", () => {
    expect(stageOf([null, null]), "every item cancelled should reach no step").toBe("none");
    const { stage, data } = orderDetail({
      packs: [pack(1, "G-1", "preparing", { details: [line(1, { qty: 0 })] })],
      ratings: [],
      shop: null,
      now: new Date("2030-01-10T12:00:00"),
      words,
    });
    expect(stage, "an order whose only line has quantity 0 should reach no step").toBe("none");
    expect(data.items[0].statusLabel, "a line with quantity 0 should say Canceled, as the old page").toBe("tr:Canceled");
  });
});

describe("the details", () => {
  const detail = () =>
    orderDetail({
      packs: [
        pack(1, "G-1", "preparing"),
        pack(2, "G-1", "shipped", { details: [line(2, { product_details: { name: "Shirt 2", count_of_pieces: 3, unit: "kg", shipping_days: 5 } })] }),
      ],
      ratings: [],
      shop: null,
      shippingDurationDays: 2,
      now: new Date("2030-01-10T12:00:00"),
      words,
    });

  it("item row values: colour, size, pieces with unit, price in the paid currency", () => {
    const [first] = detail().data.items;
    expect(first.color, "the colour should come from the line's chosen variation").toBe("Red");
    expect(first.size, "the size should come from the line's chosen variation").toBe("M");
    expect(first.pieces, "Composed Of should be count_of_pieces with its unit word (the old unitKey rule)").toBe("2 tr:Piece");
    expect(first.price, "the price should be the offer price in Syrian pounds").toBe("1000");
    expect(first.currency, "the price's word should be the paid currency").toBe("SYP");
    expect(first.title, "a real item should show its product's name, not a demo word").toBe("Shirt 1");
  });

  it("shows every item of two packs with its own status and the chips per step", () => {
    const { stage, data } = detail();
    expect(data.items.map((i) => i.statusLabel), "each item should carry its own pack's status word").toEqual([
      "t:Preparing",
      "t:Shipped",
    ]);
    expect(stage, "one preparing and one shipped item is the split board").toBe("split");
    expect(
      data.chips.map((c) => `${c.count} ${c.label}`),
      "the chips should count every item, then the items of each step",
    ).toEqual(["2 t:Item", "1 t:Preparing", "1 t:Shipped"]);
  });

  it("address, recipient and contact come from the shipping address, and Waiting Shipment Number shows", () => {
    const { shipping } = detail().data;
    expect(shipping.address, "the address should be the order's shipping address").toBe("Syria | Damascus");
    expect(shipping.recipient, "the recipient should be the address's contact name").toBe("Sara Ali");
    expect(shipping.phone, "the contact should be the address's phone").toBe("+963 900");
    expect(shipping.shipmentId, "with no shipment fields the pill should wait for a number").toBeUndefined();
  });

  it("expected date and work days follow the old rule", () => {
    const { shipping } = detail().data;
    // The slowest line ships in 5 days, plus the store's 2: 7 work days.
    expect(shipping.expectedDays, "the work days should be the slowest line plus the store's duration").toBe("7 t:Work Days");
    expect(shipping.expectedDate, "the expected date should be the order date plus 7 days").toBe("Jan 17");
  });
});

describe("getExpectedDelivery (moved from OrderExpectedDeliveryCard)", () => {
  it("adds the slowest product's days to the store's shipping duration", () => {
    const { expectedWorkDays, expectedDate } = getExpectedDelivery({
      productsShippingDays: [2, "5", null, "x", -3],
      time: "2030-01-01T00:00:00.000Z",
      shippingDurationDays: "2",
    });
    expect(expectedWorkDays, "the work days are not slowest product + shipping duration").toBe(7);
    expect(expectedDate.toISOString(), "the expected date is not the order date plus the work days").toBe(
      new Date(Date.parse("2030-01-01T00:00:00.000Z") + 7 * DAY).toISOString(),
    );
  });

  it("counts from now when the order time is missing or unreadable, with no products", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2030-06-01T00:00:00.000Z"));
    expect(getExpectedDelivery({}).expectedDate.toISOString(), "a missing time did not count from now").toBe(
      "2030-06-01T00:00:00.000Z",
    );
    expect(
      getExpectedDelivery({ time: "not a date" }).expectedDate.toISOString(),
      "an unreadable time did not count from now",
    ).toBe("2030-06-01T00:00:00.000Z");
  });
});

describe("the remaining text", () => {
  const now = new Date("2030-01-10T12:00:00");
  it("the remaining text for 2+ days, 1 day and a late order", () => {
    expect(
      remainingText(new Date("2030-01-13T12:00:00"), now, words),
      "three days ahead should say Remaining 3 Days",
    ).toBe("t:Remaining {n} Days".replace("{n}", "3"));
    expect(
      remainingText(new Date("2030-01-11T12:00:00"), now, words),
      "one day ahead should use the design's Remaining 1 Day",
    ).toBe("t:Remaining 1 Day");
    expect(
      remainingText(new Date("2030-01-09T12:00:00"), now, words),
      "a late order should show its expected date",
    ).toBe("Jan 9");
  });
});
