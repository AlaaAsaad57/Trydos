// The real wallet page (components/DemoApp1/WalletPage.tsx) is for verified
// shoppers only. A guest, or a shopper whose phone is not verified, never
// reaches the wallet: the page opens the site's login instead, and it starts
// no wallet call to the core backend.
import React from "react";
import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "store";
import { routerSpies, setRoute } from "../../mocks/nextNavigation";
import WalletPage from "components/DemoApp1/WalletPage";

// The wallet itself is out of scope here: a stand-in shows whether it was drawn.
vi.mock("components/DemoApp1/walletLive", () => ({
  WalletLiveProvider: ({ children }: { children: React.ReactNode }) => (
    <div data-pw="wallet-live">{children}</div>
  ),
}));
vi.mock("components/DemoApp1/screens/WalletScreen", () => ({ default: () => null }));
vi.mock("components/DemoApp1/keyboard/DemoKeyboard", () => ({ default: () => null }));

const wallet = () => document.querySelector('[data-pw="wallet-live"]');
const draw = (verified: boolean) => render(<WalletPage dictionary={{} as any} verified={verified} />);

afterEach(() => {
  act(() => useAppStore.setState({ loginOpen: false, shouldAuthinticated: null, userProfile: null, isNavigating: null }));
});

describe("the wallet page is for verified shoppers only", () => {
  it("opens the login for a guest and draws no wallet", () => {
    setRoute({ params: { lang: "sy-en" } });
    draw(false);
    expect(wallet(), "a guest reached the wallet (its core backend calls start with it)").toBeNull();
    expect(useAppStore.getState().loginOpen, "the login did not open for a guest").toBe(true);
  });

  it("draws the wallet for a verified shopper, with no login", () => {
    draw(true);
    expect(wallet(), "a verified shopper did not get the wallet").not.toBeNull();
    expect(useAppStore.getState().loginOpen, "the login opened for a verified shopper").toBe(false);
  });

  it("draws the wallet once the guest signs in on the page", () => {
    draw(false);
    act(() => useAppStore.setState({ userProfile: { is_phone_verified: 1 } }));
    expect(wallet(), "the wallet did not show after the sign-in").not.toBeNull();
  });

  it("goes back to Settings when the guest closes the login", () => {
    setRoute({ params: { lang: "sy-en" } });
    draw(false);
    act(() => useAppStore.setState({ loginOpen: false }));
    expect(routerSpies.push, "closing the login left the guest on an empty wallet page").toHaveBeenCalledWith(
      "/sy-en/settings",
    );
    // The login's history clean-up (SearchParamUpdater) calls history.back()
    // unless a navigation is marked, and that back() cancels the push.
    expect(
      useAppStore.getState().isNavigating,
      "the way back to Settings is not marked, so the login's history clean-up cancels it",
    ).toEqual({ is_settings: true });
  });

  it("closes the wallet when the session is lost on the page", () => {
    draw(true);
    act(() => useAppStore.setState({ userProfile: { is_phone_verified: 0 } }));
    expect(wallet(), "the wallet stayed open after the shopper became a guest").toBeNull();
  });

  it("does not open the login over another sign-in prompt", () => {
    act(() => useAppStore.setState({ shouldAuthinticated: "expired" }));
    draw(false);
    expect(useAppStore.getState().loginOpen, "the login opened over the session-expired prompt").toBe(false);
  });
});
