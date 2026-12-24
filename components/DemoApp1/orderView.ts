import type { DemoKey } from "../DemoApp/demoKeys";
import type { XdIconName } from "../DemoApp/xdIcons";
import { unitKey } from "components/products/packInfo";
import { GetAddressString, GetImageUrl } from "utils/tinyUtils";
import { getConfiguredImage, RoundPrice } from "utils/functions";
import { getOrderCurrency } from "utils/orderCurrency";
import type {
  OrderInterface,
  OrderRatingData,
  returnDetails,
} from "utils/types/OrderInterface";
import type {
  OrderCardKind,
  OrderCardView,
  OrderChipView,
  OrderDetailData,
  OrderFilter,
  OrderItemView,
  OrderStep,
  TimelineStage,
} from "./orderTypes";

/*
  The real orders, mapped into the plain data the orders design views draw
  (Stage 7e part 3, plan Step 4). No React, no request: the hooks
  (useOrdersList, useOrderDetails) read, and this file only maps.
*/

/** The words the mapping needs: the design's keys (`t`) and the old pages' words (`tr`). */
export type OrderWords = {
  t: (key: DemoKey) => string;
  tr: (key: string) => string;
  /** The language part of the locale (`en`, `ar`), for dates and numbers. */
  language: string;
};

/** The shop currency the old pages fell back to when an order has none. */
export type ShopCurrency = {
  exchange_rate?: number;
  symbol?: string;
  decimal_digits?: number;
} | null;

/* ------------------------------------------------------------------ tabs */

/**
 * The group statuses each tab reads (FR-4, owner 2026-11-28). `null`: no
 * filter. A status no tab names shows only under All.
 */
export const TAB_STATUSES: Record<OrderFilter, readonly string[] | null> = {
  all: null,
  in_progress: ["pending", "preparing", "shipped"],
  delivered: ["delivered"],
  returned: ["partial_return"],
  cancelled: ["canceled"],
};

/** The rows of one status read so far, for the In Progress merge. */
export type StatusPages = {
  status: string;
  rows: readonly OrderInterface[];
  hasMore: boolean;
};

const timeOf = (row: { created_at?: string }) => {
  const ms = new Date(row?.created_at ?? "").getTime();
  return Number.isNaN(ms) ? 0 : ms;
};

/**
 * In Progress reads three statuses, each with its own pages (OQ-17). The
 * rows are joined newest first, and a row shows only when it is not older
 * than the oldest row loaded so far of every status that still has pages. So
 * a later page can never put a card above one already shown.
 */
export function mergeStatusPages(pages: readonly StatusPages[]): OrderInterface[] {
  let cutoff = -Infinity;
  for (const page of pages) {
    if (!page.hasMore || page.rows.length === 0) continue;
    const oldest = Math.min(...page.rows.map(timeOf));
    cutoff = Math.max(cutoff, oldest);
  }
  const seen = new Set<string>();
  const rows: OrderInterface[] = [];
  for (const page of pages)
    for (const row of page.rows) {
      const key = String(row.id);
      if (seen.has(key) || timeOf(row) < cutoff) continue;
      seen.add(key);
      rows.push(row);
    }
  return rows.sort((a, b) => timeOf(b) - timeOf(a));
}

/**
 * One entry per order group, as the old list built it (OrdersListWrapper):
 * the first pack with every pack's lines and the packs' summed amount.
 */
