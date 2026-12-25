// The small shared helpers, driven directly.
//
// This file is imported by 115 others, and one of its functions — GetImageUrl —
// is called from 219 places. Nothing here had a test, so a change to any of them
// was silently a change to every product card, address line and filter link in
// the app. That reach is the reason these are worth pinning, not their size.
//
// Picked by how often each one is actually called, biggest first. The ones left
// out either ask the browser for a permission (requestPermissions) or render
// (FlagIcon) — those belong with the tests that stand a browser or a network up,
// not here. (`fetchCountries` was left out because nothing in the app called it;
// it has since been deleted.)
//
// `getCurrency` is here even though it makes a request, because the request
// itself is stood in and what is being pinned is the shape it reads back: which
// of two reply shapes holds the exchange rate every price on the site is
// converted with.
//
// Several tests below say what the code used to do before it was fixed. That
// sentence is the point of them: it turns a regression into the same failure
// message somebody has already read once.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The translator is stood in, and it wraps every word it is asked for in
// brackets. The real one hands back the English key whenever the page is not in
// another language, so "this word was translated" and "this word was written in
// English and never translated" come out identical — and telling those two
// apart is exactly what the date tests below are for. The brackets make the
// difference visible in the result itself.
//
// Do not import "utils/functions" into this file. Importing it before
// "utils/tinyUtils" resolves the module under a second name and the stand-in
// stops reaching the code under test, with no error to say so.
//
// The error reporter is stood in beside it. The real one reads the store and
// the cookies and hands the fault to the reporting service, none of which a
// test wants; the currency tests below assert on whether it was reached.
//
// Its spy is built with `vi.hoisted` rather than imported back, for the reason
// in the paragraph above: importing "utils/functions" here is what breaks the
// stand-in. `vi.hoisted` hands the same function to the factory and to the
// tests without anyone importing the module.
const logErrorSpy = vi.hoisted(() => vi.fn());

vi.mock("utils/functions", async (importOriginal) => {
  const actual = await importOriginal<Record<string, any>>();
  return {
    ...actual,
    translateFunction: vi.fn((key: string) => `[${key}]`),
    LogError: logErrorSpy,
  };
});

// The request helper is stood in whole, so nothing here reaches a network. See
// tests/mocks/fetchData.ts. The stand-in has to be pulled in inside the factory:
// vi.mock is lifted above the imports, so a name imported below is not ready yet
// when this runs.
vi.mock("utils/fetchData", async () => {
  const { makeFetchDataMock } = await import("../mocks/fetchData");
  return makeFetchDataMock();
});

// Logout wipes the PostHog identity. The real reset loads posthog-js; the
// logout tests below only need to see that it was asked for.
const posthogResetSpy = vi.hoisted(() => vi.fn());
vi.mock("utils/posthog", async (importOriginal) => {
  const actual = await importOriginal<Record<string, any>>();
  return { ...actual, posthogReset: posthogResetSpy };
});

import { fetchData } from "utils/fetchData";
import { GA_GLOBAL_SCREEN } from "utils/GAEvents";
import { REQUESTS_DATA } from "utils/Requests";
import {
  buildParamsFromFilters,
  DetectScreen,
  DisableScroll,
  EnableScroll,
  findVariation,
  formatTime,
  formatTimeForAddress,
  getCurrency,
  GetAddressString,
  GetImageUrl,
  getFirstLetterLang,
  getReferralSource,
  getVideoUrl,
  isGuestName,
  isSameColor,
  pollinateInput,
  sanitizePhone,
  ShowDayStr,
  ChatConroller,
  clearAllUserData,
  FlagIcon,
  ShowNotificationSign,
  requestPermissions,
  whenUserIdReady,
} from "utils/tinyUtils";
import { abortInFlightForLogout } from "utils/fetchData";
import { render } from "@testing-library/react";
import { createElement } from "react";
import { useAppStore } from "store";

// Set in vitest.config.ts for the whole unit project.
const MEDIA = "https://example.com";
const MEDIA_IMAGE = `${MEDIA}/image/upload`;
const MEDIA_VIDEO = `${MEDIA}/video/upload`;

describe("building a picture address (GetImageUrl)", () => {
  it("leaves a full address alone", () => {
    const url = "https://cdn.example.com/a.jpg";
    expect(GetImageUrl(url)).toBe(url);
  });

  it("puts the media address in front of a bare path", () => {
    // What the gateway sends: no leading slash.
    expect(GetImageUrl("customers/profile/a.jpg")).toBe(
      `${MEDIA_IMAGE}/customers/profile/a.jpg`,
    );
  });

  it("does not double the slash when the path already has one", () => {
    expect(GetImageUrl("/customers/profile/a.jpg")).toBe(
      `${MEDIA_IMAGE}/customers/profile/a.jpg`,
    );
  });

  it("hands back nothing when it was given nothing", () => {
    // 219 call sites, and plenty of them pass a field that may be absent. It has
    // to stay absent rather than becoming the media address on its own, which
    // would be a request for a picture that cannot exist.
    expect(GetImageUrl(undefined)).toBeUndefined();
    expect(GetImageUrl(null)).toBeNull();
    expect(GetImageUrl("")).toBe("");
  });

  it("hands back anything that is not text unchanged", () => {
    expect(GetImageUrl(42)).toBe(42);
  });

  it("takes an upload record's own path as final when it names the media server", () => {
    const record = { file_path: "https://media_server.example.com/a.jpg" };
    expect(GetImageUrl(record)).toBe(record.file_path);
  });

  it("moves a picture on the stopped media server to the media base, as text and as a record", () => {
    const old = "https://media_server.ramaaz.dev/image/upload/customers/profile/a.jpg";
    expect(GetImageUrl(old), "a saved link on the stopped host must use the media base").toBe(
      `${MEDIA_IMAGE}/customers/profile/a.jpg`,
    );
    expect(
      GetImageUrl({ file_path: old }),
      "an upload record on the stopped host must use the media base",
    ).toBe(`${MEDIA_IMAGE}/customers/profile/a.jpg`);
  });

  it("adds the missing slash to an upload record's path as well", () => {
    // This route used to join the host and the path with nothing between them,
    // while the plain-text route above added the slash. Both behave the same
    // way now, so it no longer matters which shape a picture arrives in.
    expect(GetImageUrl({ file_path: "products/a.jpg" })).toBe(
      `${MEDIA_IMAGE}/products/a.jpg`,
    );
    expect(GetImageUrl({ file_path: "/products/a.jpg" })).toBe(
      `${MEDIA_IMAGE}/products/a.jpg`,
    );
  });
});

