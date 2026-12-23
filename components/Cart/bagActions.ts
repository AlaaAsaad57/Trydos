import { useAppStore } from "store";
import cartService from "services/cart";
import auth from "services/auth";
import home from "services/home";
import order from "services/order";
import { fetchData } from "utils/fetchData";
import { REQUESTS_DATA } from "utils/Requests";
import {
  getCart,
  getOldCart,
  GetCartOreview,
  LogError,
  translateFunction,
} from "utils/functions";
import { GA_EVENT_NAMES, GA_GLOBAL_SCREEN, GA_PAYMENTS } from "utils/GAEvents";
import { GAevent } from "utils/gtag";
import { ORDER_EVENTS, endOrderAttempt, startOrderAttempt, trackOrder } from "utils/orderFunnel";
import { cartLineUnitPrice } from "utils/cart/pricing";
import { isValidPhone } from "utils/phone";
import { showErrorNotification } from "@/store/notifications/reducer";

/*
  What the bag does, for the new bag screen (Stage 7d, AppCart).

  Each action is the old bag's own logic (components/Cart/index.tsx,
  OldCartContainer.tsx, CartPage.tsx), with the same requests, the same store
  writes and the same analytics events (D-10). Only the drawing is new.
*/

/** Fills the store with the cart again (the old bag's `getCart` + `initCart`). */
async function reloadCart() {
  const { initCart } = useAppStore.getState();
  await getCart({
    callback: ([data]) => {
      initCart(data ?? { cart: [] });
    },
  });
}

/**
 * The bag screen opened: the old bag's first load. It sends the screen view,
 * resets the order step, reads the cart and the old cart (Out of Bag), and
 * sends `view_cart` and the funnel's cart view when the cart has items.
 */
export async function openBag() {
  const { setCartLoading, setOrderData, initCart } = useAppStore.getState();
  GAevent({
    action: GA_EVENT_NAMES.SCREEN_VIEW,
    params: {
      screen_name: GA_GLOBAL_SCREEN.CART_SCREEN,
      screen_path: window.location.pathname,
    },
  });
  setCartLoading(true);
  setOrderData({
    payment: [],
    coupon: false,
    coupon_number: "",
    loading: false,
    success: false,
    data: [],
    receipt_number: null,
  });
  void getOldCart();
  const data = await getCart({
    callback: ([data]) => {
      initCart(data ?? { cart: [] });
    },
  });
  setCartLoading(false);
  if (data?.cart?.length > 0) {
    GAevent({
      action: GA_EVENT_NAMES.VIEW_CART,
      params: {
        items: data.cart.map((item) => ({
          item_id: item.product_id,
          item_name: item.name,
          price: item.offer_price,
          quantity: item.quantity,
          item_variant: item.product_variation_id ?? "N/A",
        })),
        screen_name: GA_GLOBAL_SCREEN.CART_SCREEN,
        screen_path: window.location.pathname,
      },
    });
    trackOrder(ORDER_EVENTS.CART_VIEWED, {
      item_count: data.cart.length,
    });
  }
}

/** The cart could not be read: try again (the old bag's retry). */
export async function retryBag() {
  const { setCartLoading } = useAppStore.getState();
  setCartLoading(true);
  await reloadCart();
  setCartLoading(false);
}

/**
 * How many of a line the shopper may hold, or null for no cap. The lowest of
 * the seller's per-order limit, the flash deal's limit and the stock left
 * (the old bag's `quantityCap`). A field the backend did not send is no cap.
 */
export function quantityCap(line: any): number | null {
  const caps: number[] = [];
  const perOrderLimit = Number(line?.max_allowed_qty);
  if (Number.isFinite(perOrderLimit) && perOrderLimit > 0)
    caps.push(perOrderLimit);
  const flashDealLimit = Number(
    line?.flash_deal_details?.flash_deal_max_allowed_quantity,
  );
  if (Number.isFinite(flashDealLimit) && flashDealLimit > 0)
    caps.push(flashDealLimit);
  const max = line?.available_quantity;
  const stockLeft = Number(max);
  if (max !== null && max !== undefined && Number.isFinite(stockLeft) && stockLeft >= 0)
    caps.push(stockLeft);
  return caps.length > 0 ? Math.min(...caps) : null;
}

/** One piece's price on this line, as the shopper sees it (the luck price, the offer, or the price). */
const unitPriceOf = (line: any) => Number(cartLineUnitPrice(line));

