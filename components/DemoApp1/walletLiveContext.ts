"use client";

import { createContext, useContext } from "react";
import type { WalletCurrency } from "../DemoApp/demoWallet";
import type { WalletData } from "./useWalletData";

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
};

export const WalletLiveCtx = createContext<WalletLive | null>(null);

/** The real wallet, or null on /demo, where the screens show the design's values. */
export const useWalletLive = () => useContext(WalletLiveCtx);
