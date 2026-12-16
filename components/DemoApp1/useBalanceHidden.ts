"use client";

import { useSyncExternalStore } from "react";

/** The shopper's choice at the eye of the wallet page, kept in this browser. */
const KEY = "wallet-balance-hidden";

const listeners = new Set<() => void>();

function subscribe(tell: () => void) {
  listeners.add(tell);
  // The wallet open in another tab follows.
  window.addEventListener("storage", tell);
  return () => {
    listeners.delete(tell);
    window.removeEventListener("storage", tell);
  };
}

/** True while the balances are stars, and the eye's tap. */
export function useBalanceHidden() {
  const hidden = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(KEY) === "1",
    () => false,
  );
  const toggle = () => {
    if (hidden) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, "1");
    listeners.forEach((tell) => tell());
  };
  return { hidden, toggle };
}
