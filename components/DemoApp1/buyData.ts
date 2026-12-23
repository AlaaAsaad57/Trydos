import type { ListingMark } from "./listingData";
import type { ProductColorView } from "./productData";
import type { BuySize, BuyView } from "./screens/ProductBuy";
import type { ColorNote } from "./screens/ProductPage";

/**
 * The buy bar's data on the real product page (Stage 7d, S7d-9, S7d-10).
 *
 * Plain functions with no React in them. `product` is the old add sheet's
 * `ProductData`: the product's search record with its prices and stock
 * (`qtyPriceDetails`, the variants under `variation`) and the shopper's
 * notify flags. The rules are the old sheet's (components/Cart/AddToCart).
 */

/** The old sheet writes a size's `_` as `-`. */
const normal = (size: unknown) => (typeof size === "string" ? size.replace(/_/g, "-") : size);

/** The product's sizes, in order (the old `buildSizeOptions`). None: the product has no sizes. */
export function sizesOf(product: any): string[] {
  const choice = product?.choice_options?.[0]?.options;
  if (Array.isArray(choice) && choice.length > 0)
    return choice.map((option: any) => String(option?.option ?? option)).filter(Boolean);
  const fromField = Array.isArray(product?.sizes) ? product.sizes : [];
  const fromVariants = Array.isArray(product?.variation)
    ? product.variation.map((v: any) => v?.size).filter(Boolean)
    : [];
  const all = [...fromField, ...fromVariants]
    .map((s) => (typeof s === "string" ? s.trim() : s))
    .filter(Boolean)
    .map((s) => String(normal(s)));
  return [...new Set(all)];
}

/** The product's colour row (`sync_color_images`) that `?color=` calls by one of these keys. */
export function colorRowOf(product: any, keys: readonly string[]): any {
  if (keys.length === 0) return null;
  return (
    (product?.sync_color_images ?? []).find(
      (row: any) => keys.includes(row?.color_option) || keys.includes(row?.color_name),
    ) ?? null
  );
}

/** The variant of this colour and size (the old `findVariantForSelection`). */
export function variantOf(product: any, keys: readonly string[], size: string | null): any {
  const variants = product?.variation ?? [];
  if (variants.length === 0) return null;
  const row = colorRowOf(product, keys);
  const color = row?.color_name ?? row?.color_option;
  const value = normal(size);
  if (color && value)
    return variants.find((v: any) => v.color?.name === color && normal(v.size) === value) ?? null;
  if (color) return variants.find((v: any) => v.color?.name === color) ?? null;
  if (value) return variants.find((v: any) => normal(v.size) === value) ?? null;
  return variants[0] ?? null;
}

/** A price as the page writes it. */
export type Round = (value: number) => string;

/**
 * The prices of a size that is already in the bag (`bagLinePrices`): the
 * line's normal price and the price of one piece. Null: the size is not in the
 * bag, so the product's own prices show.
 */
export type KeptPrices = (
  keys: readonly string[],
  size: string | null,
) => { price: number; offer_price: number } | null;

/** The old price (when it is more) and the price to pay. */
function priceOf(price: unknown, offer: unknown, round: Round, luck?: unknown): BuySize["price"] {
  const full = Number(price) || 0;
  const pay = Number(offer) || full;
  // The luck price: the old price is what the shopper pays without it.
  const lucky = Number(luck) || 0;
  if (lucky > 0) return { was: pay > lucky ? round(pay) : null, now: round(lucky), luck: true };
  return { was: full > pay ? round(full) : null, now: round(pay) };
}

/**
 * The sizes of one colour. The stock is the variant's `qty`; a product made
 * after the order (`packed_after_ordering`) has no count. An inactive or
 * country-restricted product is sold out everywhere, as in the old sheet.
 */