export function groupPacks(rows: readonly OrderInterface[]): OrderInterface[] {
  const groups = new Map<string, OrderInterface[]>();
  for (const row of rows) {
    const key = String(row.order_group_id);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return [...groups.values()].map((group) => {
    const base = { ...group[0] };
    if (group.length === 1) return base;
    base.details = group.flatMap((order) => order.details ?? []);
    base.order_amount = group.reduce((sum, o) => sum + (o.order_amount || 0), 0);
    return base;
  });
}

/* --------------------------------------------------------- status words */

/** What one real status shows (CL-1, the clarified FR-12 table). */
export type StatusView = {
  /** The timeline step it reaches; null: no step (cancelled or unknown). */
  step: OrderStep | null;
  /** The item row's word. */
  word: string;
  icon?: XdIconName;
  /** The timeline's line for it. */
  line: string;
};

/** The CL-1 table: the step, the item word, its icon and the timeline line of a real status. */
export function statusView(
  status: { value?: string; label?: string } | null | undefined,
  { t }: Pick<OrderWords, "t">,
): StatusView {
  const value = status?.value ?? "";
  const label = status?.label ?? value;
  switch (value) {
    case "pending":
      return { step: "preparing", word: label, icon: "orderWorkSmall", line: label };
    case "preparing":
    case "shipping_center":
    case "ready_to_shipping":
      return { step: "preparing", word: t("Preparing"), icon: "orderWorkSmall", line: t("Packing") };
    case "shipped":
    case "in_delivery_center":
      return { step: "shipped", word: t("Shipped"), icon: "orderRocketUpSmall", line: t("Shipping Operations") };
    case "out_for_delivery":
      return { step: "shipped", word: t("Shipped"), icon: "orderRocketDownSmall", line: t("On Way") };
    case "delivered":
      return { step: "delivered", word: t("Delivered"), line: t("Delivered") };
    default:
      return { step: null, word: label, line: label };
  }
}

/** A line with nothing left (all cancelled): it reaches no step. */
const CANCELLED = { value: "canceled" } as const;

/** The status of one line: its pack's status, or cancelled when its quantity is 0 (the old page's rule). */
export function lineStatus(
  pack: OrderInterface,
  line: OrderInterface["details"][number],
  { tr }: Pick<OrderWords, "tr">,
): { value?: string; label?: string } {
  if (Number(line?.qty) === 0) return { ...CANCELLED, label: tr("Canceled") };
  return pack?.order_status ?? {};
}

/** A pack with nothing left to deliver: it has no delivery date. */
export const isCancelledPack = (pack: OrderInterface) =>
  pack?.order_status?.value === "canceled" ||
  ((pack?.details?.length ?? 0) > 0 && pack.details.every((line) => Number(line?.qty) === 0));

/**
 * The design stage of an order, from its least advanced item (plan Step 4):
 * any Preparing item gives `split` when another item is past it, else
 * `preparing`; else any Shipped item gives `shipped`; else `delivered`. An
 * order whose every item reaches no step has `none`.
 */
export function stageOf(steps: readonly (OrderStep | null)[]): TimelineStage {
  const live = steps.filter((s): s is OrderStep => s !== null);
  if (live.length === 0) return "none";
  if (live.includes("preparing"))
    return live.some((s) => s !== "preparing") ? "split" : "preparing";
  if (live.includes("shipped")) return "shipped";
  return "delivered";
}

/* ---------------------------------------------------------------- dates */

const getSafeNumber = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

/**
 * The expected delivery (moved as it was from the old
 * OrderExpectedDeliveryCard): the order date, plus the largest item
 * `shipping_days`, plus the starter setting `shipping_duration_days`.
 */
export const getExpectedDelivery = ({
  productsShippingDays = [],
  time,
  shippingDurationDays,
}: {
  productsShippingDays?: Array<number | string | null | undefined>;
  time?: string;
  shippingDurationDays?: unknown;
}) => {
  const maxProductShippingDays = productsShippingDays.reduce(
    (maxDays, currentDay) =>
      Math.max(Number(maxDays), getSafeNumber(currentDay)),
    0,
  );
  const expectedWorkDays =
    Number(maxProductShippingDays) + getSafeNumber(shippingDurationDays);
  const baseDate = time ? new Date(time) : new Date();
  const safeBaseDate = Number.isNaN(baseDate.getTime()) ? new Date() : baseDate;
  const expectedDate = new Date(
    safeBaseDate.getTime() + expectedWorkDays * 24 * 60 * 60 * 1000,
  );
  return { expectedWorkDays, expectedDate };
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** The expected date as the design writes it: "2 Jun". */
export const shortDate = (date: Date, language: string) =>
  date.toLocaleDateString(language || "en", { day: "numeric", month: "short" });

/**
 * The timeline's "Remaining" badge (plan Step 4): 2 days or more "Remaining
 * {n} Days", 1 day the design's "Remaining 1 Day", 0 or less (late) the
 * expected date itself.
 */
export function remainingText(
  expectedDate: Date,
  now: Date,
  { t, language }: Pick<OrderWords, "t" | "language">,
): string {
  const days = Math.ceil((expectedDate.getTime() - now.getTime()) / DAY_MS);
  if (days >= 2) return t("Remaining {n} Days").replace("{n}", String(days));
  if (days === 1) return t("Remaining 1 Day");
  return shortDate(expectedDate, language);
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

/** "Today" for an order of today, else its date; and its time (FR-6). */
export function orderDate(
  createdAt: string | undefined,
  now: Date,
  { t, language }: Pick<OrderWords, "t" | "language">,
): { dayText: string; timeText: string } {
  const date = new Date(createdAt ?? "");
  if (Number.isNaN(date.getTime())) return { dayText: "", timeText: "" };
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    // The year only for an order of another year, so the date fits the
    // design's tile ("Today | 13:59:00").
    dayText: sameDay(date, now)
      ? t("Today")
      : date.toLocaleDateString(language || "en", {
          day: "numeric",
          month: "short",
          ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" as const }),
        }),
    timeText: `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`,
  };
}

/* ---------------------------------------------------------------- money */

/** An amount in the currency the order was paid in (NFR-6, the old pages' rule). */
export function orderMoney(
  order: Pick<OrderInterface, "currency"> | null | undefined,
  usd: number | undefined,
  shop: ShopCurrency,
  language: string,
): { amount: string; symbol: string } {
  const paid = getOrderCurrency(order, shop);
  return {
    amount: String(
      RoundPrice({
        charged: true,
        num: usd ?? 0,
        rate: paid.rate,
        points: paid.points,
        language,
        returnNumber: true,
      }),
    ),
    symbol: paid.symbol ?? "",
  };
}

/* ---------------------------------------------------------------- cards */

/** How a group status is drawn on its card (OQ-16). */
export function cardKind(groupStatus: string | undefined): OrderCardKind {
  if (groupStatus === "delivered") return "delivered";
  if (groupStatus === "partial_return") return "returned";
  if (groupStatus === "canceled") return "cancelled";
  return "in_progress";
}

/** A photo of a line, sized for its box. */
export const linePhoto = (
  line: OrderInterface["details"][number],
  width: number,
  height: number,
) =>
  getConfiguredImage({
    src: GetImageUrl(line?.image),
    width,
    height,
    q: 75,
  });

/** One order group's card for the list. */
export function orderCard(
  group: OrderInterface,
  shop: ShopCurrency,
  now: Date,
  words: OrderWords,
): OrderCardView {
  const lines = group.details ?? [];
  const kind = cardKind(group.order_group_status?.value);
  const money = orderMoney(group, group.order_amount, shop, words.language);
  const { dayText, timeText } = orderDate(group.created_at, now, words);
  const step = statusView(group.order_status, words);
  return {
    id: String(group.order_group_id),
    number: String(group.order_group_id),
    kind,
    itemCount: lines.length,
    total: money.amount,
    currency: money.symbol,
    dayText,
    timeText,
    status: group.order_group_status?.value,
    statusLabel: group.order_group_status?.label ?? "",
    thumbs: lines.slice(0, 6).map((line) => linePhoto(line, 40, 60)),
    progressCount: lines.length,
    progressLabel: kind === "in_progress" ? `${step.word}…` : undefined,
  };
}

/* -------------------------------------------------------------- details */

/** The colour and size of a line, from its chosen variation. */
export function lineVariation(line: OrderInterface["details"][number]) {
  const variation = line?.variation?.find(
    (v: { id?: number }) => v?.id === line?.product_variation_id,
  );
  return {
    color: variation?.color?.name as string | undefined,
    size: variation?.size as string | undefined,
  };
}

/** The saved rating of a line, from the comments backend's answer. */
export function ratingOf(
  ratings: readonly OrderRatingData[],
  line: OrderInterface["details"][number],
): OrderRatingData | undefined {
  return ratings.find(
    (r) =>
      String(r.product_id) === String(line?.product_id) &&
      String(r?.order_details_id) === String(line?.id),
  );
}

/** Everything the details screen needs from an order group's packs. */
export type DetailMapInput = {
  packs: readonly OrderInterface[];
  ratings: readonly OrderRatingData[];
  /** A star tap not saved yet shows at once. */
  pendingRatings?: Readonly<Record<string, number>>;
  shop: ShopCurrency;
  shippingDurationDays?: unknown;
  now: Date;
  words: OrderWords;
  /** Drawn under a line (the returned quantity, the refund line). */
  noteFor?: (pack: OrderInterface, line: OrderInterface["details"][number]) => OrderItemView["note"];
};

/** One order group's details, as the details view draws it. */
export function orderDetail({
  packs,
  ratings,
  pendingRatings = {},
  shop,
  shippingDurationDays,
  now,
  words,
  noteFor,
}: DetailMapInput): { stage: TimelineStage; data: OrderDetailData } {
  const { t, language } = words;
  const first = packs[0];
  const pairs = packs.flatMap((pack) =>
    (pack.details ?? []).map((line) => ({ pack, line })),
  );
  const views = pairs.map(({ pack, line }) => statusView(lineStatus(pack, line, words), words));
  const stage = stageOf(views.map((v) => v.step));

  // The chips: every item, then the items of each step (the design's "2 Preparing").
  const count = (step: OrderStep) => views.filter((v) => v.step === step).length;
  const chips: OrderChipView[] = [
    { key: "items", count: pairs.length, label: t("Item"), bg: "#F0F0F0", width: 44 },
  ];
  const steps: [OrderStep, DemoKey, number][] = [
    ["preparing", "Preparing", 69],
    ["shipped", "Shipped", 60],
    ["delivered", "Delivered", 71],
  ];
  for (const [step, key, width] of steps) {
    const n = count(step);
    if (n > 0) chips.push({ key: step, count: n, label: t(key), bg: "#EEEBFF", width });
  }

  const items: OrderItemView[] = pairs.map(({ pack, line }, i) => {
    const view = views[i];
    const { color, size } = lineVariation(line);
    const money = orderMoney(pack, line?.offer_price ?? line?.price, shop, language);
    const saved = ratingOf(ratings, line);
    const pieces = line?.product_details?.count_of_pieces;
    const unit = words.tr(unitKey(line?.product_details?.unit, "Pieces"));
    return {
      id: String(line.id),
      photo: linePhoto(line, 160, 240),
      hasBorder: true,
      title: line?.product_details?.name ?? "",
      color,
      size,
      pieces: pieces ? `${pieces} ${unit}` : unit,
      qty: String(line?.qty ?? ""),
      qtyWord: t("Item"),
      price: money.amount,
      // The price before the offer: crossed out before the paid one.
      was:
        Number(line?.price) > Number(line?.offer_price ?? line?.price)
          ? orderMoney(pack, line.price, shop, language).amount
          : undefined,
      currency: money.symbol,
      statusLabel: view.word,
      statusIcon: view.icon,
      note: noteFor?.(pack, line),
      rateable: view.step === "delivered" && !(line as { is_returned?: boolean })?.is_returned,
      rating: pendingRatings[String(line.id)] ?? Number(saved?.star_rating ?? 0),
    };
  });

  const { expectedWorkDays, expectedDate } = getExpectedDelivery({
    productsShippingDays: pairs.map(({ line }) => line?.product_details?.shipping_days),
    time: first?.created_at,
    shippingDurationDays,
  });
  const date = orderDate(first?.created_at, now, words);
  const total = orderMoney(
    first,
    packs.reduce((sum, p) => sum + (p.order_amount || 0), 0),
    shop,
    language,
  );
  // The least advanced Preparing item names the "Packing" badge; an item on
  // its way names the Shipped one (CL-1).
  const preparingLine = views.find((v) => v.step === "preparing")?.line ?? t("Packing");
  const onWay = pairs.some(({ pack, line }) => lineStatus(pack, line, words).value === "out_for_delivery");
  const photos = pairs.map(({ line }) => linePhoto(line, 20, 28));
  const address = first?.shipping_address_data;
  const cancelled = packs.length > 0 && packs.every(isCancelledPack);

  return {
    stage,
    data: {
      number: String(first?.order_group_id ?? ""),
      status: first?.order_group_status?.value,
      dayText: date.dayText,
      timeText: date.timeText,
      total: total.amount,
      currency: total.symbol,
      chips,
      items,
      timeline: {
        photos: [photos[0] ?? "", photos[1] ?? photos[0] ?? ""],
        preparingCount: count("preparing"),
        shippedCount: count("shipped"),
        subs: [
          date.timeText.slice(0, 5),
          onWay ? t("On Way") : "",
          cancelled ? "" : shortDate(expectedDate, language),
        ],
        remaining: cancelled ? "" : remainingText(expectedDate, now, words),
        packing: preparingLine,
        shipping: onWay ? t("On Way") : t("Shipping Operations"),
      },
      shipping: {
        banner: t("Pick Up Your Shipment Yourself"),
        packages: `${packs.length} ${t("Packages")} . ${pairs.length} ${t("Item")}`,
        // A cancelled order is not delivered: its status word, and no date.
        ...(cancelled
          ? { expectedDay: words.tr("Canceled"), expectedDate: "", expectedDays: "", note: "" }
          : {
              expectedDay: expectedDate.toLocaleDateString(language || "en", { weekday: "long" }),
              expectedDate: shortDate(expectedDate, language),
              expectedDays: `${expectedWorkDays} ${t("Work Days")}`,
              note: t("Will Send To You Notification When The Shipment Ready To Collect"),
            }),
        address: GetAddressString(address) || address?.address || "",
        recipient: address?.contact_person_name ?? "",
        phone: address?.phone ?? "",
      },
    },
  };
}

/** The first delivered line with no saved rating ("Rate & Get Money", FR-27). */
export function firstUnrated(items: readonly OrderItemView[]): OrderItemView | undefined {
  return items.find((item) => item.rateable && !(item.rating > 0));
}

/* -------------------------------------------------------------- returns */

/** A line merged with its return request line (the old ProductCard's rule). */
export function lineWithReturn(
  returns: returnDetails | null,
  pack: OrderInterface,
  line: OrderInterface["details"][number],
) {
  const returnLine = returns?.return_requests_data
    ?.find((s) => s.order_id === pack.id)
    ?.order_details?.find((s) => s.detail_id === line.id);
  return { ...line, already_return: false, ...returnLine };
}

/** The product's page in the colour and the size of an order's line. Null when the line has no slug. */
export function lineProductHref(line: any, locale: string): string | null {
  const slug = line?.product_slug || line?.product_details?.slug;
  if (!slug) return null;
  const variant = (Array.isArray(line.variation) ? line.variation : []).find(
    (s: any) => s.id === line.product_variation_id,
  );
  const query = new URLSearchParams();
  if (variant?.color?.name) query.set("color", variant.color.name);
  if (variant?.size) query.set("size", variant.size);
  const text = query.toString();
  return `/${locale}/products/${slug}${text ? `?${text}` : ""}`;
}
