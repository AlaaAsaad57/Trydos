// The real wallet around a design screen, for the live tests of the wallet
// screens: the nav shell with key-as-word translation, and a fake WalletLive.
import React from "react";
import { render } from "@testing-library/react";
import { vi } from "vitest";
import { NavCtx } from "components/DemoApp1/screenNav";
import { WalletLiveCtx, type WalletLive } from "components/DemoApp1/walletLiveContext";

// jsdom has no ResizeObserver; the wallet page measures its cards with one.
if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

/** The ends of the lists on show, watched by the page. `reachEnd()` scrolls to them. */
const watched = new Set<{ node: Element; tell: (entries: any[]) => void }>();
globalThis.IntersectionObserver = class {
  mine: { node: Element; tell: (entries: any[]) => void }[] = [];
  constructor(private tell: (entries: any[]) => void) {}
  observe(node: Element) {
    const one = { node, tell: this.tell };
    this.mine.push(one);
    watched.add(one);
  }
  unobserve() {}
  disconnect() {
    this.mine.forEach((one) => watched.delete(one));
  }
} as unknown as typeof IntersectionObserver;

export const reachEnd = () =>
  [...watched].forEach(({ node, tell }) => tell([{ isIntersecting: true, target: node }]));

export const fakeLive = (over: Partial<WalletLive> = {}): WalletLive =>
  ({
    loading: false,
    notice: null,
    balances: [],
    cards: [],
    entriesFor: () => [],
    cashOutMax: () => "100.50",
    hasMore: () => false,
    loadMore: async () => {},
    profile: {
      client_number: "1000708",
      client_number_display: "100-0708",
      legal_name_masked: "Al** As***",
      legal_name_status: "self_declared",
      legal_name_script: "latin",
      legal_name_locked: true,
      phone_masked: "+963 9** *** 512",
    },
    link: null,
    devices: [],
    deviceId: null,
    trusted: true,
    reload: async () => {},
    reloadLink: async () => null,
    setProfile: () => {},
    receiptFor: () => null,
    topUp: vi.fn(),
    cashOut: vi.fn(),
    openLink: vi.fn(),
    busy: false,
    openTool: vi.fn(),
    ready: (then: () => void) => then(),
    setupName: vi.fn(),
    showCashOut: vi.fn(),
    say: vi.fn(),
    ...over,
  }) as unknown as WalletLive;

export function inWallet(ui: React.ReactNode, live: WalletLive | null) {
  return render(
    <NavCtx.Provider
      value={{
        shown: "settings/wallet",
        navigate: vi.fn(),
        back: vi.fn(),
        locale: "sy-en",
        t: (key: string) => key,
        barShrink: {} as any,
      }}
    >
      <WalletLiveCtx.Provider value={live}>{ui}</WalletLiveCtx.Provider>
    </NavCtx.Provider>,
  );
}