/**
 * One more of a line. At the cap it says so and sends nothing. When the core
 * backend refuses the raise on stock, `onRefused` runs (the bag then offers
 * "Notify Me", as the old bag did).
 */
export async function raiseLine(line: any, onRefused: () => void) {
  const qty = Number(line?.quantity) || 0;
  const cap = quantityCap(line);
  if (cap !== null && qty >= cap) {
    showErrorNotification(translateFunction("Max Allowed Quantity Reached"));
    return;
  }
  const { currency } = useAppStore.getState();
  trackOrder(ORDER_EVENTS.CART_ITEM_QTY_INCREASED, {
    product_id: line?.product_id ?? line?.id,
    item_name: line?.name,
    variant: line?.variant,
    from_qty: qty,
    to_qty: qty + 1,
    unit_price: unitPriceOf(line),
  });
  GAevent({
    action: GA_EVENT_NAMES.ADD_TO_CART,
    params: {
      currency: currency?.code,
      value: line?.offer_price,
      items: [
        {
          item_id: line?.product_id,
          item_name: line?.name,
          price: line?.offer_price,
          quantity: qty + 1,
          brand: line?.brand?.name,
          category: line?.category_name,
          item_variant: line?.variant,
        },
      ],
      user_id_custom: auth.UserID(),
      interaction_type: "add_to_cart",
      screen_name: GA_GLOBAL_SCREEN.CART_SCREEN,
      screen_path: window.location.pathname,
    },
  });
  await changeQty(line, qty + 1, qty, onRefused);
}

/** One less of a line. The last one takes the line out (removeLine). */
export async function lowerLine(line: any) {
  const qty = Number(line?.quantity) || 0;
  if (qty <= 1) {
    await removeLine(line);
    return;
  }
  trackOrder(ORDER_EVENTS.CART_ITEM_QTY_DECREASED, {
    product_id: line?.product_id ?? line?.id,
    item_name: line?.name,
    variant: line?.variant,
    from_qty: qty,
    to_qty: qty - 1,
    unit_price: unitPriceOf(line),
  });
  await changeQty(line, qty - 1, qty, () => {});
}

/** The old bag's `updateQuantity`, then a fresh cart. */
async function changeQty(line: any, qty: number, before: number, onRefused: () => void) {
  const succeeded = await cartService.UpdateCart({
    cart_id: line?.id,
    qty,
    // The price of ONE piece the row shows; the core backend saves it.
    showed_price: unitPriceOf(line),
    // Only a raise can run out of stock: a refused lower says nothing.
    onRefused: () => {
      if (qty > before) onRefused();
    },
  });
  if (!succeeded) {
    LogError({
      error: new Error("Cart quantity update rejected"),
      scenario: "Update Qty For Cart Item bag screen",
      id: line?.id,
      quantity: qty,
    });
  }
  await reloadCart();
}

/** Takes a line out of the bag (the old bag's delete, with `remove_from_cart`). */
export async function removeLine(line: any) {
  const { removeFromCart } = useAppStore.getState();
  trackOrder(ORDER_EVENTS.CART_ITEM_REMOVED, {
    product_id: line?.product_id ?? line?.id,
    item_name: line?.name,
    variant: line?.variant,
    qty: Number(line?.quantity) || 1,
    unit_price: unitPriceOf(line),
  });
  GAevent({
    action: GA_EVENT_NAMES.REMOVE_FROM_CART,
    params: {
      items: [
        {
          item_id: line?.product_id,
          item_name: line?.name,
          item_variant: line?.variant,
          quantity: 1,
          price: line?.offer_price,
        },
      ],
    },
  });
  removeFromCart(line?.id);
  await cartService.RemoveFromCart({
    cart_item: { ...line, item_id: line?.id },
  });
  await GetCartOreview();
}

/**
 * "Reschedule": moves a line to Out of Bag (the old bag's `ConvertToOldCart`).
 * The line leaves the bag only when the core backend says it moved.
 */
export async function moveLineOut(line: any) {
  const moved = await cartService.ConvertToOldCart({ cart_item: line?.id });
  if (!moved) return;
  trackOrder(ORDER_EVENTS.CART_ITEM_MOVED_TO_OLD, {
    product_id: line?.product_id ?? line?.id,
    item_name: line?.name,
    variant: line?.variant,
  });
  useAppStore.getState().removeFromCart(line?.id);
  await getOldCart();
  await GetCartOreview();
}

