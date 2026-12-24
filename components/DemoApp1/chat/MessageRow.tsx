"use client";

import {
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useTransform,
} from "framer-motion";
import React, { useEffect, useLayoutEffect, useRef } from "react";
import XdIcon from "../../DemoApp/XdIcon";
import { CHAT } from "./chatTheme";
import type { Side } from "./chatModel";
import { C } from "../demo1Layout";
import { EDGE } from "./MessageMenu";
import { useHorizontalSwipe } from "./useHorizontalSwipe";
import { usePageDir } from "../rtl";

/** How far the message must be pulled to the right, in px, to answer it. */
export const REPLY_PULL = 56;

/** How far the message must be pulled the other way, in px, to show its times ("Message info"). */
export const INFO_PULL = 56;

/** How long a finger must rest on a message, in ms, to open its menu. */
export const HOLD_MS = 360;

/** How long the light on a message reached from its quote lasts, in s. */
export const FLASH_S = 1.6;

/**
 * How much a held message grows: up to HELD_SCALE, and never more than
 * HELD_GROW px taller in all. It grows from its middle, so half of that goes
 * into the 12 px gap to the bar and half into the gap to the menu. A plain
 * scale took 3.5% of the height from each gap: a tall photo touched both.
 */
const HELD_SCALE = 1.07;
const HELD_GROW = 6;

/**
 * One message's row, with the two gestures WhatsApp gives a message on the
 * iPhone:
 *
 *  - **Swipe to reply.** The row follows a finger pulled to the right, with
 *    resistance, and a round reply mark comes out from behind the message
 *    and grows with the pull. Past REPLY_PULL it fills purple (and the phone
 *    ticks, where it can); letting go there answers the message. The row
 *    springs back either way. An up-down finger scrolls the chat as before.
 *  - **Swipe the other way for the times.** A message I sent (`onInfo`)
 *    also follows a finger pulled to the left. A round mark with the read
 *    ticks comes out from behind its other side; past INFO_PULL it fills
 *    purple, and letting go there opens "Message info" (item 5.12, the old
 *    chat's hover dates). WhatsApp opens a sent message's info the same way.
 *    A mouse drags the message the same two ways.
 *  - **Hold to open the menu.** A finger that rests HOLD_MS without moving
 *    lifts the message and opens its menu (`menu`, drawn under the row).
 *
 * `gap` is the room above the row; `lifted` keeps the row above the blur
 * while its menu is open or fading; `fresh` pops a message that was just
 * sent or received out of its own side. `shift` moves the row up (or down)
 * while its menu is open, so the message and the menu are both on the
 * screen: WhatsApp moves the held message rather than scrolling the chat.
 * `layoutKey` is what the row's place depends on (the chat's messages):
 * framer measures every row again only when it changes, not on each render
 * (a menu opening re-renders every row). `flash` lights the row up across the chat's width and fades it,
 * as WhatsApp marks the message a tapped quote jumps to; each new number
 * runs the light again, 0 runs none.
 */
