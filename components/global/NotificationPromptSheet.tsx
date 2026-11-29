"use client";

import React, { useState } from "react";
import Image from "next/image";
import { motion } from "framer-motion";
import Illustration from "public/images/notifications.png";
import { useAppStore } from "store";
import {
  C,
  SHEET,
  fill,
  gapTo,
  isFloatingBarSafari,
  textBottom,
} from "components/DemoApp1/demo1Layout";
import { Sheet, Stroke, Txt } from "components/DemoApp1/ui";

/**
 * The bottom sheet of the notification prompts, in the look of the sign-in
 * request (XD `Sign In request`, SignInRequestSheet.tsx; the owner,
 * 2026-11-29). The XD file has no board for these prompts, so they take that
 * sheet's parts:
 *  - the dimmed page, a white sheet with radius 50 on its top corners and a
 *    shadow of 0 -3 10 `#000` at 10%, the handle;
 *  - the picture where that sheet has its logo: 150 x 150, 30 px under the
 *    handle;
 *  - 14 px centred words in `#1D1D1D`, the title in Medium;
 *  - a white card with a 0.5 px `#4A31E7` line and radius 20 for a list;
 *  - the main action as "Get Started": 60 px, radius 20, `#FAFAFA` with a
 *    0.5 px `#5D5C5D` dashed line, the words 16 Regular `#3C3C3C`;
 *  - the other action as "Later": 14 Regular `#4D84FF` words, and the white
 *    under them (none in iPhone Safari 26).
 *
 * The sheet takes its content's height. On a short window the words and the
 * list scroll, so the buttons can always be reached.
 */

/** The sign-in request's top, handle end and shadow (SignInRequestSheet.tsx). */
const TOP = 285;
const HANDLE_END = TOP + SHEET.handle.top + SHEET.handle.height / 2;
const SHADOW = "0 -3px 10px rgba(0, 0, 0, 0.1)";

/** The white under the last line: the sign-in request's END_GAP. */
const END_GAP = 932 - textBottom(893, 14);
const BOTTOM_MIN = 16;

/** The words' line: 14 px on 20 px, as the sign-in request's paragraph. */
const LINE_HEIGHT = 20;

export function NotificationPromptSheet({
  label,
  title,
  onClose,
  className = "",
  testId,
  children,
  actions,
}: {
  label: string;
  title: string;
  onClose: () => void;
  className?: string;
  testId?: string;
  /** The words and the list: they scroll on a short window. */
  children: React.ReactNode;
  /** The buttons, under the words. */
  actions: React.ReactNode;
}) {
  const language = useAppStore((s) => s.language);
  // Read once, in the browser: the sheet opens only on the client.
  const [gap] = useState(() =>
    typeof navigator !== "undefined" && isFloatingBarSafari(navigator.userAgent)
      ? 0
      : END_GAP,
  );

  return (
    <Sheet
      open
      onClose={onClose}
      y={TOP}
      keepHeight
      radius={SHEET.radiusWallet}
      shadow={SHADOW}
    >
      {/* Arabic and Kurdish read right to left. The sheet can open on any
          page, so it says its direction itself. */}
      <div
        role="dialog"
        aria-label={label}
        aria-live="polite"
        tabIndex={0}
        dir={language === "ar" || language === "ku" ? "rtl" : "ltr"}
        data-pw={testId}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
        }}
        className={`flex flex-col outline-none min-h-0 ${className}`}
        style={{ flex: "0 1 auto" }}
      >
        <Image
          src={Illustration.src}
          width={150}
          height={150}
          alt=""
          className="shrink-0 self-center"
          style={{ marginTop: 327 - HANDLE_END }}
        />
        <div className="min-h-0 overflow-y-auto" style={{ flex: "0 1 auto" }}>
          <h2
            className="text-center font-medium"
            style={{
              marginTop: 20,
              marginInline: 20,
              fontSize: 14,
              lineHeight: `${LINE_HEIGHT}px`,
              color: C.ink,
            }}
          >
            {title}
          </h2>
          {children}
        </div>
        {actions}
        <div
          aria-hidden="true"
          style={{
            flexGrow: 0,
            flexShrink: 0,
            flexBasis: gap,
            minHeight: gap > 0 ? BOTTOM_MIN : 0,
          }}
        />
      </div>
    </Sheet>
  );
}

/** A centred 14 px paragraph, as the sign-in request's words. */
export function PromptText({ children }: { children: React.ReactNode }) {
  return (
    <p
      className="regular text-center"
      style={{
        marginTop: 4,
        marginInline: 20,
        fontSize: 14,
        lineHeight: `${LINE_HEIGHT}px`,
        color: C.ink,
      }}
    >
      {children}
    </p>
  );
}

/** The sign-in request's card: white, a 0.5 px purple line, radius 20. */
export function PromptCard({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        marginTop: 20,
        marginInline: 20,
        borderRadius: 20,
        border: `0.5px solid ${C.purple}`,
        background: C.white,
      }}
    >
      {children}
    </div>
  );
}

/**
 * The sheet's buttons. The main action is the sign-in request's "Get
 * Started" button; the other is its "Later" line.
 */
export function PromptButton({
  label,
  ariaLabel,
  onClick,
  primary = false,
  testId,
}: {
  label: string;
  ariaLabel: string;
  onClick: () => void;
  primary?: boolean;
  testId?: string;
}) {
  if (!primary) {
    return (
      <button
        type="button"
        aria-label={ariaLabel}
        data-pw={testId}
        onClick={onClick}
        className="self-center shrink-0 cursor-pointer"
        style={{ marginTop: gapTo(789 + 60, 893, 14) }}
      >
        <Txt size={14} color="#4D84FF">
          {label}
        </Txt>
      </button>
    );
  }
  return (
    <motion.button
      type="button"
      aria-label={ariaLabel}
      data-pw={testId}
      whileTap={{ scale: 0.98 }}
      onClick={onClick}
      className="relative flex items-center justify-center shrink-0 cursor-pointer"
      style={{
        marginTop: 20,
        marginInlineStart: 20,
        width: fill(20),
        height: 60,
        borderRadius: 20,
        background: "#FAFAFA",
      }}
    >
      <Txt size={16} color="#3C3C3C">
        {label}
      </Txt>
      <Stroke color={C.lineDark} radius={20} dash="3 3" />
    </motion.button>
  );
}