/** Hides one Out of Bag item (the old cart's hide mark). */
export async function hideOldLine(line: any) {
  trackOrder(ORDER_EVENTS.OLD_CART_ITEM_REMOVED, {
    product_id: line?.product_id ?? line?.id,
    item_name: line?.name,
  });
  useAppStore.getState().hideOldCart(line?.id);
  await home.hideOldCart({ id: line?.id });
}

/** Hides every Out of Bag item (the old cart's "Hide All"). */
export async function hideAllOldLines(count: number) {
  trackOrder(ORDER_EVENTS.OLD_CART_CLEARED, { item_count: count });
  const { oldCart, storeOldCart } = useAppStore.getState();
  storeOldCart({ ...(oldCart as any), oldCart: [] });
  await home.hideOldCart({});
}

/** An Out of Bag item goes back into the bag (the old cart's "Add Again?"). */
export async function addOldLineAgain(line: any) {
  try {
    const succeeded = await cartService.AddToCart({
      product_id: line?.product_id ?? line?.id,
      color: line?.variations?.color,
      choice_1: line?.variations?.Size,
      product_variation_id: line?.product_variation_id ?? null,
      qty: parseInt(line?.quantity) || 1,
      image: line?.image,
      offer_price: line?.offer_price,
      showed_price: line?.offer_price ?? line?.price,
      type: line?.product_variation_id,
    });
    if (!succeeded) return;
    trackOrder(ORDER_EVENTS.OLD_CART_ITEM_RE_ADDED, {
      product_id: line?.product_id ?? line?.id,
      item_name: line?.name,
    });
    await reloadCart();
    await getOldCart();
  } catch (error) {
    LogError({
      error,
      scenario: "Add Again from Out-Of-Bag bag screen",
      id: line?.id,
    });
  }
}

/**
 * "Confirm & continue": the old bag's move to the checkout, with its events
 * (the checkout screen view, `begin_checkout`, and the funnel's attempt id
 * minted before the funnel's begin checkout).
 */
export function beginCheckout() {
  const { cart, total_cash } = useAppStore.getState();
  GAevent({
    action: GA_EVENT_NAMES.SCREEN_VIEW,
    params: {
      screen_name: GA_GLOBAL_SCREEN.CHECKOUT_SCREEN,
      screen_path: window.location.pathname,
    },
  });
  GAevent({
    action: GA_EVENT_NAMES.BEGIN_CHECKOUT,
    params: {
      value: total_cash,
      items: cart.map((item) => ({
        item_id: item.product_id,
        item_name: item.name,
        price: item.offer_price,
        quantity: item.quantity,
        item_variant: item.variant ?? "N/A",
      })),
    },
  });
  startOrderAttempt();
  trackOrder(ORDER_EVENTS.BEGIN_CHECKOUT, {
    value: total_cash,
    item_count: cart.length,
  });
}

/**
 * The terms row: agree or take it back (the old checkout's `setAgree`). An
 * agreement is sent to the core backend first (`/customer/approve-policies`);
 * a failed send is logged and the agreement still counts, as before.
 */
export async function agreeToTerms(agree: boolean) {
  const { setOrderData } = useAppStore.getState();
  if (agree) {
    try {
      await fetchData({
        url: "/customer/approve-policies",
        server: "market",
        method: "GET",
        reqTitle: REQUESTS_DATA.APPROVE_POLICY,
        noMessage: true,
      });
    } catch (error) {
      LogError({
        error,
        scenario: "error in agree to policy - setAgree - checkout screen",
      });
    }
  }
  setOrderData({ agree });
  trackOrder(ORDER_EVENTS.TERMS_AGREED_TOGGLED, { agreed: !!agree });
}

/** A line the shopper cannot buy now: out of stock, not in this country, or switched off. */
const cannotBuy = (line: any) =>
  line?.check_availability === false ||
  line?.is_country_restricted === true ||
  line?.is_active === false;

/** The cart could not be read. Not an empty bag, and not a line that cannot be bought. */
class CartUnread extends Error {}

/** Reads the cart again and answers its lines. */
async function freshLines(): Promise<any[]> {
  let failed = false;
  // `getCart` puts a good answer in the store itself. It calls back only when
  // its read failed, and then it answers an empty bag in place of an error.
  // That empty bag is not put in the store: the shopper's bag stays as it was.
  const data = await getCart({
    callback: () => {
      failed = true;
    },
  });
  // No answer is not an empty bag: the caller says the bag could not be checked.
  if (failed || !data?.cart) throw new CartUnread("The cart could not be read");
  return data.cart;
}

