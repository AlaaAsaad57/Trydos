import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppScreenRow } from "components/DemoApp1/appScreenPaths";
import type { DemoDictionary } from "components/DemoApp/demoKeys";

// The URL the fake router reports.
const url = vi.hoisted(() => ({ pathname: "/sy-en/products/x" }));
const router = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  prefetch: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => url.pathname,
  useRouter: () => router,
  useParams: () => ({ lang: url.pathname.split("/")[1] }),
}));

// A screen stands in for the real ones: it names itself and has buttons that
// use the shell, the way a real screen does.
vi.mock("components/DemoApp1/AppScreenView", async () => {
  const { useDemoNav } = await import("components/DemoApp1/screenNav");
  return {
    default: function FakeScreen({ screen }: { screen: string }) {
      const { navigate, back, t } = useDemoNav();
      return (
        <div data-testid={`screen-${screen}`}>
          <p>{t("Profile")}</p>
          <button onClick={() => navigate("settings/profile/personal-info")}>
            to personal info
          </button>
          <button onClick={() => navigate("settings/wallet")}>to wallet</button>
          <button onClick={() => navigate("settings/orders/7")}>to order 7</button>
          <button onClick={back}>back</button>
        </div>
      );
    },
  };
});
vi.mock("components/DemoApp1/keyboard/DemoKeyboard", () => ({
  default: () => <div data-testid="drawn-keyboard" />,
}));
// The mount's code is its own chunk in the app. Here it is at hand at once, so
// these tests read what is drawn, not when a chunk arrives.
vi.mock("next/dynamic", async () => {
  const { default: ScreenMount } = await import("components/DemoApp1/ScreenMount");
  return { default: () => ScreenMount };
});

import AppScreens from "components/DemoApp1/AppScreens";
import { useAppStore } from "store";

const ROWS: AppScreenRow[] = [
  { path: "settings", screen: "settings" },
  { path: "settings/profile", screen: "settings/profile" },
  { path: "settings/profile/info", screen: "settings/profile/personal-info" },
];

const words = { Profile: "الملف الشخصي" } as unknown as DemoDictionary;

const page = <p data-testid="old-page">the old page</p>;

const mount = (pathname: string, rows: AppScreenRow[] = ROWS) => {
  url.pathname = pathname;
  return render(
    <AppScreens dictionary={words} rows={rows}>
      {page}
    </AppScreens>,
  );
};

/** The router moved to a new URL: the layout draws the mount again. */
const moveTo = (view: ReturnType<typeof render>, pathname: string) => {
  url.pathname = pathname;
  view.rerender(
    <AppScreens dictionary={words} rows={ROWS}>
      {page}
    </AppScreens>,
  );
};

beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  router.push.mockClear();
  router.replace.mockClear();
});

