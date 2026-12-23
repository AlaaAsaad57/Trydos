"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { motion, useIsPresent, useTransform } from "framer-motion";
import XdIcon from "../../DemoApp/XdIcon";
import type { XdIconName } from "../../DemoApp/xdIcons";
import type { BagSums } from "../bagView";
import { useDemoNav } from "../screenNav";
import {
  BAND,
  C,
  COLUMN_W,
  HEADER,
  SAFE_BOTTOM,
  SCREEN_TRANSITION,
  TAB_BAR_TOP,
  UNDER_BAR,
  lineBox,
  safariBand,
  tabBarTopDrop,
  textTop,
} from "../demo1Layout";
import { Stroke } from "../ui";
import { usePageDir } from "../rtl";
import { FlipTurns, Rich, type T } from "./ListingParts";

/**
 * The parts the bag (`Home Page – 50`) and the checkout (`– 56`) share: the
 * header, the bottom panel with the sum and the wide button, and the small
 * chips. All numbers are design px from the file.
 */

export const LINE_11 = { fontSize: 11, lineHeight: `${lineBox(11)}px` } as const;
export const LINE_13 = { fontSize: 13, lineHeight: `${lineBox(13)}px` } as const;
export const LINE_14 = { fontSize: 14, lineHeight: `${lineBox(14)}px` } as const;
export const LINE_15 = { fontSize: 15, lineHeight: `${lineBox(15)}px` } as const;

/** The file's shadow under the header (0, 0, blur 3, black at 10%). */
const HEADER_SHADOW = "0 0 3px rgba(0, 0, 0, 0.1)";

/** The file's shadow on the panel's top edge (0, -3, blur 10, black at 10%), as on the buy bar. */
const PANEL_SHADOW = "0 -3px 10px rgba(0, 0, 0, 0.102)";

/** The same shadow with no colour, so the two can blend while the panel grows. */
const NO_SHADOW = "0 -3px 10px rgba(0, 0, 0, 0)";

/** Over the sheets' layer, as the buy bar is (Layer's z is 2147483000 + 30). */
const PANEL_Z = 2147483040;

/** The panel's top: the file's y 790 on the bag, 818 on the checkout. Its content ends 57 below it. */
const PANEL_CONTENT_H = 847 - 790;

/**
 * The room under the content: 12 on the bag (over the tab bar, y 847 to 859);
 * on the checkout the panel starts 28 lower (y 818) and runs to the screen's
 * end (its content ends at 875).
 */
const PANEL_ROOM = { tabBar: 859 - 847, screen: 932 - 875 } as const;

/** How the panel grows and shrinks when the price details open. */
const MOVE = { duration: 0.32, ease: [0.2, 0, 0, 1] as const };

/** How the button's words change when the panel goes from one screen to the other. */
const WORDS_OUT = { duration: 0.18 };
const WORDS_IN = { duration: 0.2, delay: 0.14 };

/** Where a panel's bottom is, above the window's end (less the safe area): on the tab bar, or under Safari's bar. */
const bottomOf = (tabBar: boolean) => (tabBar ? TAB_BAR_TOP - safariBand() : -UNDER_BAR);

/** A panel's height, with the price details shut or open (`end`: the last detail's bottom). */
const heightOf = (tabBar: boolean, details: boolean, end: number) =>
  (details ? end : PANEL_CONTENT_H) + (tabBar ? PANEL_ROOM.tabBar : PANEL_ROOM.screen + UNDER_BAR);

/** What the panel on show looks like, so the next screen's panel can start from it. */
type PanelLook = {
  tabBar: boolean;
  details: boolean;
  /** The last detail's bottom on that panel. */
  end: number;
  button: { label: string; fill: string };
  /** When the first of these panels came (performance.now()), so the chip's turns go on from where they were. */
  since: number;
};

/**
 * The panel on show, or null. The bag and the checkout each draw their own
 * panel. When one screen opens the other, the new panel starts where the old
 * one is and moves to its own place, so the panel seems to stay and change.
 */
