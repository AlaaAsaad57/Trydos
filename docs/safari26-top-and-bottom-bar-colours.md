# iPhone Safari 26: how we control the top area and the bottom bar

This guide is for a developer who builds the same designs in another app. It
has everything you need: the rules, and full code you can copy. You do not need
access to our repository.

It solves two problems in iPhone Safari 26:

1. **The top area** (the clock and the battery) must show **the page's
   colour**. When a sheet opens, it must get darker together with the sheet's
   backdrop.
2. **The bottom area** (Safari's floating address bar) must stay **blurred
   glass**, with the page showing through it. The page must never stop in a
   solid white or grey band above the bar.

The code is React + TypeScript, with `framer-motion` for the sheet. The ideas
work in any stack. Only the hooks and components are React.

We learned these rules from WebKit's source code and from tests on real
iPhones. Many first tries failed. Section 5 lists them, so you do not repeat
them.

---

## 1. How Safari 26 picks these colours

Safari 26 on the iPhone **does not read `<meta name="theme-color">`**. It looks
at the page itself. (WebKit: `LocalFrameView::fixedContainerEdges` and
`Page::updateFixedContainerEdges`.)

### 1.1 The hit test

1. Safari tests one point in the **middle of the top edge**, 4 px inside the
   window. It does the same at the **middle of the bottom edge**.
2. From the element at that point, it walks up the parents to the first box
   with `position: fixed` or `position: sticky`.
3. It uses that box only if the box is **at least 90 % as wide as the screen**.
   A narrower fixed box is "too small", and Safari walks on.
4. A box that is not `fixed` or `sticky` never counts.

### 1.2 What Safari does with the box

**Top edge:**

- Safari paints the top area in the box's background colour. A background
  with alpha 0.75 or more counts as solid.
- A box **10 px tall or less** gives no colour.
- A box about the size of the screen (90–105 % in both ways), or a "dimming
  layer" (a see-through backdrop with no children), gives no colour of its own.
  Safari keeps the colour it already shows.
- If no box is found, Safari draws the page under its top glass.

**Bottom edge:**

- If Safari finds **any** box there, it covers the room under its floating bar
  with **one solid colour**. This is the box's colour, or the page's background
  colour when the box has a `backdrop-filter`. The page stops above the bar,
  and the bar is no longer glass.
- If **no box** is found, the bar stays glass and the page shows behind it.
  **This is what we want.**

### 1.3 Safari keeps the last box

- When the hit test finds nothing, Safari keeps the **last** box it found, for
  as long as that element is in the DOM with `visibility: visible`.
- `opacity: 0` does **not** hide a box from the hit test. A `transform` that
  moves it away does not either. Only `visibility: hidden`, or removing the
  element, works.
- So one short moment is enough to break the bar: a screen that slides out as
  a fixed layer, or a tab bar that passes the edge.

### 1.4 When Safari looks again

Safari runs the hit test again only when:

- a fixed or sticky layer **repaints** or **moves**,
- a fixed element is **added** or **removed**,
- its own bar changes size.

It does not test the bottom edge while the page bounces past its end, and it
does not test the top edge while the page bounces above 0.

### 1.5 The window ends above the bar

- In a Safari tab, `window.innerHeight`, `100dvh`, and a `fixed; inset: 0` box
  all **end above** the floating bar. On a 440 × 956 pt iPhone the window ends
  at y 857.5, and the bar starts at about y 873: a band of about **15.5 px**.
- `env(safe-area-inset-bottom)` is **0** in a tab. No web API gives that band.
- Under the window's end, Safari draws **only content of the document**. A
  fixed box is cut flat at the window's end.
- With `overflow: hidden` on `<html>`, Safari draws only the page's background
  colour under the bar.

### 1.6 What this means in short

| Area | We want | So we must |
|---|---|---|
| Top | the page's colour | paint `<html>`/`<body>` in the page colour, and control the top with **one strip of our own** |
| Bottom | glass over the page | have **no** fixed/sticky box ≥ 90 % wide at the bottom edge, and keep layers **in the document** |

---

## 2. The code kit

Seven small files. Copy them and change the colours and sizes to your design.

```
safari/
  edges.ts        constants, the iPhone Safari 26 check, anchor styles
  topTint.ts      the top strip (plain DOM, no React)
  hooks.ts        page colour, touch check, window height, scroll lock
  Layer.tsx       a full-screen layer that lives in the document
  Sheet.tsx       a bottom sheet with a backdrop
  ScreenPage.tsx  a page with a sticky white header
  TabBar.tsx      a floating tab bar
```

Section 3 adds one more pattern (a panel that wants white under the bar).

### 2.1 `edges.ts`

```ts
/** The widest the app's column grows. Past it, the column is centred. */
export const PAGE_MAX = 500;

/** The width of the app's column. */
export const COLUMN_W = `min(100vw, ${PAGE_MAX}px)`;

export const SAFE_TOP = "env(safe-area-inset-top, 0px)";
export const SAFE_BOTTOM = "env(safe-area-inset-bottom, 0px)";

/**
 * How far a sheet runs on past the window's end. The window ends ABOVE
 * Safari 26's floating bar, and no API gives that height. 120 px is more than
 * the bar and the home bar take on any iPhone. What is past the screen is not
 * seen, so this costs nothing in other browsers.
 */
export const UNDER_BAR = 120;

/**
 * Where every fixed thing hangs: a fixed point with NO size, in the middle of
 * the window's top edge. (Use `bottom: 0` instead of `top: 0` to hang from
 * the bottom edge.)
 *
 * Safari 26 skips a fixed box that is narrower than 90 % of the screen. So
 * Safari finds no box at the edges, and its bar stays glass. The real box is
 * an `absolute` child of this anchor (see columnBox).
 */
export const EDGE_ANCHOR = {
  position: "fixed",
  top: 0,
  left: "50%",
  width: 0,
  height: 0,
} as const;

/** The box of a layer on an EDGE_ANCHOR: the app's column, `height` tall. */
export const columnBox = (height: number | string | undefined) =>
  ({
    position: "absolute",
    top: 0,
    left: `calc(${COLUMN_W} / -2)`,
    width: COLUMN_W,
    height,
  }) as const;

/**
 * A backdrop that covers the whole window, also beside the column on a wide
 * screen. `absolute`, NOT `fixed`: a fixed backdrop is a box Safari finds at
 * the bottom edge. It runs on under Safari's bar, so the page is dimmed there
 * too.
 */
export const WINDOW_COVER = {
  position: "absolute",
  top: 0,
  bottom: -UNDER_BAR,
  left: "calc(50% - 50vw)",
  width: "100vw",
} as const;

/**
 * True for Safari 26 or newer in an iPhone tab, where the toolbar floats over
 * the page. Chrome, Firefox and Edge on the iPhone do not match: they have
 * their own name between "Version/" and "Mobile/", or no "Version/" at all.
 */
export function isFloatingBarSafari(ua: string) {
  const version = ua.match(/Version\/(\d+)[^ ]* Mobile\/\S+ Safari/);
  return /iPhone|iPod/.test(ua) && !!version && Number(version[1]) >= 26;
}
```

### 2.2 `topTint.ts` — the top strip

This file solves the **top** problem. It puts one strip at the top of the page.
Safari reads the strip's colour, so we decide the colour of the top area.

Rules for the strip:

1. **Create it once and never remove it.** Removing a box does not make Safari
   look again (1.4). Changing the colour of a box that stays is a repaint, and
   Safari sees it.
2. **More than 10 px tall** (1.2). We use 12 px, or the device's top inset in a
   home-screen app.
3. **At rest it is `visibility: hidden`.** Safari then looks through it to the
   page.
4. **Always an opaque colour.** It lies on top of a dark backdrop, so a
   see-through colour would darken that area twice.

The strip works as a stack. Each open layer pushes a colour. The last one is
on top. Closing it shows the one under it again.

```ts
export const TOP_TINT_ID = "top-tint";

/** Where the strip lives, and what it shows while no layer is open. */
export type TintHome = {
  host: () => HTMLElement;
  /** The colour with no layer open, or null to hide the strip. */
  rest: string | null;
};

type Held = {
  color: string | null;
  /** The colour follows a fade run in script: no CSS fade of its own. */
  follow?: boolean;
  /** Drawn with `mix-blend-mode: multiply` (see followTopTint). */
  blend?: boolean;
  /** The colour under it, mixed toward `rgb` by `amount`, as one opaque colour. */
  mix?: { rgb: number[]; amount: number };
};
const held: Held[] = [];

/** A colour as opaque [r, g, b]. A see-through one is read over a white page. */
function overWhite(color: string | null): number[] {
  if (!color) return [255, 255, 255];
  const hex = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(color);
  if (hex) return hex.slice(1).map((h) => parseInt(h, 16));
  const [r, g, b, a = 1] = (color.match(/[\d.]+/g) ?? []).map(Number);
  return [r, g, b].map((v) => 255 + (v - 255) * a);
}

/** The opaque colour for held[at], or for no layer when `at` is -1. */
function shown(at: number, home: TintHome): number[] {
  const entry = held[at];
  if (!entry) return overWhite(home.rest);
  if (!entry.mix) return overWhite(entry.color);
  const { rgb, amount } = entry.mix;
  return shown(at - 1, home).map((v, k) => v + (rgb[k] - v) * amount);
}

/** The same time as the backdrops' fade, so the top fades with the page. */
const FADE = "background-color 0.25s ease, visibility 0.25s";

function paint(home: TintHome) {
  const host = home.host();
  let strip = host.querySelector<HTMLElement>(`:scope > [data-id="${TOP_TINT_ID}"]`);
  if (!strip) {
    strip = document.createElement("div");
    strip.dataset.id = TOP_TINT_ID;
    strip.setAttribute("aria-hidden", "true");
    Object.assign(strip.style, {
      position: "fixed",
      top: "0",
      left: "0",
      width: "100vw",
      height: "max(12px, env(safe-area-inset-top, 0px))",
      pointerEvents: "none",
      // Over everything. One under the highest value, so a thing that must
      // lie over the strip (a cart badge) can.
      zIndex: "2147483646",
      visibility: "hidden",
      backgroundColor: "transparent",
      transition: FADE,
    } satisfies Partial<CSSStyleDeclaration>);
    host.appendChild(strip);
  }
  // A `mix` layer at 0 has not started its fade: the one under it shows.
  let at = held.length - 1;
  while (at >= 0 && held[at].mix?.amount === 0) at--;
  const top = held[at];
  strip.style.transition = top?.follow ? "none" : FADE;
  strip.style.mixBlendMode = top?.blend ? "multiply" : "";
  const color = top?.mix
    ? `rgb(${shown(at, home).map(Math.round).join(", ")})`
    : top
      ? top.color
      : home.rest;
  if (color) {
    strip.style.visibility = "visible";
    strip.style.backgroundColor = color;
  } else {
    strip.style.visibility = "hidden";
    strip.style.backgroundColor = "transparent";
  }
}

/**
 * Shows `color` at the top while a layer is open, with a CSS fade.
 * Returns the function that gives the top back.
 */
export function holdTopTint(color: string, home: TintHome): () => void {
  const entry: Held = { color };
  held.push(entry);
  paint(home);
  return () => {
    const at = held.indexOf(entry);
    if (at !== -1) held.splice(at, 1);
    paint(home);
  };
}

/**
 * The top for a fade that runs in script (framer motion). Call `set(amount)`
 * on every frame (0 to 1), and `release()` when the layer closes.
 *
 * `blend`: for a WHITE strip over a white header. With `multiply`, white over
 * a colour shows that colour, so the strip cannot be seen over the header.
 * Safari still reads white.
 *
 * `mix`: for a sheet's backdrop. The strip shows ONE opaque colour: the colour
 * under it, mixed toward `color` by `amount`. That is what the dimmed page
 * looks like at that moment. At 0 the colour under it shows, so the sheet
 * opens and closes with no jump.
 */
export function followTopTint(
  color: string,
  home: TintHome,
  { blend = false, mix = false } = {},
) {
  const [r, g, b] = overWhite(color);
  const entry: Held = mix
    ? { color: null, follow: true, mix: { rgb: [r, g, b], amount: 0 } }
    : { color: null, follow: true, blend };
  held.push(entry);
  paint(home);
  return {
    set(amount: number) {
      if (entry.mix) {
        entry.mix.amount = Math.min(1, Math.max(0, amount));
        paint(home);
        return;
      }
      entry.color = amount > 0 ? `rgba(${r}, ${g}, ${b}, ${amount})` : null;
      if (held.at(-1) === entry) paint(home);
    },
    release() {
      const at = held.indexOf(entry);
      if (at !== -1) held.splice(at, 1);
      paint(home);
    },
  };
}
```

### 2.3 `hooks.ts`

```ts
"use client";
import { useEffect, useLayoutEffect, useState } from "react";
import type { TintHome } from "./topTint";

/** The top strip lives on <body>, and is hidden while no layer is open. */
export const PAGE_TINT: TintHome = { host: () => document.body, rest: null };

/** True on a phone or a tablet. The top strip is only for these. */
export function useIsTouchDevice() {
  const [touch, setTouch] = useState(false);
  useEffect(() => setTouch(window.matchMedia("(pointer: coarse)").matches), []);
  return touch;
}

/** window.innerHeight, kept up to date. */
export function useWindowHeight() {
  const [height, setHeight] = useState<number>();
  useEffect(() => {
    const read = () => setHeight(window.innerHeight);
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);
  return height;
}

/**
 * Paints the document in the page's colour while this screen is on show.
 * Safari uses this colour wherever no box gives one: under the top glass,
 * under the bottom glass, and in the bounce at both ends.
 * Set it on BOTH <html> and <body> ("important" on <body> wins over a CSS
 * rule that makes <body> transparent).
 */
export function usePageColor(color: string) {
  useLayoutEffect(() => {
    document.documentElement.style.setProperty("background-color", color);
    document.body.style.setProperty("background-color", color, "important");
  }, [color]);
}

// ---- Scroll lock -----------------------------------------------------------
// NOT with `overflow: hidden` on <html>: while the document cannot scroll,
// Safari 26 draws only the page's background colour under its bar. We stop
// the touch and the wheel instead, and the document stays one that scrolls.

let locks = 0;
let finger: { x: number; y: number } | null = null;

const startTouch = (e: TouchEvent) => {
  const t = e.touches[0];
  finger = t ? { x: t.clientX, y: t.clientY } : null;
};

/** True for a box that scrolls on its own and can still move that way. */
const takesScroll = (el: Element, dx: number, dy: number) => {
  const style = getComputedStyle(el);
  const scrolls = (o: string) => /auto|scroll/.test(o);
  const down = Math.abs(dy) >= Math.abs(dx);
  if (down && scrolls(style.overflowY) && el.scrollHeight > el.clientHeight) {
    if (dy > 0) return el.scrollTop + el.clientHeight < el.scrollHeight - 1;
    if (dy < 0) return el.scrollTop > 0;
    return true;
  }
  return (!down || dy === 0) && scrolls(style.overflowX) && el.scrollWidth > el.clientWidth;
};

/** Stops a touch or a wheel from scrolling the page, but not a sheet's own list. */
const holdPage = (e: Event) => {
  let dx = 0;
  let dy = 0;
  if (e instanceof WheelEvent) {
    dx = e.deltaX;
    dy = e.deltaY;
  } else if (typeof TouchEvent !== "undefined" && e instanceof TouchEvent) {
    const t = e.touches[0];
    if (t && finger) {
      dx = finger.x - t.clientX;
      dy = finger.y - t.clientY;
    }
  }
  for (let el = e.target instanceof Element ? e.target : null; el && el !== document.body; el = el.parentElement)
    if (takesScroll(el, dx, dy)) return;
  if (e.cancelable) e.preventDefault();
};

/** Holds the page still while a layer is open. Layers can lie on layers. */
export function useScrollLock(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const html = document.documentElement;
    if (locks === 0) {
      html.style.setProperty("overscroll-behavior", "none");
      document.addEventListener("touchstart", startTouch, { passive: true });
      // passive: false — a passive listener cannot stop the scroll.
      document.addEventListener("touchmove", holdPage, { passive: false });
      document.addEventListener("wheel", holdPage, { passive: false });
    }
    locks += 1;
    return () => {
      locks -= 1;
      if (locks === 0) {
        html.style.removeProperty("overscroll-behavior");
        document.removeEventListener("touchstart", startTouch);
        document.removeEventListener("touchmove", holdPage);
        document.removeEventListener("wheel", holdPage);
      }
    };
  }, [on]);
}
```

### 2.4 `Layer.tsx` — a layer that lives in the document

This solves the **bottom** problem for sheets and full-screen layers.

A `fixed` sheet is cut flat at the window's end, and Safari shows a plain
block under its bar (1.5). So the layer is **in the document**:

- It is an `absolute` point with no size on `<body>`, at `top: scrollY`. The
  layer's box hangs on it. The page is held still, so the layer stays on the
  screen. A scroll listener keeps it in step if the page moves all the same.
- On touch devices, a block with no width, in the normal flow of `<body>`,
  makes the document as tall as the layer's tail. Safari then draws that tail
  under its glass.

```tsx
"use client";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useIsPresent, type MotionValue } from "framer-motion";
import { UNDER_BAR, columnBox } from "./edges";
import { followTopTint, holdTopTint } from "./topTint";
import { PAGE_TINT, useIsTouchDevice, useScrollLock, useWindowHeight } from "./hooks";

/** Safari shows the strip's colour one frame late, so we set it one frame early. */
const TOP_LEAD = 1 / 60;

export function Layer({
  children,
  z = 30,
  tint,
  tintAmount,
}: {
  children: React.ReactNode;
  z?: number;
  /** The colour the top area shows while the layer is open (the dimmed page). */
  tint?: string;
  /** The backdrop's opacity, on every frame. With it, the top fades with the backdrop. */
  tintAmount?: MotionValue<number>;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useScrollLock(true);
  const present = useIsPresent();
  const touch = useIsTouchDevice();
  const height = useWindowHeight();

  // Top area, with no frame-by-frame fade: a CSS fade of the strip.
  useEffect(() => {
    if (!tint || !present || tintAmount) return;
    return holdTopTint(tint, PAGE_TINT);
  }, [tint, present, tintAmount]);

  // Top area, frame by frame with the backdrop, one frame early.
  useEffect(() => {
    if (!tint || !tintAmount) return;
    const top = followTopTint(tint, PAGE_TINT, { mix: true });
    const lead = () => top.set(tintAmount.get() + tintAmount.getVelocity() * TOP_LEAD);
    lead();
    const stop = tintAmount.on("change", lead);
    return () => {
      stop();
      top.release();
    };
  }, [tint, tintAmount]);

  const anchor = useRef<HTMLDivElement>(null);
  const room = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!mounted) return;
    const place = () => {
      const at = window.scrollY;
      if (anchor.current) anchor.current.style.top = `${at}px`;
      if (room.current)
        room.current.style.height = `${at + (height ?? window.innerHeight) + UNDER_BAR}px`;
    };
    place();
    window.addEventListener("scroll", place, { passive: true });
    return () => window.removeEventListener("scroll", place);
  }, [mounted, height]);

  if (!mounted) return null;
  return createPortal(
    <>
      {/* The document must reach under Safari's bar: Safari draws there only
          what the document holds. Touch only: with a mouse this block would
          make a short page scroll. */}
      {touch && (
        <div
          ref={room}
          aria-hidden="true"
          style={{ flex: "0 0 0px", width: 0, pointerEvents: "none" }}
        />
      )}
      <div
        ref={anchor}
        style={{ position: "absolute", left: "50%", width: 0, height: 0, zIndex: 2147483000 + z }}
      >
        {/* As tall as innerHeight, NOT `inset: 0`: on iOS 26 that box ends
            above Safari's bar. */}
        <div style={columnBox(height ?? "100vh")}>{children}</div>
      </div>
    </>,
    document.body,
  );
}
```

Note: `<body>` must stay a normal block (`position: static`, no `transform`),
so `top: scrollY` is measured from the top of the document.

### 2.5 `Sheet.tsx` — a bottom sheet

Both problems meet here:

- **Bottom:** the backdrop is `absolute` (`WINDOW_COVER`), the white panel runs
  120 px past the window's end, and its list keeps 120 px of room at the end.
  So the sheet shows under Safari's glass, and the last row can scroll above
  the bar.
- **Top:** the backdrop's opacity goes to the layer on every frame, and the top
  area darkens with it.

```tsx
"use client";
import React from "react";
import { AnimatePresence, motion, useMotionValue, type Transition } from "framer-motion";
import { Layer } from "./Layer";
import { SAFE_TOP, UNDER_BAR, WINDOW_COVER } from "./edges";

/** The backdrop: #1D1D1D at 90 %. */
const BACKDROP = "rgba(29, 29, 29, 0.9)";
/** The same backdrop as one opaque colour over a white page: what the top area shows. */
const DIMMED = "rgb(52, 52, 52)";

const MOVE: Transition = { duration: 0.5, ease: [0.32, 0.72, 0, 1] };

export function Sheet({
  open,
  onClose,
  topGap = 100,
  children,
}: {
  open: boolean;
  onClose: () => void;
  /** px from the top of the window to the sheet's top. */
  topGap?: number;
  children: React.ReactNode;
}) {
  /** The backdrop's opacity, frame by frame, for the top area. */
  const dim = useMotionValue(0);
  return (
    <AnimatePresence>
      {open && (
        <Layer key="sheet" tint={DIMMED} tintAmount={dim}>
          <motion.div
            style={{ ...WINDOW_COVER, background: BACKDROP }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={MOVE}
            onUpdate={(latest) => dim.set(Number(latest.opacity))}
            onClick={onClose}
          />
          <motion.div
            style={{
              position: "absolute",
              left: 0,
              width: "100%",
              top: `calc(${topGap}px + ${SAFE_TOP})`,
              // Runs on under Safari's bar: the window ends above it.
              bottom: -UNDER_BAR,
              background: "#fff",
              borderRadius: "30px 30px 0 0",
              overflow: "hidden",
            }}
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={MOVE}
          >
            <div
              style={{
                height: "100%",
                overflowY: "auto",
                overscrollBehavior: "contain",
                // So the last row can scroll up above Safari's bar.
                paddingBottom: UNDER_BAR,
              }}
            >
              {children}
            </div>
          </motion.div>
        </Layer>
      )}
    </AnimatePresence>
  );
}
```

If your page is not white under the sheet, compute `DIMMED` as the backdrop
over that colour: `page + (29 − page) × 0.9` for each of r, g, b.

### 2.6 `ScreenPage.tsx` — a page with a sticky white header

This solves the **top** problem for normal pages.

- With **no header**, the strip stays hidden. Safari draws the page under its
  top glass, and `usePageColor` makes the rest match the page. So the top area
  follows the page's colour.
- A **sticky header as wide as the screen** is a box Safari finds (1.1). Safari
  then paints the top plain white, and keeps it white even after the header
  slides away (1.3). So the sticky box is **0 px wide**, and the white header
  inside it overflows to the column's width. Safari finds nothing. While the
  header is shown, the strip gives the top area the header's white.

```tsx
"use client";
import React, { useEffect } from "react";
import { COLUMN_W, SAFE_TOP } from "./edges";
import { followTopTint } from "./topTint";
import { PAGE_TINT, useIsTouchDevice, usePageColor } from "./hooks";

const WHITE = "rgb(255, 255, 255)";

export function ScreenPage({
  bg,
  header,
  children,
}: {
  /** The page's colour: Safari's top area and the bounce areas take it. */
  bg: string;
  header?: React.ReactNode;
  children: React.ReactNode;
}) {
  usePageColor(bg);
  const touch = useIsTouchDevice();

  // While the white header is shown: a white strip at the top. `blend`, so the
  // strip does not hide what the header draws in its top 12 px.
  useEffect(() => {
    if (!header || !touch) return;
    const top = followTopTint(WHITE, PAGE_TINT, { blend: true });
    top.set(1);
    return () => top.release();
  }, [header, touch]);

  return (
    <div style={{ width: COLUMN_W, margin: "0 auto", minHeight: "100dvh", background: bg }}>
      {header && (
        // 0 px wide: too small for Safari's hit test.
        <div style={{ position: "sticky", top: 0, width: 0, zIndex: 10 }}>
          <div style={{ width: COLUMN_W, paddingTop: SAFE_TOP, background: "#fff" }}>
            {header}
          </div>
        </div>
      )}
      {children}
    </div>
  );
}
```

If the header hides on scroll down, call `top.set(0)` when it is less than
half shown, and `top.set(1)` when it comes back. Keep the strip object alive;
do not release and create it again on each scroll.

### 2.7 `TabBar.tsx` — a floating tab bar

This keeps the **bottom** glass with a fixed tab bar on screen.

- The bar is `fixed`, but **0 px wide**. The visible bar is an `absolute` child
  centred on it. Safari skips it (1.1).
- No visible pixel of a fixed box may lie **below the window's end** in
  Safari 26: it is cut flat (1.5). At the end of every scroll the document stops
  exactly at the window's end, so a taller page does not help.
- In other browsers the bar's bottom edge is 6 px above the window's end. In
  iPhone Safari 26 it goes down by 5 px, to 1 px above the window's end (the
  window ends on a half pixel). The gap to Safari's bar is then about 16.5 px.
