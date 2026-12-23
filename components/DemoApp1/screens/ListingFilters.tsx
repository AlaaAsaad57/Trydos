"use client";

import React, { Suspense, use } from "react";
import { getClearFiltersHref } from "components/Listing/clearFiltersHref";
import { Skeleton } from "components/Server/Skeleton";
import { getFilterStateForItem } from "utils/listing/filterItemState";
import { getConfiguredImage, GetImageUrl, RoundPrice } from "utils/server/helpers";
import { loadingStages } from "utils/lateBlur";
import { C, lineBox } from "../demo1Layout";
import type { ListingCurrency } from "../listingData";
import { useMouseDrag } from "../useMouseDrag";
import type { T } from "./ListingParts";
import { Stroke } from "../ui";

/**
 * Two rows under the category tiles that no XD board holds: the filters in
 * use, with "clear all", and the quick filters (sub-categories, brands,
 * colours, sizes and prices). They are the store page's own shapes: a white
 * band with the cards' 2 px gap, and the page's grey 6 px round chips. A chip
 * is a real link: a tap adds the filter or takes it off, by the old rule
 * (getFilterStateForItem).
 */

export type QuickFilters = {
  brands?: { slug?: string; name?: string; icon?: unknown }[];
  colors?: string[];
  sizes?: string[];
  prices?: { min_price: number; max_price: number }[];
};

type Category = { slug?: string; name?: string; childes?: Category[] };

const LINE_11 = { fontSize: 11, lineHeight: `${lineBox(11)}px` } as const;
const ROW =
  "flex items-center w-full overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

/** Every category of the tree under its slug, with its parents' slugs. */
function flat(categories: unknown): Map<string, { item: Category; parents: string[] }> {
  const all = new Map<string, { item: Category; parents: string[] }>();
  const walk = (list: unknown, parents: string[]) => {
    if (!Array.isArray(list)) return;
    for (const item of list as Category[]) {
      if (!item?.slug) continue;
      if (!all.has(item.slug)) all.set(item.slug, { item, parents });
      walk(item.childes, [...parents, item.slug]);
    }
  };
  walk(categories, []);
  return all;
}

const values = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);
const hex = (color: string) => (color.startsWith("#") ? color : `#${color}`);

function FilterChip({
  href,
  on,
  onOpen,
  label,
  testId,
  children,
}: {
  href: string;
  on: boolean;
  onOpen: (href: string) => void;
  /** For a chip with no words (a colour). */
  label?: string;
  testId: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      aria-label={label}
      aria-current={on || undefined}
      data-pw={testId}
      draggable={false}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        onOpen(href);
      }}
      className="relative flex items-center shrink-0 font-normal whitespace-nowrap no-underline active:opacity-60 [-webkit-tap-highlight-color:transparent]"
      style={{ height: 26, gap: 5, paddingInline: 8, borderRadius: 6, background: on ? "#F0EFFF" : "#F8F8F8", color: on ? C.purple : C.ink, ...LINE_11 }}
    >
      {children}
      {on && <Stroke color={C.purple} width={0.5} radius={6} />}
    </a>
  );
}

/** The mark that says a tap takes the filter off. */
function Off() {
  return (
    <svg width="7" height="7" viewBox="0 0 7 7" aria-hidden="true">
      <path d="M0.75 0.75l5.5 5.5M6.25 0.75l-5.5 5.5" stroke="currentColor" strokeLinecap="round" />
    </svg>
  );
}

function Dot({ color }: { color: string }) {
  return (
    <span className="relative block rounded-full" style={{ width: 14, height: 14, background: hex(color) }}>
      <Stroke color={C.grey} width={0.3} radius={7} />
    </span>
  );
}

const Line = () => <span aria-hidden="true" className="block shrink-0" style={{ width: 1, height: 14, background: C.line }} />;