describe("building a filter link (buildParamsFromFilters)", () => {
  it("gives nothing back when nothing is chosen", () => {
    expect(buildParamsFromFilters({})).toEqual([]);
    expect(buildParamsFromFilters({ brands: [] })).toEqual([]);
  });

  it("always uses the same order, whatever order the choices came in", () => {
    // The link is the page address, so two people choosing the same filters in a
    // different order have to land on the same address — otherwise they are two
    // pages to cache, and two pages for search engines to see as duplicates.
    const params = buildParamsFromFilters({
      prices: ["10-20"],
      brands: ["nike"],
      boutiques: ["shop-a"],
    });
    expect(params).toEqual([
      "boutiques",
      "shop-a",
      "brands",
      "nike",
      "prices",
      "10-20",
    ]);
  });

  it("joins several choices of the same kind with commas", () => {
    expect(buildParamsFromFilters({ sizes: ["s", "m", "l"] })).toEqual([
      "sizes",
      "s,m,l",
    ]);
  });

  it("drops the hash from colours so the address stays readable", () => {
    // A "#" in an address starts the part browsers never send to the server.
    expect(buildParamsFromFilters({ colors: ["#ff0000", "00ff00"] })).toEqual([
      "colors",
      "ff0000,00ff00",
    ]);
  });
});

describe("writing an address out (GetAddressString)", () => {
  it("joins the parts it was given with bars", () => {
    expect(
      GetAddressString({
        country: "Turkey",
        province: "Istanbul",
        city: "Kadikoy",
        town: "Moda",
        street: "Bahar",
        building: "12",
      }),
    ).toBe("Turkey | Istanbul | Kadikoy | Moda | Bahar | 12");
  });

  it("skips the parts that were never filled in", () => {
    expect(GetAddressString({ province: "Istanbul", city: "Kadikoy" })).toBe(
      "Istanbul | Kadikoy",
    );
  });

  it("treats the word 'null' as an empty part, not as a place name", () => {
    // The backend sends the text "null" for a missing part, and printing it on
    // an order would look like a broken address to the shopper.
    expect(
      GetAddressString({ province: "Istanbul", city: "null", town: "Moda" }),
    ).toBe("Istanbul | Moda");
  });

  it("leaves no gap when a part in the middle is missing", () => {
    // This used to print "Turkey |  | Kadikoy", because the country carried a
    // bar after it and the city carried one before it, and nothing filled the
    // space between.
    expect(GetAddressString({ country: "Turkey", city: "Kadikoy" })).toBe(
      "Turkey | Kadikoy",
    );
  });

  it("does not start the line with a bar when the first parts are missing", () => {
    expect(GetAddressString({ city: "Kadikoy" })).toBe("Kadikoy");
  });

  it("gives an empty line back when there is no address at all", () => {
    expect(GetAddressString(undefined)).toBe("");
    expect(GetAddressString({})).toBe("");
  });
});

describe("spotting a guest account (isGuestName)", () => {
  it("knows the three names a guest can carry", () => {
    // The third is a misspelling that exists in stored data, so it has to keep
    // being recognised — dropping it would show real shoppers the guest prompt.
    expect(isGuestName("guest")).toBe(true);
    expect(isGuestName("verified_guest")).toBe(true);
    expect(isGuestName("verfied_guest")).toBe(true);
  });

  it("ignores capitals and spaces around the name", () => {
    expect(isGuestName("  Guest  ")).toBe(true);
    expect(isGuestName("VERIFIED_GUEST")).toBe(true);
  });

  it("does not mistake a real name for a guest", () => {
    expect(isGuestName("Ada")).toBe(false);
    expect(isGuestName("guest user")).toBe(false);
    expect(isGuestName(undefined)).toBe(false);
    expect(isGuestName("")).toBe(false);
  });
});

describe("tidying a typed phone number (sanitizePhone)", () => {
  it("removes the spacing people type", () => {
    expect(sanitizePhone("+90 (555) 111-22-33")).toBe("+905551112233");
  });

  it("keeps a leading plus and only that one", () => {
    expect(sanitizePhone("+90+555")).toBe("+90555");
  });

  it("does not invent a plus that was not typed", () => {
    expect(sanitizePhone("0555 111 22 33")).toBe("05551112233");
    // A plus typed in the middle is not a country code, so it goes.
    expect(sanitizePhone("555+111")).toBe("555111");
  });

  it("gives an empty result for text with no digits", () => {
    expect(sanitizePhone("abc")).toBe("");
  });
});

