import { cookies } from "next/headers";
import { getChatServerBaseUrl, getChatServerHeaders } from "utils/server/chatBackend";
import { COOKIE_NAMES } from "utils/cookies/cookie-manager";
import {
  REFRESH_TOKEN_ENDPOINT,
  CHAT_REFRESH_TOKEN_ENDPOINT,
  STORIES_REFRESH_TOKEN_ENDPOINT,
  COMMENTS_REFRESH_TOKEN_ENDPOINT,
} from "utils/fetch/Endpoints";
import {
  SECURE_COOKIE_OPTIONS,
  REFRESH_COOKIE_OPTIONS,
  setSecureCookieJSON,
  isVerifiedMarketUser,
} from "utils/server/tokenManager";
import { LogServerError } from "utils/serverErrorReporter";
import { logRequest, startTimer } from "reqLogger";

/**
 * Shared refresh-token exchange helpers (market: Go + Laravel auth contracts;
 * chat: dedicated chat backend contract).
 *
 * Design rules (tickets go-refresh-token, laravel-refresh-token):
 * - Refresh tokens are SINGLE-USE: never call this from a context that cannot
 *   persist cookies (callers probe writability first — HandleAuthedFetch — or
 *   are route handlers).
 * - Races resolve toward the browser jar: an upstream 401 ("invalid") NEVER
 *   deletes the refresh cookie here — a per-request snapshot cannot know
 *   whether a concurrent winner already rotated it. Deletion happens only on
 *   the expire route's nuke path, after its own last-chance attempt failed.
 * - The exchange goes to the backend that SERVES this user — the same routing
 *   rule as getMarketFetchBase/getServerBaseUrl (verified → Laravel, guest →
 *   Go). Go and Laravel share one DB, so a pair minted by either validates on
 *   both; each user simply refreshes where they are served.
 * - 5xx/timeout is never retried ("unavailable") — callers fail straight
 *   through to the existing fallback flow.
 * - Token values are never logged.
 */

export type RefreshOutcome =
  | { status: "refreshed"; token: string }
  | { status: "no-token" } // no refresh cookie stored (e.g. pre-rollout session)
  | { status: "invalid" } // upstream 401 — dead or raced; caller decides
  | { status: "ineligible" } // logout in progress — never mint mid-logout
  | { status: "unavailable" }; // 5xx / network / malformed — fail through

// Per-backend adapter registry (NFR-4 / AC-16). Both backends expose the same
// endpoint path and the same envelope; they differ only in base URL and in the
// fields their refresh response carries (see `laravel` below).
const REFRESH_BACKENDS = {
  go: {
    baseUrl: () => process.env.GO_BACKEND_URL || "",
    endpoint: REFRESH_TOKEN_ENDPOINT,
    buildBody: (refreshToken: string) =>
      JSON.stringify({ refresh_token: refreshToken }),
    // Response envelope: { isSuccessful, code, ..., data: { token,
    // expires_at, refresh_token, user } }
    parse: (json: any) => ({
      token: json?.data?.token as string | undefined,
      refreshToken: json?.data?.refresh_token as string | undefined,
      expiresAt: json?.data?.expires_at as string | undefined,
      user: json?.data?.user,
    }),
  },
  laravel: {
    baseUrl: () => process.env.BACKEND_URL || "",
    endpoint: REFRESH_TOKEN_ENDPOINT, // same path on both backends
    buildBody: (refreshToken: string) =>
      JSON.stringify({ refresh_token: refreshToken }),
    // Same envelope, two differences from Go: no `user` (the account is
    // unchanged by a refresh) and an extra `refresh_expires_at` we don't use.
    // The absent `user` is deliberate — doRefresh only writes User-Data when
    // the response carries one, so a rotation can never downgrade a verified
    // shopper's profile. Dates are `dd/mm/yyyy HH:MM:SS` here vs RFC3339 on
    // Go; harmless, `expires_at` is only stored, never parsed — token expiry
    // never drives a refresh (reactive-only: exchanges happen on a real 401).
    parse: (json: any) => ({
      token: json?.data?.token as string | undefined,
      refreshToken: json?.data?.refresh_token as string | undefined,
      expiresAt: json?.data?.expires_at as string | undefined,
      user: json?.data?.user,
    }),
  },
} as const;

