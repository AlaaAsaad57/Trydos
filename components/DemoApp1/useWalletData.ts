"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as api from "services/wallet/core/api";
import { readDeviceKey } from "services/wallet/core/deviceKey";
import { formatAmount } from "services/wallet/core/money";
import {
  isRefusal,
  type RdbLink,
  type TrustedDevice,
  type WalletBalance as ApiBalance,
  type WalletEntry as ApiEntry,
  type WalletProfile,
} from "services/wallet/core/types";
import { useAppStore } from "store";
import { getCurrency } from "utils/tinyUtils";
import type { DemoKey } from "../DemoApp/demoKeys";
import { lineDate, lineLook, receiptFromLine, type ReceiptView } from "./walletView";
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
 * Every currency the backend returns gets a card, in the backend's order: the
 * design's card for USD and SYP, the same layout with the currency's sign for
 * any other. When the backend returns no currency yet, the shopper still sees
 * one card for their country's currency (from `/mobile/home/currency`) at 0.
 */

/** Uppercase ISO currency code from the currency API / store object, or null. */
const currencyCodeOf = (value: unknown): string | null => {
  if (!value || typeof value !== "object") return null;
  const raw =
    (value as { code?: unknown; currency_code?: unknown }).code ??
    (value as { currency_code?: unknown }).currency_code;
  if (typeof raw !== "string") return null;
  const code = raw.trim().toUpperCase();
  return code || null;
};

/** Zero-balance placeholder for the shopper's country currency when the wallet has none yet. */
const zeroBalance = (code: string): ApiBalance => ({
  currency_code: code,
  balance: "0",
  held: "0",
  uncleared: "0",
  available_for_spend: "0",
  available_for_cash_out: "0",
  status: "active",
  client_number: null,
  client_number_display: null,
  legal_name_masked: null,
  legal_name_status: null,
});

/** The design's card for each currency it draws. */
const CARD_FOR: Record<string, WalletBalance> = Object.fromEntries(
  WALLET_BALANCES.map((card) => [card.currency, card]),
);

/** How the design writes each currency after a statement amount ("1000 $"). */
const UNIT_FOR: Record<string, string> = { usd: "$", syp: "SYP" };

/** Intl's locale for the page's language: the app's Kurdish is Sorani (ckb). */
const intlLocale = (language: string) => (language === "ku" ? "ckb" : language);

/** The currency's sign ("€"), or its code when Intl has none. */
function currencySign(code: string, language: string) {
  try {
    const part = new Intl.NumberFormat(intlLocale(language), {
      style: "currency",
      currency: code,
      currencyDisplay: "narrowSymbol",
    })
      .formatToParts(0)
      .find((p) => p.type === "currency");
    return part?.value || code;
  } catch {
    return code;
  }
}

/** The currency's name ("Euro") in the page's language, or its code. */
function currencyName(code: string, language: string) {
  try {
    return (
      new Intl.DisplayNames([intlLocale(language)], { type: "currency" }).of(code) ||
      code
    );
  } catch {
    return code;
  }
}

/**
 * The balance cards, one per currency the backend returns, with the amount
 * the shopper can spend (`available_for_spend`). The backend sets that amount
 * to 0 for a frozen wallet, so a frozen card shows the money that is kept
 * (`balance`) and is marked `frozen`. When `balances` is empty and
 * `fallbackCurrency` is given, draws one card for that currency at 0. USD and
 * SYP keep the design's card; another currency gets the dollar card's layout
 * with its own sign and words (`symbol`, `text`).
 */
export function toCards(
  balances: ApiBalance[],
  language = "en",
  t: (key: DemoKey) => string = (key) => key,
  fallbackCurrency?: string | null,
): WalletBalance[] {
  const fallback =
    balances.length === 0 && typeof fallbackCurrency === "string"
      ? fallbackCurrency.trim().toUpperCase()
      : "";
  const list = fallback ? [zeroBalance(fallback)] : balances;
  return list.map((b) => {
    const code = b.currency_code.toUpperCase();
    const currency = code.toLowerCase();
    const frozen = b.status === "frozen";
    const amount = formatAmount(frozen ? b.balance : b.available_for_spend);
    const design = CARD_FOR[currency];
    if (design) return { ...design, amount, frozen };
    return {
      ...CARD_FOR.usd,
      frozen,
      currency,
      code,
      amount,
      symbol: currencySign(code, language),
      text: {
        name: currencyName(code, language),
        total: t("your total {currency} balance").split("{currency}").join(code),
        list: t("All {currency} Transactions").split("{currency}").join(code),
      },
    };
  });
}

