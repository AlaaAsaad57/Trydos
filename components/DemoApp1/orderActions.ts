import Order from "services/order";
import { ORDER_MGMT_EVENTS, trackOrderMgmt } from "utils/orderFunnel";
import type { ReportPointSelection } from "utils/orderReportOptions";
import type { OrderInterface, returnDetails } from "utils/types/OrderInterface";

/*
  The old orders actions (Stage 7e part 3, plan Step 7), moved out of the old
  components with no change to their requests, their rules or their events
  (D-10). No React: the new sheets (OrderActionSheets, OrderFormSheets,
  OrderReturnPanel) call these and draw the result. Each request throws on a
  refusal, as the old service does, so a sheet can stay open and show it.

  Where each one came from:
   - pack:   OrderOptionsMenu, OrderCancelConfirmationWindow, ChangeAddressWidget
   - line:   OrderItemOptions, CancelOrderItemConfirmationWindow,
             ChangeOrderItemConfirmWindow, ReportOrderItemWrapper
   - return: OrderItemOptions (initializeReturn), ReturnOrderItemWrapper,
             OrderItemReturnConfirmationWindow, OrderDetailsWrapper
             (OrderExpandedDetails), OrderRetailsReturnInfo
   - hidden: HiddenOrdersWidget, HiddenOrderItem
   - rating: RatingOrderItem
*/

type Pack = OrderInterface;
type Line = OrderInterface["details"][number];

/* ------------------------------------------------------------- the rules */

/** Which pack actions show (the old OrderOptionsMenu's rules). */
export function packActions(pack: Pack) {
  return {
    changeAddress: Boolean(pack?.can_update_address),
    hide: true,
    cancel: Boolean(pack?.can_cancele_order),
  };
}

/** True when this line is already in its pack's return request. */
export function isLineInReturn(pack: Pack, line: Line, returns: returnDetails | null) {
  return !!returns?.return_requests_data
    ?.find((s) => s.order_id === pack?.id)
    ?.order_details?.find((s) => s.detail_id === line?.id)?.already_return;
}

/** Which line actions show (the old OrderItemOptions's rules). */
export function lineActions(pack: Pack, line: Line, returns: returnDetails | null) {
  const delivered = pack?.order_status?.value === "delivered";
  const qty = Number(line?.qty);
  const inReturn = isLineInReturn(pack, line, returns);
  let canReturn = false;
  if (delivered && qty !== 0) {
    if (inReturn) canReturn = Boolean(pack?.edit_return_request);
    else if (pack?.order_has_return_request && !pack?.edit_return_request) canReturn = false;
    else canReturn = line?.can_return_product === true;
  }
  return {
    change: !delivered && Boolean(pack?.can_change_variant) && qty !== 0,
    cancel: Boolean(pack?.can_cancele_order) && qty > 0,
    return: canReturn,
    /** "Update Return Request For This Product" instead of "Return This Product". */
    returnIsUpdate: inReturn,
    report: delivered && !line?.is_reported,
    reported: delivered && Boolean(line?.is_reported),
    hide: true,
  };
}

/**
 * The return window under "Return This Product": 1 day reads "24 Hours",
 * more reads "<n> Days". Null hides the sentence (no whole number above 0).
 */
export function returnWindow(line: Line): { count: number; unit: "Hours" | "Days" } | null {
  const days = Number(line?.return_days_limit);
  if (!(Number.isInteger(days) && days > 0)) return null;
  return days === 1 ? { count: 24, unit: "Hours" } : { count: days, unit: "Days" };
}

/** Hiding the only line of a pack hides the pack (the old confirm's message). */
export const isLastLine = (pack: Pack) => (pack?.details?.length ?? 0) <= 1;

/** After hiding the last line, leave for the list only when no other pack of the group stays. */
export function leavesAfterLineHide(pack: Pack, packs: readonly Pack[]) {
  const others = packs.filter((p) => String(p.id) !== String(pack?.id)).length;
  return isLastLine(pack) && others === 0;
}

/** The delivery chat opener's pack id (CL-3): out for delivery, or a return out for return. */
export function chatTarget(pack: Pack | null, returns: returnDetails | null) {
  if (!pack) return null;
  if (pack.order_status?.value === "out_for_delivery") return pack.id;
  const ret = returns?.return_requests_data?.find((s) => s.order_id === pack.id);
  if (ret?.status?.value === "out_for_return") return pack.return_request_id ?? null;
  return null;
}

