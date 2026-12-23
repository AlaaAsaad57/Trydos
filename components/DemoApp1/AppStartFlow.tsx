"use client";

import React, { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import NewLoginWidget from "NewLoginDesign/NewLoginWidget";
import { useAppStore } from "store";
import { setCookie, COOKIE_NAMES, setLocaizationCookies } from "utils/cookies/cookie-manager";
import { countryNameFromIso } from "utils/server/country";
import { isCrawlerAgent } from "utils/botAgent";
import type { DemoDictionary, DemoKey } from "../DemoApp/demoKeys";
import { appBarShrink } from "./appBarShrink";
import { countryFlag } from "./countryFlag";
import { Rich } from "./screens/ListingParts";
import { NavCtx, type DemoNav } from "./screenNav";
import StartCover from "./StartCover";
import { restorePage } from "./restorePage";
import { markAfterPick, readAfterPick } from "./startAfterPick";
import { skipSignInAsk } from "./AppSignInAsk";
import { isValidPhone } from "utils/phone";
import CountryPickerBody from "./screens/CountryPickerBody";
import type { RowCountry } from "./screens/CountryRow";

/**
 * The real start flow (Stage 7e part 2 of UI-MIGRATION-PLAN.md, Step 4): the
 * start animation, the country picker (XD `Ramaaz pay signin – 16` / `– 15`),
 * the Quick Preview and Get Started — the same login widget and picker as
 * /demo, as a layer over the page, with real data.
 *
 * Init shows it on every full page load (the owner, 2026-11-29), but on the
 * login page, /loginDemo and /demo. The page's own HTML renders under it.
 *
 *  - Every shopper gets the splash: the start animation, eight seconds.
 *  - A country is needed (a `gb-` address, `?no-country`, `?changed-country`):
 *    the column rises into the country picker, for every shopper.
 *  - A guest then gets the Quick Preview, Get Started and the login. A
 *    verified shopper (a valid phone) gets neither: after the splash, or
 *    after the pick, the page comes.
 *  - The splash never runs past its eight seconds: a shopper not known by
 *    then counts as a guest.
 *  - With a country already known, the flow's end ("Later", the close, the
 *    login's end) closes the layer with no reload: its white fades out.
 *  - The rows are the real country list (Init reads it), in the design's
 *    order. On `?changed-country=<new>,<old>` only those two show, with the
 *    new one (the address's) chosen (`– 15`); the owner's rule of 2026-11-28.
 *    A value there that is not a listed 2-letter code is ignored, and the
 *    page counts as having no country (review finding S-3).
 *  - A pick saves the country and the page's language in the locale cookies,
 *    as the old popup did, and the flow goes on to the Quick Preview with no
 *    reload.
 *  - After a pick, the flow ends ("Later", the close, the login's end) with ONE full load:
 *    the same path in the picked country, with the popup's flags gone. The
 *    proxy saves the cookies again from `_bypass=popup-selection`, and Init
 *    takes that flag off the address. The app's start reads the new
 *    country's starter settings there (services/home.ts reads them fresh on
 *    every load).
 *  - The flow ends only after a pick. On `changed-country` the chosen new
 *    country counts as the pick. The end address is never a `gb-` one, or
 *    the flow would show again on it (review finding S-2), and it always
 *    stays on this site.
 *  - A crawler gets nothing: no flow over the page it reads. The check runs
 *    after the first render, so the server's HTML and the first client render
 *    are the same white cover (no hydration mismatch).
 *  - While it is open, `loginLayerOpen` keeps the session-expired and phone
 *    check widgets away: one scaled canvas at a time (scaling/AppScaler.tsx).
 */

/** The layer's fade-out at the end, in ms: THROUGH.out of ScreenFrame.tsx (the start's end on /demo). */
const FADE_OUT_MS = 250;

/** The design's four countries: their order on the picker, and their row names. */
const DESIGN_ORDER = ["tr", "sy", "iq", "lb"] as const;
const DESIGN_NAMES: Readonly<Record<string, DemoKey>> = {
  tr: "Turkiye",
  sy: "Syria",
  iq: "Iraq",
  lb: "Lebanon",
};

/** The address flags of the old popup, and the navigation flags Init cleans. */
const DROPPED_FLAGS = ["no-country", "changed-country", "cart", "_t", "_bypass"] as const;

/** A country code as the list and the address carry it: two letters. */
const ISO = /^[a-z]{2}$/;

/** A country of the list, as `GetCountries` gives it. */
export type ListCountry = { iso?: string | null; name?: string | null };

/** The list's codes, small letters, in the design's order, then the rest. */
function orderedCodes(list: readonly ListCountry[]): string[] {
  const codes = Array.from(
    new Set(
      list
        .map((c) => (c.iso ?? "").trim().toLowerCase())
        .filter((iso) => ISO.test(iso) && iso !== "gb"),
    ),
  );
  const rank = (iso: string) => {
    const at = (DESIGN_ORDER as readonly string[]).indexOf(iso);
    return at === -1 ? DESIGN_ORDER.length : at;
  };
  return codes.sort((a, b) => rank(a) - rank(b));
}

/**
 * The two countries of `?changed-country=<new>,<old>`, when both are listed
 * codes and differ; otherwise null (the page then counts as no-country).
 */
export function readChanged(
  raw: string | null | undefined,
  listed: readonly string[],
): [string, string] | null {
  if (!raw) return null;
  let text = raw;
  try {
    text = decodeURIComponent(raw);
  } catch {
    return null;
  }
  const [first, second] = text.split(",").map((part) => part.trim().toLowerCase());
  if (!first || !second || first === second) return null;
  if (!listed.includes(first) || !listed.includes(second)) return null;
  return [first, second];
}

/**
 * The address the flow ends on: the same path and query in `country`, with
 * the popup's flags gone and `_bypass=popup-selection` added. Null when the
 * country is not a listed code, is `gb`, or the address would leave this site.
 */
export function endAddress(
  country: string | null,
  language: string,
  listed: readonly string[],
  where: { origin: string; pathname: string; search: string },
): string | null {
  if (!country || country === "gb" || !ISO.test(country) || !listed.includes(country)) return null;
  if (!/^[a-z]{2}$/.test(language)) return null;
  const rest = where.pathname.replace(/^\/[^/]*/, "");
  const query = new URLSearchParams(where.search);
  for (const flag of DROPPED_FLAGS) query.delete(flag);
  query.set("_bypass", "popup-selection");
  const url = new URL(`/${country}-${language}${rest}?${query.toString()}`, where.origin);
  return url.origin === where.origin ? url.toString() : null;
}


export default function AppStartFlow({
  words,
  countries,
  changed,
  needsCountry = true,
  loadFailed,
  onRetry,
}: {
  /** The flow's words in the page's language, looked up on the server. */
  words: DemoDictionary;
  /** The real country list (empty while it loads). */
  countries: readonly ListCountry[];
  /** The raw `?changed-country` value, or null. */
  changed: string | null;
  /** A `gb-` address, `?no-country` or `?changed-country`: the picker comes after the splash. Init always says. */
  needsCountry?: boolean;
  loadFailed: boolean;
  onRetry: () => void;
}) {
  const params = useParams();
  const locale = typeof params?.lang === "string" ? params.lang : "gb-en";
  const language = locale.split("-")[1] || "en";
  const [shown, setShown] = useState<"wait" | "flow" | "leaving" | "none">("wait");
  const picked = useRef<string | null>(null);
  /** The splash's eight seconds are over. */
  const [splashDone, setSplashDone] = useState(false);
  /** Read when the splash ends: a guest goes on to the Quick Preview. */
  const [guest, setGuest] = useState(false);
  const profile = useAppStore((s) => s.userProfile) as any;
  const verified = Boolean(profile && isValidPhone(profile.phone));

  // In the browser only: a crawler gets no flow, nor the load that follows
  // a pick (the flow already ran). Before this the server and the first
  // client render both draw the white cover.
  useEffect(() => {
    const afterPick = readAfterPick(true);
    // The same start as the load before it: no sign-in request either.
    if (afterPick) skipSignInAsk();
    setShown(afterPick || isCrawlerAgent(navigator.userAgent) ? "none" : "flow");
  }, []);

  const flowOpen = shown === "flow" || shown === "leaving";
  useEffect(() => {
    if (!flowOpen) return;
    // The start flow is this load's offer to sign in: no sign-in request
    // sheet after it on the same load (the owner, 2026-11-29).
    skipSignInAsk();
    const { setLoginLayerOpen } = useAppStore.getState();
    setLoginLayerOpen(true);
    return () => setLoginLayerOpen(false);
  }, [flowOpen]);

  // The splash is over on an address with a country: a verified shopper goes
  // to the page, a guest (or a shopper not known yet: the splash never runs
  // past its eight seconds) to the Quick Preview.
  useEffect(() => {
    if (!splashDone || needsCountry || guest || shown !== "flow") return;
    if (verified) close();
    else setGuest(true);
  }, [splashDone]);

  // The layer is gone: the page as it was before it (after the scaler's own clean-up).
  const wasOpen = useRef(false);
  useEffect(() => {
    if (flowOpen) {
      wasOpen.current = true;
      return;
    }
    if (shown === "none" && wasOpen.current) restorePage();
  }, [shown]);

  /**
   * Closes the layer with no reload: its white fades out over the page, as
   * the start's end on /demo (FADE_OUT_MS).
   */
  function close() {
    setShown("leaving");
    const layer = document.querySelector<HTMLElement>('[data-pw="new-login-widget"]');
    if (!layer?.animate) {
      setShown("none");
      return;
    }
    const fade = layer.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: FADE_OUT_MS,
      easing: "ease-in",
      fill: "forwards",
    });
    fade.onfinish = () => setShown("none");
  }

  if (shown === "none") return null;
  if (shown === "wait") return <StartCover />;

  const listed = orderedCodes(countries);
  const pair = readChanged(changed, listed);
  // The two countries of a change keep the design's order, as all rows do.
  const nameOf = (iso: string) => rows.find((row) => row.id === iso)?.name ?? iso.toUpperCase();
  const shownCodes = pair ? listed.filter((iso) => pair.includes(iso)) : listed;
  const rows: RowCountry[] = shownCodes.map((iso) => ({
    id: iso,
    name: DESIGN_NAMES[iso] ?? countryNameFromIso(iso, language) ?? iso.toUpperCase(),
    ...countryFlag(iso),
  }));
  // On changed-country the address's new country is chosen at first, and it
  // counts as the pick until the shopper taps another.
  const initial = pair ? pair[0] : null;

  const t = (key: DemoKey) => words[key] ?? key;
  const nav: DemoNav = {
    shown: null,
    navigate: () => {},
    back: () => {},
    locale,
    t,
    barShrink: appBarShrink,
  };

  const savePick = (iso: string) => {
    picked.current = iso;
    setLocaizationCookies(iso, language);
    // The old popup set `language` too; proxy.ts and fetchData read it.
    setCookie(COOKIE_NAMES.lANGUAGE, language, {
      path: "/",
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 365 * 24 * 60 * 60,
      httpOnly: false,
    });
  };

  /** After a pick: one full load in the picked country. */
  const endInCountry = () => {
    const to = endAddress(picked.current ?? initial, language, listed, window.location);
    // No pick yet (the picker has no way out, so this should not happen):
    // stay in the flow rather than land on an address that shows it again.
    if (!to) return;
    markAfterPick();
    window.location.replace(to);
  };

  return (
    <NavCtx.Provider value={nav}>
      <NewLoginWidget
        initialStep={needsCountry ? "country-picker" : "quick-preview"}
        onFinish={needsCountry ? endInCountry : close}
        // With a country, the column waits until the splash knows where it
        // goes: it rises into the Quick Preview for a guest only.
        splashHeld={!needsCountry && !guest}
        onSplashDone={() => setSplashDone(true)}
        countryPicker={(onPicked) => (
          <CountryPickerBody
            countries={rows}
            initial={initial}
            only={pair}
            note={
              pair && (
                <Rich
                  text={t("You previously visited from <m>{from}</m> but now accessing from <m>{to}</m>")}
                  // The names go through the page's words, as the picker's rows do.
                  values={{ from: t(nameOf(pair[1]) as DemoKey), to: t(nameOf(pair[0]) as DemoKey) }}
                />
              )
            }
            failed={loadFailed}
            onRetry={onRetry}
            onDone={(iso) => {
              savePick(iso);
              // A verified shopper gets no Quick Preview and no login.
              if (isValidPhone((useAppStore.getState().userProfile as any)?.phone)) endInCountry();
              else onPicked();
            }}
          />
        )}
      />
    </NavCtx.Provider>
  );
}
