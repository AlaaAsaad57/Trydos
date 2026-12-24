// The profile cookie of a faked shopper.
//
// The scripted cases answer the browser's calls, so the page believes somebody
// is signed in. The chat pages and the checkout also check that on the
// **server**, and the server reads the profile cookie a real sign-in writes
// (`chatGuestGate.ts`, `serverRequests/settings/screenPage.ts`). Without the
// cookie the page opens and is then replaced by the login page.
//
// It holds the case's own invented name and phone. No token goes with it.

import type { BrowserContext } from "@playwright/test";

import { COOKIE_NAMES } from "utils/cookies/cookie-manager";
import { LIVE_ORIGIN } from "./env";

export const seedFakeShopper = async (
  context: BrowserContext,
  shopper: { name: string; phone: string },
): Promise<void> => {
  await context.addCookies([
    {
      name: COOKIE_NAMES.USER_DATA,
      value: encodeURIComponent(JSON.stringify(shopper)),
      url: LIVE_ORIGIN,
      httpOnly: true,
    },
  ]);
};