/** A line's id on the page. An old wallet's line can have the number of a new one. */
const lineId = (line: ApiEntry) => (line.legacy ? `old-${line.id}` : String(line.id));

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
    const look = lineLook(line.entry_type);
    const credit = line.direction === "credit";
    const clearing = line.clearing_at ? new Date(line.clearing_at) : null;
    const waiting = !!clearing && clearing.getTime() > now;
    const amount = formatAmount(String(line.amount).replace(/^-/, ""));
    return {
      id: lineId(line),
      icon: look.icon,
      arrow: credit ? "arrowDown" : "arrowUp",
      title: look.title,
      date: lineDate(line.created_at, language),
      note: line.order_id ? `#${line.order_id}` : "",
      amount: credit ? amount : `-${amount}`,
      unit: UNIT_FOR[line.currency_code.toLowerCase()] ?? line.currency_code,
      latest: i === 0,
      // Every real line opens the receipt (`Home Page – 18`); its empty fields stay empty.
      receipt: true,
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

/** Statement lines per page. The old wallet's lines come after the new ones (`include_legacy`). */
const PAGE = 20;

/**
 * Whether a next page can exist. The backend does not say if `total` counts
 * the old wallet's lines, so a full page is also a reason to ask again.
 */
const hasNext = (got: ApiEntry[], loaded: number, total = 0) =>
  got.length > 0 && (loaded < total || got.length >= PAGE);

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
  /** The receipt of one statement line, by the line's id; null for an unknown id. */
  receiptFor: (
    entryId: string,
    t: (key: DemoKey) => string,
    language: string,
  ) => ReceiptView | null;
};

/** The words to show for a refusal: the backend's, or a plain fallback. */
export const refusalText = (message: string, fallback: string) =>
  message.trim() || fallback;

export function useWalletData(
  language: string,
  fallbackNotice: string,
  t: (key: DemoKey) => string = (key) => key,
): WalletData {
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [balances, setBalances] = useState<ApiBalance[]>([]);
  const [fallbackCode, setFallbackCode] = useState<string | null>(null);
  const storeCurrency = useAppStore((s) => s.currency);
  const [lines, setLines] = useState<Record<string, ApiEntry[]>>({});
  /** Per currency code: the last page loaded, and whether a next one exists. */
  const [pages, setPages] = useState<Record<string, { page: number; more: boolean }>>({});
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

  /** The first page of the statement of each currency. */
  const loadFirstPages = useCallback(async (codes: string[]) => {
    const answers = await Promise.all(
      codes.map((code) => api.getStatement(code, 1, PAGE, true)),
    );
    if (!alive.current) return;
    const nextLines: Record<string, ApiEntry[]> = {};
    const nextPages: Record<string, { page: number; more: boolean }> = {};
    answers.forEach((answer, i) => {
      const got = answer.ok ? (answer.data?.transactions ?? []) : [];
      nextLines[codes[i]] = got;
      nextPages[codes[i]] = {
        page: 1,
        more: answer.ok && hasNext(got, got.length, answer.data?.total),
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
      setFallbackCode(null);
      setLoading(false);
      return;
    }
    setNotice(null);
    const shown = Array.isArray(bal.data) ? bal.data : [];
    setBalances(shown);
    if (shown.length === 0) {
      const existing = currencyCodeOf(useAppStore.getState().currency);
      if (existing) {
        setFallbackCode(existing);
      } else {
        const fetched = await getCurrency({
          callback: (data: { currency?: unknown }) => {
            if (data?.currency) useAppStore.getState().setCurrency(data.currency);
          },
        });
        if (!alive.current) return;
        setFallbackCode(
          currencyCodeOf(fetched) ??
            currencyCodeOf(useAppStore.getState().currency),
        );
      }
    } else {
      setFallbackCode(null);
    }
    await loadFirstPages(shown.map((b) => b.currency_code.toUpperCase()));
    if (alive.current) setLoading(false);
  }, [fallbackNotice, loadFirstPages, reloadLink]);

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
        api.getStatement(code, pages[code].page + 1, PAGE, true),
      ),
    );
    if (!alive.current) return;
    const nextLines = { ...lines };
    const nextPages = { ...pages };
    answers.forEach((answer, i) => {
      const code = codes[i];
      const got = answer.ok ? (answer.data?.transactions ?? []) : [];
      const before = nextLines[code] ?? [];
      const known = new Set(before.map(lineId));
      // A line made while the shopper scrolls moves the pages: one line can come twice.
      const fresh = got.filter((line) => !known.has(lineId(line)));
      const all = [...before, ...fresh];
      nextLines[code] = all;
      nextPages[code] = {
        page: pages[code].page + 1,
        // A page with nothing new in it, or a refusal, ends the paging.
        more: answer.ok && fresh.length > 0 && hasNext(got, all.length, answer.data?.total),
      };
    });
    setLines(nextLines);
    setPages(nextPages);
  };

  const fallbackCurrency =
    !loading && !notice && balances.length === 0
      ? (currencyCodeOf(storeCurrency) ?? fallbackCode)
      : null;

  const cashOutMax = (currency: WalletCurrency) =>
    balances.find((b) => b.currency_code.toLowerCase() === currency)
      ?.available_for_cash_out ?? "0";

  const receiptFor = (
    entryId: string,
    words: (key: DemoKey) => string,
    lang: string,
  ) => {
    const line = Object.values(lines)
      .flat()
      .find((l) => lineId(l) === entryId);
    return line ? receiptFromLine(line, words, lang) : null;
  };

  const trusted =
    !!deviceId &&
    devices.some((d) => d.device_id === deviceId && d.status === "active");

  return {
    loading,
    notice,
    balances,
    cards: toCards(balances, language, t, fallbackCurrency),
    entriesFor,
    cashOutMax,
    hasMore,
    loadMore,
    profile,
    link,
    devices,
    deviceId,
    trusted,
    reload,
    reloadLink,
    setProfile,
    receiptFor,
  };
}
