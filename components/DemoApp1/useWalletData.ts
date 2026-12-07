"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as api from "services/wallet/core/api";
import { readDeviceKey } from "services/wallet/core/deviceKey";
import { formatAmount, toUnits } from "services/wallet/core/money";
import {
  isRefusal,
  type RdbLink,
  type TrustedDevice,
  type WalletBalance as ApiBalance,
  type WalletEntry as ApiEntry,
  type WalletProfile,
} from "services/wallet/core/types";
import type { DemoKey } from "../DemoApp/demoKeys";
import type { XdIconName } from "../DemoApp/xdIcons";
import {
  WALLET_BALANCES,
  type WalletBalance,
  type WalletCurrency,
  type WalletEntry,
} from "../DemoApp/demoWallet";

/**
 * The shopper's wallet from the core backend (`services/wallet/core`), for
 * the wallet screens (one hook for the area, as `useProfileData`). The
 * screens get the values in the shapes they already draw: a balance card is
 * a `WalletBalance`, a statement line a `WalletEntry` (demoWallet.ts).
 *
 * The screens draw cards for the two currencies the design has (USD, SYP).
 */

/** The design's card for each currency it draws. */
const CARD_FOR: Record<WalletCurrency, WalletBalance> = Object.fromEntries(
  WALLET_BALANCES.map((card) => [card.currency, card]),
) as Record<WalletCurrency, WalletBalance>;

const isDesignCurrency = (code: string): code is WalletCurrency =>
  code in CARD_FOR;

/**
 * The balance cards: the design's card for each currency, with the amount
 * the shopper can spend (`available_for_spend`). A currency the design has no
 * card for is left out.
 */
export function toCards(balances: ApiBalance[]): WalletBalance[] {
  return balances.flatMap((b) => {
    const currency = b.currency_code.toLowerCase();
    if (!isDesignCurrency(currency)) return [];
    return [{ ...CARD_FOR[currency], amount: formatAmount(b.available_for_spend) }];
  });
}

/** The picture and the title of each kind of statement line. */
const LINE_LOOK: Record<string, { icon: XdIconName; title: DemoKey }> = {
  order_payment: { icon: "txOrder", title: "Order Invoice Payment" },
  order_partial_payment: { icon: "txOrder", title: "Order Invoice Payment" },
  refund_order_cancelled: { icon: "txRefund", title: "Refund Order" },
  refund_item_cancelled: { icon: "txRefund", title: "Refund Order" },
  refund_return: { icon: "txRefund", title: "Refund Order" },
  order_adjustment_debit: { icon: "txOrder", title: "Adjustment" },
  order_adjustment_credit: { icon: "txOrder", title: "Adjustment" },
  adjustment_credit: { icon: "txRequest", title: "Adjustment" },
  adjustment_debit: { icon: "txRequest", title: "Adjustment" },
  cash_in: { icon: "txDeposit", title: "Cash In" },
  cash_in_fee: { icon: "txDeposit", title: "Cash In Fee" },
  cash_out: { icon: "txWithdrawal", title: "Cash Out" },
  cash_out_fee: { icon: "txWithdrawal", title: "Cash Out Fee" },
  opening_balance: { icon: "txRequest", title: "Opening Balance" },
  reversal: { icon: "txRefund", title: "Reversal" },
};

/** "03.march", as the design writes a line's date, in the page's language. */
const lineDate = (iso: string, language: string) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const month = new Intl.DateTimeFormat(language, { month: "long" })
    .format(date)
    .toLowerCase();
  return `${String(date.getDate()).padStart(2, "0")}.${month}`;
};

/**
 * The statement lines, newest first, in the design's shape. A line whose
 * money is still clearing (`clearing_at` in the future) is grey, with the
 * time it becomes free to cash out.
 */
