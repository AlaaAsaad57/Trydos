// A 401 on a call the test makes itself — what the app does, done the same way.
//
// ---------------------------------------------------------------------------
// Why this file exists
//
// An access token lives 60 seconds, and the refresh token is single-use: every
// exchange rotates the pair. So the app and a test can race for the same pair.
// Run 50679879588 (SD-13, 2026-12-20, server log, UTC):
//
//   21:29:33.583  app   /shop/auth/permissions  401   (token aged out)
//   21:29:34.116  app   refresh-token           200   (new pair; old refresh spent)
//   21:29:34.534  test  /shop/products          401   (sent with the old token)
//   21:29:35.081  test  refresh-token           401   (tried the spent refresh)
//   21:29:36.181  app   /shop/auth/permissions  200   (the session was fine)
//
// The test gave up after its own exchange was refused, and reported "the core
// backend refused the shop's product list". Nothing had refused anything: the
// browser already held the app's new pair.
//
// ---------------------------------------------------------------------------
// The rule, copied from the app
//
// `utils/fetchData.ts` refreshes on the first 401 and retries **whether or not
// its own exchange worked** — "the browser jar may already carry a concurrent
// winner's Set-Cookie". It stops only when the refresh route says the call is
// not renewable (`eligible: false`, or a sign-out in progress). So:
//
//   401 -> ask /api/auth/refresh once -> send the same call once more
//
// unless the route says "not renewable". One exchange, one retry, never a
// sign-in and never a new guest: a dead session still ends in a 401, and the
// case still goes red. Only the race is removed.
//
// A 401 means the backend did not do the work, so sending a write again is
// safe.

import type { Page } from "@playwright/test";

/** What the one exchange came to.
 *
 *  - `refreshed`     this call rotated the pair;
 *  - `refused`       the exchange failed — often because another call had just
 *                    spent the same refresh token, so the jar may be fresh;
 *  - `not-renewable` the route says this call cannot be renewed; no retry. */
export type Renewal = "refreshed" | "refused" | "not-renewable";

/** Ask the app's refresh route once, from inside the page, with its cookies.
 *
 *  `server` is the plain service name (`market`, `market-dashboard`, `chat`,
 *  `stories`, `comments`) — the route allow-lists the name, not the proxy's
 *  wire token. Never reads or returns token material. */
export const renewCredentialInPage = async (
  page: Page,
  options: { url: string; server: string },
): Promise<Renewal> =>
  await page.evaluate(async ({ url, server }) => {
    try {
      const response = await fetch("/api/auth/refresh", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url, server }),
      });
      const body = await response.json().catch(() => null);
      if (body?.eligible === false || body?.loggingOut === true) {
        return "not-renewable" as const;
      }
      return response.ok && body?.refreshed === true
        ? ("refreshed" as const)
        : ("refused" as const);
    } catch {
      // The app treats a refresh that could not be asked as renewable, and
      // retries. Same here.
      return "refused" as const;
    }
  }, options);

/** Send a call; on a 401, renew once and send it once more.
 *
 *  `send` must build a fresh request each time (a new `fetch` in the page), so
 *  the retry carries whatever credential the browser holds by then. */
export const sendWithRenewal = async <T extends { status: number }>(
  page: Page,
  options: { url: string; server: string },
  send: () => Promise<T>,
): Promise<{ answer: T; renewal: Renewal | null }> => {
  const first = await send();
  if (first.status !== 401) return { answer: first, renewal: null };

  const renewal = await renewCredentialInPage(page, options);
  if (renewal === "not-renewable") return { answer: first, renewal };

  return { answer: await send(), renewal };
};

/** One plain line for a failure message, so a 401 says whether the session
 *  was renewed before the call was refused again. Empty when no 401 happened. */
export const describeRenewal = (renewal: Renewal | null): string => {
  switch (renewal) {
    case "refreshed":
      return "it was still refused after the session was renewed and the call sent again";
    case "refused":
      return "the session could not be renewed, and the call sent again with the browser's current credential was refused too";
    case "not-renewable":
      return "the app's refresh route says this call cannot be renewed";
    default:
      return "";
  }
};