function colorSizes(
  product: any,
  keys: readonly string[],
  oneSize: string,
  round: Round,
  lucky: boolean,
  kept?: KeptPrices,
): BuySize[] {
  const blocked = product?.is_active === false || Boolean(product?.is_country_restricted);
  const made = product?.packed_after_ordering === 1;
  const hasVariants = (product?.variation?.length ?? 0) > 0;
  const stockOf = (variant: any) => {
    if (blocked) return 0;
    if (made) return null;
    if (!hasVariants) return Math.max(0, Number(product?.available_quantity) || 0);
    return Math.max(0, Number(variant?.qty) || 0);
  };
  const named = sizesOf(product);
  const values: (string | null)[] = named.length > 0 ? named : [null];
  return values.map((value) => {
    const variant = hasVariants ? variantOf(product, keys, value) : null;
    const source = variant ?? product;
    // A size already in the bag: one more costs the line's price, with no luck price.
    const held = kept?.(keys, value) ?? null;
    return {
      code: value ?? oneSize,
      number: null,
      word: value ?? oneSize,
      stock: stockOf(variant),
      notified: Boolean(hasVariants ? variant?.variant_notify_for_user : product?.is_product_notify_for_user),
      price: held
        ? priceOf(held.price, held.offer_price, round)
        : // A variant with no luck price of its own takes the product's, as the add request does.
          priceOf(source?.price, source?.offer_price, round, lucky ? (source?.luck_price ?? product?.luck_price) : null),
    };
  });
}

/**
 * What each colour's tile says (the old add sheet's rule): how many pieces are
 * left, for 10 or fewer, or how much less it costs than the colour on show.
 * With no size picked, the pieces are the colour's whole stock.
 */
export function colorNotesOf(
  product: any,
  colors: readonly ProductColorView[],
  picked: number,
  size: string | null,
): ColorNote[] {
  const variants: any[] = product?.variation ?? [];
  if (variants.length === 0) return colors.map(() => null);
  const made = product?.packed_after_ordering === 1;
  const exact = size !== null || sizesOf(product).length === 0;
  const costOf = (keys: readonly string[]) => {
    const variant = variantOf(product, keys, size);
    return Number(variant?.offer_price ?? variant?.price) || 0;
  };
  const now = costOf(colors[picked]?.keys ?? []);
  return colors.map((color, i) => {
    if (i === picked) return null;
    const row = colorRowOf(product, color.keys);
    const name = row?.color_name ?? row?.color_option;
    const own = exact
      ? [variantOf(product, color.keys, size)].filter(Boolean)
      : variants.filter((v) => v.color?.name === name);
    const left = own.reduce((sum, v) => sum + Math.max(0, Number(v?.qty) || 0), 0);
    if (!made && own.length > 0 && left <= 10) return { kind: "last", n: left };
    const cost = exact ? costOf(color.keys) : 0;
    const less = now > 0 && cost > 0 ? Math.round(((now - cost) * 100) / now) : 0;
    return less > 0 ? { kind: "sale", n: less } : null;
  });
}

/** The first size with something left, else the first (S7d-10). */
const firstInStock = (sizes: readonly BuySize[]) => Math.max(0, sizes.findIndex((size) => size.stock !== 0));

/** The bar and the sheet, from the product and the colours the page shows. */
export function toBuyView({
  product,
  colors,
  words,
  mark,
  currency,
  counts,
  oneSize,
  round,
  luckLeft = null,
  flashEnds = null,
  pack = null,
  kept,
}: {
  product: any;
  colors: readonly ProductColorView[];
  /** The name's words, before the colour. */
  words: readonly string[];
  mark: ListingMark;
  currency: string;
  counts: BuyView["counts"];
  /** What a product with no sizes calls its one size. */
  oneSize: string;
  round: Round;
  /** The seconds left of the luck price; null: it is not open. */
  luckLeft?: number | null;
  /** The end date of a running flash deal. */
  flashEnds?: string | null;
  /** What the pack holds. */
  pack?: string | null;
  /** The prices of the sizes already in the bag: a bag line keeps its price. */
  kept?: KeptPrices;
}): BuyView {
  const sizes = colors.map((color) => colorSizes(product, color.keys, oneSize, round, luckLeft !== null, kept));
  const price = priceOf(product?.price, product?.offer_price, round, luckLeft !== null ? product?.luck_price : null);
  return {
    card: {
      id: String(product?.id ?? ""),
      links: colors.map(() => ""),
      name: words,
      mark,
      colors: colors.map((color) => ({
        name: color.name,
        key: color.key,
        swatch: color.tile,
        images: color.photos.map((photo) => photo.src),
      })),
      selected: 0,
      labels: [],
      price: price.now,
      currency,
      line: "#D3D3D3",
      inBag: false,
    },
    sizes,
    recommended: sizes.map(firstInStock),
    rings: colors.map((color) => color.photos[0]?.src ?? color.tile),
    price,
    currency,
    counts,
    luckLeft,
    flashEnds,
    pack,
  };
}
