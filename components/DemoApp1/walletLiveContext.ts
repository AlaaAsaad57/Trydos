"use client";

import { createContext, useContext } from "react";
import type { WalletCurrency } from "../DemoApp/demoWallet";
import type { WalletData } from "./useWalletData";
import type { CashOut } from "services/wallet/core/types";
import type { WalletTool } from "./screens/WalletLiveTools";

/**
 * The real wallet the wallet screens read (WalletLiveProvider in
 * walletLive.tsx). Its own file, with no screen in it, so a screen can read
 * it without importing the provider and its sheets.
 */
export type WalletLive = WalletData & {
  /** A top-up from RDB (S2). */
  topUp: (amount: string, currency: WalletCurrency) => void;
  /** A cash-out to the linked RDB account (S5). */
  cashOut: (amount: string, currency: WalletCurrency) => void;
  /** The RDB link screen. */
  openLink: () => void;
  /** A top-up or a cash-out is being sent. */
  busy: boolean;
  /** Opens one of the wallet's own pages (WalletLiveTools.tsx). */
  openTool: (tool: WalletTool) => void;
  /** Runs `then` once the legal name and this device are there (the setup first). */
  ready: (then: () => void) => void;
  /** The setup's legal-name step on its own. */
  setupName: () => void;
  /** Opens the state of one cash-out (from the history). */
  showCashOut: (cashOut: CashOut) => void;
  /** Shows one message over the page, with "Close". */
  say: (text: string) => void;
};

export const WalletLiveCtx = createContext<WalletLive | null>(null);

/** The real wallet, or null on /demo, where the screens show the design's values. */
export const useWalletLive = () => useContext(WalletLiveCtx);
