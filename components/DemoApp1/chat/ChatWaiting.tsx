"use client";

import React from "react";
import { Skeleton } from "components/Server/Skeleton";
import { C } from "../demo1Layout";

/** The bubbles of the skeleton: the side, the width and the height of each. */
const BUBBLES = [
  ["start", 210, 54],
  ["start", 150, 36],
  ["end", 190, 54],
  ["start", 230, 72],
  ["end", 130, 36],
  ["end", 220, 54],
  ["start", 170, 36],
] as const;

/**
 * A screen of one chat while its chat is not loaded yet (a reload of
 * `/chat/conversation?id=12`). The XD file has no such state, so it is the
 * page with grey bubbles where the messages will be, under a grey head.
 */
export default function ChatWaiting() {
  return (
    <div
      data-pw="demo-chat-waiting"
      aria-busy="true"
      className="flex flex-col w-full"
      style={{ minHeight: "100dvh", background: C.page }}
    >
      <div className="flex items-center shrink-0" style={{ height: 50, paddingInline: 40, gap: 12, background: C.white }}>
        <Skeleton width={38} height={38} borderRadius={12} />
        <Skeleton width={120} height={14} borderRadius={7} />
      </div>
      <div className="flex flex-col w-full" style={{ gap: 12, padding: "24px 12px" }}>
        {BUBBLES.map(([side, w, h], i) => (
          <div key={i} className={`flex w-full ${side === "end" ? "justify-end" : ""}`}>
            <Skeleton width={w} height={h} borderRadius={18} />
          </div>
        ))}
      </div>
    </div>
  );
}