// Single-flight, KEYED ON THE CREDENTIAL BEING SPENT.
//
// Parallel 401s must share one exchange, or the single-use token is burned N
// times (NFR-1). But the flight cannot be a bare module variable: module scope
// lives for the whole server process while a cookie jar lives for one request,
// so two DIFFERENT visitors served by the same instance at the same moment would
// share an exchange — and the second would be handed the first's freshly minted
// token, which the caller then puts on its own retry. That is a cross-visitor
// credential leak, not a saved round trip.
//
// Keying on the refresh credential itself gets the intent exactly right: the
// same visitor's parallel requests hold the same credential and share, two
// visitors hold different ones and do not.
const marketFlights = new Map<string, Promise<RefreshOutcome>>();
const chatFlights = new Map<string, Promise<RefreshOutcome>>();
const storiesFlights = new Map<string, Promise<RefreshOutcome>>();
const commentsFlights = new Map<string, Promise<RefreshOutcome>>();

async function singleFlight(
  flights: Map<string, Promise<RefreshOutcome>>,
  cookieName: string,
  run: () => Promise<RefreshOutcome>,
): Promise<RefreshOutcome> {
  let key: string | undefined;
  try {
    key = (await cookies()).get(cookieName)?.value;
  } catch {
    key = undefined;
  }

  // Nothing to share on: `run` decides what a missing credential means.
  if (!key) return run();

  const running = flights.get(key);
  if (running) return running;

  const flight = run().finally(() => {
    // Only clear our own entry: a credential rotated and re-used in the same
    // instance must not have a newer flight removed by an older one settling.
    if (flights.get(key) === flight) flights.delete(key);
  });
  flights.set(key, flight);
  return flight;
}

export async function refreshMarketSession(): Promise<RefreshOutcome> {
  return singleFlight(
    marketFlights,
    COOKIE_NAMES.MARKET_REFRESH_TOKEN,
    doRefresh,
  );
}

async function doRefresh(): Promise<RefreshOutcome> {
  try {
    const cookieStore = await cookies();

    // Logout in progress: never mint or rotate credentials mid-logout.
    if (cookieStore.get(COOKIE_NAMES.LOGOUT_GUARD)?.value) {
      return { status: "ineligible" };
    }

    const refreshToken = cookieStore.get(
      COOKIE_NAMES.MARKET_REFRESH_TOKEN,
    )?.value;
    if (!refreshToken) return { status: "no-token" };

    // Backend selection — the SAME rule as getMarketFetchBase/getServerBaseUrl:
    // verified users (valid phone in User-Data) are served entirely by Laravel,
    // guests by Go. Never re-implement this check here; it stays one source of
    // truth. Routing only — authorization stays with the backends.
    const backend = (await isVerifiedMarketUser())
      ? REFRESH_BACKENDS.laravel
      : REFRESH_BACKENDS.go;
    const local = cookieStore.get(COOKIE_NAMES.LOCAL)?.value || "gb-en";
    const [country, language] = local.split("-");

    let response: Response;
    const elapsed = startTimer();
    try {
      response = await fetch(backend.baseUrl() + backend.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          // Contract: Lang/Country update the stored locale on refresh —
          // send the shopper's current locale so it isn't reset to defaults.
          Lang: language || "en",
          Country: country || "gb",
        },
        body: backend.buildBody(refreshToken),
        credentials: "omit",
      });
    } catch (error) {
      LogServerError({ error, type: "refresh-token network failure" });
      await logRequest({
        server: "market",
        url: backend.endpoint,
        method: "POST",
        status: 0,
        durationMs: elapsed(),
        error,
      });
      return { status: "unavailable" };
    }

    await logRequest({
      server: "market",
      url: backend.endpoint,
      method: "POST",
      status: response.status,
      durationMs: elapsed(),
    });

    if (response.status === 401) {
      // Uniform 401 (dead OR raced). Do NOT delete the cookie here — see
      // header comment. Callers route to client-side recovery / expire.
      return { status: "invalid" };
    }

    const json = await response.json().catch(() => null);
    if (!response.ok || !json) {
      LogServerError({
        error: { status: response.status, message: json?.message },
        type: "refresh-token exchange failed",
      });
      return { status: "unavailable" };
    }

    const parsed = backend.parse(json);
    if (!parsed.token || !parsed.refreshToken) {
      LogServerError({
        error: { message: "refresh response missing token pair" },
        type: "refresh-token exchange failed",
      });
      return { status: "unavailable" };
    }

    // Persist the rotated pair — ALWAYS both together (AC-4/AC-13). Callers
    // guarantee a persistable context; a failure here is logged loudly
    // because it means a consumed single-use token could not be stored.
    try {
      cookieStore.set({
        name: COOKIE_NAMES.MARKET_TOKEN,
        value: parsed.token,
        ...SECURE_COOKIE_OPTIONS,
      });
      cookieStore.set({
        name: COOKIE_NAMES.MARKET_REFRESH_TOKEN,
        value: parsed.refreshToken,
        ...REFRESH_COOKIE_OPTIONS, // 30d, renewed on every rotation (AC-14)
      });
      if (parsed.user) {
        await setSecureCookieJSON(COOKIE_NAMES.USER_DATA, {
          ...parsed.user,
          expired_at: parsed.expiresAt,
        });
      }
    } catch (error) {
      LogServerError({
        error,
        type: "refresh-token rotated pair could not be persisted (caller violated writability contract)",
      });
    }

    return { status: "refreshed", token: parsed.token };
  } catch (error) {
    LogServerError({ error, type: "refresh-token unexpected failure" });
    return { status: "unavailable" };
  }
}