export function toEntries(
  lines: ApiEntry[],
  language: string,
  now = Date.now(),
): WalletEntry[] {
  return lines.map((line, i) => {
    const look = LINE_LOOK[line.entry_type] ?? {
      icon: "txRequest" as XdIconName,
      title: "Adjustment" as DemoKey,
    };
    const credit = line.direction === "credit";
    const clearing = line.clearing_at ? new Date(line.clearing_at) : null;
    const waiting = !!clearing && clearing.getTime() > now;
    const amount = formatAmount(String(line.amount).replace(/^-/, ""));
    return {
      id: String(line.id),
      icon: look.icon,
      arrow: credit ? "arrowDown" : "arrowUp",
      title: look.title,
      date: lineDate(line.created_at, language),
      note: line.order_id ? `#${line.order_id}` : "",
      amount: credit ? amount : `-${amount}`,
      unit: line.currency_code,
      latest: i === 0,
      muted: waiting,
      ...(waiting && {
        status: "Waiting Due in" as DemoKey,
        due: {
          time: clearing.toLocaleTimeString(language, {
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
          }),
          day: String(clearing.getDate()),
          month: clearing.toLocaleDateString(language, {
            month: "long",
            year: "numeric",
          }),
        },
      }),
      statusX: waiting ? 231 : 366,
    };
  });
}

/** Statement lines per page. */
const PAGE = 20;

export type WalletData = {
  /** True until the first load has answered. */
  loading: boolean;
  /**
   * The backend's words when the wallet cannot be used at all (switched off,
   * a guest, a phone not verified). Null when it can.
   */
  notice: string | null;
  balances: ApiBalance[];
  cards: WalletBalance[];
  /** The statement lines of one currency, or of every card's currency. */
  entriesFor: (currency: WalletCurrency | null) => WalletEntry[];
  /** What can leave the wallet in this currency (`available_for_cash_out`). */
  cashOutMax: (currency: WalletCurrency) => string;
  /** The statement has more lines than are loaded (one currency, or any). */
  hasMore: (currency: WalletCurrency | null) => boolean;
  /** Loads the next page of the statement (one currency, or each that has more). */
  loadMore: (currency: WalletCurrency | null) => Promise<void>;
  /** The old wallet's history is shown after the new lines (`include_legacy`). */
  legacy: boolean;
  setLegacy: (on: boolean) => void;
  profile: WalletProfile | null;
  /** The pending or active RDB link; null when there is none. */
  link: RdbLink | null;
  devices: TrustedDevice[];
  /** This browser's `device_id`, or null when it has no key yet. */
  deviceId: string | null;
  /** This browser is an active trusted device. */
  trusted: boolean;
  reload: () => Promise<void>;
  /** Reads the link again (the link screen polls it). */
  reloadLink: () => Promise<RdbLink | null>;
  setProfile: (profile: WalletProfile) => void;
};

/** The words to show for a refusal: the backend's, or a plain fallback. */
export const refusalText = (message: string, fallback: string) =>
  message.trim() || fallback;

