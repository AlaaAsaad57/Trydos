import { describe, expect, it } from "vitest";
import {
  APP_SCREENS,
  appHrefFor,
  appScreenFromPath,
  isAppScreenOn,
  needsAccount,
  type AppScreenRow,
} from "components/DemoApp1/appScreenPaths";
import { APP_SCREEN_VIEWS } from "components/DemoApp1/AppScreenView";

// A table like the one a stage writes: two profile rows, one on a path that
// differs from the screen's name (S4-1).
const ROWS: AppScreenRow[] = [
  { path: "settings", screen: "settings" },
  { path: "settings/profile/info", screen: "settings/profile/personal-info" },
];

describe("the path table of the screen mount", () => {
  it("gives the screen of a path that has a row, in any locale", () => {
    expect(
      appScreenFromPath("/sy-en/settings", ROWS),
      "/sy-en/settings should draw the profile tab",
    ).toBe("settings");
    expect(
      appScreenFromPath("/iq-ar/settings/profile/info/", ROWS),
      "an Arabic path with an end slash should still draw personal info",
    ).toBe("settings/profile/personal-info");
  });

  it("gives no screen for a path with no row, so its old page shows", () => {
    expect(
      appScreenFromPath("/sy-en/settings/wallet", ROWS),
      "the wallet has no row yet, so its old page should show",
    ).toBeNull();
    expect(
      appScreenFromPath("/sy-en/settings/profile/personal-info", ROWS),
      "the demo name of a screen is not its app path (S4-1)",
    ).toBeNull();
    expect(
      appScreenFromPath("/sy-en", ROWS),
      "the home page has no row, so the old home shows",
    ).toBeNull();
  });

  it("gives the row's path for a screen that is on, and the old path for one that is off", () => {
    expect(
      appHrefFor("sy-en", "settings/profile/personal-info", ROWS),
      "personal info should open on its old path (S4-1)",
    ).toBe("/sy-en/settings/profile/info");
    expect(
      appHrefFor("sy-ar", "settings/wallet", ROWS),
      "the wallet, still off, should open its old page",
    ).toBe("/sy-ar/settings/wallet");
    expect(
      appHrefFor("sy-en", "home", ROWS),
      "Home should open the home page, not /home",
    ).toBe("/sy-en");
  });

  it("knows which screens are on", () => {
    expect(isAppScreenOn("settings", ROWS), "the profile tab has a row").toBe(true);
    expect(isAppScreenOn("settings/wallet", ROWS), "the wallet has no row").toBe(false);
  });

  it("has a lazy view for every screen in the table, so no turned-on path draws nothing", () => {
    expect(
      APP_SCREENS.map((row) => row.screen).filter((key) => !APP_SCREEN_VIEWS[key]),
      "these screens have a row in appScreenPaths.ts but no entry in AppScreenView.tsx",
    ).toEqual([]);
  });

  // Stage 7e part 3 (OQ-1, F-1): one order's details is an id row.
  it("an order's details path shows the order screen with its id", () => {
    expect(
      appScreenFromPath("/sy-en/settings/orders"),
      "the orders list should be a screen of the mount",
    ).toBe("settings/orders");
    expect(
      appScreenFromPath("/sy-en/settings/orders/SA8881I5RWWFWDBB"),
      "an order's path should draw the order screen, keyed by its path",
    ).toBe("settings/orders/SA8881I5RWWFWDBB");
    expect(
      isAppScreenOn("settings/orders/SA8881I5RWWFWDBB"),
      "an order's details should count as a screen that is on",
    ).toBe(true);
    expect(
      appHrefFor("sy-ar", "settings/orders/SA8881I5RWWFWDBB"),
      "an order's details should open on its own path",
    ).toBe("/sy-ar/settings/orders/SA8881I5RWWFWDBB");
  });

  it("an order id with any characters but `/` shows the order screen", () => {
    for (const id of ["123", "grp-1", "a%20b", "x&y=1", "%E0%A4%A"]) {
      expect(
        appScreenFromPath(`/sy-en/settings/orders/${id}`),
        `the order id "${id}" should still reach the order screen (never a blank page)`,
      ).toBe(`settings/orders/${id}`);
    }
  });

  it("a deeper path under orders shows no screen", () => {
    expect(
      appScreenFromPath("/sy-en/settings/orders/1/x"),
      "a path one level under an order is not the order screen",
    ).toBeNull();
    expect(
      appScreenFromPath("/sy-en/settings/orders/1", ROWS),
      "a table without the orders list has no order details either",
    ).toBeNull();
  });

  it("has each path and each screen in one row only", () => {
    const twice = (values: string[]) =>
      values.filter((value, i) => values.indexOf(value) !== i);
    expect(
      twice(APP_SCREENS.map((row) => row.path)),
      "a path with two rows would draw whichever comes first",
    ).toEqual([]);
    expect(
      twice(APP_SCREENS.map((row) => row.screen)),
      "a screen with two paths would get a URL from the first row only",
    ).toEqual([]);
  });
});

// Item 3.4: Settings is the one settings screen a guest may open.
describe("the settings screens that need an account", () => {
  it("counts the profile tab and the screens under it", () => {
    expect(needsAccount("settings"), "the profile tab should need an account").toBe(true);
    expect(
      needsAccount("settings/profile/personal-info"),
      "personal info should need an account",
    ).toBe(true);
  });

  it("does not count Settings itself, nor a screen outside the profile", () => {
    expect(
      needsAccount("settings/preferences"),
      "the Settings screen is open to a guest, so it should not need an account",
    ).toBe(false);
    expect(needsAccount("home"), "the home page should not need an account").toBe(false);
  });
});