/* ------------------------------------------------------ the option sheets */

export const trackPackOptions = (pack: Pack) =>
  trackOrderMgmt(ORDER_MGMT_EVENTS.ORDER_OPTIONS_OPENED, {
    order_id: pack?.id,
    order_group_id: pack?.order_group_id,
    order_status: pack?.order_status?.value,
  });

export const trackLineOptions = (pack: Pack, line: Line) =>
  trackOrderMgmt(ORDER_MGMT_EVENTS.ORDER_ITEM_OPTIONS_OPENED, {
    order_id: pack?.id,
    item_id: line?.id,
    product_id: line?.product_id,
    order_status: pack?.order_status?.value,
  });

/* ------------------------------------------------------------ the pack */

/** "Hide This Pack" tapped: the old page fired its event on the tap, before the question. */
export const trackPackHide = (pack: Pack) =>
  trackOrderMgmt(ORDER_MGMT_EVENTS.ORDER_PACK_HIDDEN, {
    order_id: pack?.id,
    order_group_id: pack?.order_group_id,
  });

export const hidePack = (pack: Pack) => Order.HideOrder({ order_id: pack.id });

export async function cancelPack(pack: Pack, reasons: string[]) {
  await Order.CancelOrder({ order_id: pack.id });
  trackOrderMgmt(ORDER_MGMT_EVENTS.ORDER_CANCELLED, {
    order_id: pack.id,
    order_value: pack.order_amount,
    order_status: pack.order_status?.value,
    payment_type: pack.payment_method?.value,
    cancel_reason: reasons,
  });
}

/**
 * "Change Delivery Address & Note". The request sends only the address: the
 * old one never sent the note either, and only the event reads it (CL-4).
 */
export async function changeAddress(pack: Pack, toAddressId: number, note: string) {
  await Order.changeOrderAddress({
    order_id: pack.order_group_id,
    address_id: toAddressId,
  });
  trackOrderMgmt(ORDER_MGMT_EVENTS.ORDER_ADDRESS_CHANGED, {
    order_id: pack.order_group_id,
    from_address_id: pack.shipping_address,
    to_address_id: toAddressId,
    note_added: note !== "",
  });
}

/* ------------------------------------------------------------ the line */

export async function cancelLine(packId: number, lineId: number, qty: number) {
  await Order.CancelOrderItem({ order_id: packId, item_id: lineId, qty });
  trackOrderMgmt(ORDER_MGMT_EVENTS.ORDER_ITEM_CANCELLED, {
    order_id: packId,
    item_id: lineId,
    qty,
  });
}

/** "Hide This Product" tapped: its event fires on the tap, as before. */
export const trackLineHide = (pack: Pack, line: Line) =>
  trackOrderMgmt(ORDER_MGMT_EVENTS.ORDER_ITEM_HIDDEN, {
    order_id: pack?.id,
    item_id: line?.id,
    product_id: line?.product_id,
  });

export const hideLine = (line: Line) => Order.HideOrderDetail({ detail_id: line.id });

/** "Report This Product" tapped: its event fires on the tap, as before. */
export const trackLineReport = (pack: Pack, line: Line) =>
  trackOrderMgmt(ORDER_MGMT_EVENTS.ORDER_ITEM_REPORTED, {
    order_id: pack?.id,
    item_id: line?.id,
    product_id: line?.product_id,
  });

export const reportLine = (
  pack: Pack,
  line: Line,
  report: { points: ReportPointSelection[]; note: string; image: File | null },
) =>
  Order.ReportOrderItem({
    order_id: pack.id,
    order_detail_id: line.id,
    product_id: line.product_id,
    order_group_id: pack.order_group_id,
    points: report.points,
    note: report.note,
    image: report.image,
  });

/** A colour or size change of a line (the old change confirmation). */
export type VariantChange = {
  type: "Color" | "Size";
  currentColor?: string;
  currentSize?: string;
  newColor?: string;
  newSize?: string;
  productDetails: {
    sync_color_images?: { color_name?: string; color_option?: string; images?: string[] }[];
    colors?: { name?: string; option?: string }[];
  };
  detailId: number;
};