describe("choosing which way text runs (getFirstLetterLang)", () => {
  it("reads Arabic and Kurdish text right to left", () => {
    expect(getFirstLetterLang("مرحبا")).toBe("right");
    expect(getFirstLetterLang("سڵاو")).toBe("right");
  });

  it("reads Latin text left to right", () => {
    expect(getFirstLetterLang("Hello")).toBe("left");
    expect(getFirstLetterLang("Merhaba")).toBe("left");
  });

  it("ignores spaces before the first letter", () => {
    expect(getFirstLetterLang("   مرحبا")).toBe("right");
  });

  it("falls back to left to right when there is no text", () => {
    expect(getFirstLetterLang("")).toBe("left");
    expect(getFirstLetterLang(undefined as any)).toBe("left");
  });
});

describe("naming where a visitor came from (getReferralSource)", () => {
  it("says 'direct' when there is no previous page", () => {
    expect(getReferralSource(null)).toBe("direct");
    expect(getReferralSource("")).toBe("direct");
  });

  it("names the social sites it knows", () => {
    expect(getReferralSource("https://www.facebook.com/somepage")).toBe(
      "facebook",
    );
    expect(getReferralSource("https://INSTAGRAM.com/p/1")).toBe("instagram");
  });

  it("names X only for X itself", () => {
    expect(getReferralSource("https://x.com/someone/status/1")).toBe("twitter/X");
    expect(getReferralSource("https://www.twitter.com/someone")).toBe("twitter/X");
    expect(getReferralSource("https://t.co/abc")).toBe("twitter-shortlink");
  });

  it("does not mistake an ordinary address for X", () => {
    // The check used to look for the single letter "x" anywhere in the address,
    // so every one of these counted as social traffic that never happened.
    expect(getReferralSource("https://example.com")).toBe("other");
    expect(getReferralSource("https://mystore.xyz")).toBe("other");
    expect(getReferralSource("https://box.com")).toBe("other");
    expect(getReferralSource("https://tiktok.com")).toBe("tiktok");
  });

  it("says 'other' for a site it does not know", () => {
    expect(getReferralSource("https://google.com")).toBe("other");
  });
});

describe("matching a colour (isSameColor)", () => {
  it("matches two names ignoring capitals and spaces", () => {
    expect(isSameColor("Red", " red ")).toBe(true);
  });

  it("matches a plain name against a full colour record", () => {
    expect(isSameColor("red", { color_name: "Red", color_option: "r1" })).toBe(
      true,
    );
    expect(isSameColor("r1", { color_name: "Red", color_option: "r1" })).toBe(
      true,
    );
  });

  it("says no when either side is missing", () => {
    expect(isSameColor(null, "red")).toBe(false);
    expect(isSameColor("red", undefined)).toBe(false);
  });

  it("says no for two different colours", () => {
    expect(isSameColor("red", "blue")).toBe(false);
  });
});

describe("finding the chosen product option (findVariation)", () => {
  const colors = [{ color_name: "Red", color_option: "r1" }];
  const sizes = ["S", "M"];
  const variations = [
    { type: "r1-M", qty: 3 },
    { type: "r1", qty: 1 },
    { type: "M", qty: 7 },
  ];

  it("finds the one matching both a colour and a size", () => {
    expect(findVariation(variations, colors, sizes, "Red", "M")).toEqual({
      type: "r1-M",
      qty: 3,
    });
  });

  it("finds it by colour alone when no size was chosen", () => {
    expect(findVariation(variations, colors, sizes, "Red", null)).toEqual({
      type: "r1",
      qty: 1,
    });
  });

  it("finds it by size alone when no colour was chosen", () => {
    expect(findVariation(variations, colors, sizes, null, "M")).toEqual({
      type: "M",
      qty: 7,
    });
  });

  it("gives nothing back when nothing was chosen", () => {
    expect(findVariation(variations, colors, sizes, null, null)).toBeNull();
  });

  it("gives nothing back when the choice has no matching option", () => {
    expect(findVariation(variations, colors, sizes, "Red", "S")).toBeNull();
  });
});

describe("cleaning typed input (pollinateInput)", () => {
  it("removes the characters that could carry a command", () => {
    expect(pollinateInput("<script>alert(1)</script>")).toBe("scriptalert1/script");
  });

  it("cuts anything longer than ninety characters", () => {
    expect(pollinateInput("a".repeat(200))).toHaveLength(90);
  });

  it("cuts at the length the caller gives, and not at all for Infinity", () => {
    expect(pollinateInput("a".repeat(200), 150)).toHaveLength(150);
    expect(pollinateInput("a".repeat(300), Infinity)).toHaveLength(300);
  });

  it("leaves ordinary words alone", () => {
    expect(pollinateInput("blue summer dress")).toBe("blue summer dress");
  });

  it("gives an empty result for anything that is not text", () => {
    expect(pollinateInput(null as any)).toBe("");
    expect(pollinateInput(5 as any)).toBe("");
  });
});

