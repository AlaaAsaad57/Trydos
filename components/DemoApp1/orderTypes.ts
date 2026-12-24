import type { ReactNode } from "react";
import type { XdIconName } from "../DemoApp/xdIcons";

/**
 * The plain data the orders design views draw (Stage 7e part 3, S7e-6).
 *
 * `/demo` maps its demo orders (DemoApp/demoOrders.ts) into these types, and
 * the real app maps the shopper's real orders (orderView.ts) into the same
 * ones. So the views (OrderListView, OrderDetailView, OrderTimelineWidget,
 * OrderPickupSheet) never import demo data, and the real app never loads it.
 */

/**
 * Every order detail stage drawn across the XD artboards:
 *  - `preparing`: `Home Page – 60` (2 items preparing, Packing)
 *  - `split`:     `Home Page – 62` (1 preparing + 1 shipped, Packing & Shipping Operations)
 *  - `shipped`:   `Home Page – 61` (both shipped, Remaining 1 Day, truck + QR code)
 *  - `pickup`:    `Home Page – 64` (ready for pickup, Waiting Pickup 30 m + Pickup Now CTA)
 *  - `delivered`: `Home Page – 66` (delivered, Rate & Get Money + item star ratings)
 *  - `showcase`:  `Home Page – 63` (all 6 timeline icons displayed on the track)
 */
export type OrderStage =
  | "preparing"
  | "split"
  | "shipped"
  | "pickup"
  | "delivered"
  | "showcase";

/**
 * A stage of the timeline. `none`: no step reached, for an order whose every
 * item is cancelled (or has a status with no step). The file has no board for
 * it: the track is drawn grey with no step lit (a written difference).
 */
export type TimelineStage = OrderStage | "none";

/** The three steps of the timeline and of the chips. */
export type OrderStep = "preparing" | "shipped" | "delivered";

/** The list's five tabs (`Home Page – 53`). */
export type OrderFilter =
  | "all"
  | "in_progress"
  | "delivered"
  | "returned"
  | "cancelled";

/** How a list card is drawn: its strip colour and shape (OQ-16). */
export type OrderCardKind = "in_progress" | "delivered" | "returned" | "cancelled";

/** One card of the orders list (`Home Page – 53`). */
export type OrderCardView = {
  /** The id the tap opens (an order group id). */
  id: string;
  /** The number after "#". */
  number: string;
  kind: OrderCardKind;
  itemCount: number;
  /** The total, already in the order's currency. */
  total: string;
  /** The currency's word after the total ("USD", "SYP"). */
  currency: string;
  /** "Today" for an order of today, else the date. */
  dayText: string;
  /** The time after the bar. */
  timeText: string;
  /** The group's status as the backend names it ("pending"), never translated. */
  status?: string;
  /** The status word of a card that is not in progress. */
  statusLabel: string;
  thumbs: readonly string[];
  /** The in-progress pill: the count and the word after "Item". */
  progressCount?: number;
  progressLabel?: string;
};

/** A chip of "Order Details & Status": the count, then its word. */
export type OrderChipView = {
  key: string;
  count: number;
  label: string;
  bg: string;
  width: number;
  /** The whole chip bold (the design's "2 Preparing" on `– 60`). */
  allBold?: boolean;
};

/** One item row of the details (`– 60`..`– 66`). */
export type OrderItemView = {
  id: string;
  photo: string;
  hasBorder: boolean;
  /** The store mark over the lines (the design's MANGO logo), when known. */
  storeSlug?: string;
  /** The line under the mark: category words or the product's name. */
  title: ReactNode;
  color?: string;
  size?: string;
  /** "Composed Of . <pieces>". */
  pieces: string;
  /** The count before "item". */
  qty: string;
  /** The word after the count ("item"). */
  qtyWord: string;
  /** The price, already in the order's currency. */
  price: string;
  /** The price before the offer, crossed out before the price. */
  was?: string;
  /** The currency's word after the price ("usd"). */
  currency: string;
  statusLabel: string;
  statusIcon?: XdIconName;
  /** Shown under the row: the returned quantity, the refund line. */
  note?: ReactNode;
  /** A delivered item: the stars and "Add Comment…" row shows. */
  rateable: boolean;
  rating: number;
};

/** The timeline card's data (`– 60`..`– 66`, `– 63`). */
export type OrderTimelineView = {
  /** The two thumbnails over the track (shirt first, then the bordered one). */
  photos: readonly [string, string];
  /** The counts in the pills ("1 Preparing", "1 Shipped"). */
  preparingCount: number;
  shippedCount: number;
  /** The three lines under the pills. */
  subs: readonly [ReactNode, ReactNode, ReactNode];
  /** The green badge of the shipped stage ("Remaining 1 Day"). */
  remaining: string;
  /** The badge over the Preparing step ("Packing"). */
  packing: string;
  /** The badge over the Shipped step ("Shipping Operations"). */
  shipping: string;
};

/** The "Shipping & Delivery" card. */
export type OrderShippingView = {
  /** The banner's words after "Pickup Point .". */
  banner: string;
  /** "1 Packages . 2 Item". */
  packages: string;
  /** The shipment id; none shows "Waiting Shipment Number…". */
  shipmentId?: string;
  expectedDay: string;
  expectedDate: string;
  expectedDays: string;
  /** The line under the expected date. */
  note: string;
  address: string;
  recipient: string;
  phone: string;
};

/** Everything the details view draws. */
export type OrderDetailData = {
  /** The group's status as the backend names it, never translated. */
  status?: string;
  number: string;
  dayText: string;
  timeText: string;
  total: string;
  currency: string;
  chips: readonly OrderChipView[];
  items: readonly OrderItemView[];
  timeline: OrderTimelineView;
  shipping: OrderShippingView;
};

/** The pickup QR sheet's data (`Home Page – 65`). */
export type OrderPickupView = {
  id: string;
  pickupCenter: string;
  recipient: string;
  recipientPhoneNoPlus: string;
};
