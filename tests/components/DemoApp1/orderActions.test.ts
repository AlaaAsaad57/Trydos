// The old orders actions, moved into components/DemoApp1/orderActions.ts
// (Stage 7e part 3, plan Step 7): each one must send the old request to the
// market backend (or the comments backend for a rating) and fire its old
// event with the old properties (D-10, NFR-5).
import { beforeEach, describe, expect, it, vi } from "vitest";

const order = vi.hoisted(() => ({
  CancelOrder: vi.fn(async () => ({ success: true })),
  HideOrder: vi.fn(async () => ({ success: true })),
  HideOrderDetail: vi.fn(async () => ({ success: true })),
  changeOrderAddress: vi.fn(async () => ({ success: true })),
  CancelOrderItem: vi.fn(async () => ({ success: true })),
  ReportOrderItem: vi.fn(async () => ({ success: true })),
  changeOrderItemVariant: vi.fn(async () => ({ success: true })),
  CreateReturnRequest: vi.fn(async () => 77),
  getReturnRequestDetails: vi.fn(async () => ({ order_details: [{ detail_id: 11 }] })),
  ReturnProduct: vi.fn(async () => 77),
  UpdateReturnedProduct: vi.fn(async () => true),
  ConfirmReturnRequest: vi.fn(async () => ({})),
  CancelReturnRequest: vi.fn(async () => ({})),
  CancelReturn: vi.fn(async () => ({})),
  RateOrderWithhComment: vi.fn(async () => undefined),
}));
const track = vi.hoisted(() => vi.fn());

vi.mock("services/order", () => ({ default: order }));
vi.mock("utils/orderFunnel", async (load) => ({
  ...(await load<typeof import("utils/orderFunnel")>()),
  trackOrderMgmt: track,
}));

import {
  cancelLine,
  cancelPack,
  cancelReturnRequest,
  changeAddress,
  changeVariant,
  draftReturnLines,
  hideLine,
  hidePack,
  rateLine,
  reportLine,
  restoreLine,
  restoreOrder,
  startReturn,
  submitReturn,
  trackLineHide,
  trackLineReport,
  trackPackHide,
} from "components/DemoApp1/orderActions";

const line = { id: 11, product_id: 110, qty: 2, offer_price: 20, image: "a/b/p.jpg", variant: "Red-M", product_details: { id: 110 } } as any;
const pack = {
  id: 1,
  order_group_id: "G-1",
  order_amount: 40,
  order_status: { value: "pending" },
  payment_method: { value: "cash_on_delivery" },
  shipping_address: 5,
  owner_id: 3,
  owner_type: "shop",
  details: [line],
} as any;
/** The item's own pack: a second pack of the group, with its own return request. */
const otherPack = { ...pack, id: 2, return_request_id: 900, details: [line] } as any;

/** The event a call fired, by name. */
const fired = (name: string) => track.mock.calls.find(([event]) => event === name)?.[1];

beforeEach(() => vi.clearAllMocks());

describe("the pack actions", () => {
  it("cancel, hide and change address send the old requests and events", async () => {
    await cancelPack(pack, ["I Fear Quality"]);
    expect(order.CancelOrder, "cancel should send the pack id to the market backend").toHaveBeenCalledWith({ order_id: 1 });
    expect(fired("order_cancelled"), "cancel should fire order_cancelled with the old properties").toEqual({
      order_id: 1,
      order_value: 40,
      order_status: "pending",
      payment_type: "cash_on_delivery",
      cancel_reason: ["I Fear Quality"],
    });

    trackPackHide(pack);
    expect(fired("order_pack_hidden"), "the hide tap should fire order_pack_hidden").toEqual({ order_id: 1, order_group_id: "G-1" });
    await hidePack(pack);
    expect(order.HideOrder, "hide should send the pack id to the market backend").toHaveBeenCalledWith({ order_id: 1 });

    await changeAddress(pack, 9, "ring twice");
    expect(order.changeOrderAddress, "the address change should send the group and the new address only (CL-4)").toHaveBeenCalledWith({
      order_id: "G-1",
      address_id: 9,
    });
    expect(fired("order_address_changed"), "the address change should fire its event, with the note only as a flag").toEqual({
      order_id: "G-1",
      from_address_id: 5,
      to_address_id: 9,
      note_added: true,
    });
  });

  it("a refused cancel throws and fires no event", async () => {
    order.CancelOrder.mockRejectedValueOnce(new Error("refused"));
    await expect(cancelPack(pack, []), "a refusal of the market backend should reach the sheet").rejects.toThrow("refused");
    expect(fired("order_cancelled"), "no cancel event for a refused cancel").toBeUndefined();
  });
});