- When the bar hides, it ends with `visibility: hidden`, not only `opacity: 0`
  (1.3).

```tsx
"use client";
import React, { useEffect } from "react";
import { motion } from "framer-motion";
import { SAFE_BOTTOM, isFloatingBarSafari } from "./edges";

export const TAB_BAR_H = 58;
/** The bar's bottom edge above the window's end, in most browsers. */
export const TAB_BAR_BOTTOM = 6;
/** How far down it goes in iPhone Safari 26: to 1 px above the window's end. */
const SAFARI_SHIFT = TAB_BAR_BOTTOM - 1;
/** The shift for CSS: set on <html> in iPhone Safari 26, else 0. */
export const BAND = "var(--safari-band, 0px)";

/** Room for the bar under a tab page's last row. Use it as the page's padding-bottom. */
export const TAB_ROOM = `calc(${TAB_BAR_BOTTOM + TAB_BAR_H}px - ${BAND} + ${SAFE_BOTTOM})`;

export function TabBar({ visible, children }: { visible: boolean; children: React.ReactNode }) {
  useEffect(() => {
    if (!isFloatingBarSafari(navigator.userAgent)) return;
    const root = document.documentElement;
    root.style.setProperty("--safari-band", `${SAFARI_SHIFT}px`);
    return () => root.style.removeProperty("--safari-band");
  }, []);

  return (
    <motion.nav
      animate={
        visible
          ? { y: 0, opacity: 1, visibility: "visible" }
          : { y: TAB_BAR_H + 40, opacity: 0, transitionEnd: { visibility: "hidden" } }
      }
      style={{
        position: "fixed",
        left: "50%",
        width: 0, // too small for Safari's hit test
        height: TAB_BAR_H,
        bottom: `calc(${TAB_BAR_BOTTOM}px - ${BAND} + ${SAFE_BOTTOM})`,
        zIndex: 50,
        pointerEvents: visible ? "auto" : "none",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          height: "100%",
          width: "min(386px, calc(100vw - 44px))",
          transform: "translateX(-50%)",
          borderRadius: TAB_BAR_H / 2,
          background: "rgba(255, 255, 255, 0.6)",
          backdropFilter: "blur(20px)",
          WebkitBackdropFilter: "blur(20px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-around",
        }}
      >
        {children}
      </div>
    </motion.nav>
  );
}
```

