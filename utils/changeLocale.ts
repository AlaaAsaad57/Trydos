import { useAppStore } from "store";
import { fetchData } from "utils/fetchData";
import { STARTER_SETTINGS } from "utils/endpointConfig";
import { normaliseStartingSettings } from "utils/startingSettings";
import { REQUESTS_DATA } from "utils/Requests";
import { setLocaizationCookies } from "utils/cookies/cookie-manager";
import { isValidPhone } from "utils/phone";

/**
 * The code that changes the app's country and language (item 3.4 of
 * UI-MIGRATION-MISSING-FEATURES.md). It has no UI of its own: any screen can
 * call it, for a guest and for a signed-in shopper.
 *
 * Today the old pages `settings/countries` and `settings/languages` call it.
 * The designed pickers will call the same functions when they arrive.
 *
 * A change always ends in ONE full page load on the new locale. The URL
 * segment (`sy-en`) is the source of the locale for every server read, so a
 * move inside the page would keep the old country's data on screen.
 */

/** The session key of the start-up settings (the spelling is the app's). */
const SETTINGS_KEY = "starttingSetting";

/**
 * The settings page a shopper may open, after the locale part.
 *
 * `settings` is the profile tab: it needs an account, and its page sends a
 * guest to the login. `settings/preferences` is the Settings screen, which is
 * open to everyone. So a guest goes there, and never round to the login.
 *
 * A guest has a numeric id too: only the phone tells them apart.
 */
export const settingsHomeFor = (phone: unknown): string =>
  isValidPhone(phone as string | number | null) ? "settings" : "settings/preferences";

/** The same page as a URL, for the shopper in the store right now. */
export const settingsHomePath = (locale: string): string =>
  `/${locale}/${settingsHomeFor(useAppStore.getState().userProfile?.phone)}`;

/**
 * Saves a new country: the cookies first, then the start-up settings of that
 * country (currency, ways to pay, order statuses) in the store and the
 * session. The settings request goes to the market backend and already reads
 * the new cookie.
 *
 * It throws when the settings do not come: the caller stays on the page and
 * reports it. The cookies are written by then, as before this file.
 */
export async function saveCountry(iso: string, language: string): Promise<void> {
  setLocaizationCookies(iso.toLowerCase(), language);
  const response = await fetchData({
    url: STARTER_SETTINGS,
    reqTitle: REQUESTS_DATA.GET_STARTER_SETTINGS,
    method: "GET",
    server: "market",
    useCached: true,
  });
  if (!response.success) throw new Error(response.message);
  // The same normalisation as the boot service: this is a writer of the
  // store and of the session copy.
  const settings = normaliseStartingSettings(response.data);
  sessionStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  useAppStore.getState().setSettings(settings);
}

/**
 * Saves a new language: the cookies, and the session copy of the start-up
 * settings goes, because its texts are in the old language.
 */
export function saveLanguage(language: string): void {
  // No country: the country cookie stays as it is.
  setLocaizationCookies(null, language);
  sessionStorage.removeItem(SETTINGS_KEY);
}

/** Changes the country, then loads the shopper's settings page in it. */
export async function changeCountry(iso: string, language: string): Promise<void> {
  await saveCountry(iso, language);
  window.location.pathname = settingsHomePath(`${iso.toLowerCase()}-${language}`);
}

/** Changes the language, then loads the shopper's settings page in it. */
export function changeLanguage(country: string, language: string): void {
  saveLanguage(language);
  window.location.href = settingsHomePath(`${country}-${language}`);
}