let livePanel: PanelLook | null = null;

/**
 * The header of both screens: "Shopping bag" at x 12, the 34 px bag in the
 * middle, and the count with the sum ending 12 px from the right, all on
 * baseline 80. The file draws no back arrow on either screen.
 */
export function BagHeader({ sums, t }: { sums: BagSums; t: T }) {
  return (
    <header
      data-pw="demo-bag-header"
      className="relative flex items-start w-full font-quicksand shrink-0"
      style={{ height: HEADER.height, background: C.white, boxShadow: HEADER_SHADOW }}
    >
      <h1
        className="font-normal whitespace-nowrap"
        style={{ marginInlineStart: 12, marginTop: textTop(80, 14) - HEADER.y, color: C.ink, ...LINE_14 }}
      >
        {t("Shopping bag")}
      </h1>
      <XdIcon
        name="cartBag"
        className="absolute"
        style={{ left: "50%", marginLeft: -17, top: 58 - HEADER.y }}
      />
      <p
        data-pw="demo-bag-header-sum"
        className="ms-auto font-normal whitespace-nowrap"
        style={{ marginInlineEnd: 12, marginTop: textTop(80, 14) - HEADER.y, color: C.ink, ...LINE_14 }}
      >
        <BagSum sums={sums} t={t} />
      </p>
    </header>
  );
}

/** "2 item . 320 usd": the count and the sum in Medium, the rest Regular. */
export function BagSum({ sums, t }: { sums: BagSums; t: T }) {
  return (
    <Rich
      text={t("<m>{count}</m> item . <m>{price}</m> {currency}")}
      values={{ count: sums.count, price: sums.total, currency: sums.currency }}
    />
  );
}

/**
 * A small chip, 18 tall, round 6: its words 6 px in, or at x 26 after a 14 px
 * mark. The file's width is the minimum (see Pill in ProductScreen).
 */
export function SmallChip({
  icon,
  bg,
  line,
  minW,
  ink = C.ink,
  mt,
  testId,
  children,
}: {
  icon?: XdIconName;
  bg: string;
  line?: string;
  minW: number;
  ink?: string;
  mt?: number;
  testId?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      data-pw={testId}
      className="relative inline-flex items-start shrink-0 self-start font-normal whitespace-nowrap"
      style={{
        marginTop: mt,
        height: 18,
        minWidth: minW,
        paddingTop: 2,
        paddingInlineEnd: 3,
        paddingInlineStart: icon ? 26 : 6,
        borderRadius: 6,
        background: bg,
        color: ink,
        ...LINE_11,
      }}
    >
      {icon && <XdIcon name={icon} className="absolute" style={{ insetInlineStart: 6, top: 2 }} />}
      {children}
      {line && <Stroke color={line} width={0.3} radius={6} />}
    </div>
  );
}

/** The price details the file lists under the sum (`– 50`, y 856 to 974): the chip's top under the panel's top, its width, its fill and its mark. */
const DETAILS: readonly {
  kind: DetailKind;
  top: number;
  minW: number;
  bg: string;
  icon?: XdIconName;
}[] = [
  { kind: "count", top: 856 - 790, minW: 43, bg: "#F4F4F4" },
  { kind: "shipping", top: 879 - 790, minW: 101, bg: "#F4F4F4", icon: "productFastGreen" },
  { kind: "return", top: 903 - 790, minW: 92, bg: "#F4F4F4", icon: "productFastRed" },
  { kind: "days", top: 926 - 790, minW: 165, bg: "#F8F8F8", icon: "productShop" },
  { kind: "deliveryGuarantee", top: 950 - 790, minW: 130, bg: "#F4F4F4", icon: "productRefundGreen" },
  { kind: "returnGuarantee", top: 974 - 790, minW: 123, bg: "#F4F4F4", icon: "productRefundOrange" },
];

/**
 * The amounts the file has no chip for: what the offers and the coupon take
 * off, and what the shipping costs. They come right after the count, in the
 * file's chip look.
 */
