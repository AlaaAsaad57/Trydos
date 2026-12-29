export const MARKET_NOTIFICATION_RECEIVED_EVENT =
  "market-notification-received";

export const OPEN_DELIVERY_CHAT_EVENT = "open-delivery-chat";

export const REFRESH_ORDER_DETAILS_EVENT = "refresh-order-details";

export const REFRESH_RETURN_DETAILS_EVENT = "refresh-return-details";

// The `market` notice types that open the cart (backend tickets z8n6b61kwh and
// z8n6b63441). The old cart ("saved items") is inside the cart panel, so
// "product no longer available" opens the cart too. Keep in step with
// CART_NOTICE_TYPES in public/firebase-messaging-sw.js.
export const CART_NOTICE_TYPES = [
  "cart reservation renewed",
  "cart reservation removal warning",
  "cart price change warning",
  "cart buy now low stock",
  "cart buy now reminder",
  "product no longer available",
];

// Whether a notice opens the cart. A type the app does not know yet opens the
// cart only when it starts with "cart ", so a cart notice the backend adds
// later works before the app is updated, and other notices do not open it.
export const isCartNoticeType = (type: unknown): boolean =>
  typeof type === "string" &&
  (CART_NOTICE_TYPES.includes(type) || type.startsWith("cart "));

// Market pushes that must never show as a notice: `greeting` only checks the
// push token, and `seller order …` pushes update the seller's order list.
export const isSilentMarketType = (type: string): boolean =>
  type === "greeting" || type.startsWith("seller order");