export function ListingFilters({
  lang,
  kind,
  active,
  search,
  query,
  quick,
  categories,
  prices,
  currency,
  busy,
  show,
  onOpen,
  t,
}: {
  t: T;
  lang: string;
  kind: "filters" | "flashDeals" | "featured";
  /** The page's filters, from its address. */
  active: Record<string, any>;
  search: string;
  /** The page's `?search=` and `?sort=`: a filter keeps them. */
  query: string;
  quick: QuickFilters;
  categories: unknown;
  /** Null: `quick.prices` has them. */
  prices: Promise<{ min_price: number; max_price: number }[]> | null;
  currency: ListingCurrency;
  /** A filter is on its way: the rows wait. */
  busy: boolean;
  /** More than one product: something to filter. */
  show: boolean;
  onOpen: (href: string) => void;
}) {
  const mouseActive = useMouseDrag<HTMLDivElement>();
  const mouseQuick = useMouseDrag<HTMLDivElement>();
  const tree = flat(categories);
  // The page keeps the price range as two numbers, [min, max]. A price chip's
  // value is one "min-max" text, so the range is written that way here: one
  // chip for the range, and a tap on it takes the range off.
  const bounds = values(active.prices);
  const range = bounds.length >= 2 ? [`${bounds[0]}-${bounds[1]}`] : bounds;
  const inPlace = range.length > 0 ? { ...active, prices: range } : active;
  const state = (value: string, key: string, parents?: string[]) =>
    getFilterStateForItem(inPlace as any, value, key, parents, lang, `/${kind}`, query);
  const money = (n: unknown) =>
    String(RoundPrice({ num: Number(n) || 0, rate: currency?.exchange_rate, points: currency?.decimal_digits }));
  const priceWords = (min: unknown, max: unknown) => `${money(min)} – ${money(max)} ${currency?.symbol ?? ""}`.trim();

  // The filters in use. A value the result no longer lists still shows, by its address name.
  const named = (slug: string) => slug.replace(/[-_]+/g, " ");
  const picked = {
    categories: values(active.categories),
    brands: values(active.brands),
    colors: values(active.colors),
    sizes: values(active.sizes),
    prices: range,
  };
  const inUse: { key: string; type: keyof typeof picked; value: string; inside: React.ReactNode }[] = [
    ...picked.categories.map((value) => ({ type: "categories" as const, value, inside: tree.get(value)?.item.name || named(value) })),
    ...picked.brands.map((value) => ({
      type: "brands" as const,
      value,
      inside: quick.brands?.find((brand) => brand.slug === value)?.name || named(value),
    })),
    ...picked.colors.map((value) => ({ type: "colors" as const, value, inside: <Dot color={value} /> })),
    ...picked.sizes.map((value) => ({ type: "sizes" as const, value, inside: <span className="uppercase">{value}</span> })),
    ...picked.prices.map((value) => {
      const [min, max] = value.split("-");
      return { type: "prices" as const, value, inside: <bdi>{priceWords(min, max)}</bdi> };
    }),
  ].map((chip) => ({ ...chip, key: `${chip.type}-${chip.value}` }));
  const clear = getClearFiltersHref({
    parsedFilters: { ...active, search_text: search || undefined },
    lang,
    isFeatured: kind === "featured",
    isFlashDeals: kind === "flashDeals",
  });

  // The children of the picked category (or of its parent): the tiles hold the main ones.
  const subs = new Map<string, { item: Category; parents: string[] }>();
  for (const slug of picked.categories) {
    const found = tree.get(slug);
    if (!found) continue;
    for (const parent of [...found.parents, slug])
      for (const child of tree.get(parent)?.item.childes ?? [])
        if (child.slug) subs.set(child.slug, tree.get(child.slug) ?? { item: child, parents: [parent] });
  }
  const groups: React.ReactNode[][] = [
    [...subs.values()].map(({ item, parents }) => {
      const { href, isFiltered } = state(item.slug!, "categories", parents);
      return (
        <FilterChip key={item.slug} href={href} on={isFiltered} onOpen={onOpen} testId="category_filter_item">
          {item.name}
        </FilterChip>
      );
    }),
    (quick.brands ?? [])
      .filter((brand) => brand?.slug)
      .map((brand) => {
        const { href, isFiltered } = state(brand.slug!, "brands");
        const icon = brand.icon ? getConfiguredImage({ src: GetImageUrl(brand.icon), height: 60 }) : "";
        return (
          <FilterChip key={brand.slug} href={href} on={isFiltered} onOpen={onOpen} testId="brand_filter_item">
            {icon && (
              <img src={icon} {...loadingStages(icon, "small")} alt="" height={12} loading="lazy" draggable={false} className="block object-contain" style={{ height: 12, width: "auto", maxWidth: 40 }} />
            )}
            {brand.name}
          </FilterChip>
        );
      }),
    (quick.colors ?? []).map((color) => {
      const { href, isFiltered } = state(color, "colors");
      return (
        <FilterChip key={color} href={href} on={isFiltered} onOpen={onOpen} label={`${t("Color")}: ${hex(color)}`} testId="color_filter_item">
          <Dot color={color} />
        </FilterChip>
      );
    }),
    (quick.sizes ?? []).map((size) => {
      const { href, isFiltered } = state(size, "sizes");
      return (
        <FilterChip key={size} href={href} on={isFiltered} onOpen={onOpen} testId="size_filter_item">
          <span className="uppercase">{size}</span>
        </FilterChip>
      );
    }),
  ].filter((group) => group.length > 0);
  const priceChips = (ranges: QuickFilters["prices"]) =>
    (ranges ?? []).map((range) => {
      const value = `${range.min_price}-${range.max_price}`;
      const { href, isFiltered } = state(value, "prices");
      return (
        <FilterChip key={value} href={href} on={isFiltered} onOpen={onOpen} testId="price_filter_item">
          <bdi>{priceWords(range.min_price, range.max_price)}</bdi>
        </FilterChip>
      );
    });

  const wait: React.CSSProperties = {
    opacity: busy ? 0.45 : 1,
    pointerEvents: busy ? "none" : undefined,
    transition: "opacity 0.2s ease",
  };
  return (
    <>
      {clear && (
        <div data-pw="filterInfo" {...mouseActive} className={ROW} style={{ marginTop: 2, height: 42, gap: 6, paddingInline: 12, ...wait }}>
          <FilterChip href={clear} on={false} onOpen={onOpen} testId="reset_filter_button">
            <Off />
            {t("Clear filters")}
          </FilterChip>
          {search && (
            <span data-pw="demo-listing-active-search" className="shrink-0 font-medium whitespace-nowrap" style={{ color: C.ink, ...LINE_11 }}>
              <bdi>“{search}”</bdi>
            </span>
          )}
          {inUse.map((chip) => (
            <FilterChip
              key={chip.key}
              href={state(chip.value, chip.type).href}
              on
              onOpen={onOpen}
              label={chip.type === "colors" ? `${t("Color")}: ${hex(chip.value)}` : undefined}
              testId="demo-listing-active-filter"
            >
              {chip.inside}
              <Off />
            </FilterChip>
          ))}
        </div>
      )}
      {show && (groups.length > 0 || prices || (quick.prices?.length ?? 0) > 0) && (
        <div data-pw="boutique_filter_options" {...mouseQuick} className={ROW} style={{ marginTop: 2, height: 42, gap: 6, paddingInline: 12, ...wait }}>
          {groups.map((group, i) => (
            <React.Fragment key={i}>
              {i > 0 && <Line />}
              {group}
            </React.Fragment>
          ))}
          {prices ? (
            <Suspense fallback={<Skeleton width={110} height={26} borderRadius={6} className="shrink-0" />}>
              <LatePrices prices={prices} line={groups.length > 0}>
                {priceChips}
              </LatePrices>
            </Suspense>
          ) : (
            <>
              {(quick.prices?.length ?? 0) > 0 && groups.length > 0 && <Line />}
              {priceChips(quick.prices)}
            </>
          )}
        </div>
      )}
    </>
  );
}