describe("locking the page behind an overlay (DisableScroll, EnableScroll)", () => {
  beforeEach(() => {
    document.documentElement.style.overflowY = "";
    document.documentElement.scrollTop = 0;
  });

  it("stops the page moving and sends it to the top", () => {
    document.documentElement.scrollTop = 500;
    DisableScroll();
    expect(document.documentElement.style.overflowY).toBe("hidden");
    expect(document.documentElement.scrollTop).toBe(0);
  });

  it("can stop the page moving without sending it to the top", () => {
    // The cart opens over the page the shopper is reading, so it must not lose
    // their place.
    document.documentElement.scrollTop = 500;
    DisableScroll(true);
    expect(document.documentElement.style.overflowY).toBe("hidden");
    expect(document.documentElement.scrollTop).toBe(500);
  });

  it("lets the page move again", () => {
    DisableScroll();
    EnableScroll();
    expect(document.documentElement.style.overflowY).toBe("initial");
  });
});

describe("naming the screen for analytics (DetectScreen)", () => {
  const go = (path: string, search = "") =>
    window.history.pushState({}, "", `${path}${search}`);

  afterEach(() => {
    window.history.pushState({}, "", "/");
  });

  it("names the settings screen", () => {
    go("/en/setting/profile");
    expect(DetectScreen()).toBe(GA_GLOBAL_SCREEN.SETTINGS_SCREEN);
  });

  it("names the basket whenever it is open, whatever page is behind it", () => {
    // The basket is a panel over the current page, so the address still says
    // products — the open flag has to win, and it is checked before the rest.
    go("/en/products/a-dress", "?cart=true");
    expect(DetectScreen()).toBe(GA_GLOBAL_SCREEN.CART_SCREEN);
  });

  it("names the basket on the cart page /[lang]/cart", () => {
    // The cart is a page now (Stage 3, S3-7), so the path says "cart" and
    // there is no ?cart in the address.
    go("/sy-en/cart");
    expect(DetectScreen(), "the cart page was not named as the cart screen").toBe(
      GA_GLOBAL_SCREEN.CART_SCREEN,
    );
  });

  it("names the search screen on the search page /[lang]/search", () => {
    // The search is a page now (Stage 7, S7-2): the path after the locale is
    // "search". The old search over the home page reported the home screen.
    go("/sy-en/search");
    expect(DetectScreen(), "the search page was not named as the search screen").toBe(
      GA_GLOBAL_SCREEN.SEARCH_SCREEN,
    );
  });

  it("does not name a page whose path only starts with 'search' as the search", () => {
    go("/sy-en/searches");
    expect(DetectScreen(), "a path that is not the search page was named as the search").toBe(
      GA_GLOBAL_SCREEN.HOME_SCREEN,
    );
  });

  it("does not name a page whose path only starts with 'cart' as the basket", () => {
    go("/sy-en/cartoons");
    expect(DetectScreen(), "a path that is not the cart page was named as the cart").toBe(
      GA_GLOBAL_SCREEN.HOME_SCREEN,
    );
  });

  it("names the product screen", () => {
    go("/en/products/a-dress");
    expect(DetectScreen()).toBe(GA_GLOBAL_SCREEN.PRODUCT_SCREEN);
  });

  it("names the boutique screen rather than the general filters one", () => {
    go("/en/filters/boutique/shop-a");
    expect(DetectScreen()).toBe(GA_GLOBAL_SCREEN.BOUTIQUE_SCREEN);
  });

  it("names the filters screen", () => {
    go("/en/filters/brands/nike");
    expect(DetectScreen()).toBe(GA_GLOBAL_SCREEN.FILTERS_SCREEN);
  });

  it("falls back to the home screen for anything else", () => {
    go("/en");
    expect(DetectScreen()).toBe(GA_GLOBAL_SCREEN.HOME_SCREEN);
  });
});

describe("building a video address (getVideoUrl)", () => {
  it("adds the media address, the folder and the file type", () => {
    expect(getVideoUrl("clip")).toBe(`${MEDIA_VIDEO}/product/videos/clip.mp4`);
  });

  it("does not add the file type twice", () => {
    expect(getVideoUrl("clip.mp4")).toBe(`${MEDIA_VIDEO}/product/videos/clip.mp4`);
  });

  it("does not double the slash when the name has one", () => {
    expect(getVideoUrl("/clip")).toBe(`${MEDIA_VIDEO}/product/videos/clip.mp4`);
  });

  it("leaves an already-hosted address exactly as it is", () => {
    // The rebuild exists to insert picture-quality settings, but that list is
    // empty, so it used to insert nothing but an extra slash. With nothing to
    // add, the address is returned untouched.
    const hosted = "https://cdn.example.com/video/upload/v1/clip.mp4";
    expect(getVideoUrl(hosted)).toBe(hosted);
  });
});

