export interface Customer {
  id: number;
  name: string | null;
  phone?: string | null;
  email?: string | null;
}

export interface CurrencyInfo {
  code: string;
  name?: string;
  exchange_rate?: number;
}

export interface CartLine {
  id: number;
  cart_group_id: string | null;
  product_id: number;
  product_variation_id: string | null;
  name: string | null;
  cart_image: string;
  color: string | null;
  size: string | null;
  quantity: number;
  available_stock: number | null;
  unit_price: number;
  offer_price: number;
  offer_type?: string | null;
  tax?: number;
  unit_price_in_currency?: number | null;
  offer_price_in_currency?: number | null;
  currency?: CurrencyInfo | null;
  customer_currency?: CurrencyInfo | null;
  customer?: Customer | null;
  created_at?: string;
  updated_at?: string;
  // The price check (docs/api-requirements/shop-products-in-carts.md, R1).
  // `true` when the price saved on the line is not the price the same
  // variation sells at now. The `current_*` prices mirror the saved ones.
  is_old_price?: boolean | null;
  current_unit_price?: number | null;
  current_offer_price?: number | null;
  current_unit_price_in_currency?: number | null;
  current_offer_price_in_currency?: number | null;
}

/** Counts over all open carts that hold one product (R2). */
export interface ProductCartsSummary {
  carts_count: number;
  old_price_carts_count: number;
}

export interface PaginationMeta {
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
  from?: number | null;
  to?: number | null;
  has_more_pages?: boolean;
  next_page_url?: string | null;
  prev_page_url?: string | null;
}

export interface ActiveCartSummary {
  cart_group_id: string;
  customer: Customer | null;
  items_count: number;
  total_quantity: number;
  created_at: string;
  updated_at: string;
}

export interface CartDetailsData {
  cart_group_id: string;
  customer: Customer | null;
  customer_orders_count: number;
  items: CartLine[];
}

export interface OldCartSummary {
  customer_id: number;
  customer: Customer | null;
  items_count: number;
  last_added_at: string;
}

export interface OldCartDetailsData {
  customer: Customer | null;
  items: CartLine[];
  meta?: PaginationMeta | null;
}

export interface ApiResponse<T> {
  // `isSuccessful` is the backend's own flag. `success` is added by `fetchData`
  // and is false on a network failure, when no backend body exists at all.
  success?: boolean;
  httpStatus?: number;
  isSuccessful: boolean;
  message?: string;
  data: T;
}

export type CartsListResponse = ApiResponse<{
  carts: ActiveCartSummary[];
  meta: PaginationMeta;
}>;

export type CartDetailsResponse = ApiResponse<CartDetailsData>;

export type ProductCartsResponse = ApiResponse<{
  items: CartLine[];
  meta: PaginationMeta;
  summary?: ProductCartsSummary | null;
}>;

const isCount = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0;

/**
 * The `summary` of a `GET /shop/products/{id}/carts` answer, or null when the
 * call failed or the answer carries no usable summary.
 */
export function readProductCartsSummary(res: any): ProductCartsSummary | null {
  if (!res?.success || res.isSuccessful === false) return null;
  const s = res?.data?.summary;
  if (!isCount(s?.carts_count) || !isCount(s?.old_price_carts_count)) {
    return null;
  }
  return {
    carts_count: s.carts_count,
    old_price_carts_count: s.old_price_carts_count,
  };
}

export type OldCartsListResponse = ApiResponse<{
  old_carts: OldCartSummary[];
  meta: PaginationMeta;
}>;

export type OldCartDetailsResponse = ApiResponse<OldCartDetailsData>;

/**
 * Price and currency of one cart line. The `*_in_currency` prices are in the
 * shop currency. When they are missing, the line uses `unit_price` /
 * `offer_price`, which the backend always sends in USD. CartLineItem and the
 * cart total both use this, so they never disagree about a line's currency.
 */
export function getCartLinePrice(item: CartLine, shopCurrency: string = "") {
  const hasCurrencyPrice =
    item.unit_price_in_currency !== null &&
    item.unit_price_in_currency !== undefined;

  const unitPrice = hasCurrencyPrice
    ? Number(item.unit_price_in_currency)
    : Number(item.unit_price || 0);

  const offerPrice = hasCurrencyPrice
    ? Number(item.offer_price_in_currency || 0)
    : Number(item.offer_price || 0);

  const currencyCode = hasCurrencyPrice
    ? item.currency?.code || shopCurrency
    : "USD";

  const hasDiscount = offerPrice > 0 && offerPrice < unitPrice;
  const effectivePrice = hasDiscount ? offerPrice : unitPrice;
  const lineTotal = effectivePrice * Number(item.quantity || 1);

  return { unitPrice, currencyCode, hasDiscount, effectivePrice, lineTotal };
}

/**
 * The price of one piece the line's variation sells at now, for a line that
 * is at the old price. Null for a line at the current price, or when the
 * backend sent no current price. Same currency rule as `getCartLinePrice`.
 */
export function getCartLineCurrentPrice(
  item: CartLine,
  shopCurrency: string = "",
): { effectivePrice: number; currencyCode: string } | null {
  if (item.is_old_price !== true) return null;
  const hasAny =
    (item.current_unit_price !== null && item.current_unit_price !== undefined) ||
    (item.current_unit_price_in_currency !== null &&
      item.current_unit_price_in_currency !== undefined);
  if (!hasAny) return null;
  const { effectivePrice, currencyCode } = getCartLinePrice(
    {
      ...item,
      unit_price: Number(item.current_unit_price ?? 0),
      offer_price: Number(item.current_offer_price ?? 0),
      unit_price_in_currency: item.current_unit_price_in_currency,
      offer_price_in_currency: item.current_offer_price_in_currency,
    },
    shopCurrency,
  );
  return { effectivePrice, currencyCode };
}

export function formatCartTimestamp(
  dateStr?: string | null,
  language: string = "en",
): string {
  if (!dateStr) return "—";
  try {
    const iso = dateStr.includes("T") ? dateStr : dateStr.replace(" ", "T");
    const d = new Date(iso);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString(language, {
      year: "numeric",
      month: "numeric",
      day: "numeric",
    });
  } catch {
    return dateStr;
  }
}
