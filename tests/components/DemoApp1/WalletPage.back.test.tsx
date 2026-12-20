// The back arrow of the real wallet page (components/DemoApp1/WalletPage.tsx).
//
// Seen on staging (owner, 2026-12-20): Settings → wallet → back → Settings →
// back → the wallet again, round and round. The wallet's back pushed a new
// Settings entry, and Settings' own back is a history back, which went to the
// wallet. Now the wallet steps back to the Settings it came from, and
// replaces itself with Settings when it was opened some other way.
import React from "react";
import { act, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "store";
import { routerSpies, setRoute } from "../../mocks/nextNavigation";
import WalletPage from "components/DemoApp1/WalletPage";
import WalletLinkCard from "components/setting/WalletLinkCard";

vi.mock("components/DemoApp1/walletLive", () => ({
  WalletLiveProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
// A stand-in for the wallet screen: only its back arrow.
vi.mock("components/DemoApp1/screens/WalletScreen", async () => {
  const { useDemoNav } = await import("components/DemoApp1/screenNav");
  return {
    default: () => {
      const { back } = useDemoNav();
      return <button data-pw="wallet-back" onClick={back} />;
    },
  };
});
vi.mock("components/DemoApp1/keyboard/DemoKeyboard", () => ({ default: () => null }));

const q = (pw: string) => document.querySelector(`[data-pw="${pw}"]`) as HTMLElement | null;

afterEach(() => {
  act(() => useAppStore.setState({ lastPathname: null, userProfile: null }));
});

describe("the wallet's back arrow", () => {
  it("steps back to Settings when the wallet was opened from Settings", () => {
    setRoute({ params: { lang: "sy-en" } });
    act(() => useAppStore.setState({ lastPathname: "/sy-en/settings" }));
    render(<WalletPage dictionary={{} as any} verified />);

    fireEvent.click(q("wallet-back")!);
    expect(routerSpies.back, "the back arrow did not step back to Settings").toHaveBeenCalled();
    expect(
      routerSpies.push,
      "the back arrow pushed a new Settings entry, so Settings' back returns to the wallet",
    ).not.toHaveBeenCalled();
  });

  it("puts Settings in the wallet's place when the wallet was opened another way", () => {
    setRoute({ params: { lang: "sy-en" } });
    render(<WalletPage dictionary={{} as any} verified />);

    fireEvent.click(q("wallet-back")!);
    expect(routerSpies.replace, "the back arrow did not put Settings in the wallet's place").toHaveBeenCalledWith(
      "/sy-en/settings",
    );
    expect(routerSpies.push, "the back arrow added a history entry on top of the wallet").not.toHaveBeenCalled();
    expect(routerSpies.back, "the back arrow left the site's history for a page it did not come from").not.toHaveBeenCalled();
  });
});

describe("the wallet card on Settings", () => {
  it("remembers Settings as the page the wallet was opened from", () => {
    setRoute({ params: { lang: "sy-en" }, pathname: "/sy-en/settings" });
    act(() => useAppStore.setState({ userProfile: { phone: "963900000000" } as any }));
    render(<WalletLinkCard isRtl={false} language="en" country="sy" />);

    fireEvent.click(q("settings-wallet-card")!);
    expect(routerSpies.push, "the card did not open the wallet").toHaveBeenCalledWith("/sy-en/settings/wallet");
    expect(useAppStore.getState().lastPathname, "the card did not remember Settings for the wallet's back arrow").toBe(
      "/sy-en/settings",
    );
  });
});