function LatePrices({
  prices,
  line,
  children,
}: {
  prices: Promise<{ min_price: number; max_price: number }[]>;
  line: boolean;
  children: (ranges: { min_price: number; max_price: number }[]) => React.ReactNode[];
}) {
  const ranges = use(prices);
  if (ranges.length === 0) return null;
  return (
    <>
      {line && <Line />}
      {children(ranges)}
    </>
  );
}

/** A boutique's photos under its card: one is as wide as the page, more scroll and stop on each. */
export function StorePhotos({ photos, name }: { photos: readonly string[]; name: string }) {
  const mouse = useMouseDrag<HTMLUListElement>();
  const many = photos.length > 1;
  return (
    <div className="shrink-0 w-full" style={{ marginTop: 2 }}>
      <ul
        data-pw="boutique_photo_holder"
        {...mouse}
        className={`${ROW} list-none p-0 [scroll-snap-type:x_mandatory]`}
        style={{ gap: 2, overscrollBehaviorX: "contain" }}
      >
        {photos.map((src, i) => (
          <li key={src} className="relative shrink-0 [scroll-snap-align:start]" style={{ width: many ? "88%" : "100%", aspectRatio: "5 / 2" }}>
            <img
              src={src}
              {...loadingStages(src, "large")}
              alt={i === 0 ? name : ""}
              loading={i === 0 ? "eager" : "lazy"}
              draggable={false}
              decoding="async"
              className="block w-full h-full object-cover select-none"
            />
            <Stroke color={C.grey} width={0.3} />
          </li>
        ))}
      </ul>
    </div>
  );
}