describe("writing a time a shopper can read (formatTime)", () => {
  // A fixed instant, so "today" and "yesterday" cannot drift with the clock.
  const NOW = new Date("2026-08-16T12:00:00Z");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("says today for a time from today", () => {
    expect(formatTime("2026-08-16T12:00:00Z")).toMatch(
      /^\[Today\] \| \d{2}:\d{2}:\d{2}$/,
    );
  });

  it("says yesterday for a time from the day before", () => {
    const yesterday = new Date(NOW.getTime() - 24 * 60 * 60 * 1000);
    expect(formatTime(yesterday.toISOString())).toMatch(
      /^\[Yesterday\] \| \d{2}:\d{2}:\d{2}$/,
    );
  });

  it("writes the full date for anything older", () => {
    expect(formatTime("2020-03-04T09:30:00Z")).toMatch(
      /^\d{2}\/\d{2}\/\d{4} \| \d{2}:\d{2}:\d{2}$/,
    );
  });

  it("reads a time with no zone marker as universal time", () => {
    // The backend sends times without a marker. Reading them as the shopper's
    // own zone would shift every order time by the size of their offset.
    expect(formatTime("2026-08-16T12:00:00")).toBe(
      formatTime("2026-08-16T12:00:00Z"),
    );
  });

  it("takes Today from the translator rather than writing it in English", () => {
    // These two were the only words in the result written as plain English,
    // while every month name beside them went through the translator. An Arabic
    // shopper read an Arabic page with "Today" on their notifications. The
    // brackets are the stand-in translator's mark: no brackets, no lookup.
    expect(formatTime("2026-08-16T12:00:00Z")).toContain("[Today]");
  });

  it("takes Yesterday from the translator too", () => {
    const yesterday = new Date(NOW.getTime() - 24 * 60 * 60 * 1000);
    expect(formatTime(yesterday.toISOString())).toContain("[Yesterday]");
  });

  it("does the same on the address screens, in the language it is handed", () => {
    expect(formatTimeForAddress(new Date(NOW).toISOString(), "ar")).toContain(
      "[Today]",
    );
  });

  it("reads a bare timestamp as universal time, unlike the address version", () => {
    // Confirmed as intended, and pinned so neither drifts into the other:
    // formatTime is fed universal times with no marker and forces the marker
    // on, while formatTimeForAddress is fed local times and reads them as
    // local. The two look alike, so the difference has to be written down.
    const pad = (n: number) => n.toString().padStart(2, "0");
    const readAsLocal = new Date("2026-08-16T09:30:00");
    expect(formatTimeForAddress("2026-08-16T09:30:00")).toContain(
      `${pad(readAsLocal.getHours())}:${pad(readAsLocal.getMinutes())}`,
    );

    const readAsUniversal = new Date("2026-08-16T09:30:00Z");
    expect(formatTime("2026-08-16T09:30:00")).toContain(
      `${pad(readAsUniversal.getHours())}:${pad(readAsUniversal.getMinutes())}`,
    );
  });
});

describe("reading the currency back (getCurrency)", () => {
  // Everything a shopper sees a price in comes from this one object: the symbol
  // in front of the number and the rate the number was converted with. It is
  // read out of a reply that has had two different shapes over time, and the
  // wrong branch does not fail — it hands back an object with no rate, and every
  // price on the page quietly becomes the unconverted one.
  const CURRENCY = { code: "USD", symbol: "$", exchange_rate: 1.25 };

  afterEach(() => {
    logErrorSpy.mockClear();
    vi.mocked(fetchData).mockClear();
  });

  it("asks the market backend for the currency, by name", () => {
    vi.mocked(fetchData).mockResolvedValueOnce({
      success: true,
      data: { currency: CURRENCY },
    } as any);

    return getCurrency({ callback: () => {} }).then(() => {
      expect(fetchData).toHaveBeenCalledWith(
        expect.objectContaining({
          url: "/mobile/home/currency",
          method: "GET",
          server: "market",
          reqTitle: REQUESTS_DATA.CURRENCY_REQUEST,
        }),
      );
    });
  });

  it("unwraps the currency from inside the reply", async () => {
    // The current address nests the fields under data.currency.
    vi.mocked(fetchData).mockResolvedValueOnce({
      success: true,
      data: { currency: CURRENCY },
    } as any);

    const callback = vi.fn();
    await expect(getCurrency({ callback })).resolves.toEqual(CURRENCY);
    expect(callback).toHaveBeenCalledWith({ currency: CURRENCY, res: {} });
  });

  it("still reads the older flat reply, where the fields sit at the top", async () => {
    // The legacy address returned them flat. Reading the nested branch on this
    // shape would hand back nothing, and no rate means every price is shown
    // unconverted.
    vi.mocked(fetchData).mockResolvedValueOnce({
      success: true,
      data: CURRENCY,
    } as any);

    await expect(getCurrency({ callback: vi.fn() })).resolves.toEqual(CURRENCY);
  });

  it("falls back to the flat shape when the nested one is empty", async () => {
    vi.mocked(fetchData).mockResolvedValueOnce({
      success: true,
      data: { currency: null, ...CURRENCY },
    } as any);

    await expect(getCurrency({ callback: vi.fn() })).resolves.toMatchObject({
      exchange_rate: 1.25,
    });
  });

  it("hands back nothing, and reports, when the backend refuses", async () => {
    vi.mocked(fetchData).mockResolvedValueOnce({
      success: false,
      message: "no currency for you",
    } as any);

    const callback = vi.fn();
    await expect(getCurrency({ callback })).resolves.toBeNull();
    // The caller is still told, with nothing, so a screen waiting on it stops
    // waiting rather than hanging.
    expect(callback).toHaveBeenCalledWith({ currency: null, res: {} });
    expect(logErrorSpy).toHaveBeenCalled();
  });

  it("does not throw when the request itself fails", async () => {
    // This runs while a product page is loading. A raised error here would take
    // the page down over a currency lookup.
    vi.mocked(fetchData).mockRejectedValueOnce(new Error("network is gone"));

    const callback = vi.fn();
    await expect(getCurrency({ callback })).resolves.toBeNull();
    expect(callback).toHaveBeenCalledWith({ currency: null, res: {} });
  });

  it("treats a reply that succeeded but carried no currency as a failure", () => {
    // A success with no body used to fall through: nothing was reported and the
    // caller was handed undefined, where every other failure path reports and
    // hands back null. Both paths out of this function agree now.
    vi.mocked(fetchData).mockResolvedValueOnce({ success: true } as any);

    const callback = vi.fn();
    return getCurrency({ callback }).then((currency) => {
      expect(currency).toBeNull();
      expect(callback).toHaveBeenCalledWith({ currency: null, res: {} });
      expect(logErrorSpy).toHaveBeenCalled();
    });
  });
});

