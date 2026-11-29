"use client";

import React, { useState } from "react";
import { DEMO_ORDERS, type DemoOrder } from "../../DemoApp/demoOrders";
import type { DemoKey } from "../../DemoApp/demoKeys";
import type { OrderCardView, OrderFilter } from "../orderTypes";
import { useDemoNav } from "../screenNav";
import OrderListView from "./OrderListView";

/** The design's counts on the pills: "All 1" and "In Progress 1" (`Home Page – 53`). */
const DEMO_COUNTS: Partial<Record<OrderFilter, number>> = {
  all: 1,
  in_progress: 1,
};

/** A demo order as the list's card draws it. */
function demoCard(order: DemoOrder, t: (key: DemoKey) => string): OrderCardView {
  return {
    id: order.id,
    number: order.id,
    kind: order.status,
    itemCount: order.itemCount,
    total: String(order.totalUsd),
    currency: t("USD"),
    dayText: t("Today"),
    timeText: order.dateLabel,
    statusLabel: t("Delivered"),
    thumbs: order.listThumbs,
    progressCount: order.itemCount,
    progressLabel: t("Preparing…"),
  };
}

/**
 * Profile | Orders on `/demo` — XD `Home Page – 53`, drawn by OrderListView
 * with the demo orders (DemoApp/demoOrders.ts). The real list is AppOrders.
 */
export default function OrdersScreen() {
  const { t, back, navigate } = useDemoNav();
  const [filter, setFilter] = useState<OrderFilter>("all");

  const visibleOrders = DEMO_ORDERS.filter((order) => {
    if (filter === "all") return true;
    if (filter === "in_progress") return order.status === "in_progress";
    if (filter === "delivered") return order.status === "delivered";
    return false;
  });

  return (
    <OrderListView
      testId="demo-orders"
      t={t}
      onBack={back}
      filter={filter}
      onFilter={setFilter}
      counts={DEMO_COUNTS}
      cards={visibleOrders.map((order) => demoCard(order, t))}
      onOpen={(card) => navigate(`settings/orders/${card.id}`)}
    />
  );
}