### 2.8 Two more things on the root

1. **No `overflow` on `<html>` or `<body>` on touch devices.** Not `hidden`
   (1.5), and not `clip` either. Our site had `overflow-x: clip` on `<html>`, and
   the new screens turn it off on touch devices:

   ```ts
   useEffect(() => {
     if (!window.matchMedia("(pointer: coarse)").matches) return;
     const html = document.documentElement;
     // Inline !important: the only thing that wins over an !important class.
     html.style.setProperty("overflow-x", "visible", "important");
     return () => html.style.removeProperty("overflow-x");
   }, []);
   ```

   With a mouse, keep a clip on the root. A sheet's `100vw` backdrop counts the
   scrollbar, and without a clip each sheet shows a sideways scrollbar. Clip
   your app's column itself (`overflow-x: clip` on the column) so nothing runs
   off the side.

2. **No other full-width fixed or sticky box**, anywhere. Toasts, banners, a
   screen that slides out, a loading cover: hang all of them on an
   `EDGE_ANCHOR`, or make them `absolute` in the document like `Layer`.

---

## 3. The one exception: white under the bar on purpose

Some designs **want** a solid colour under Safari's bar. For example, a white
"buy" panel at the bottom of the product page. Then let Safari paint it:

- The panel is a **real** fixed box, as wide as the column. It is the one box
  Safari should find at the bottom edge, so Safari paints white under its bar
  by itself.
