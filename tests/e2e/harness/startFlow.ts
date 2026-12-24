// Skip the start screens on a page that already knows its country.
//
// The app shows its start flow on **every full page load**: the splash, and for
// a guest also the Quick Preview and Get Started. It covers the page, so every
// `page.goto` in this suite would land under it.
//
// The app has one load that skips it: the load right after a country was picked.
// It leaves a mark in sessionStorage for that load (`startAfterPick.ts`). This
// writes the same mark before each page starts.
//
// **Not when the address still needs a country.** There the picker must come
// up, and the mark would hide it. The rule is the app's own (`Init.tsx`).

import type { BrowserContext } from "@playwright/test";

import { AFTER_PICK_KEY } from "components/DemoApp1/startAfterPick";

export const skipStartFlow = async (context: BrowserContext): Promise<void> => {
  await context.addInitScript((key) => {
    const query = new URLSearchParams(location.search);
    const needsCountry =
      location.pathname.startsWith("/gb-") ||
      query.has("no-country") ||
      query.has("changed-country");
    if (needsCountry) return;
    try {
      sessionStorage.setItem(key, String(Date.now()));
    } catch {
      // A page with no storage (`about:blank`) has no start flow either.
    }
  }, AFTER_PICK_KEY);
};
