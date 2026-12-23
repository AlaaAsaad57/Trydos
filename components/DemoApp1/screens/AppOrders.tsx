"use client";

import React, { useEffect, useRef, useState } from "react";
import { useAppStore } from "store";
import { translateFunction } from "utils/functions";
import { ORDER_MGMT_EVENTS, trackOrderMgmt } from "utils/orderFunnel";
import { useDemoNav } from "../screenNav";
import type { OrderFilter } from "../orderTypes";
import { orderCard, type OrderWords } from "../orderView";
import { filterName, useOrdersList } from "../useOrdersList";
import { C, gapTo, textBottom } from "../demo1Layout";
import { Icon, Txt } from "../ui";
import { OrderCardsSkeleton } from "../ScreenSkeleton";
import { MainAnswer } from "./AskSheet";
import OrderListView from "./OrderListView";
import { HiddenOrdersSheet, OrderMenuSheet } from "./OrderActionSheets";

/** A line that may wrap: the empty and error sentences are longer than the screen. */
const WRAP = { whiteSpace: "normal", paddingInline: 30 } as const;

/**
 * The real orders list (Stage 7e part 3, plan Step 5): XD `Home Page – 53`
 * drawn by OrderListView with the shopper's orders (useOrdersList).
 *
 *  - The five tabs have no number (FR-5). A tab change fires the old
 *    `order_history_filtered`.
 *  - The list's skeleton cards show while a tab's first page loads; the next
 *    page loads at the end of the list.
 *  - An empty tab and a failed read are drawn as the bag's empty and error
 *    screens are (EmptyTabScreen), under the list's own header and tabs: the
 *    grey help mark, the old words, and "Try Again" as the sheets' button.
 *  - The three dots open "Hidden Orders" (FR-24).
 */
export default function AppOrders() {
  const { t, back, navigate, locale } = useDemoNav();
  const language = locale.split("-")[1] ?? "en";
  const { currency } = useAppStore();
  const words: OrderWords = { t, tr: (key) => translateFunction(key, language), language };
  const { tr } = words;
  const [filter, setFilter] = useState<OrderFilter>("all");
  const [menuOpen, setMenuOpen] = useState(false);
  const [hiddenOpen, setHiddenOpen] = useState(false);
  const list = useOrdersList(filter);
  const now = new Date();

  const onFilter = (next: OrderFilter) => {
    if (next === filter) return;
    trackOrderMgmt(ORDER_MGMT_EVENTS.ORDER_HISTORY_FILTERED, {
      from_status: filterName(filter),
      to_status: filterName(next),
    });
    setFilter(next);
  };

  const body = list.loading ? (
    <div data-pw="app-orders-loading" className="flex flex-col shrink-0">
      <OrderCardsSkeleton />
    </div>
  ) : list.error ? (
    <ListNote
      testId="app-orders-error"
      message={tr("Something went wrong")}
      action={{ label: tr("Try Again"), onPress: list.retry, testId: "app-orders-retry" }}
    />
  ) : list.groups.length === 0 ? (
    <ListNote testId="app-orders-empty" message={tr("No orders found for this status.")} />
  ) : undefined;

  return (
    <>
      <OrderListView
        testId="app-orders"
        t={t}
        onBack={back}
        onMore={() => setMenuOpen(true)}
        filter={filter}
        onFilter={onFilter}
        cards={list.groups.map((group) => orderCard(group, currency, now, words))}
        onOpen={(card) => navigate(`settings/orders/${encodeURIComponent(card.id)}`)}
        body={body}
        after={
          !body && list.hasMore ? (
            <NextPage onReach={list.loadMore} loading={list.loadingMore} />
          ) : !body ? (
            <Txt center size={11} color={C.hint} mt={16} data-pw="app-orders-end">
              {tr("No more orders")}
            </Txt>
          ) : undefined
        }
      />
      <OrderMenuSheet
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        title={tr("Action About Your Orders")}
        testId="app-orders-menu"
        items={[
          {
            key: "hidden",
            label: tr("Hidden Orders"),
            hint: tr("See orders and products you hid"),
            onPress: () => {
              setMenuOpen(false);
              setHiddenOpen(true);
            },
            testId: "open-hidden-orders",
          },
        ]}
      />
      <HiddenOrdersSheet
        open={hiddenOpen}
        onClose={() => setHiddenOpen(false)}
        // A restored order is in the list again: read the tab again.
        onRestored={list.retry}
        shop={currency}
        words={words}
      />
    </>
  );
}

/** The empty tab and the failed read: the bag's empty screen under the list's tabs. */
function ListNote({
  message,
  action,
  testId,
}: {
  message: string;
  action?: { label: string; onPress: () => void; testId: string };
  testId: string;
}) {
  return (
    <div data-pw={testId} className="flex flex-col items-center shrink-0" style={{ paddingTop: 200 }}>
      <Icon name="helpBig" />
      <Txt center size={13} weight="medium" color={C.hint} mt={gapTo(451.5, 472, 13)} style={WRAP}>
        {message}
      </Txt>
      {action && <MainAnswer answer={action} mt={gapTo(textBottom(472, 13), 500, 13)} />}
    </div>
  );
}

/** The end of the list: in view, it reads the next page (infinite scroll, FR-7). */
function NextPage({ onReach, loading }: { onReach: () => void; loading: boolean }) {
  const mark = useRef<HTMLDivElement>(null);
  const reach = useRef(onReach);
  reach.current = onReach;
  useEffect(() => {
    const el = mark.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) reach.current();
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={mark} data-pw="app-orders-next-page" className="shrink-0">
      {loading && <OrderCardsSkeleton />}
    </div>
  );
}