- The panel moves with **its own `transform`**. A change of place on a fixed
  layer makes Safari look again on every frame of a slide (1.4).
- When the panel is away, it must be **`visibility: hidden`**, not only moved
  away or faded (1.3). Set `visibility` with a delay equal to the move's length.
- Keep the panel's **content** above the window's end. Only its white runs on
  below it.
- Nothing that fades out may sit on Safari's test point (bottom middle, 4 px
  up). A faded element still catches the hit test. Move it away from that point
  as it fades.
- Do **not** draw a white "tail" under the panel with script. A box that script
  moves is always some frames late on iOS during a scroll.

```tsx
"use client";
import React from "react";
import { motion } from "framer-motion";
import { COLUMN_W, SAFE_BOTTOM, UNDER_BAR } from "./edges";

const PANEL_H = 110;
const SLIDE = { duration: 0.3, ease: [0.2, 0, 0, 1] as const };

function BuyPanel({ shown, children }: { shown: boolean; children: React.ReactNode }) {
  const away = PANEL_H + 30;
  return (
    <motion.div
      initial={{ y: away }}
      animate={{ y: shown ? 0 : away, visibility: shown ? "visible" : "hidden" }}
      transition={{
        ...SLIDE,
        // Hidden only after the slide down has ended; visible at once on the way up.
        visibility: { duration: 0, delay: shown ? 0 : SLIDE.duration },
      }}
      style={{
        position: "fixed",
        left: `calc(50% - ${COLUMN_W} / 2)`,
        width: COLUMN_W,
        // The white runs on under the window's end; the content stays above it.
        bottom: `calc(${SAFE_BOTTOM} - ${UNDER_BAR}px)`,
        height: PANEL_H + UNDER_BAR,
        background: "#fff",
        borderRadius: "30px 30px 0 0",
        zIndex: 40,
      }}
    >
      <div style={{ height: PANEL_H }}>{children}</div>
    </motion.div>
  );
}
```

