import type {
  DemoOrderScreen,
  DemoScreen,
  DemoStaticScreen,
} from "../DemoApp/demoRoutes";

/**
 * A screen the mount can draw: a screen with a fixed key, or one order's
 * details, whose key is its path (`settings/orders/<order_group_id>`).
 */
export type AppScreen = DemoStaticScreen | DemoOrderScreen;

/**
 * The paths of the real app that a new screen owns (UI-MIGRATION-PLAN.md,
 * "The screen mount").
 *
 * One row per path. `path` is the URL after the locale part (no leading
 * slash); `screen` is the screen's key in AppScreenView. The screen mount
 * (AppScreens) draws the screen on its path. A path with no row shows its
 * old page, as before.
 *
 * To turn a screen on, a stage:
 *  1. adds its row here;
 *  2. makes that path's `page.tsx` render nothing (the mount draws the
 *     screen, not the page). The page may still redirect, for example a
 *     guest to the login (S4-4).
 *
 * Only exact paths match, except the id rows (APP_ID_SCREENS: one order's
 * details). A screen with no row here (for example the chat
 * before Stage 6) still has a URL: appHrefFor gives its old path.
 */
export type AppScreenRow = { path: string; screen: DemoStaticScreen };

export const APP_SCREENS: readonly AppScreenRow[] = [
  // Stage 6 (lane B): the chat. One chat's screens carry `?id=` (chat/chatPaths.ts).
  { path: "chat", screen: "chat" },
  { path: "chat/conversation", screen: "chat/conversation" },
  { path: "chat/contact", screen: "chat/contact" },
  { path: "chat/call", screen: "chat/call" },
  // Profile (Stage 4). Old paths where an old page existed (S4-1).
  { path: "settings", screen: "settings" },
  { path: "settings/profile", screen: "settings/profile" },
  { path: "settings/profile/info", screen: "settings/profile/personal-info" },
  { path: "settings/profile/size", screen: "settings/profile/body" },
  { path: "settings/profile/picture", screen: "settings/photo" },
  { path: "settings/profile/address", screen: "settings/profile/address" },
  { path: "settings/profile/address/new", screen: "settings/profile/address/new" },
  { path: "settings/profile/client-info", screen: "settings/profile/client-info" },
  { path: "settings/client-id", screen: "settings/client-id" },
  { path: "settings/preferences", screen: "settings/preferences" },
  // Wallet (Stage 5). The screen keeps its mock data (A-17).
  { path: "settings/wallet", screen: "settings/wallet" },
  // The bag, the checkout and the purchase done (Stage 7d).
  { path: "cart", screen: "cart" },
  { path: "cart/checkout", screen: "cart/checkout" },
  { path: "cart/done", screen: "cart/done" },
  // The orders list (Stage 7e part 3). One order's details is an id row (below).
  { path: "settings/orders", screen: "settings/orders" },
];

/**
 * The id rows (Stage 7e part 3, OQ-1): a path that is one of these, plus
 * exactly one more non-empty segment, shows a screen whose key is the path
 * itself (`settings/orders/123`). The segment is not judged here: any order
 * id reaches the details screen, and an id with no order is that screen's
 * "Order Not Found". A deeper path (`settings/orders/1/x`) shows no screen.
 *
 * An id row works only while its own path has a row in the table, so a test
 * table without the list has no details either.
 */
export const APP_ID_SCREENS: readonly DemoStaticScreen[] = ["settings/orders"];

/**
 * The one settings screen a guest may open: Settings itself (item 3.4 of
 * UI-MIGRATION-MISSING-FEATURES.md), where the country and the language
 * change. Its page has no login gate.
 */
export const GUEST_SETTINGS_SCREEN: DemoStaticScreen = "settings/preferences";

/**
 * True for a settings screen that needs an account: the profile tab and
 * everything under it, but not Settings itself. The page of such a screen
 * sends a guest to the login (S4-4).
 */
export const needsAccount = (screen: DemoScreen): boolean =>
  (screen === "settings" || screen.startsWith("settings/")) &&
  screen !== GUEST_SETTINGS_SCREEN;

/** The path without the locale part, without slashes at the ends. */
const afterLocale = (pathname: string): string =>
  pathname.split("/").filter(Boolean).slice(1).join("/");

/** The id key of a path (`settings/orders/123`), or null. */
function idScreenOf(
  path: string,
  rows: readonly AppScreenRow[],
): DemoOrderScreen | null {
  for (const base of APP_ID_SCREENS) {
    if (!path.startsWith(`${base}/`)) continue;
    const id = path.slice(base.length + 1);
    if (!id || id.includes("/")) continue;
    if (!rows.some((row) => row.path === base)) continue;
    return path as DemoOrderScreen;
  }
  return null;
}

/** The screen a URL shows, or null when the path shows an old page. */
export function appScreenFromPath(
  pathname: string,
  rows: readonly AppScreenRow[] = APP_SCREENS,
): AppScreen | null {
  const path = afterLocale(pathname);
  return (
    rows.find((row) => row.path === path)?.screen ?? idScreenOf(path, rows)
  );
}

/** True when the screen is turned on: it has a row, or an id row takes it. */
export const isAppScreenOn = (
  screen: DemoScreen,
  rows: readonly AppScreenRow[] = APP_SCREENS,
): screen is AppScreen =>
  rows.some((row) => row.screen === screen) ||
  idScreenOf(screen, rows) !== null;

/** True for a key of an id row: one order's details. */
export const isIdScreen = (
  screen: string | null,
): screen is DemoOrderScreen =>
  screen !== null && idScreenOf(screen, APP_SCREENS) !== null;

/** The id in an id key (`settings/orders/123` → `123`), as written in the path. */
export const idOfScreen = (screen: DemoOrderScreen): string =>
  screen.slice(screen.lastIndexOf("/") + 1);

/**
 * The URL of a screen, under a locale segment such as `sy-en`. A screen with
 * a row goes to its row's path. Any other screen goes to the path with its
 * own name (Home to the home page), which is its old page.
 */
export function appHrefFor(
  locale: string,
  screen: DemoScreen,
  rows: readonly AppScreenRow[] = APP_SCREENS,
): string {
  const row = rows.find((r) => r.screen === screen);
  if (row) return `/${locale}/${row.path}`;
  return screen === "home" ? `/${locale}` : `/${locale}/${screen}`;
}