/** True when the change picks another colour or size (the old `isChanged`). */
export function variantChanged(change: VariantChange) {
  if (change.type === "Color")
    return change.currentColor?.toLowerCase() !== change.newColor?.toLowerCase();
  return change.currentSize?.toLowerCase() !== change.newSize?.toLowerCase();
}

export async function changeVariant(change: VariantChange, line: Line) {
  const image =
    change.productDetails?.sync_color_images?.find(
      (s) => s?.color_option === change.newColor,
    )?.images?.[0] || line?.image;
  const parts = String(image ?? "").split("/");
  await Order.changeOrderItemVariant({
    choice_1: change.newSize ?? "",
    color: change.productDetails?.colors?.find(
      (s) => s.name === change.newColor || s.option === change.newColor,
    )?.option,
    image: parts[parts.length - 1],
    order_detail_id: change.detailId,
  });
  trackOrderMgmt(ORDER_MGMT_EVENTS.ORDER_ITEM_CHANGE_REQUESTED, {
    change_type: change.type,
    order_detail_id: change.detailId,
    product_id: line?.product_id,
    from_variant: change.type === "Color" ? change.currentColor : change.currentSize,
    to_variant: change.type === "Color" ? change.newColor : change.newSize,
  });
}

/* ---------------------------------------------------------- the returns */

const isDraftReturnStatus = (status: { value?: string; name?: string } | null | undefined) =>
  !status?.value || Boolean(status?.name?.toLowerCase?.().includes("draft"));

/**
 * "Return This Product" on a pack with no return request yet: open a draft
 * request, then check that this line may join it (the old initializeReturn).
 * `allowed` false: "return this product is not allowed".
 */
export async function startReturn(pack: Pack, line: Line): Promise<{ returnRequestId: number | undefined; allowed: boolean }> {
  if (pack.return_request_id) return { returnRequestId: pack.return_request_id, allowed: true };
  const id = await Order.CreateReturnRequest({ order_id: pack.id });
  if (!id) throw new Error("No return request id");
  const details = await Order.getReturnRequestDetails({
    order_id: pack.id,
    return_request_id: id,
  });
  return {
    returnRequestId: id,
    allowed: Boolean(details?.order_details?.find((s) => s.detail_id === line.id)),
  };
}

/** What the return form sends to its confirmation. */
export type ReturnDraft = {
  line: Line;
  qty: number;
  images: string[];
  reason: { id: number; is_cost_by_system?: number; cost?: number; reason_ae_en?: string };
  /** The line is already in the request: update it. */
  update: boolean;
  returnRequestProductId?: number;
};

/**
 * The products a return confirmation sends (the old window's ReturnedItems):
 * the line being returned now, then the lines already in a request that is
 * still a draft, on every pack of the order.
 */
export function draftReturnLines(
  packs: readonly Pack[],
  returns: returnDetails | null,
  draft: ReturnDraft | null,
): { pack: Pack | undefined; line: Line; qty: number }[] {
  const packOf = (lineId: number) =>
    packs.find((pack) => pack.details?.some((line) => line.id === lineId));
  const found: { pack: Pack | undefined; line: Line; qty: number }[] = [];
  if (draft) {
    const pack = packOf(draft.line.id);
    // The form's copy of the line carries the returned quantity as its `qty`.
    // The money of one piece needs the bought quantity: the pack's own line has it.
    const line = pack?.details?.find((l) => l.id === draft.line.id) ?? draft.line;
    found.push({ pack, line, qty: draft.qty });
  }
  returns?.return_requests_data?.forEach((request) => {
    if (!isDraftReturnStatus(request?.status)) return;
    request.order_details?.forEach((item) => {
      if (!item.already_return || found.some((f) => f.line.id === item.detail_id)) return;
      const pack = packOf(item.detail_id);
      const line = pack?.details?.find((l) => l.id === item.detail_id);
      if (line)
        found.push({ pack, line, qty: Number(item.return_request_product_quantity || item.quantity) || 0 });
    });
  });
  return found;
}