/**
 * True when the shopper must verify a phone before an order: a guest (no
 * phone), or a phone the core backend has not verified. The profile is read
 * again first, as the old bag did; when that read fails, the stored profile
 * answers.
 */
async function needsPhoneCheck(): Promise<boolean> {
  const fresh: any = await home.getCustomerInfo().catch(() => null);
  const profile: any = fresh ?? useAppStore.getState().userProfile;
  return profile?.is_phone_verified === 0 || !isValidPhone(profile?.phone);
}

/**
 * "Confirm & continue" on the bag: the old bag's checks (OrderButton
 * `GoToOrders`) before the checkout opens.
 *  - `open`: go on;
 *  - `verify`: the phone screens first, over the bag (A-27);
 *  - `stay`: an item cannot be bought, or the bag is empty (a message says so).
 */
export async function checkBag(): Promise<"open" | "verify" | "stay"> {
  trackOrder(ORDER_EVENTS.CHECKOUT_CONFIRM_CLICKED);
  let unread = false;
  try {
    const lines = await freshLines();
    if (await needsPhoneCheck()) {
      trackOrder(ORDER_EVENTS.CHECKOUT_BLOCKED_PHONE_UNVERIFIED);
      return "verify";
    }
    if (lines.length === 0) {
      trackOrder(ORDER_EVENTS.CHECKOUT_EMPTY_CART);
      return "stay";
    }
    if (!lines.some(cannotBuy)) return "open";
  } catch (error) {
    LogError({ error, scenario: "check availabilty for creating order - bag screen" });
    unread = error instanceof CartUnread;
  }
  trackOrder(ORDER_EVENTS.CHECKOUT_BLOCKED_CART_UNAVAILABLE);
  // A failed read says nothing about the products, so the message does not blame them.
  showErrorNotification(
    translateFunction(unread ? "Something went wrong" : "Please Review Your Cart Some Products Not Available"),
  );
  return "stay";
}

/** The shopper sees a discount in the sums: the funnel's event, once per value (the caller keeps the value). */
export function discountShown() {
  const { total_discount, sub_total, total } = useAppStore.getState();
  const full = Number(sub_total) || 0;
  trackOrder(ORDER_EVENTS.DISCOUNT_TOTALS_SHOWN, {
    total_discount,
    sub_total,
    total,
    discount_pct: full > 0 ? Math.round((Number(total_discount) / full) * 100) : 0,
  });
}

/** What the checkout still needs before the order can be placed, in the page's order. */
export type CheckoutNeeds = "address" | "delivery" | "payment" | "terms";

/** "Checkout / Complete" was tapped too early: say what is missing, with the old events. */
export function sayWhatIsMissing(needs: CheckoutNeeds) {
  const words = {
    address: "Please Select an Address",
    delivery: "Choose Delivery Method",
    payment: "Please Choose Your Payment Method About Your Bag",
    terms: "Please accept the policies and terms first",
  } as const;
  if (needs === "address") trackOrder(ORDER_EVENTS.CHECKOUT_BLOCKED_ADDRESS_MISSING);
  if (needs === "payment") trackOrder(ORDER_EVENTS.CHECKOUT_BLOCKED_PAYMENT_MISSING);
  if (needs === "terms") trackOrder(ORDER_EVENTS.PLACE_ORDER_BLOCKED_TERMS_NOT_AGREED);
  showErrorNotification(translateFunction(words[needs]));
}

/** The items as the old payment and address events write them. */
const eventItems = () =>
  useAppStore.getState().cart.map((item) => ({
    item_id: item.product_id,
    item_name: item.name,
    quantity: item.quantity,
  }));

/** The address the order goes to is known: the old checkout's two events. */
export function addressChosen(id: number) {
  const { total_shipping_cost } = useAppStore.getState();
  const tier = Number(total_shipping_cost) > 0 ? "Paid" : "Free";
  GAevent({
    action: GA_EVENT_NAMES.ADD_ADDRESS,
    params: { shipping_tier: tier, items: eventItems() },
  });
  trackOrder(ORDER_EVENTS.ADDRESS_SELECTED, {
    address_id: id,
    shipping_tier: tier,
    shipping_cost: total_shipping_cost,
  });
}

/** The ways to pay the core backend can take now, and the old checkout's id for each. */
export type PayWay = "wallet" | "cod" | "rdb";
const PAY_WAYS = {
  wallet: { id: 4, name: "trydos_wallet", event: GA_PAYMENTS.TRYDOS_WALLET },
  cod: { id: 0, name: "cash_on_delivery", event: GA_PAYMENTS.COD },
  rdb: { id: 1, name: "rdb", event: GA_PAYMENTS.WALLET },
} as const;