// Per-backend adapter for the chat service (single backend, dedicated token pair).
// Same contract as the market helper: single-use rotation, both cookies replaced,
// races resolve toward the browser jar, never delete the refresh cookie here.
const CHAT_REFRESH_BACKEND = {
  baseUrl: () => getChatServerBaseUrl(),
  endpoint: CHAT_REFRESH_TOKEN_ENDPOINT,
  buildBody: (refreshToken: string) =>
    JSON.stringify({ refresh_token: refreshToken }),
  // Response envelope mirrors the chat login response:
  // { data: { access_token, refresh_token, ... } }
  parse: (json: any) => ({
    token: json?.data?.access_token as string | undefined,
    refreshToken: json?.data?.refresh_token as string | undefined,
  }),
};

// Per-backend adapter for the stories service. Its own host (STORIES_BACKEND_URL,
// separate from the chat backend), but the same wire contract as chat: same
// path, same body, same response envelope. It keeps its own dedicated token
// pair so a stories 401 can be recovered without disturbing chat.
const STORIES_REFRESH_BACKEND = {
  baseUrl: () => process.env.STORIES_BACKEND_URL || "",
  endpoint: STORIES_REFRESH_TOKEN_ENDPOINT,
  buildBody: (refreshToken: string) =>
    JSON.stringify({ refresh_token: refreshToken }),
  // The stories backend is NOT self-consistent: its login response wraps the
  // pair ({ isSuccessful, data: { access_token, refresh_token, ... } }) but its
  // refresh response returns it FLAT at the top level
  // ({ user, access_token, refresh_token, token_type, expires_in }). Read the
  // flat shape first and keep the wrapped one as a fallback, so this keeps
  // working whichever shape the backend settles on.
  parse: (json: any) => ({
    token: (json?.access_token ?? json?.data?.access_token) as
      | string
      | undefined,
    refreshToken: (json?.refresh_token ?? json?.data?.refresh_token) as
      | string
      | undefined,
  }),
};

export async function refreshChatSession(): Promise<RefreshOutcome> {
  return singleFlight(
    chatFlights,
    COOKIE_NAMES.CHAT_REFRESH_TOKEN,
    doRefreshChat,
  );
}

