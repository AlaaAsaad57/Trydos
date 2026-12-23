"use client";

import React from "react";
import { useAppStore } from "store";
import { C } from "./demo1Layout";

/**
 * The red dot of a new message from a delivery worker (utils/NotificationHandler.ts
 * keeps the marks; opening that chat clears them). No XD board: 10 px, the
 * design's red, with a white ring so it stands on a picture too.
 *
 * With an order or an order group it shows only for that one; with none it
 * shows for any.
 */
export default function DeliveryDot({
  order,
  group,
  style,
}: {
  order?: string | number | null;
  group?: string | number | null;
  style?: React.CSSProperties;
}) {
  const on = useAppStore((s) =>
    (s.showNotificaionCircle ?? []).some((mark) =>
      order != null
        ? String(mark.order_id) === String(order)
        : group != null
          ? String(mark.order_group_id) === String(group)
          : true,
    ),
  );
  if (!on) return null;
  return (
    <span
      data-pw="delivery-dot"
      aria-hidden="true"
      className="absolute block pointer-events-none"
      style={{ width: 10, height: 10, borderRadius: 5, background: C.red, boxShadow: `0 0 0 1.5px ${C.white}`, zIndex: 2, ...style }}
    />
  );
}