describe("the screen mount", () => {
  it("shows the old page on a path with no row, with no drawn keyboard", () => {
    mount("/sy-en/products/x");
    expect(
      screen.queryByTestId("old-page"),
      "a path with no row should show its old page",
    ).not.toBeNull();
    expect(
      document.querySelector('[data-pw="app-screens"]'),
      "no new screen should be drawn on an old page",
    ).toBeNull();
    expect(
      screen.queryByTestId("drawn-keyboard"),
      "old pages keep the phone's own keyboard (Stage 3 rules)",
    ).toBeNull();
  });

  it("draws the screen of a path with a row, in the page's words, instead of the page", () => {
    mount("/sy-ar/settings/profile");
    expect(
      screen.queryByTestId("screen-settings/profile"),
      "/settings/profile should draw the profile menu screen",
    ).not.toBeNull();
    expect(
      screen.queryByTestId("old-page")?.closest("[hidden]"),
      "the route's page should stay in the tree, hidden, so its guest redirect runs (S4-4)",
    ).not.toBeNull();
    expect(
      screen.queryByText("الملف الشخصي"),
      "the screen should get its words from the layout's dictionary",
    ).not.toBeNull();
    expect(
      document.querySelector('[data-pw="app-screens"]')?.getAttribute("dir"),
      "an Arabic page should draw the screen right to left (A-13)",
    ).toBe("rtl");
    expect(
      screen.queryByTestId("drawn-keyboard"),
      "the drawn keyboard should be there while a new screen shows",
    ).not.toBeNull();
  });

  it("draws the next screen on the tap and sends the router to its row's path", async () => {
    mount("/sy-en/settings/profile");
    fireEvent.click(screen.getByText("to personal info"));
    expect(
      screen.queryByTestId("screen-settings/profile/personal-info"),
      "personal info should show on the tap, before the URL moves",
    ).not.toBeNull();
    expect(
      router.push,
      "the URL should follow to personal info's old path (S4-1), with no scroll by the router",
    ).toHaveBeenCalledWith("/sy-en/settings/profile/info", { scroll: false });
  });

  it("leaves a screen that is off to the router, and shows the old page when the URL gets there", async () => {
    const view = mount("/sy-en/settings/profile");
    fireEvent.click(screen.getByText("to wallet"));
    expect(
      router.push,
      "the wallet (no row) should open its old page",
    ).toHaveBeenCalledWith("/sy-en/settings/wallet");
    expect(
      screen.queryByTestId("screen-settings/profile"),
      "the screen should stay until the old page is there, so nothing goes blank",
    ).not.toBeNull();
    act(() => moveTo(view, "/sy-en/settings/wallet"));
    await waitFor(() =>
      expect(
        screen.queryByTestId("old-page"),
        "the wallet's old page should show once the URL is there",
      ).not.toBeNull(),
    );
    expect(
      document.querySelector('[data-pw="app-screens"]'),
      "no new screen should be left over the old page",
    ).toBeNull();
  });

  it("goes up one level when a screen was opened straight, and to the old page when the level above is off", () => {
    mount("/sy-en/settings/profile/info");
    fireEvent.click(screen.getByText("back"));
    expect(
      router.replace,
      "back from personal info, opened by its link, should go to the profile menu's path",
    ).toHaveBeenCalledWith("/sy-en/settings/profile", { scroll: false });
    expect(
      screen.queryByTestId("screen-settings/profile"),
      "the profile menu should show at once",
    ).not.toBeNull();
  });

  // Item 3.4: the Settings screen is open to a guest. The level above it is
  // the profile tab, whose page sends a guest to the login.
  it("sends a guest home, not to the profile tab, when Settings was opened straight", () => {
    useAppStore.setState({ userProfile: { id: 5, phone: "0" } } as never);
    try {
      mount("/sy-en/settings/preferences", [
        ...ROWS,
        { path: "settings/preferences", screen: "settings/preferences" },
      ]);
      fireEvent.click(screen.getByText("back"));
      expect(
        router.replace,
        "back on Settings sent a guest to the profile tab, which leads to the login",
      ).not.toHaveBeenCalledWith("/sy-en/settings", { scroll: false });
      expect(
        router.replace,
        "back on Settings, opened by its link, did not send a guest to the home page",
      ).toHaveBeenCalledWith("/sy-en");
    } finally {
      useAppStore.setState({ userProfile: null } as never);
    }
  });

  it("sends a signed-in shopper from Settings up to the profile tab", () => {
    useAppStore.setState({ userProfile: { id: 5, phone: "+963912345678" } } as never);
    try {
      mount("/sy-en/settings/preferences", [
        ...ROWS,
        { path: "settings/preferences", screen: "settings/preferences" },
      ]);
      fireEvent.click(screen.getByText("back"));
      expect(
        router.replace,
        "back on Settings did not send a signed-in shopper to the profile tab",
      ).toHaveBeenCalledWith("/sy-en/settings", { scroll: false });
    } finally {
      useAppStore.setState({ userProfile: null } as never);
    }
  });

  // Stage 7e part 3 (FR-3, AC-3): the list and one order are screens of the mount.
  it("list → order → back slides inside the mount with no page load", () => {
    const historyBack = vi.spyOn(window.history, "back").mockImplementation(() => {});
    mount("/sy-en/settings/orders", [...ROWS, { path: "settings/orders", screen: "settings/orders" }]);
    expect(
      screen.queryByTestId("screen-settings/orders"),
      "the orders list should be drawn by the mount",
    ).not.toBeNull();

    fireEvent.click(screen.getByText("to order 7"));
    expect(
      screen.queryByTestId("screen-settings/orders/7"),
      "the order should show on the tap, inside the mount",
    ).not.toBeNull();
    expect(
      router.push,
      "the URL should follow to the order's path the mount's way (no page load, no router scroll)",
    ).toHaveBeenCalledWith("/sy-en/settings/orders/7", { scroll: false });

    fireEvent.click(within(screen.getByTestId("screen-settings/orders/7")).getByText("back"));
    expect(
      screen.queryByTestId("screen-settings/orders"),
      "back from the order should show the list again at once",
    ).not.toBeNull();
    expect(historyBack, "back should go through the browser's history, as on every new screen").toHaveBeenCalled();
    expect(
      screen.queryByTestId("old-page")?.closest("[hidden]"),
      "the old page should stay hidden: no page was loaded",
    ).not.toBeNull();
  });

  it("opens the next screen when the URL moves without a tap (a bar tab, a link, the browser's back)", async () => {
    const view = mount("/sy-en/products/x");
    act(() => moveTo(view, "/sy-en/settings"));
    await waitFor(() =>
      expect(
        screen.queryByTestId("screen-settings"),
        "the Profile tab's push to /settings should draw the profile tab",
      ).not.toBeNull(),
    );
    expect(
      screen.queryByTestId("old-page")?.closest("[hidden]"),
      "the page should be hidden under the profile tab",
    ).not.toBeNull();
  });
});