async function doRefreshChat(): Promise<RefreshOutcome> {
  try {
    const cookieStore = await cookies();

    // Logout in progress: never mint or rotate credentials mid-logout.
    if (cookieStore.get(COOKIE_NAMES.LOGOUT_GUARD)?.value) {
      return { status: "ineligible" };
    }

    const refreshToken = cookieStore.get(COOKIE_NAMES.CHAT_REFRESH_TOKEN)?.value;
    if (!refreshToken) return { status: "no-token" };

    const backend = CHAT_REFRESH_BACKEND;
    const local = cookieStore.get(COOKIE_NAMES.LOCAL)?.value || "gb-en";
    const [country, language] = local.split("-");

    let response: Response;
    const elapsed = startTimer();
    try {
      response = await fetch(backend.baseUrl() + backend.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Lang: language || "en",
          Country: country || "gb",
          ...getChatServerHeaders(),
        },
        body: backend.buildBody(refreshToken),
        credentials: "omit",
      });
    } catch (error) {
      LogServerError({ error, type: "chat refresh-token network failure" });
      await logRequest({
        server: "chat",
        url: backend.endpoint,
        method: "POST",
        status: 0,
        durationMs: elapsed(),
        error,
      });
      return { status: "unavailable" };
    }

    await logRequest({
      server: "chat",
      url: backend.endpoint,
      method: "POST",
      status: response.status,
      durationMs: elapsed(),
    });

    if (response.status === 401) {
      // Uniform 401 (dead OR raced). Do NOT delete the refresh cookie here —
      // a concurrent winner may have rotated it; the jar-retry inherits it.
      return { status: "invalid" };
    }

    const json = await response.json().catch(() => null);
    if (!response.ok || !json) {
      LogServerError({
        error: { status: response.status, message: json?.message },
        type: "chat refresh-token exchange failed",
      });
      return { status: "unavailable" };
    }

    const parsed = backend.parse(json);
    if (!parsed.token || !parsed.refreshToken) {
      LogServerError({
        error: { message: "chat refresh response missing token pair" },
        type: "chat refresh-token exchange failed",
      });
      return { status: "unavailable" };
    }
   

    try {
      cookieStore.set({
        name: COOKIE_NAMES.CHAT_TOKEN,
        value: parsed.token,
        ...SECURE_COOKIE_OPTIONS,
      });
      cookieStore.set({
        name: COOKIE_NAMES.CHAT_REFRESH_TOKEN,
        value: parsed.refreshToken,
        ...REFRESH_COOKIE_OPTIONS,
      });
    } catch (error) {
      LogServerError({
        error,
        type: "chat refresh-token rotated pair could not be persisted (caller violated writability contract)",
      });
    }

    return { status: "refreshed", token: parsed.token };
  } catch (error) {
    LogServerError({ error, type: "chat refresh-token unexpected failure" });
    return { status: "unavailable" };
  }
}

export async function refreshStoriesSession(): Promise<RefreshOutcome> {
  return singleFlight(
    storiesFlights,
    COOKIE_NAMES.STORIES_REFRESH_TOKEN,
    doRefreshStories,
  );
}

async function doRefreshStories(): Promise<RefreshOutcome> {
  try {
    const cookieStore = await cookies();

    // Logout in progress: never mint or rotate credentials mid-logout.
    if (cookieStore.get(COOKIE_NAMES.LOGOUT_GUARD)?.value) {
      return { status: "ineligible" };
    }

    const refreshToken = cookieStore.get(COOKIE_NAMES.STORIES_REFRESH_TOKEN)?.value;
    if (!refreshToken) return { status: "no-token" };

    const backend = STORIES_REFRESH_BACKEND;
    const local = cookieStore.get(COOKIE_NAMES.LOCAL)?.value || "gb-en";
    const [country, language] = local.split("-");

    let response: Response;
    const elapsed = startTimer();
    try {
      response = await fetch(backend.baseUrl() + backend.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Lang: language || "en",
          Country: country || "gb",
        },
        body: backend.buildBody(refreshToken),
        credentials: "omit",
      });
    } catch (error) {
      LogServerError({ error, type: "stories refresh-token network failure" });
      await logRequest({
        server: "stories",
        url: backend.endpoint,
        method: "POST",
        status: 0,
        durationMs: elapsed(),
        error,
      });
      return { status: "unavailable" };
    }

    await logRequest({
      server: "stories",
      url: backend.endpoint,
      method: "POST",
      status: response.status,
      durationMs: elapsed(),
    });

    if (response.status === 401) {
      // Uniform 401 (dead OR raced). Do NOT delete the refresh cookie here —
      // a concurrent winner may have rotated it; the jar-retry inherits it.
      return { status: "invalid" };
    }

    const json = await response.json().catch(() => null);
    if (!response.ok || !json) {
      LogServerError({
        error: { status: response.status, message: json?.message },
        type: "stories refresh-token exchange failed",
      });
      return { status: "unavailable" };
    }

    const parsed = backend.parse(json);
    if (!parsed.token || !parsed.refreshToken) {
      LogServerError({
        error: { message: "stories refresh response missing token pair" },
        type: "stories refresh-token exchange failed",
      });
      return { status: "unavailable" };
    }

    try {
      cookieStore.set({
        name: COOKIE_NAMES.STORIES_TOKEN,
        value: parsed.token,
        ...SECURE_COOKIE_OPTIONS,
      });
      cookieStore.set({
        name: COOKIE_NAMES.STORIES_REFRESH_TOKEN,
        value: parsed.refreshToken,
        ...REFRESH_COOKIE_OPTIONS,
      });
    } catch (error) {
      LogServerError({
        error,
        type: "stories refresh-token rotated pair could not be persisted (caller violated writability contract)",
      });
    }

    return { status: "refreshed", token: parsed.token };
  } catch (error) {
    LogServerError({ error, type: "stories refresh-token unexpected failure" });
    return { status: "unavailable" };
  }
}