describe("naming a day of the week (ShowDayStr)", () => {
  it("counts from Sunday, the way the backend does", () => {
    // The backend sends 0 for Sunday. Counting from Monday instead would move
    // every opening hour a boutique has set by one day.
    expect(ShowDayStr(0, "en")).toBe("[Sunday]");
    expect(ShowDayStr(6, "en")).toBe("[Saturday]");
  });

  it("gives nothing back for a day number that does not exist", () => {
    expect(ShowDayStr(7, "en")).toBeUndefined();
  });
});

describe("opening and closing the chat (ChatConroller)", () => {
  afterEach(() => {
    document.documentElement.style.overflowY = "";
  });

  it("locks the page and opens the chat, then unlocks it on close", () => {
    const openChat = vi.fn();
    const setChatOpen = vi.fn();
    useAppStore.setState({ openChat, setChatOpen } as any);
    ChatConroller(true);
    expect(document.documentElement.style.overflowY, "the page was not locked behind the chat").toBe("hidden");
    ChatConroller(false);
    expect(document.documentElement.style.overflowY, "the page was not unlocked after the chat closed").toBe(
      "initial",
    );
    expect(openChat.mock.calls, "the chat open flag was not passed on").toEqual([[true], [false]]);
    expect(setChatOpen.mock.calls, "the chat-open state was not passed on").toEqual([[true], [false]]);
  });

  it("swallows a failure inside the store action", () => {
    useAppStore.setState({
      openChat: () => {
        throw new Error("boom");
      },
    } as any);
    expect(() => ChatConroller(true), "a store failure escaped ChatConroller").not.toThrow();
  });
});

describe("wiping the session on logout (clearAllUserData)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    logErrorSpy.mockClear();
    posthogResetSpy.mockClear();
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    delete (navigator as any).serviceWorker;
    vi.useRealTimers();
  });

  it("sends the device token to the logout route, drops the push subscription and clears storage", async () => {
    localStorage.setItem("FB-DEVICE-TOKEN", "device-1");
    sessionStorage.setItem("x", "1");
    const fetchSpy = vi.fn(async () => new Response("{}"));
    globalThis.fetch = fetchSpy as any;
    const unsubscribe = vi.fn(async () => true);
    const getRegistration = vi.fn(async () => ({
      pushManager: { getSubscription: async () => ({ unsubscribe }) },
    }));
    Object.defineProperty(navigator, "serviceWorker", {
      value: { getRegistration },
      configurable: true,
    });

    await clearAllUserData();

    expect(abortInFlightForLogout, "in-flight requests were not stopped first").toHaveBeenCalled();
    const [url, init] = fetchSpy.mock.calls[0] as any;
    expect(url, "the logout route was not called").toBe("/api/auth/logout");
    expect(JSON.parse(init.body), "the device token was not handed to the logout route").toEqual({
      fcmToken: "device-1",
    });
    expect(getRegistration, "the wrong service worker was asked").toHaveBeenCalledWith(
      "/firebase-messaging-sw.js",
    );
    expect(unsubscribe, "the push subscription was not dropped").toHaveBeenCalled();
    expect(posthogResetSpy, "the PostHog identity was not reset").toHaveBeenCalled();
    expect(localStorage.length, "localStorage still holds data after logout").toBe(0);
    expect(sessionStorage.length, "sessionStorage still holds data after logout").toBe(0);
  });

  it("reports a failed logout request and still clears everything, with no service worker", async () => {
    globalThis.fetch = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce("aborted") as any;
    localStorage.setItem("a", "1");
    await clearAllUserData();
    await clearAllUserData();
    expect(
      logErrorSpy.mock.calls.map((c) => c[0]),
      "the failed logout requests were not reported",
    ).toEqual([
      { scenario: "clearAllUserData logout request", error: "offline" },
      { scenario: "clearAllUserData logout request", error: "aborted" },
    ]);
    expect(localStorage.length, "storage was not cleared after a failed request").toBe(0);
  });

  it("does not wait longer than the push budget for a stuck unsubscribe, and ignores its failure", async () => {
    vi.useFakeTimers();
    globalThis.fetch = vi.fn(async () => new Response("{}")) as any;
    Object.defineProperty(navigator, "serviceWorker", {
      value: { getRegistration: () => new Promise(() => {}) },
      configurable: true,
    });
    const done = clearAllUserData();
    await vi.advanceTimersByTimeAsync(800);
    await done;
    expect(posthogResetSpy, "logout stayed stuck behind the push teardown").toHaveBeenCalled();

    Object.defineProperty(navigator, "serviceWorker", {
      value: { getRegistration: async () => Promise.reject(new Error("sw gone")) },
      configurable: true,
    });
    const again = clearAllUserData();
    await vi.advanceTimersByTimeAsync(800);
    await again;
    expect(posthogResetSpy.mock.calls.length, "a failed teardown stopped the logout").toBe(2);
  });

  it("handles a device with no registration or no subscription", async () => {
    globalThis.fetch = vi.fn(async () => new Response("{}")) as any;
    Object.defineProperty(navigator, "serviceWorker", {
      value: { getRegistration: async () => undefined },
      configurable: true,
    });
    await clearAllUserData();
    expect(posthogResetSpy, "logout did not finish without a registration").toHaveBeenCalled();
  });
});