---

## 4. Checklist for every new screen or layer

- [ ] The screen sets its page colour on `<html>` and `<body>` (`usePageColor`).
- [ ] No `fixed` or `sticky` box is 90 % of the screen wide or more. Use a
      0-wide anchor with an `absolute` child.
- [ ] Backdrops are `absolute` (`WINDOW_COVER`), not `fixed`.
- [ ] Sheets and full-screen layers are in the document (`Layer`), and run
      120 px past the window's end.
- [ ] No `overflow: hidden` on `<html>` or `<body>` to lock the scroll.
- [ ] No visible fixed pixels below the window's end.
- [ ] A layer that dims the page sets the top strip's colour on every frame, and
      gives it back when it closes.
- [ ] A box that must leave Safari's eye ends with `visibility: hidden`, not
      only `opacity: 0`.
- [ ] The top strip and the header's white are added on touch devices only.
- [ ] Checked on a **real iPhone** in a Safari tab. Chrome DevTools, Playwright
      WebKit and the iOS simulator do not show the floating bar's behaviour.

---

## 5. What did not work

| Try | Why it failed |
|---|---|
| `<meta name="theme-color">` | Safari 26 does not read it. |
| A 6 px top strip | Safari reads no colour from a box of 10 px or less. |
| Removing the top strip when a sheet closes | Removing a box does not make Safari look again. The old colour stayed. |
| Painting a screen-sized `main` white when a sheet closes | Safari keeps its old colour for a screen-sized box. |
| A full-width sticky header | Safari made the top plain white, also after the header slid away. |
| A fixed sheet, or a fixed keyboard | Cut flat at the window's end; a plain block under the bar. |
| `overflow: hidden` on `<html>` to lock the scroll | Safari drew only the page's background colour under the bar. |
| A see-through (rgba) top strip over a backdrop | The area got dark twice. Use one opaque, mixed colour. |
| A CSS fade on the strip while a script fade runs | The top came in late, as a separate piece. Set it on every frame. |
| The tab bar 13 px down into Safari's band | Cut flat at the end of every scroll. |
| A script-moved white "tail" under the buy panel | Some frames late during a scroll; the page showed through. |
| Hiding a box with `opacity: 0` or a `transform` | The hit test still finds it. Use `visibility: hidden`. |