/** The ways this bag can be paid (`available_payment_method` of the cart answer). */
export function payWaysOf(names: unknown): PayWay[] {
  const allowed = (Array.isArray(names) ? names : []).map((name) => String(name).toLowerCase());
  return (Object.keys(PAY_WAYS) as PayWay[]).filter((way) => allowed.includes(PAY_WAYS[way].name));
}

/** A way to pay was chosen: kept in the store, with the old checkout's two events. */
export function payWayChosen(way: PayWay) {
  const { total, total_cash, setOrderData } = useAppStore.getState();
  const { id, event } = PAY_WAYS[way];
  GAevent({
    action: GA_EVENT_NAMES.ADD_PAYMENT,
    params: { payment_type: event, items: eventItems() },
  });
  trackOrder(ORDER_EVENTS.PAYMENT_METHOD_SELECTED, { payment_type: event });
  // The terms are agreed to for one way to pay.
  setOrderData({ payment: [{ id, balance: way === "cod" ? total_cash : total }], agree: false });
}

/**
 * Applies a discount coupon (the old checkout's CouponElement) and reads the
 * cart again, so the sums are the new ones. Answers null when it worked, or
 * the core backend's reason.
 */
export async function applyCoupon(code: string): Promise<string | null> {
  const { setOrderData, initCart } = useAppStore.getState();
  setOrderData({ coupon_number: code });
  trackOrder(ORDER_EVENTS.COUPON_APPLY_ATTEMPT, { coupon_code: code });
  try {
    const response: any = await fetchData({
      url: `/coupon/apply?code=${encodeURIComponent(code)}`,
      reqTitle: REQUESTS_DATA.APPLY_COUPON_REQUEST,
      method: "GET",
      server: "market",
    });
    if (!response?.success) throw new Error(response?.message);
    if (!response.data?.status) {
      localStorage.removeItem("coupon-number");
      throw new Error(response.message);
    }
    await getCart({
      callback: ([data]) => {
        initCart(data ?? { cart: [] });
      },
    });
    localStorage.removeItem("coupon-number");
    setOrderData({ coupon: response.data?.discount });
    trackOrder(ORDER_EVENTS.COUPON_APPLY_SUCCEEDED, {
      coupon_code: code,
      discount_value: response.data?.discount,
    });
    return null;
  } catch (error) {
    LogError({ error, scenario: "Apply Coupon checkout screen", coupon: code });
    const reason = error instanceof Error ? error.message : "";
    trackOrder(ORDER_EVENTS.COUPON_APPLY_FAILED, { coupon_code: code, reason });
    return reason || translateFunction("Please Enter Coupon Information");
  }
}

/** How placing the order ended, so the checkout knows where to go. */
export type PlaceOutcome =
  | "done"
  /** The phone is not verified: the phone screens first, over the checkout (A-27). */
  | "verify"
  /** RDB: the checks passed, so the payment screen opens (it creates the order). */
  | "pay"
  /** The cart is empty, or a line cannot be bought: back to the bag. */
  | "bag"
  /** The core backend refused (a message is on show) or the rdb lock is on. */
  | "failed";

/**
 * "Checkout / Complete": the old checkout's checks (`VerifyCart`), then the
 * order. The wallet and cash are placed with one call (`order.PlaceOrder`);
 * the core backend checks the wallet's balance itself. RDB places nothing
 * here: its payment screen asks the core backend for the payment request.
 */