describe("showing a country flag (FlagIcon)", () => {
  it("shows nothing for a code that is not a country", () => {
    const { container } = render(createElement(FlagIcon, { iso: "zz" }));
    expect(container.querySelector("img"), "an unknown code got a flag").toBeNull();
    const none = render(createElement(FlagIcon, { iso: undefined as any }));
    expect(none.container.querySelector("img"), "a missing code got a flag").toBeNull();
  });

  it("shows the Syrian flag, capped in height on the product page", () => {
    const { container } = render(createElement(FlagIcon, { iso: "SY", isFromProductPage: true }));
    const img = container.querySelector("img")!;
    expect(img.getAttribute("src"), "the Syrian flag file is wrong").toContain("sy.svg");
    expect(img.style.maxHeight, "the product-page flag is not capped").toBe("14px");
    expect(img.getAttribute("alt"), "the flag name was not translated").toBe("[sy]");
  });

  it("shows any other listed flag by its lower-case code", () => {
    const { container } = render(createElement(FlagIcon, { iso: "TR" }));
    const img = container.querySelector("img")!;
    expect(img.getAttribute("src"), "the Turkish flag file is wrong").toContain("/icons/flag/tr.svg");
    expect(img.style.maxHeight, "a flag outside the product page was capped").toBe("");
    expect(img.getAttribute("alt"), "the flag name was not translated").toBe("[TR]");
    const plain = render(createElement(FlagIcon, { iso: "sy" }));
    expect(plain.container.querySelector("img")!.style.maxHeight, "the Syrian flag was capped off the product page").toBe("");
  });
});

describe("the rarer date branches (formatTime, formatTimeForAddress)", () => {
  const NOW = new Date("2026-08-16T12:00:00Z");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    useAppStore.setState({ language: "en" } as any);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("writes day and month only for a later day this year", () => {
    const later = new Date("2026-10-05T12:00:00Z");
    expect(formatTime("2026-10-05T12:00:00Z"), "the later-date format is wrong").toBe(
      `${later.getDate()} [${["January","February","March","April","May","June","July","August","September","October","November","December"][later.getMonth()]}]`,
    );
  });

  it(
    "BUG-utils-2: formatTime reads a timestamp that carries a +hh:mm offset",
    () => {
      expect(
        formatTime("2020-03-04T09:30:00+03:00"),
        "a valid offset timestamp came out as NaN, because the retry adds the same 'Z' again",
      ).toMatch(/^\d{2}\/\d{2}\/\d{4} \| \d{2}:\d{2}:\d{2}$/);
    },
  );

  it("formatTimeForAddress says yesterday, a later day, or the full date", () => {
    const pad = (n: number) => n.toString().padStart(2, "0");
    const yesterday = new Date(NOW.getTime() - 24 * 60 * 60 * 1000);
    expect(formatTimeForAddress(yesterday.toISOString()), "yesterday is wrong").toMatch(
      /^\[Yesterday\] \| \d{2}:\d{2}:\d{2}$/,
    );
    const later = new Date(2026, 9, 5, 10, 0, 0);
    expect(formatTimeForAddress(later.toISOString(), "ar"), "the later-date format is wrong").toBe(
      "5 [October]",
    );
    const old = new Date(2020, 2, 4, 9, 30, 0);
    expect(formatTimeForAddress(old.toISOString()), "the full date is wrong").toBe(
      `04/03/2020 | ${pad(9)}:30:00`,
    );
  });
});

describe("the red dot on an order (ShowNotificationSign)", () => {
  it("is on when the order or its group has a pending chat message", () => {
    useAppStore.setState({
      showNotificaionCircle: [{ order_id: 5, order_group_id: 9 }],
    } as any);
    expect(ShowNotificationSign({ order_id: 5 }), "the order's own dot is off").toBe(true);
    expect(ShowNotificationSign({ order_group_id: 9 }), "the group's dot is off").toBe(true);
    expect(ShowNotificationSign({ order_id: 6, order_group_id: 7 }), "an unrelated order has a dot").toBe(false);
  });

  it("is off when the store has no list", () => {
    useAppStore.setState({ showNotificaionCircle: undefined } as any);
    expect(ShowNotificationSign({ order_id: 5 }), "a dot showed with no list").toBe(false);
  });
});

describe("naming the tag screen (DetectScreen)", () => {
  it("names a tags address as the tags screen", () => {
    window.history.pushState({}, "", "/sy-en/tags_names/summer");
    expect(DetectScreen(), "a tags page was not named as such").toBe(GA_GLOBAL_SCREEN.TAGS_SCREEN);
  });
});

