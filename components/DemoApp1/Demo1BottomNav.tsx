"use client";

import DeliveryDot from "./DeliveryDot";
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion, useTransform, type MotionValue } from "framer-motion";
import {
  BAR_SCROLL,
  PRESS,
  TRAVEL,
  useBarPulse,
  useScrollScale,
} from "./barMotion";
import XdIcon from "../DemoApp/XdIcon";
import {
  GrowBox,
  PROFILE,
  ProfileTab,
  SLOTS,
  SLOT_W,
  SWAP,
  TabCount,
} from "../DemoApp/DemoBottomNav";
import type { DemoTab } from "../DemoApp/demoRoutes";
import type { DemoKey } from "../DemoApp/demoKeys";
import {
  BAND,
  COLUMN_W,
  SAFE_BOTTOM,
  SCREEN_TRANSITION,
  TAB_BAR,
  TAB_BAR_BOTTOM,
  TAB_BAR_DROP,
  TAB_BAR_MIN,
  TAB_BAR_MIN_SCALE,
  safariBand,
} from "./demo1Layout";
import { usePageDir } from "./rtl";

/**
 * The tab bar of the fluid demo: the old scaled demo bar (DemoBottomNav) — the same
 * icons, the same grow, press and scroll motion — in a fluid frame.
 *
 *  - It is fixed to the bottom of the window, on <body>: the document
 *    scrolls under it. It reads the document's scroll for its shrink and drop.
 *    The fixed box is an anchor with no width in the middle of the window,
 *    and the bar's own box hangs on it.
 *  - It keeps the file's 22 px to both edges of the screen (386 wide on a 430
 *    phone). Its bottom edge is 6 px above the browser's toolbar
 *    (TAB_BAR_BOTTOM, less Safari's band: BAND), at full size and shrunk.
 *  - Its five slots share the bar's width, 3 px in from each end, as the
 *    file's 76 px slots do on the 386 px bar. Each icon keeps the file's
 *    distance from its slot's centre.
 *
 * Why the anchor. Safari 26 paints the room under its own bar in one solid
 * colour when it finds a fixed box as wide as the screen at the bottom edge,
 * a glass one too (see EDGE_ANCHOR in demo1Layout.ts). The bar passes that
 * edge when it drops on a scroll and when it slides in and out, and Safari
 * then kept it for as long as the tab screen was open. An anchor with no
 * width is too small for Safari to count, so its own bar stays glass.
 */

/** The file's centre of slot `index`, on the 430 artboard. */
const fileCentre = (index: number) => 63 + index * SLOT_W;

/** The gap between the bar's ends and its first and last slot (41 - 38). */
const SLOT_INSET = fileCentre(0) - TAB_BAR.x - SLOT_W / 2;

/** The bar keeps 22 px to both edges of the page column. */
const BAR_W = `calc(${COLUMN_W} - ${2 * TAB_BAR.x}px)`;

/** A count as the tab shows it: 100 or more is 99+. A tab with 0 shows no number. */
const countText = (n: number) => (n > 99 ? "99+" : String(n));

/**
 * The tab bar's scroll scale: 1 at full size, TAB_BAR_MIN_SCALE when the page
 * has scrolled down (the spring of the old scaled demo, useScrollScale).
 * `resetKey` is the screen on show: a new screen starts at its top, so the
 * bar goes back to full size.
 *
 * The shell makes ONE of these and gives it to the bar and to the screens
 * (useDemoNav().barShrink). A box that rests on the bar (the bag's price
 * panel) then moves in the same frame as the bar, never a frame after it.
 */
export function useTabBarShrink(resetKey: string) {
  return useScrollScale(
    TAB_BAR_MIN_SCALE,
    BAR_SCROLL.distance,
    BAR_SCROLL.speedEffect,
    { scope: "window", resetKey },
  );
}