export async function placeOrder(way: PayWay): Promise<PlaceOutcome> {
  const { setOrderData } = useAppStore.getState();
  const { name } = PAY_WAYS[way];
  trackOrder(ORDER_EVENTS.PLACE_ORDER_CLICKED, { has_rdb_payment: way === "rdb" });
  setOrderData({ loading: true });
  try {
    const lines = await freshLines();
    if (useAppStore.getState().userProfile?.is_phone_verified === 0) {
      trackOrder(ORDER_EVENTS.PLACE_ORDER_BLOCKED_PHONE_UNVERIFIED);
      setOrderData({ loading: false });
      return "verify";
    }
    if (lines.length === 0) {
      trackOrder(ORDER_EVENTS.PLACE_ORDER_EMPTY_CART);
      setOrderData({ loading: false });
      return "bag";
    }
    if (lines.some(cannotBuy)) throw new Error("Please Review Your Cart Info");
  } catch (error) {
    LogError({
      error,
      scenario: "check availabilty for creating order - checkout screen",
    });
    // A failed read says nothing about the products: the shopper stays on the
    // checkout and can tap again. Only a line that cannot be bought sends them
    // back to the bag.
    const unread = error instanceof CartUnread;
    showErrorNotification(
      translateFunction(unread ? "Something went wrong" : "Please Review Your Cart Some Products Not Available"),
    );
    trackOrder(ORDER_EVENTS.PLACE_ORDER_BLOCKED_CART_UNAVAILABLE, {
      reason: error instanceof Error ? error.message : String(error),
    });
    setOrderData({ loading: false });
    return unread ? "failed" : "bag";
  }
  if (way === "rdb") {
    setOrderData({ loading: false });
    trackOrder(ORDER_EVENTS.WALLET_MODAL_OPENED);
    return "pay";
  }
  trackOrder(ORDER_EVENTS.ORDER_SUBMIT_ATTEMPT, { payment_method: name });
  await order.PlaceOrder({ payment_method: name });
  setOrderData({ loading: false });
  if (useAppStore.getState().orderData?.success) return "done";
  // PlaceOrder logged the refusal; show the core backend's words.
  await reloadCart();
  return "failed";
}

/** "Done" on the purchase done screen: the old checkout's reset, so the next order starts clean. */
export function closeOrder() {
  const { setOrderData, setCouponDiscount } = useAppStore.getState();
  trackOrder(ORDER_EVENTS.ORDER_SUCCESS_DONE_CLICKED);
  setOrderData({
    payment: [],
    coupon: false,
    agree: false,
    coupon_number: "",
    loading: false,
    success: false,
    data: [],
    receipt_number: null,
  });
  setCouponDiscount(null);
}

/**
 * The purchase done screen opened after a placed order: the old success
 * screen's events (its screen view, `purchase`, the coupon events when a
 * coupon was used, the funnel's order completed), then the funnel's attempt
 * ends.
 */
export function orderDoneEvents() {
  const { orderData, currency, total_shipping_cost, cart } = useAppStore.getState();
  if (!orderData?.success) return;
  const rows: any[] = Array.isArray(orderData.data) ? orderData.data : [];
  const value = rows.reduce((sum, row) => sum + (Number(row?.order_amount) || 0), 0);
  const transaction = rows[0]?.order_group_id;
  GAevent({
    action: GA_EVENT_NAMES.SCREEN_VIEW,
    params: {
      screen_name: GA_GLOBAL_SCREEN.ORDER_SUCCESS_SCREEN,
      screen_path: window.location.pathname,
    },
  });
  GAevent({
    action: GA_EVENT_NAMES.PURCHASE,
    params: {
      transaction_id: transaction,
      value,
      currency: currency?.code,
      shipping: total_shipping_cost,
      coupon_code: orderData.coupon_number,
      coupon_id: orderData.coupon_number,
      coupon_discount_rate: orderData.coupon,
      items: cart.map((item) => ({
        item_id: item.product_id,
        item_name: item.name,
        quantity: item.quantity,
        price: item.offer_price,
        brand: item.brand?.name ?? "N/A",
        brand_id: item.brand?.id ?? "N/A",
        category: item?.category_name ?? "N/A",
        category_id: item?.category?.id ?? "N/A",
        item_variant: item.variant ?? "N/A",
      })),
      user_id_custom: auth.UserID(),
      interaction_type: "purchase",
      screen_name: GA_GLOBAL_SCREEN.ORDER_SUCCESS_SCREEN,
      screen_path: window.location.pathname,
    },
  });
  if (orderData?.coupon_number?.length > 0) {
    GAevent({
      action: GA_EVENT_NAMES.COUPON_USED,
      params: {
        user_id_custom: auth.UserID(),
        coupon_id: orderData.coupon_number,
        coupon_code: orderData.coupon_number,
        coupon_discount_rate: orderData.coupon,
        transaction_id: transaction,
      },
    });
    trackOrder(ORDER_EVENTS.COUPON_USED, {
      coupon_code: orderData.coupon_number,
      coupon_discount_rate: orderData.coupon,
      transaction_id: transaction,
    });
  }
  // Funnel end: before the attempt id is cleared, so it carries the id.
  trackOrder(ORDER_EVENTS.ORDER_COMPLETED, {
    transaction_id: transaction,
    value,
    shipping: total_shipping_cost,
    coupon_code: orderData.coupon_number,
  });
  endOrderAttempt();
}