describe("asking for camera and microphone (requestPermissions)", () => {
  const track = () => ({ stop: vi.fn() });
  const stream = (tracks = [track()]) => ({ getTracks: () => tracks }) as any;

  /** Replace the parts of navigator this function reads. */
  function setNavigator({
    getUserMedia,
    query,
    legacy,
  }: {
    getUserMedia?: any;
    query?: any;
    legacy?: any;
  }) {
    Object.defineProperty(navigator, "mediaDevices", {
      value: getUserMedia ? { getUserMedia } : undefined,
      configurable: true,
    });
    Object.defineProperty(navigator, "permissions", {
      value: query ? { query } : undefined,
      configurable: true,
    });
    Object.defineProperty(navigator, "webkitGetUserMedia", {
      value: legacy,
      configurable: true,
    });
  }

  afterEach(() => {
    delete (navigator as any).mediaDevices;
    delete (navigator as any).permissions;
    delete (navigator as any).webkitGetUserMedia;
  });

  it("says yes when nothing is asked for", async () => {
    expect(await requestPermissions(), "asking for nothing did not say yes").toBe(true);
  });

  it("says no at once when the browser already denied one of them", async () => {
    const getUserMedia = vi.fn();
    setNavigator({
      getUserMedia,
      query: async ({ name }: any) => ({ state: name === "camera" ? "denied" : "granted" }),
    });
    expect(await requestPermissions({ camera: true, mic: true }), "a denied camera said yes").toBe(false);
    expect(getUserMedia, "the browser was asked after a denial").not.toHaveBeenCalled();
  });

  it("says yes at once when both are already granted", async () => {
    const getUserMedia = vi.fn();
    setNavigator({ getUserMedia, query: async () => ({ state: "granted" }) });
    expect(await requestPermissions({ camera: true, mic: true }), "granted permissions said no").toBe(true);
    expect(getUserMedia, "the browser was asked again after a grant").not.toHaveBeenCalled();
  });

  it("asks the browser when the answer is not known yet, and stops the test stream", async () => {
    const t = { stop: vi.fn(() => { throw new Error("already stopped"); }) };
    const getUserMedia = vi.fn(async () => stream([t as any]));
    const query = vi.fn(async () => ({ state: "prompt" }));
    setNavigator({ getUserMedia, query });
    expect(await requestPermissions({ mic: true }), "a granted microphone said no").toBe(true);
    expect(getUserMedia, "the wrong devices were asked for").toHaveBeenCalledWith({ video: false, audio: true });
    expect(t.stop, "the test stream was not stopped").toHaveBeenCalled();
  });

  it("carries on when the permission query itself throws", async () => {
    const getUserMedia = vi.fn(async () => stream());
    setNavigator({
      getUserMedia,
      query: () => {
        throw new Error("unsupported name");
      },
    });
    expect(await requestPermissions({ camera: true, mic: true }), "a throwing query blocked the request").toBe(true);
  });

  it("carries on when the permission check fails as a whole", async () => {
    const getUserMedia = vi.fn(async () => stream());
    setNavigator({ getUserMedia, query: async () => null });
    expect(await requestPermissions({ camera: true }), "a broken query answer blocked the request").toBe(true);
  });

  it("asks one device at a time when asking for both fails", async () => {
    const getUserMedia = vi.fn(async (c: any) => {
      if (c.video && c.audio) throw new Error("both refused");
      if (c.video) throw new Error("no camera");
      return stream();
    });
    setNavigator({ getUserMedia });
    expect(await requestPermissions({ camera: true, mic: true }), "a missing camera still said yes").toBe(false);
    expect(getUserMedia.mock.calls.map((c) => c[0]), "the devices were not asked one by one").toEqual([
      { video: true, audio: true },
      { audio: true },
      { video: true },
    ]);
  });

  it("says yes when each device works on its own, or no when the microphone fails", async () => {
    let fail = "none";
    const getUserMedia = vi.fn(async (c: any) => {
      if (c.video && c.audio) throw new Error("together refused");
      if (fail === "mic" && c.audio) throw new Error("no mic");
      return stream();
    });
    setNavigator({ getUserMedia });
    expect(await requestPermissions({ camera: true, mic: true }), "two working devices said no").toBe(true);
    fail = "mic";
    expect(await requestPermissions({ mic: true, camera: false }), "a failed microphone said yes").toBe(false);
  });

  it("uses the old browser API when there is no mediaDevices, and fails when there is none", async () => {
    const legacy = vi.fn((_c: any, ok: any) => ok(stream()));
    setNavigator({ legacy });
    expect(await requestPermissions({ camera: true }), "the old API was not used").toBe(true);
    expect(legacy, "the old API was not called").toHaveBeenCalled();
    setNavigator({});
    expect(await requestPermissions({ camera: true }), "a browser with no camera API said yes").toBe(false);
  });
});

describe("waiting for a user id (whenUserIdReady)", () => {
  beforeEach(() => {
    vi.useRealTimers();
    useAppStore.setState({ userProfile: null, user: null } as any);
  });

  it("calls callback immediately when user id is already present in store", () => {
    useAppStore.setState({ userProfile: { id: 123 } } as any);
    const cb = vi.fn();
    whenUserIdReady(cb);
    expect(cb).toHaveBeenCalledWith(123);
  });

  it("calls callback immediately when getCurrentId returns an id", () => {
    const cb = vi.fn();
    whenUserIdReady(cb, () => 456);
    expect(cb).toHaveBeenCalledWith(456);
  });

  it("waits until user id is set in store then fires callback", () => {
    const cb = vi.fn();
    whenUserIdReady(cb);
    expect(cb).not.toHaveBeenCalled();

    useAppStore.setState({ userProfile: { id: 789 } } as any);
    expect(cb).toHaveBeenCalledWith(789);
  });

  it("calls callback on fallback timeout if user id never arrives", () => {
    vi.useFakeTimers();
    const cb = vi.fn();
    whenUserIdReady(cb);
    expect(cb).not.toHaveBeenCalled();

    vi.advanceTimersByTime(3000);
    expect(cb).toHaveBeenCalledWith(undefined);
  });

  it("cleans up subscription and timer when returned cancel function is called", () => {
    vi.useFakeTimers();
    const cb = vi.fn();
    const cleanup = whenUserIdReady(cb);

    cleanup();

    useAppStore.setState({ userProfile: { id: 999 } } as any);
    vi.advanceTimersByTime(3000);
    expect(cb).not.toHaveBeenCalled();
  });
});
