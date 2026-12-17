// The wallet in Arabic and Kurdish is drawn right to left: the page, and the
// sheets, which are in a portal on <body> outside the page.
import React from "react";
import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "store";
import { setRoute } from "../../mocks/nextNavigation";
import WalletPage from "components/DemoApp1/WalletPage";
import { DirCtx } from "components/DemoApp1/screenNav";
import { Layer } from "components/DemoApp1/ui";

// The wallet itself is out of scope here: a stand-in marks where it is drawn.
vi.mock("components/DemoApp1/walletLive", () => ({
  WalletLiveProvider: ({ children }: { children: React.ReactNode }) => (
    <div data-pw="wallet-live">{children}</div>
  ),
}));
vi.mock("components/DemoApp1/screens/WalletScreen", () => ({ default: () => null }));
vi.mock("components/DemoApp1/keyboard/DemoKeyboard", () => ({ default: () => null }));

/** The direction the wallet stand-in is drawn in, from its nearest `dir`. */
const walletDir = () =>
  document.querySelector('[data-pw="wallet-live"]')?.closest("[dir]")?.getAttribute("dir") ?? "ltr";

afterEach(() => {
  act(() => useAppStore.setState({ loginOpen: false, shouldAuthinticated: null, userProfile: null }));
});

describe("the wallet page follows the language's direction", () => {
  it.each(["sy-ar", "sy-ku"])("is right to left in %s", (lang) => {
    setRoute({ params: { lang } });
    render(<WalletPage dictionary={{} as any} verified />);
    expect(walletDir(), `the wallet in ${lang} is not drawn right to left`).toBe("rtl");
  });

  it("stays left to right in English", () => {
    setRoute({ params: { lang: "sy-en" } });
    render(<WalletPage dictionary={{} as any} verified />);
    expect(walletDir(), "the wallet in English is not drawn left to right").toBe("ltr");
  });
});

describe("a sheet takes the page's direction", () => {
  it("is right to left under an RTL page, though it is in a portal on <body>", () => {
    render(
      <DirCtx.Provider value="rtl">
        <Layer testId="rtl-sheet">sheet</Layer>
      </DirCtx.Provider>,
    );
    const sheet = document.querySelector('[data-pw="rtl-sheet"]');
    expect(sheet, "the sheet was not drawn").not.toBeNull();
    expect(sheet?.closest("[dir]")?.getAttribute("dir"), "the sheet in an RTL wallet is not right to left").toBe(
      "rtl",
    );
  });

  it("sets no direction of its own on a left-to-right page", () => {
    render(<Layer testId="ltr-sheet">sheet</Layer>);
    const sheet = document.querySelector('[data-pw="ltr-sheet"]');
    expect(sheet, "the sheet was not drawn").not.toBeNull();
    expect(sheet?.closest("[dir]"), "a sheet on an LTR page got a direction of its own").toBeNull();
  });
});