export default function MessageRow({
  id,
  side,
  gap,
  lifted = false,
  held = false,
  fresh = false,
  wide = false,
  shift = 0,
  layoutKey,
  faded = false,
  marked = false,
  flash = 0,
  canReply = true,
  onReply,
  onInfo,
  onHold,
  menu,
  children,
}: {
  id: string;
  side: Side;
  gap: number;
  lifted?: boolean;
  /** Its menu is open (not fading): the message grows a little, as WhatsApp's does. */
  held?: boolean;
  fresh?: boolean;
  /** The message takes the whole width (a voice message draws its own rows). */
  wide?: boolean;
  /** How far the row is moved, in px, while its menu is open. */
  shift?: number;
  /** Framer measures the row's place again only when this changes (see above). */
  layoutKey?: unknown;
  /** A search is on and this message is not a match: the row goes pale. */
  faded?: boolean;
  /** The search's current match: a blue bar on the row's edge, as the list marks its open row. */
  marked?: boolean;
  /** A new number lights the row up and fades it (a tapped quote jumped here); 0 for none. */
  flash?: number;
  canReply?: boolean;
  onReply?: () => void;
  /** Opens the message's times. Set only on a message that has them (one I sent, in the real chat). */
  onInfo?: () => void;
  onHold?: () => void;
  menu?: React.ReactNode;
  children: React.ReactNode;
}) {
  const inn = side === "in";
  const x = useMotionValue(0);
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const ticked = useRef(false);

  // The light a tapped quote sends here. Run from here, not as the span's
  // mount animation: the conversation's list is an AnimatePresence with
  // `initial={false}`, and framer hands that to every motion box mounted
  // under it later, so a mount animation would start at its last keyframe.
  const light = useMotionValue(0);
  useEffect(() => {
    if (!flash) return;
    const run = animate(light, [0, 0.16, 0.16, 0], {
      duration: FLASH_S,
      times: [0, 0.1, 0.55, 1],
      ease: "easeOut",
    });
    return () => run.stop();
  }, [flash]);

  // The held message grows (see HELD_SCALE). Its height is read here, when
  // the hold starts, not in render: a tall message grows by less.
  const bubble = useRef<HTMLDivElement>(null);
  const grow = useMotionValue(1);
  useLayoutEffect(() => {
    const h = bubble.current?.offsetHeight ?? 0;
    const to = held && h > 0 ? Math.min(HELD_SCALE, 1 + HELD_GROW / h) : 1;
    if (grow.get() === to) return;
    const run = animate(
      grow,
      to,
      held
        ? { duration: 0.21, ease: [0.16, 1, 0.3, 1] }
        : { duration: 0.18, ease: [0.32, 0.72, 0, 1] },
    );
    return () => run.stop();
  }, [held]);
  /**
   * The message was past REPLY_PULL under the finger. Read on every move,
   * not on release: framer runs `onDragEnd` a frame after the finger lifts,
   * when the spring back has already begun, and `x` there is short of the
   * mark for a pull that was just past it.
   */
  const pulled = useRef(false);
  /** The same for the pull the other way, past INFO_PULL. */
  const pulledBack = useRef(false);
  const canInfo = !!onInfo;

  // The reply mark: it rides out with the message for 44 px, then stays
  // while the message goes on; it fades and grows with the pull.
  // Right to left (A-15): the message is pulled the other way, to the left.
  const rtl = usePageDir() === "rtl";
  const sign = rtl ? -1 : 1;
  /** How far the message is pulled towards a reply, whatever the page direction. */
  const pull = useTransform(x, (v) => sign * v);
  const markX = useTransform(pull, (v) => sign * (Math.min(v, 44) - v));
  const markOpacity = useTransform(pull, [0, 30], [0, 1]);
  const markScale = useTransform(pull, [0, REPLY_PULL], [0.5, 1]);
  const armed = useTransform(pull, (v) => (v >= REPLY_PULL ? 1 : 0));
  const idle = useTransform(armed, (a) => 1 - a);

  // The times mark, the reply mark's mirror: the pull the other way (`back`)
  // brings it out from behind the message's end side.
  const back = useTransform(pull, (v) => Math.max(0, -v));
  const infoX = useTransform(back, (v) => -sign * (Math.min(v, 44) - v));
  const infoOpacity = useTransform(back, [0, 30], [0, 1]);
  const infoScale = useTransform(back, [0, INFO_PULL], [0.5, 1]);
  const infoArmed = useTransform(back, (v) => (v >= INFO_PULL ? 1 : 0));
  const infoIdle = useTransform(infoArmed, (a) => 1 - a);

  // A short tick the moment the pull is far enough (Android; iOS ignores it).
  useMotionValueEvent(pull, "change", (v) => {
    const over = v >= REPLY_PULL || (canInfo && -v >= INFO_PULL);
    if (over && !ticked.current) navigator.vibrate?.(8);
    ticked.current = over;
  });

  const cancelHold = () => {
    if (hold.current) clearTimeout(hold.current);
    hold.current = null;
    start.current = null;
  };

  // The swipe reads the touch itself (see useHorizontalSwipe): Safari and
  // framer both read a thumb's arc as up-down, and the chat scrolled instead.
  const swipe = useHorizontalSwipe(canReply || canInfo);
  // How far the message gives on each side: towards the reply, and towards
  // the times. A side with nothing behind it does not move.
  const give = { reply: canReply ? 0.75 : 0, info: canInfo ? 0.75 : 0 };

  const press = {
    onPointerDown: (e: React.PointerEvent) => {
      swipe.handlers.onPointerDown(e);
      if (!onHold || e.button !== 0) return;
      cancelHold();
      start.current = { x: e.clientX, y: e.clientY };
      hold.current = setTimeout(() => {
        hold.current = null;
        start.current = null;
        navigator.vibrate?.(12);
        onHold();
      }, HOLD_MS);
    },
    onPointerMove: (e: React.PointerEvent) => {
      swipe.handlers.onPointerMove(e);
      const s = start.current;
      if (!s) return;
      if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > 8) cancelHold();
    },
    onPointerUp: () => {
      swipe.handlers.onPointerUp();
      cancelHold();
    },
    onPointerCancel: () => {
      swipe.handlers.onPointerCancel();
      cancelHold();
    },
    onPointerLeave: cancelHold,
    // The phone's own copy / look-up menu must not come up on the hold.
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };

  return (
    <motion.div
      layout="position"
      layoutDependency={layoutKey}
      data-pw={`demo-chat-message-${id}`}
      data-from={inn ? "them" : "me"}
      className={`relative flex items-start w-full shrink-0 ${inn ? "" : "justify-end"} ${lifted ? "z-20" : ""}`}
      style={{
        marginTop: gap,
        transformOrigin: inn !== rtl ? "left bottom" : "right bottom",
        willChange: lifted ? "transform" : undefined,
      }}
      initial={fresh ? { opacity: 0, scale: 0.7, y: 16 } : false}
      animate={{
        opacity: faded ? 0.35 : 1,
        scale: 1,
        y: shift,
      }}
      exit={{ opacity: 0, scale: 0.6, transition: { duration: 0.18 } }}
      transition={{
        type: "spring",
        stiffness: 480,
        damping: 32,
        mass: 0.9,
        y: { duration: 0.21, ease: [0.16, 1, 0.3, 1] },
      }}
    >
      {flash > 0 && (
        <motion.span
          aria-hidden="true"
          data-pw="demo-chat-flash"
          className="absolute left-0 right-0 pointer-events-none"
          style={{ top: -3, bottom: -3, background: C.purple, opacity: light }}
        />
      )}
      {marked && (
        <span
          aria-hidden="true"
          data-pw="demo-chat-search-mark"
          className="absolute top-0 h-full"
          style={{ [inn ? "insetInlineStart" : "insetInlineEnd"]: 0, width: 4, background: C.blue }}
        />
      )}
      <motion.div
        {...press}
        ref={swipe.ref}
        data-pw="demo-chat-swipe"
        className={`relative flex items-start w-full shrink-0 ${inn ? "" : "justify-end"}`}
        drag={canReply || canInfo ? "x" : false}
        dragListener={false}
        dragControls={swipe.controls}
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={rtl ? { left: give.reply, right: give.info } : { left: give.info, right: give.reply }}
        dragSnapToOrigin
        dragTransition={{ bounceStiffness: 520, bounceDamping: 34 }}
        dragMomentum={false}
        onDragStart={() => {
          cancelHold();
          pulled.current = false;
          pulledBack.current = false;
        }}
        onDrag={() => {
          pulled.current = canReply && pull.get() >= REPLY_PULL;
          pulledBack.current = canInfo && -pull.get() >= INFO_PULL;
        }}
        onDragEnd={() => {
          if (pulled.current) onReply?.();
          else if (pulledBack.current) onInfo?.();
          pulled.current = false;
          pulledBack.current = false;
        }}
        style={{ x, touchAction: "pan-y" }}
      >
        {/* The message and its dot, with the reply mark behind them. The box
            is as wide as its message, up to the file's widest bubble (the
            row less 86 px) plus the dot's 12 px; the message wraps inside it. */}
        <motion.div
          ref={bubble}
          className={`relative flex items-start min-w-0 ${inn ? "" : "justify-end"}`}
          style={{
            width: wide ? "100%" : undefined,
            maxWidth: wide ? "100%" : "calc(100% - 74px)",
            scale: grow,
            // It grows from the bubble's own edge (EDGE in from the row's), where
            // the bar and the menu start: the three stay on one line.
            transformOrigin: inn !== rtl ? `${EDGE}px 50%` : `calc(100% - ${EDGE}px) 50%`,
          }}
        >
          {canReply && (
            <motion.span
              aria-hidden="true"
              data-pw="demo-chat-reply-mark"
              className="absolute flex items-center justify-center pointer-events-none"
              style={{
                insetInlineStart: -36,
                top: "50%",
                marginTop: -15,
                width: 30,
                height: 30,
                borderRadius: 15,
                x: markX,
                opacity: markOpacity,
                scale: markScale,
                background: CHAT.menu,
                boxShadow: "0 2px 5px rgba(0,0,0,0.16)",
              }}
            >
              <motion.span className="absolute inset-0 flex items-center justify-center" style={{ opacity: idle }}>
                <XdIcon name="menuReply" />
              </motion.span>
              <motion.span
                className="absolute inset-0 flex items-center justify-center"
                style={{ opacity: armed, borderRadius: 15, background: C.purple }}
              >
                <XdIcon name="replyMarkWhite" size={14} />
              </motion.span>
            </motion.span>
          )}
          {canInfo && (
            <motion.span
              aria-hidden="true"
              data-pw="demo-chat-info-mark"
              className="absolute flex items-center justify-center pointer-events-none"
              style={{
                insetInlineEnd: -36,
                top: "50%",
                marginTop: -15,
                width: 30,
                height: 30,
                borderRadius: 15,
                x: infoX,
                opacity: infoOpacity,
                scale: infoScale,
                background: CHAT.menu,
                boxShadow: "0 2px 5px rgba(0,0,0,0.16)",
              }}
            >
              {/* The read ticks of a bubble (`Mark` in messages.tsx), Bold: blue at rest, white once armed. */}
              <motion.span
                className="absolute inset-0 flex items-center justify-center font-bold"
                style={{ opacity: infoIdle, fontSize: 12, color: CHAT.callBlue }}
              >
                ||
              </motion.span>
              <motion.span
                className="absolute inset-0 flex items-center justify-center font-bold"
                style={{ opacity: infoArmed, borderRadius: 15, background: C.purple, fontSize: 12, color: C.white }}
              >
                ||
              </motion.span>
            </motion.span>
          )}
          {children}
        </motion.div>
      </motion.div>
      {menu}
    </motion.div>
  );
}