describe("the item actions", () => {
  it("change, cancel, return, report and hide send the old requests and events", async () => {
    await cancelLine(2, 11, 1);
    expect(order.CancelOrderItem, "the item cancel should send the item's pack, the item and the quantity").toHaveBeenCalledWith({
      order_id: 2,
      item_id: 11,
      qty: 1,
    });
    expect(fired("order_item_cancelled"), "the item cancel should fire its event").toEqual({ order_id: 2, item_id: 11, qty: 1 });

    await changeVariant(
      {
        type: "Color",
        currentColor: "Red",
        newColor: "blue-opt",
        productDetails: {
          sync_color_images: [{ color_option: "blue-opt", images: ["x/y/blue.jpg"] }],
          colors: [{ name: "Blue", option: "blue-opt" }],
        },
        detailId: 11,
      },
      line,
    );
    expect(order.changeOrderItemVariant, "the colour change should send the new colour's option and photo").toHaveBeenCalledWith({
      choice_1: "",
      color: "blue-opt",
      image: "blue.jpg",
      order_detail_id: 11,
    });
    expect(fired("order_item_change_requested"), "the change should fire its event").toEqual({
      change_type: "Color",
      order_detail_id: 11,
      product_id: 110,
      from_variant: "Red",
      to_variant: "blue-opt",
    });

    trackLineReport(pack, line);
    expect(fired("order_item_reported"), "the report tap should fire its event").toEqual({ order_id: 1, item_id: 11, product_id: 110 });
    await reportLine(pack, line, { points: [{ point: "delivery_time", values: ["too_late"] }], note: "late", image: null });
    expect(order.ReportOrderItem, "the report should send the old body").toHaveBeenCalledWith({
      order_id: 1,
      order_detail_id: 11,
      product_id: 110,
      order_group_id: "G-1",
      points: [{ point: "delivery_time", values: ["too_late"] }],
      note: "late",
      image: null,
    });

    trackLineHide(pack, line);
    expect(fired("order_item_hidden"), "the hide tap should fire its event").toEqual({ order_id: 1, item_id: 11, product_id: 110 });
    await hideLine(line);
    expect(order.HideOrderDetail, "the item hide should send the item id").toHaveBeenCalledWith({ detail_id: 11 });
  });

  it("an item's cancel and return use the item's own pack", async () => {
    await submitReturn({
      draft: { line, qty: 1, images: ["r.jpg"], reason: { id: 4 }, update: false },
      target: otherPack,
      returns: null,
      confirm: false,
    });
    expect(order.ReturnProduct, "the return should go to the item's own pack and its own request").toHaveBeenCalledWith({
      images: ["r.jpg"],
      order_detail_id: 11,
      product_id: 110,
      quantity: 1,
      reason_id: { id: 4 },
      return_request_id: 900,
      order_id: 2,
    });
    expect(fired("order_return_requested"), "the return should fire its event on the item's own pack").toEqual({
      order_id: 2,
      item_id: 11,
      product_id: 110,
      return_reason: 4,
      is_update: false,
      qty: 1,
      image_count: 1,
    });
    expect(order.ConfirmReturnRequest, "a delayed confirmation should not confirm the request").not.toHaveBeenCalled();
  });

  it("a first return opens a draft request and checks the item may join it", async () => {
    const result = await startReturn(pack, line);
    expect(order.CreateReturnRequest, "a pack with no request should open a draft").toHaveBeenCalledWith({ order_id: 1 });
    expect(result, "the item in the draft's lines may be returned").toEqual({ returnRequestId: 77, allowed: true });
  });
});

describe("the returns", () => {
  const returns = {
    return_requests_data: [
      {
        order_id: 2,
        return_request_id: 900,
        status: { value: "pending", name: "draft" },
        order_details: [{ detail_id: 11, already_return: true, return_request_id: 900 }],
      },
    ],
  } as any;
  const editable = { ...otherPack, edit_return_request: true, order_has_return_request: true };

  it("confirm and cancel return request send the old requests", async () => {
    await submitReturn({ draft: null, target: editable, returns, confirm: true });
    expect(order.ConfirmReturnRequest, "Confirm Return Request should send the draft request ids").toHaveBeenCalledWith({
      return_request_id: [900],
    });

    await cancelReturnRequest([editable], returns);
    expect(order.CancelReturnRequest, "Cancel Return Request should send the request ids").toHaveBeenCalledWith({
      return_request_id: [900],
    });
  });

  it("a return of 1 of 3 pieces keeps the bought quantity on its line", () => {
    // The order's own line: 3 pieces for 300. The return form hands on a copy
    // of it whose `qty` is the returned quantity (1).
    const bought = { ...line, id: 12, qty: 3, offer_price: 300 };
    const ordered = { ...pack, id: 3, details: [bought] };
    const draft = { line: { ...bought, qty: 1 }, qty: 1, images: [], reason: { id: 4 }, update: false };

    const [returned] = draftReturnLines([ordered], null, draft);

    expect(
      returned?.line.qty,
      "the confirmation divides the line's 300 by the line's quantity: with the returned quantity (1) there, one piece shows the money of all 3 pieces",
    ).toBe(3);
    expect(returned?.qty, "the shopper returns 1 piece, so the confirmation must count 1").toBe(1);
    expect(returned?.pack?.id, "the returned line lost its own pack, so its money has no currency").toBe(3);
  });
});

describe("hidden orders and the rating", () => {
  it("a restore sends the old requests and events", async () => {
    const card = { order_group_id: "G-1", pack_ids: [1, 2] } as any;
    await restoreOrder(card);
    expect(order.HideOrder, "the order restore should unhide every pack of the group").toHaveBeenCalledWith({ order_id: 2, is_hidden: false });
    expect(fired("order_restored"), "the order restore should fire its event").toEqual({ order_group_id: "G-1", pack_count: 2 });
    await restoreLine(card, 11);
    expect(order.HideOrderDetail, "the product restore should unhide the line").toHaveBeenCalledWith({ detail_id: 11, is_hidden: false });
    expect(fired("order_item_restored"), "the product restore should fire its event").toEqual({ order_group_id: "G-1", detail_id: 11 });
  });

  it("a rating goes to the comments backend with the old body and event", async () => {
    await rateLine(pack, line, { stars: 4, comment: "", images: [], ratingId: null });
    expect(order.RateOrderWithhComment, "the rating should send the stars for this line and owner").toHaveBeenCalledWith({
      comment: "",
      star_rating: 4,
      order_detail_id: 11,
      productId: 110,
      id: null,
      variant: "Red-M",
      owner_id: 3,
      owner_type: "shop",
      images: [],
    });
    expect(fired("order_item_rated"), "the rating should fire its event").toEqual({
      product_id: 110,
      order_detail_id: 11,
      star_rating: 4,
      has_comment: false,
      image_count: 0,
      is_edit: false,
    });
  });
});