export function useWalletData(
  language: string,
  fallbackNotice: string,
): WalletData {
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [balances, setBalances] = useState<ApiBalance[]>([]);
  const [lines, setLines] = useState<Record<string, ApiEntry[]>>({});
  /** Per currency code: the last page loaded, and whether a next one exists. */
  const [pages, setPages] = useState<Record<string, { page: number; more: boolean }>>({});
  const [legacy, setLegacyState] = useState(false);
  const legacyRef = useRef(false);
  const [profile, setProfile] = useState<WalletProfile | null>(null);
  const [link, setLink] = useState<RdbLink | null>(null);
  const [devices, setDevices] = useState<TrustedDevice[]>([]);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const alive = useRef(true);

  const reloadLink = useCallback(async () => {
    const res = await api.getRdbLink();
    const next = res.ok ? res.data : null;
    if (alive.current) setLink(next);
    return next;
  }, []);

  /** The first page of the statement of each currency, with or without the old history. */
  const loadFirstPages = useCallback(async (codes: string[]) => {
    const answers = await Promise.all(
      codes.map((code) => api.getStatement(code, 1, PAGE, legacyRef.current)),
    );
    if (!alive.current) return;
    const nextLines: Record<string, ApiEntry[]> = {};
    const nextPages: Record<string, { page: number; more: boolean }> = {};
    answers.forEach((answer, i) => {
      const got = answer.ok ? (answer.data?.transactions ?? []) : [];
      nextLines[codes[i]] = got;
      nextPages[codes[i]] = {
        page: 1,
        more: answer.ok && got.length > 0 && got.length < (answer.data?.total ?? 0),
      };
    });
    setLines(nextLines);
    setPages(nextPages);
  }, []);

  const reload = useCallback(async () => {
    // The profile first: its first call gives the shopper a client number,
    // which the balance answer shows too.
    const prof = await api.getProfile();
    const [bal, , devs, key] = await Promise.all([
      api.getBalances(),
      reloadLink(),
      api.getDevices(),
      readDeviceKey(),
    ]);
    if (!alive.current) return;
    if (prof.ok) setProfile(prof.data);
    setDevices(devs.ok && Array.isArray(devs.data) ? devs.data : []);
    setDeviceId(key?.deviceId ?? null);
    if (isRefusal(bal)) {
      setNotice(refusalText(bal.message, fallbackNotice));
      setBalances([]);
      setLoading(false);
      return;
    }
    setNotice(null);
    const list = Array.isArray(bal.data) ? bal.data : [];
    // A shopper with no wallet yet still sees the dollar card, at zero.
    const shown = list.length ? list : [];
    if (!shown.length) {
      const usd = await api.getBalance("USD");
      if (usd.ok) shown.push(usd.data);
    }
    setBalances(shown);
    await loadFirstPages(
      shown
        .map((b) => b.currency_code)
        .filter((code) => isDesignCurrency(code.toLowerCase())),
    );
    if (alive.current) setLoading(false);
  }, [fallbackNotice, reloadLink]);

  useEffect(() => {
    alive.current = true;
    reload();
    return () => {
      alive.current = false;
    };
  }, [reload]);

  const entriesFor = (currency: WalletCurrency | null) => {
    const pick =
      currency === null
        ? Object.values(lines)
            .flat()
            .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
        : (lines[currency.toUpperCase()] ?? []);
    return toEntries(pick, language);
  };

  const codesFor = (currency: WalletCurrency | null) =>
    currency === null ? Object.keys(pages) : [currency.toUpperCase()];

  const hasMore = (currency: WalletCurrency | null) =>
    codesFor(currency).some((code) => pages[code]?.more);

  const loadMore = async (currency: WalletCurrency | null) => {
    const codes = codesFor(currency).filter((code) => pages[code]?.more);
    const answers = await Promise.all(
      codes.map((code) =>
        api.getStatement(code, pages[code].page + 1, PAGE, legacyRef.current),
      ),
    );
    if (!alive.current) return;
    const nextLines = { ...lines };
    const nextPages = { ...pages };
    answers.forEach((answer, i) => {
      const code = codes[i];
      const got = answer.ok ? (answer.data?.transactions ?? []) : [];
      const all = [...(nextLines[code] ?? []), ...got];
      nextLines[code] = all;
      nextPages[code] = {
        page: pages[code].page + 1,
        // A page with nothing in it, or a refusal, ends the paging.
        more: answer.ok && got.length > 0 && all.length < (answer.data?.total ?? 0),
      };
    });
    setLines(nextLines);
    setPages(nextPages);
  };

  const setLegacy = (on: boolean) => {
    legacyRef.current = on;
    setLegacyState(on);
    loadFirstPages(Object.keys(pages));
  };

  const cashOutMax = (currency: WalletCurrency) =>
    balances.find((b) => b.currency_code.toLowerCase() === currency)
      ?.available_for_cash_out ?? "0";

  const trusted =
    !!deviceId &&
    devices.some((d) => d.device_id === deviceId && d.status === "active");

  return {
    loading,
    notice,
    balances,
    cards: toCards(balances),
    entriesFor,
    cashOutMax,
    hasMore,
    loadMore,
    legacy,
    setLegacy,
    profile,
    link,
    devices,
    deviceId,
    trusted,
    reload,
    reloadLink,
    setProfile,
  };
}

/** True when `amount` is more than `max` (both the backend's strings). */
export const moreThan = (amount: string, max: string) =>
  toUnits(amount) > toUnits(max);