export default function Demo1BottomNav({
  active,
  visible,
  photo,
  verified,
  shrink: scrollScale,
  counts,
  onSelect,
  t,
}: {
  active: DemoTab | null;
  visible: boolean;
  photo: string | null;
  verified: boolean;
  /** The bar's scroll scale, from useTabBarShrink. */
  shrink: MotionValue<number>;
  /** The numbers on the cart and chat tabs. */
  counts: { cart: number; chat: number };
  onSelect: (tab: DemoTab) => void;
  t: (key: DemoKey) => string;
}) {
  const drop = useTransform(
    scrollScale,
    (s) => ((1 - s) / (1 - TAB_BAR_MIN_SCALE)) * TAB_BAR_DROP,
  );
  const { scale, firePulse } = useBarPulse(scrollScale);
  // The box's width before the scale. On screen (after the scale) the bar
  // goes from its full width to TAB_BAR_MIN.width as it shrinks, so at the
  // floor it is Safari's pill both ways (see TAB_BAR_MIN).
  const boxWidth = useTransform(scrollScale, (s) => {
    const done = (1 - s) / (1 - TAB_BAR_MIN_SCALE);
    return `calc(${BAR_W} * ${(1 - done) / s} + ${(TAB_BAR_MIN.width * done) / s}px)`;
  });
  const pageDir = usePageDir();

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    // iPhone Safari 26 ends the window above its toolbar: the bar and all that
    // sits on it go down by that band (see BAND in demo1Layout.ts).
    const band = safariBand();
    if (!band) return;
    const root = document.documentElement;
    root.style.setProperty("--demo-safari-band", `${band}px`);
    return () => {
      root.style.removeProperty("--demo-safari-band");
    };
  }, []);

  const [pressed, setPressed] = useState<DemoTab | null>(null);
  const [dragging, setDragging] = useState(false);
  const pressedRef = useRef<DemoTab | null>(null);
  const slots = useRef<Partial<Record<DemoTab, HTMLButtonElement | null>>>({});
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const all: DemoTab[] = ["home", "search", "cart", "chat", "settings"];

  /** Which tab is under this x on screen. */
  const nearest = (clientX: number): DemoTab => {
    let best: DemoTab = active ?? "home";
    let bestDistance = Infinity;
    for (const id of all) {
      const el = slots.current[id];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const d = Math.abs(clientX - (r.left + r.width / 2));
      if (d < bestDistance) {
        bestDistance = d;
        best = id;
      }
    }
    return best;
  };

  // Press and slide: the press follows the finger, and lifting picks.
  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: PointerEvent) => {
      const next = nearest(e.clientX);
      if (next !== pressedRef.current) {
        pressedRef.current = next;
        setPressed(next);
      }
    };
    const onUp = () => {
      if (pressedRef.current) onSelectRef.current(pressedRef.current);
      pressedRef.current = null;
      setPressed(null);
      setDragging(false);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [dragging]);

  /** An icon's place in its slot: the file's distance from the slot's centre. */
  const iconAt = (
    x: number,
    y: number,
    index: number,
  ): React.CSSProperties => ({
    position: "absolute",
    left: `calc(50% + ${x - fileCentre(index)}px)`,
    top: y - TAB_BAR.y,
  });

  const bar = (
    <motion.nav
      aria-label={t("Main")}
      data-pw="demo-tab-bar"
      // On <body>, outside the shell's root, so it sets its own direction.
      dir={pageDir}
      className="fixed z-[2147482000]"
      initial={false}
      animate={
        visible
          ? { y: 0, opacity: 1, visibility: "visible" }
          : {
              y: TAB_BAR.height + 40,
              opacity: 0,
              transitionEnd: { visibility: "hidden" },
            }
      }
      transition={SCREEN_TRANSITION}
      style={{
        // An anchor with no width: see the note at the top of this file.
        left: "50%",
        width: 0,
        bottom: `calc(${TAB_BAR_BOTTOM}px - ${BAND} + ${SAFE_BOTTOM})`,
        height: TAB_BAR.height,
        pointerEvents: visible ? "auto" : "none",
      }}
    >
      <motion.div
        data-pw="demo-tab-box"
        className="page-slide-bar absolute top-0 h-full"
        style={{
          left: 0,
          width: boxWidth,
          x: "-50%",
          transformOrigin: "center center",
          y: drop,
          scale,
          touchAction: "none",
        }}
        onPointerDown={(e) => {
          firePulse();
          const id = nearest(e.clientX);
          pressedRef.current = id;
          setPressed(id);
          setDragging(true);
        }}
      >
        {/* The glass has no transform of its own (Safari clips a backdrop
            filter wrongly then): the box above it scales. */}
        <div
          data-pw="demo-tab-glass"
          className="absolute inset-0"
          style={{
            borderRadius: TAB_BAR.radius,
            backgroundColor: "transparent",
            backdropFilter: TAB_BAR.glass,
            WebkitBackdropFilter: TAB_BAR.glass,
          }}
        >
          {all.map((id, index) => {
            const on = id === active;
            const slot = SLOTS[index];
            const label: DemoKey = slot ? slot.label : "Profile";
            const count = slot?.count ? counts[id as "cart" | "chat"] : 0;
            return (
              <button
                key={id}
                ref={(el) => {
                  slots.current[id] = el;
                }}
                type="button"
                aria-label={t(label)}
                aria-current={on ? "page" : undefined}
                data-pw={`demo-tab-${id}`}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    firePulse();
                    onSelect(id);
                  }
                }}
                className="absolute top-0 h-full cursor-pointer"
                style={{
                  // From the bar's start: on a right-to-left page Home is on
                  // the right and the tabs run to the left. The icon keeps its
                  // own drawing in its slot (decided in Stage 1, D-3).
                  insetInlineStart: `calc(${SLOT_INSET}px + (100% - ${2 * SLOT_INSET}px) * ${index / all.length})`,
                  width: `calc((100% - ${2 * SLOT_INSET}px) / ${all.length})`,
                }}
              >
                <motion.span
                  className="absolute inset-0 block"
                  animate={{ scale: pressed === id ? 0.88 : 1 }}
                  transition={pressed === id ? PRESS : TRAVEL}
                >
                  {slot ? (
                    <GrowBox
                      tab={id}
                      on={on}
                      idle={slot.idle}
                      active={slot.active}
                      at={iconAt(slot.active.x, slot.active.y, index)}
                    >
                      <XdIcon
                        name={count === 0 ? (slot.emptyIcon ?? slot.icon) : slot.icon}
                        size={slot.active.size}
                        style={{
                          position: "absolute",
                          left: 0,
                          top: 0,
                          opacity: on ? 0 : 1,
                          transition: SWAP,
                        }}
                      />
                      <XdIcon
                        name={slot.activeIcon}
                        size={slot.active.size}
                        style={{
                          position: "absolute",
                          left: 0,
                          top: 0,
                          opacity: on ? 1 : 0,
                          transition: SWAP,
                        }}
                      />
                      {slot.count && count > 0 && (
                        <TabCount
                          tab={id}
                          on={on}
                          count={slot.count}
                          text={countText(count)}
                          size={slot.active.size}
                        />
                      )}
                    </GrowBox>
                  ) : (
                    <GrowBox
                      tab={id}
                      on={on}
                      idle={PROFILE.idle}
                      active={PROFILE.active}
                      at={iconAt(PROFILE.active.x, PROFILE.active.y, index)}
                    >
                      <ProfileTab on={on} photo={photo} verified={verified} />
                      <DeliveryDot style={{ top: -2, insetInlineEnd: -2 }} />
                    </GrowBox>
                  )}
                </motion.span>
              </button>
            );
          })}
        </div>
      </motion.div>
    </motion.nav>
  );

  return mounted ? createPortal(bar, document.body) : null;
}