const AMOUNTS: readonly Omit<(typeof DETAILS)[number], "top">[] = [
  { kind: "discount", minW: 43, bg: "#EFF6FF" },
  { kind: "coupon", minW: 43, bg: "#EFF6FF" },
  { kind: "shippingCost", minW: 43, bg: "#F4F4F4", icon: "productRocket" },
];

type DetailKind =
  | "count"
  | "discount"
  | "coupon"
  | "shippingCost"
  | "shipping"
  | "return"
  | "days"
  | "deliveryGuarantee"
  | "returnGuarantee";

/**
 * The details this bag has (S7d-8). Free shipping, free return and the days
 * show only when the data says so; the count and the two guarantees always.
 * A detail that is not shown leaves no gap: the next ones take the file's
 * places, in order.
 */
function detailsOf(sums: BagSums) {
  const [count, ...rest] = DETAILS;
  const shown = [count, ...AMOUNTS, ...rest].filter(
    (chip) =>
      (chip.kind !== "discount" || Boolean(sums.discount)) &&
      (chip.kind !== "coupon" || Boolean(sums.coupon)) &&
      (chip.kind !== "shippingCost" || Boolean(sums.shipping)) &&
      (chip.kind !== "shipping" || sums.freeShipping) &&
      (chip.kind !== "return" || sums.freeReturn) &&
      (chip.kind !== "days" || sums.days !== null),
  );
  // More chips than the file has places go on under the last one, 24 apart as in the file.
  const last = DETAILS.length - 1;
  return shown.map((chip, i) => ({ ...chip, top: DETAILS[Math.min(i, last)].top + 24 * Math.max(0, i - last) }));
}

/** True once the page runs in the browser, so a portal has a <body> to go to. */
function useMounted() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}

/**
 * The white panel at the bottom of both screens: round 30 at the top, the
 * file's shadow on its top edge; the sum ("400 320 usd") with its help mark
 * at (25, 817), the "All inclusive" chip under it at y 829, and the wide
 * button (188 x 45, round 30 at the top and 15 at the bottom) 8 px from the
 * right. On the bag it rests on the tab bar (69 tall); on the checkout it
 * runs to the screen's end (113 tall).
 *
 * On the bag the panel stays on the tab bar's top edge. When the bar shrinks
 * on a scroll down, its top edge goes down by up to 27 px, and the panel
 * moves down with it. The panel only moves; it never shrinks with the bar.
 *
 * The old price is struck through, as in the file. The "All inclusive" chip
 * takes turns with the six price details (FlipTurns, as the store page's
 * labels). The help mark opens the same details as a list: the six chips the
 * file lists under the sum on `– 50` (its board draws them running on under
 * the tab bar). The panel grows to hold them and shrinks back on a second tap.
 *
 * Between the bag and the checkout the panel does not slide away: the new
 * screen's panel starts where the old one is (its top, its bottom, its
 * button's colour and words) and moves to its own place with the screen's
 * timing, so the panel seems to stay and change (see livePanel).
 *
 * On the checkout it is a real fixed box, as wide as the page column, on
 * <body>, for the reasons given at the buy bar's panel (ProductBuy.tsx):
 * Safari 26 then paints white under its own bar by itself, where the panel
 * meets the window's end. On the bag it must not be one: there it hangs on
 * an anchor with no width, so Safari paints no white band over the tab
 * bar's bottom. It slides in and out with the screen (the screen's
 * own timing), because a fixed box inside the sliding screen would move with
 * the page, not with the window.
 */
