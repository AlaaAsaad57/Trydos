// The code that changes the app's country and language, with no UI
// (utils/changeLocale.ts, item 3.4 of UI-MIGRATION-MISSING-FEATURES.md).
//
// The market backend (the start-up settings request), the cookie writer and
// the store are replaced.
import { beforeEach, describe, expect, it, vi } from "vitest";

const io = vi.hoisted(() => ({
  fetchData: vi.fn(),
  setLocaizationCookies: vi.fn(),
  setSettings: vi.fn(),
  state: { userProfile: null as null | { id: number; phone: string } },
}));

vi.mock("utils/fetchData", () => ({ fetchData: io.fetchData }));
vi.mock("utils/cookies/cookie-manager", () => ({
  setLocaizationCookies: io.setLocaizationCookies,
}));
vi.mock("store", () => ({
  useAppStore: {
    getState: () => ({ userProfile: io.state.userProfile, setSettings: io.setSettings }),
  },
}));

import {
  saveCountry,
  saveLanguage,
  settingsHomeFor,
  settingsHomePath,
} from "utils/changeLocale";
import { normaliseStartingSettings } from "utils/startingSettings";

const SESSION_KEY = "starttingSetting";

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  io.state.userProfile = null;
});

describe("the settings page a shopper lands on after a change (item 3.4)", () => {
  it.each([
    ["a guest, whose phone is 0", "0"],
    ["a guest with no phone", null],
    ["a shopper whose profile is not known yet", undefined],
  ])("sends %s to the Settings screen, which has no login gate", (_who, phone) => {
    expect(
      settingsHomeFor(phone),
      "a guest was sent to the profile tab, whose page sends them on to the login",
    ).toBe("settings/preferences");
  });

  it("sends a signed-in shopper to the profile tab, as before", () => {
    expect(
      settingsHomeFor("+963912345678"),
      "a shopper with a real phone was not sent to the profile tab",
    ).toBe("settings");
  });

  it("builds the URL from the shopper in the store and the new locale", () => {
    io.state.userProfile = { id: 7, phone: "0" };
    expect(
      settingsHomePath("iq-ar"),
      "a guest's URL after a change is not the Settings screen of the new locale",
    ).toBe("/iq-ar/settings/preferences");

    io.state.userProfile = { id: 7, phone: "+963912345678" };
    expect(
      settingsHomePath("iq-ar"),
      "a signed-in shopper's URL after a change is not the profile tab of the new locale",
    ).toBe("/iq-ar/settings");
  });
});

describe("saving a new country (saveCountry)", () => {
  it("writes the cookies first, then stores the new country's start-up settings from the market backend", async () => {
    const data = { currencies: [{ code: "IQD" }] };
    io.fetchData.mockResolvedValue({ success: true, data });

    await saveCountry("IQ", "ar");

    expect(
      io.setLocaizationCookies,
      "the country cookie was not written in lower case with the page's language",
    ).toHaveBeenCalledWith("iq", "ar");
    expect(
      io.setLocaizationCookies.mock.invocationCallOrder[0],
      "the settings request left before the new country's cookie was written, so it read the old country",
    ).toBeLessThan(io.fetchData.mock.invocationCallOrder[0]);
    expect(
      io.fetchData.mock.calls[0][0].server,
      "the start-up settings were not asked from the market backend",
    ).toBe("market");

    const expected = normaliseStartingSettings(data);
    expect(
      io.setSettings,
      "the store did not get the new country's settings",
    ).toHaveBeenCalledWith(expected);
    expect(
      JSON.parse(sessionStorage.getItem(SESSION_KEY) as string),
      "the session copy of the settings is not the new country's",
    ).toEqual(JSON.parse(JSON.stringify(expected)));
  });

  it("throws and stores nothing when the market backend refuses the settings", async () => {
    io.fetchData.mockResolvedValue({ success: false, message: "down" });

    await expect(
      saveCountry("iq", "ar"),
      "a refused settings request did not stop the country change",
    ).rejects.toThrow("down");
    expect(io.setSettings, "settings were stored after a refused request").not.toHaveBeenCalled();
    expect(
      sessionStorage.getItem(SESSION_KEY),
      "a session copy was written after a refused request",
    ).toBeNull();
  });
});

describe("saving a new language (saveLanguage)", () => {
  it("writes the language cookies only, and drops the session copy in the old language", () => {
    sessionStorage.setItem(SESSION_KEY, "{}");

    saveLanguage("tr");

    expect(
      io.setLocaizationCookies,
      "the language cookies were not written, or the country cookie was touched",
    ).toHaveBeenCalledWith(null, "tr");
    expect(
      sessionStorage.getItem(SESSION_KEY),
      "the settings copy in the old language was kept",
    ).toBeNull();
  });
});
