"use client";

import { useEffect, useRef, useState } from "react";
import { fetchOrders } from "services/orders";
import { useAppStore } from "store";
import { LogError } from "utils/functions";
import { ORDER_MGMT_EVENTS, trackOrderMgmt } from "utils/orderFunnel";
import type { OrderInterface } from "utils/types/OrderInterface";
import type { OrderFilter } from "./orderTypes";
import {
  TAB_STATUSES,
  groupPacks,
  mergeStatusPages,
  type StatusPages,
} from "./orderView";

/** Rows per read, as the old list. */
export const PAGE_LIMIT = 10;

/** One status's reads so far: its next page and whether there is one. */
type StatusRead = StatusPages & { page: number; total: number };

/** The status a read sends: none for All. */
const ALL = "";

/** The tab as the old event named its filter: "all", or the status(es) it reads. */
export const filterName = (filter: OrderFilter) =>
  TAB_STATUSES[filter]?.join(",") ?? "all";

/**
 * The real orders list (Stage 7e part 3, plan Step 5): the reads of the old
 * list (OrdersListWrapper) for the new tabs.
 *
 *  - One tab is one read with its status (All with none), page after page.
 *    In Progress is three reads, one per status, each with its own pages,
 *    merged by orderView's mergeStatusPages (OQ-17).
 *  - The rows are grouped into one card per order group (groupPacks).
 *  - `order_history_viewed` fires on a tab's first page, as before.
 *  - The store's `shouldUpdateOrders` (a push about an order, a restore)
 *    reads the tab again, as before.
 */
export function useOrdersList(filter: OrderFilter) {
  const { setShouldUpdateOrders, shouldUpdateOrders } = useAppStore();
  const [reads, setReads] = useState<StatusRead[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Each start of the tab's reads; an answer of an older start is dropped. */
  const run = useRef(0);

  const statuses = (TAB_STATUSES[filter] ?? [ALL]) as readonly string[];

  /** Reads one page of one status. Throws on a failed read. */
  const readPage = async (status: string, page: number): Promise<StatusRead> => {
    const response = await fetchOrders(page, PAGE_LIMIT, status);
    if (!((response?.isSuccessful || response?.success) && response?.data))
      throw new Error(response?.message ?? "orders read failed");
    const rows: OrderInterface[] = response.data.orders || [];
    const total = Number(response.data.total || 0);
    return {
      status,
      rows,
      page,
      total,
      hasMore: rows.length > 0 && page * PAGE_LIMIT < total,
    };
  };

  const start = async () => {
    const id = ++run.current;
    setLoading(true);
    setError(null);
    setReads([]);
    try {
      const first = await Promise.all(statuses.map((s) => readPage(s, 1)));
      if (id !== run.current) return;
      setReads(first);
      trackOrderMgmt(ORDER_MGMT_EVENTS.ORDER_HISTORY_VIEWED, {
        status_filter: filterName(filter),
        order_count: first.reduce((sum, r) => sum + r.total, 0),
        page: 1,
      });
    } catch (e) {
      if (id !== run.current) return;
      LogError({ error: e, scenario: "Error In start in useOrdersList" });
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (id === run.current) {
        setLoading(false);
        setShouldUpdateOrders(0);
      }
    }
  };

  /** The next page of every status that still has one. */
  const loadMore = async () => {
    if (loading || loadingMore || !reads.some((r) => r.hasMore)) return;
    const id = run.current;
    setLoadingMore(true);
    try {
      const next = await Promise.all(
        reads.map(async (r) => {
          if (!r.hasMore) return r;
          const page = await readPage(r.status, r.page + 1);
          return { ...page, rows: [...r.rows, ...page.rows] };
        }),
      );
      if (id === run.current) setReads(next);
    } catch (e) {
      LogError({ error: e, scenario: "Error In loadMore in useOrdersList" });
      // A failed next page stops the paging; the cards already shown stay.
      if (id === run.current) setReads((prev) => prev.map((r) => ({ ...r, hasMore: false })));
    } finally {
      if (id === run.current) setLoadingMore(false);
    }
  };

  useEffect(() => {
    start();
    // A new tab starts its reads again; `start` reads the tab it closes over.
  }, [filter]);

  useEffect(() => {
    if (shouldUpdateOrders > 0) start();
  }, [shouldUpdateOrders]);

  // One read is merged too: it drops a pack a later page sent again.
  const rows = mergeStatusPages(reads);
  return {
    groups: groupPacks(rows),
    loading,
    loadingMore,
    error,
    hasMore: reads.some((r) => r.hasMore),
    loadMore,
    retry: start,
  };
}