// Per-backend adapter for the comments service. Its own host
// (COMMENT_BACKEND_URL) and its own path — the comments backend has no /api/v1
// prefix, so it does NOT share the chat/stories path. Same contract otherwise:
// single-use rotation, both cookies replaced, races resolve toward the browser
// jar, never delete the refresh cookie here.
const COMMENTS_REFRESH_BACKEND = {
  baseUrl: () => process.env.COMMENT_BACKEND_URL || "",
  endpoint: COMMENTS_REFRESH_TOKEN_ENDPOINT,
  buildBody: (refreshToken: string) =>
    JSON.stringify({ refresh_token: refreshToken }),
  // Response envelope mirrors the comments sign-in response:
  // { isSuccessful, code, message, data: { token, expires_at, refresh_token } }.
  // The session credential is `token` here, not `access_token` as on chat and
  // stories.
  parse: (json: any) => ({
    token: json?.data?.token as string | undefined,
    refreshToken: json?.data?.refresh_token as string | undefined,
  }),
};

export async function refreshCommentsSession(): Promise<RefreshOutcome> {
  return singleFlight(
    commentsFlights,
    COOKIE_NAMES.COMMENTS_REFRESH_TOKEN,
    doRefreshComments,
  );
}

async function doRefreshComments(): Promise<RefreshOutcome> {
  try {
    const cookieStore = await cookies();

    // Logout in progress: never mint or rotate credentials mid-logout.
    if (cookieStore.get(COOKIE_NAMES.LOGOUT_GUARD)?.value) {
      return { status: "ineligible" };
    }

    const refreshToken = cookieStore.get(
      COOKIE_NAMES.COMMENTS_REFRESH_TOKEN,
    )?.value;
    if (!refreshToken) return { status: "no-token" };

    const backend = COMMENTS_REFRESH_BACKEND;
    const local = cookieStore.get(COOKIE_NAMES.LOCAL)?.value || "gb-en";
    const [country, language] = local.split("-");

    let response: Response;
    const elapsed = startTimer();
    try {
      response = await fetch(backend.baseUrl() + backend.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Lang: language || "en",
          Country: country || "gb",
        },
        body: backend.buildBody(refreshToken),
        credentials: "omit",
      });
    } catch (error) {
      LogServerError({ error, type: "comments refresh-token network failure" });
      await logRequest({
        server: "comments",
        url: backend.endpoint,
        method: "POST",
        status: 0,
        durationMs: elapsed(),
        error,
      });
      return { status: "unavailable" };
    }

    await logRequest({
      server: "comments",
      url: backend.endpoint,
      method: "POST",
      status: response.status,
      durationMs: elapsed(),
    });

    if (response.status === 401) {
      // Uniform 401 (dead OR raced). Do NOT delete the refresh cookie here —
      // a concurrent winner may have rotated it; the jar-retry inherits it.
      return { status: "invalid" };
    }

    const json = await response.json().catch(() => null);
    if (!response.ok || !json) {
      LogServerError({
        error: { status: response.status, message: json?.message },
        type: "comments refresh-token exchange failed",
      });
      return { status: "unavailable" };
    }

    const parsed = backend.parse(json);
    if (!parsed.token || !parsed.refreshToken) {
      LogServerError({
        error: { message: "comments refresh response missing token pair" },
        type: "comments refresh-token exchange failed",
      });
      return { status: "unavailable" };
    }

    try {
      // The comments session credential is stored under a deliberately opaque
      // cookie name (see COOKIE_NAMES.USER_ID_HASH).
      cookieStore.set({
        name: COOKIE_NAMES.USER_ID_HASH,
        value: parsed.token,
        ...SECURE_COOKIE_OPTIONS,
      });
      cookieStore.set({
        name: COOKIE_NAMES.COMMENTS_REFRESH_TOKEN,
        value: parsed.refreshToken,
        ...REFRESH_COOKIE_OPTIONS,
      });
    } catch (error) {
      LogServerError({
        error,
        type: "comments refresh-token rotated pair could not be persisted (caller violated writability contract)",
      });
    }

    return { status: "refreshed", token: parsed.token };
  } catch (error) {
    LogServerError({ error, type: "comments refresh-token unexpected failure" });
    return { status: "unavailable" };
  }
}