/** The request ids a confirmation sends (the old window's isThereAReturnedProduct). */
export function returnIdsToConfirm(
  returns: returnDetails | null,
  currentId: number | string | null | undefined,
  lineId?: number,
): (number | string)[] | false {
  const ids: (number | string)[] = [];
  if (currentId) ids.push(currentId);
  returns?.return_requests_data?.forEach((s) => {
    if (!isDraftReturnStatus(s?.status)) return;
    s.order_details?.forEach((req) => {
      if (req.already_return || req.detail_id === lineId) {
        if (req?.return_request_id && !ids.includes(req.return_request_id)) ids.push(req.return_request_id);
      }
    });
  });
  const unique = [...new Set(ids)];
  return unique.length > 0 ? unique : false;
}

/** The new photos only: those the request does not have yet (the old GetUniqueImagesInArrays). */
export function newReturnImages(draft: ReturnDraft, target: Pack, returns: returnDetails | null): string[] {
  const picked = draft.images ?? [];
  const saved =
    returns?.return_requests_data
      ?.find((s) => s.return_request_id === target?.return_request_id)
      ?.order_details?.find((s) => s.detail_id === draft.line?.id)?.img ?? [];
  if (!picked.length) return [];
  if (!saved.length) return picked;
  const had = new Set(saved);
  return picked.filter((img) => !had.has(img));
}

/**
 * Sends a return (the old window's ReturnRequest): adds or updates the line
 * when there is one, then confirms the whole request when `confirm` is set.
 * With no draft it only confirms ("Confirm Return Request").
 */
export async function submitReturn({
  draft,
  target,
  returns,
  confirm,
}: {
  draft: ReturnDraft | null;
  target: Pack;
  returns: returnDetails | null;
  confirm: boolean;
}) {
  let requestId: number | string | null | undefined;
  if (draft) {
    if (draft.update) {
      await Order.UpdateReturnedProduct({
        images: newReturnImages(draft, target, returns),
        quantity: draft.qty,
        reason_id: draft.reason,
        id: draft.returnRequestProductId,
      });
      requestId = target?.return_request_id;
    } else {
      requestId = await Order.ReturnProduct({
        images: draft.images,
        order_detail_id: draft.line.id,
        product_id: draft.line.product_id,
        quantity: draft.qty,
        reason_id: draft.reason,
        return_request_id: target?.return_request_id,
        order_id: target?.id,
      });
    }
    trackOrderMgmt(ORDER_MGMT_EVENTS.ORDER_RETURN_REQUESTED, {
      order_id: target?.id,
      item_id: draft.line?.id,
      product_id: draft.line?.product_id,
      return_reason: draft.reason?.id ?? draft.reason,
      is_update: !!draft.update,
      qty: draft.qty,
      image_count: draft.images?.length ?? 0,
    });
  }
  if (confirm) {
    await Order.ConfirmReturnRequest({
      return_request_id: returnIdsToConfirm(returns, requestId, draft?.line?.id),
    });
  }
}

const packEditable = (packs: readonly Pack[], orderId: number | string) =>
  packs.find((o) => String(o.id) === String(orderId))?.edit_return_request === true;

/** The draft request lines a "Confirm Return Request" would confirm (the old panel's rule). */
export function draftReturnIds(packs: readonly Pack[], returns: returnDetails | null) {
  const ids: number[] = [];
  returns?.return_requests_data?.forEach((s) => {
    if (!packEditable(packs, s.order_id) || !isDraftReturnStatus(s?.status)) return;
    s.order_details?.forEach((d) => {
      if (d.already_return && d.return_request_id) ids.push(d.return_request_id);
    });
  });
  const unique = [...new Set(ids)];
  return unique.length > 0 ? unique : false;
}

/** The request ids "Cancel Return Request" cancels (the old panel's rule). */
export function cancellableReturnIds(packs: readonly Pack[], returns: returnDetails | null) {
  const ids: number[] = [];
  returns?.return_requests_data?.forEach((s) => {
    if (!packEditable(packs, s.order_id) || s?.status?.value === "cancelled") return;
    s.order_details?.forEach((d) => {
      if (d.return_request_id) ids.push(d.return_request_id);
    });
  });
  const unique = [...new Set(ids)];
  return unique.length > 0 ? unique : false;
}