export function BagPanel({
  sums,
  tabBar,
  button,
  testId,
  t,
}: {
  sums: BagSums;
  /** The panel sits on the tab bar (the bag); otherwise it runs to the screen's end (the checkout). */
  tabBar: boolean;
  button: {
    label: string;
    onClick?: () => void;
    fill: string;
    disabled?: boolean;
    /** A tap on the disabled button: say why it waits. Left out: the tap does nothing. */
    onBlocked?: () => void;
    testId?: string;
  };
  testId: string;
  t: T;
}) {
  const mounted = useMounted();
  const present = useIsPresent();
  const { shown, barShrink } = useDemoNav();
  // The panel is on <body>, out of the screen's box: it takes the page's way itself.
  const pageDir = usePageDir();
  /**
   * On the bag: how far the tab bar's top edge has gone down on a scroll. The
   * bar shrinks and drops; the panel rests on its top edge, so it moves down
   * with it, the same frame, and keeps its own size (no scale).
   */
  const barDrop = useTransform(barShrink, tabBarTopDrop);
  // The other screen's panel is on show: start from it (see livePanel).
  const [from] = useState(() => (livePanel && livePanel.tabBar !== tabBar ? livePanel : null));
  /**
   * Where the other screen's panel is, from this panel's place at rest: its
   * place, plus the bar's drop the bag's panel had then, less the drop this
   * panel's own anchor has now (both are the bar's drop at this moment).
   */
  const [fromY] = useState(() => {
    if (!from) return 0;
    const drop = tabBarTopDrop(barShrink.get());
    return bottomOf(tabBar) - bottomOf(from.tabBar) + (from.tabBar ? drop : 0) - (tabBar ? drop : 0);
  });
  const [since] = useState(() => from?.since ?? performance.now());
  const [elapsed] = useState(() => (performance.now() - since) / 1000);
  const [details, setDetails] = useState(from?.details ?? false);
  /** The help mark was tapped: the height moves with the details' own timing from then on. */
  const [toggled, setToggled] = useState(false);
  const chips = detailsOf(sums);
  const end = chips[chips.length - 1].top + 18;
  const height = heightOf(tabBar, details, end);
  /** How far down the panel waits, out of the window (the checkout's panel). */
  const away = height + 30;
  // The other screen's panel took over: this one goes at once, under it.
  const handedOff = !present && (shown === "cart" || shown === "cart/checkout") && sums.count > 0;
  /**
   * How the panel comes and goes when no other panel hands over. On the bag
   * it grows out from behind the tab bar: its bottom stays on the bar's top,
   * its height runs from 0, and its shadow rides on its top edge. The shadow
   * fades with the height, so a panel of height 0 leaves no grey line on the
   * bar. The checkout has no tab bar: its panel slides in from under the window.
   */
  const hidden = tabBar ? { y: 0, height: 0, boxShadow: NO_SHADOW } : { y: away, height, boxShadow: PANEL_SHADOW };
  const landed = present || handedOff;

  useEffect(() => {
    if (!present) return;
    const look: PanelLook = { tabBar, details, end, button: { label: button.label, fill: button.fill }, since };
    livePanel = look;
    return () => {
      if (livePanel === look) livePanel = null;
    };
  }, [present, tabBar, details, end, button.label, button.fill, since]);

  if (!mounted) return null;
  /** The panel's place: over the tab bar's top (the bag), or under Safari's bar (the checkout). */
  const bottom = tabBar
    ? `calc(${TAB_BAR_TOP}px - ${BAND} + ${SAFE_BOTTOM})`
    : `calc(${SAFE_BOTTOM} - ${UNDER_BAR}px)`;
  const panel = (
    <motion.div
      data-pw={testId}
      dir={pageDir}
      className="font-quicksand"
      initial={
        from
          ? {
              y: fromY,
              height: heightOf(from.tabBar, from.details, from.end),
              boxShadow: PANEL_SHADOW,
            }
          : hidden
      }
      animate={{
        ...(landed ? { y: 0, height, boxShadow: PANEL_SHADOW } : hidden),
        opacity: handedOff ? 0 : 1,
      }}
      transition={{
        ...SCREEN_TRANSITION,
        height: toggled ? MOVE : SCREEN_TRANSITION,
        // The new panel lies over this one from its first frame; a moment later this one goes, so the two shadows never add up.
        opacity: { duration: 0, delay: 0.05 },
      }}
      style={{
        // On the bag the panel hangs on the anchor below; on the checkout it is the fixed box itself.
        position: tabBar ? "absolute" : "fixed",
        left: tabBar ? `calc(${COLUMN_W} / -2)` : `calc(50% - ${COLUMN_W} / 2)`,
        width: COLUMN_W,
        bottom: tabBar ? 0 : bottom,
        zIndex: tabBar ? undefined : PANEL_Z,
        pointerEvents: present ? undefined : "none",
        borderRadius: "30px 30px 0 0",
        // Not fully opaque, for Chromium (see BuyCard in ProductBuy.tsx). Safari reads it as plain white.
        background: "rgba(255, 255, 255, 0.9976)",
        overflow: "hidden",
      }}
    >
      {/* The sum, baseline 817, with its mark at (121, 805.5): "400" grey, "320" Bold, the currency Regular. */}
      <div
        data-pw="demo-bag-sum"
        className="absolute flex items-start font-normal whitespace-pre"
        style={{ insetInlineStart: 25, top: textTop(817, 15) - 790, color: C.ink, ...LINE_15 }}
      >
        <span style={{ minWidth: 121 - 25 }}>
          {/* The old price is struck through, in its own grey (only when an offer lowers it). */}
          {sums.was !== null && <s style={{ color: C.grey, textDecorationLine: "line-through" }}>{sums.was}</s>}
          <span className="font-bold">{`${sums.was !== null ? " " : ""}${sums.total}`}</span>
          {` ${sums.currency}`}
        </span>
        <button
          type="button"
          aria-label={t("Price details")}
          aria-expanded={details}
          data-pw="demo-bag-details"
          onClick={() => {
            setToggled(true);
            setDetails((on) => !on);
          }}
          className="shrink-0 cursor-pointer active:opacity-60 [-webkit-tap-highlight-color:transparent]"
          style={{ marginTop: 805.5 - textTop(817, 15) - 6, padding: 6, marginInline: -6 }}
        >
          <XdIcon name="buyPriceHelp" />
        </button>
      </div>
      {/* "All inclusive" takes turns with the six price details, as the store page's labels do. */}
      <FlipTurns
        testId="demo-bag-chips"
        className="absolute"
        style={{ insetInlineStart: 25, top: 829 - 790, width: 234 - 8 - 25, height: 18 }}
        elapsed={elapsed}
        // Each chip in a row of its own: an inline chip would sit on a line of text, 3 px low.
        items={[
          <div key="all" className="flex">
            <SmallChip bg="#F4F4F4" line={C.purple} minW={163} testId="demo-bag-chip">
              {t("All inclusive without additions")}
            </SmallChip>
          </div>,
          ...chips.map((chip) => (
            <div key={chip.kind} className="flex">
              <SmallChip bg={chip.bg} line={C.purple} minW={chip.minW} icon={chip.icon}>
                <DetailWords kind={chip.kind} sums={sums} t={t} />
              </SmallChip>
            </div>
          )),
        ]}
      />
      {chips.map((chip, i) => (
        <motion.div
          key={chip.kind}
          className="absolute flex"
          initial={false}
          animate={{ opacity: details ? 1 : 0 }}
          transition={{ duration: 0.18, delay: details ? 0.04 * i : 0 }}
          style={{ insetInlineStart: 25, top: chip.top, pointerEvents: details ? undefined : "none" }}
          aria-hidden={!details}
        >
          <SmallChip bg={chip.bg} line={C.purple} minW={chip.minW} icon={chip.icon} testId={`demo-bag-detail-${i}`}>
            <DetailWords kind={chip.kind} sums={sums} t={t} />
          </SmallChip>
        </motion.div>
      ))}
      <motion.button
        type="button"
        data-pw={button.testId}
        aria-disabled={button.disabled || undefined}
        onClick={button.disabled ? button.onBlocked : button.onClick}
        className={`absolute flex items-center justify-center font-normal whitespace-nowrap [-webkit-tap-highlight-color:transparent] ${button.disabled ? "cursor-default" : "cursor-pointer active:opacity-80"}`}
        // Coming from the other screen: the old colour turns into this one, and the old words fade out as the new ones fade in.
        initial={{ backgroundColor: from?.button.fill ?? button.fill }}
        animate={{ backgroundColor: button.fill }}
        transition={SCREEN_TRANSITION}
        style={{
          insetInlineEnd: 430 - (234 + 188),
          top: 802 - 790,
          width: 188,
          height: 45,
          borderRadius: "30px 30px 15px 15px",
          color: C.white,
          ...LINE_13,
        }}
      >
        {from && from.button.label !== button.label && (
          <motion.span
            aria-hidden="true"
            className="absolute inset-0 flex items-center justify-center"
            initial={{ opacity: 1 }}
            animate={{ opacity: 0 }}
            transition={WORDS_OUT}
          >
            {from.button.label}
          </motion.span>
        )}
        <motion.span initial={{ opacity: from ? 0 : 1 }} animate={{ opacity: 1 }} transition={WORDS_IN}>
          {button.label}
        </motion.span>
      </motion.button>
    </motion.div>
  );
  return createPortal(
    tabBar ? (
      // An anchor with no width (see EDGE_ANCHOR in demo1Layout.ts). A fixed box as
      // wide as the screen made Safari 26 paint a solid white band under the
      // window's end on the bag; the band covered the tab bar's bottom.
      // The anchor follows the tab bar's top edge on a scroll (barDrop). The
      // move is on the anchor, so it never fights the panel's own `y`.
      <motion.div style={{ position: "fixed", left: "50%", width: 0, height: 0, bottom, zIndex: PANEL_Z, y: barDrop }}>
        {panel}
      </motion.div>
    ) : (
      panel
    ),
    document.body,
  );
}