/** "Confirm Return Request" shows on a pack (the old panel's rule). */
export const showConfirmReturn = (pack: Pack, packs: readonly Pack[], returns: returnDetails | null) =>
  Boolean(pack?.edit_return_request && pack?.order_has_return_request && draftReturnIds(packs, returns));

/** "Cancel Return Request" shows on a pack (the old panel's rule). */
export function showCancelReturn(pack: Pack, returns: returnDetails | null) {
  const ret = returns?.return_requests_data?.find((s) => String(s.order_id) === String(pack?.id));
  return Boolean(pack?.edit_return_request && pack?.order_has_return_request && ret && ret?.status?.value !== "cancelled");
}

export async function cancelReturnRequest(packs: readonly Pack[], returns: returnDetails | null) {
  const ids = cancellableReturnIds(packs, returns);
  if (Array.isArray(ids)) await Order.CancelReturnRequest({ return_request_id: ids });
}

/** One returned line's cancel (the old return status card). */
export const cancelReturnLine = (returnRequestProductId: number) =>
  Order.CancelReturn({ return_request_product_id: returnRequestProductId });

/* ----------------------------------------------------------- hidden orders */

/** One card of "Hidden Orders": an order group and what of it is hidden. */
export type HiddenOrderCard = {
  order_group_id: string;
  order_group_status: { value: string; label: string };
  created_at: string;
  order_amount: number;
  currency?: OrderInterface["currency"];
  details: Line[];
  pack_ids: number[];
  is_fully_hidden: boolean;
};

/** The flat hidden list as one card per order group (the old HiddenOrdersWidget). */
export function groupHiddenOrders(orders: readonly Pack[]): HiddenOrderCard[] {
  const groups = new Map<string, Pack[]>();
  for (const o of orders) {
    const key = String(o.order_group_id);
    const g = groups.get(key);
    if (g) g.push(o);
    else groups.set(key, [o]);
  }
  return [...groups.values()].map((group) => {
    const base = group[0];
    return {
      order_group_id: base.order_group_id,
      order_group_status: base.order_group_status,
      created_at: base.created_at,
      order_amount: group.reduce((sum, o) => sum + (o.order_amount || 0), 0),
      currency: base.currency,
      details: group.flatMap((o) => o.details ?? []),
      pack_ids: [...new Set(group.map((o) => o.id))],
      is_fully_hidden: group.every((o) => o.is_hidden === true),
    };
  });
}

export const trackHiddenOpened = () => trackOrderMgmt(ORDER_MGMT_EVENTS.HIDDEN_ORDERS_OPENED);

export async function restoreOrder(card: HiddenOrderCard) {
  await Promise.all(
    card.pack_ids.map((id) => Order.HideOrder({ order_id: id, is_hidden: false })),
  );
  trackOrderMgmt(ORDER_MGMT_EVENTS.ORDER_RESTORED, {
    order_group_id: card.order_group_id,
    pack_count: card.pack_ids.length,
  });
}

export async function restoreLine(card: HiddenOrderCard, detailId: number) {
  await Order.HideOrderDetail({ detail_id: detailId, is_hidden: false });
  trackOrderMgmt(ORDER_MGMT_EVENTS.ORDER_ITEM_RESTORED, {
    order_group_id: card.order_group_id,
    detail_id: detailId,
  });
}

/* ------------------------------------------------------------- the rating */

/** A rating of a line: the stars, and a comment and photos when the sheet sends them. */
export type LineRating = {
  stars: number;
  comment: string;
  images: string[];
  /** The saved rating's id: an update instead of a new rating. */
  ratingId?: string | null;
};

export async function rateLine(pack: Pack, line: Line, rating: LineRating) {
  await Order.RateOrderWithhComment({
    comment: rating.comment,
    star_rating: rating.stars,
    order_detail_id: line.id,
    productId: line?.product_details?.id,
    id: rating.ratingId ?? null,
    variant: line?.variant,
    owner_id: pack?.owner_id,
    owner_type: pack?.owner_type,
    images: rating.images,
  });
  trackOrderMgmt(ORDER_MGMT_EVENTS.ORDER_ITEM_RATED, {
    product_id: line?.product_details?.id,
    order_detail_id: line.id,
    star_rating: rating.stars,
    has_comment: !!rating.comment,
    image_count: rating.images?.length ?? 0,
    is_edit: !!rating.ratingId,
  });
}