/** The words of a detail chip. */
function DetailWords({ kind, sums, t }: { kind: DetailKind; sums: BagSums; t: T }) {
  switch (kind) {
    case "count":
      return <Rich text={t("<b>{count}</b> item")} values={{ count: sums.count }} />;
    case "discount":
      return (
        <Rich
          text={t("Discount <m>-{amount}</m> {currency} <m>{percent}%</m>")}
          values={{ amount: sums.discount?.amount ?? "", currency: sums.currency, percent: sums.discount?.percent ?? 0 }}
        />
      );
    case "coupon":
      return <Rich text={t("Coupon <m>-{amount}</m> {currency}")} values={{ amount: sums.coupon ?? "", currency: sums.currency }} />;
    case "shippingCost":
      return <Rich text={t("Shipping <m>{amount}</m> {currency}")} values={{ amount: sums.shipping ?? "", currency: sums.currency }} />;
    case "shipping":
      return <>{t("Free Shipping")}</>;
    case "return":
      return <>{t("Free Return")}</>;
    case "days":
      return <Rich text={t("<m>just {days} days</m> In your hands")} values={{ days: sums.days ?? 0 }} />;
    case "deliveryGuarantee":
      return <>{t("Delivery guarantee")}</>;
    default:
      return <>{t("Return guarantee")}</>;
  }
}

/**
 * A hairline across the page, 12 px in from both edges, drawn as XD draws it:
 * an SVG line 0.5 px wide, centred on its y. (A 0.5 px box lands on whole
 * device pixels and comes out darker than the file's line.) The box is 1 px
 * tall with the line in its middle, so `mt` is the room above the line's
 * centre less 0.5; the block after it starts 0.5 under the centre.
 */
export function Rule({ color, mt = 0 }: { color: string; mt?: number }) {
  return (
    <svg
      aria-hidden="true"
      className="block shrink-0"
      style={{ marginTop: mt - 0.5, marginInline: 12, width: "calc(100% - 24px)", height: 1 }}
    >
      <line x1="0" x2="100%" y1="0.5" y2="0.5" stroke={color} strokeWidth={0.5} />
    </svg>
  );
}
