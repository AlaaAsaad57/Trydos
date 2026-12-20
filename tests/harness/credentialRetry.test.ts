// @vitest-environment node
//
// A 401 on a call the browser suite makes itself must be handled the way the
// app handles it: renew once, then send again — even when this renewal is
// refused, because the app may have just spent the same single-use refresh
// token and the browser already holds the new pair.
//
// The real case is SD-13 in run 50679879588 (2026-12-20). Server log, UTC:
//
//   21:29:34.116  app   refresh-token    200   (new pair; old refresh spent)
//   21:29:34.534  test  /shop/products   401   (sent with the old token)
//   21:29:35.081  test  refresh-token    401   (tried the spent refresh)
//
// The test then reported "the core backend refused the shop's product list"
// although the session was fine.
//
// The page is faked: `evaluate` runs the given function here, in Node, against
// a scripted `fetch`. So the real in-page code of each helper is what runs.

import { afterEach, describe, expect, it, vi } from "vitest";

import { sellerCall, SELLER_SERVICE } from "../e2e/harness/sellerDashboard";
import { throughProxyInPage } from "../e2e/harness/orderCleanup";

type Step = { route: "proxy" | "refresh"; status: number; body: unknown };

/** A `fetch` that answers in this order, and fails the test on any extra call. */
const scriptFetch = (steps: Step[]): { calls: string[] } => {
  const calls: string[] = [];
  const queue = [...steps];
  vi.stubGlobal("fetch", async (input: string) => {
    const route = String(input).startsWith("/api/auth/refresh")
      ? "refresh"
      : "proxy";
    calls.push(route);
    const next = queue.shift();
    if (!next) throw new Error(`an unexpected extra ${route} call was made`);
    expect(route, `call ${calls.length} went to the wrong route`).toBe(
      next.route,
    );
    return new Response(JSON.stringify(next.body), { status: next.status });
  });
  return { calls };
};

/** Just enough of a Playwright page: `evaluate` runs the function here. */
const fakePage = {
  evaluate: async (fn: (arg: unknown) => unknown, arg: unknown) =>
    await fn(arg),
} as never;

const UNAUTHORIZED = { message: "Unauthorized." };
const PRODUCTS = { success: true, data: { data: [] } };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sellerCall after a 401", () => {
  it("sends again when the app already renewed the session (SD-13)", async () => {
    const { calls } = scriptFetch([
      { route: "proxy", status: 401, body: UNAUTHORIZED },
      { route: "refresh", status: 401, body: { refreshed: false } },
      { route: "proxy", status: 200, body: PRODUCTS },
    ]);

    const answer = await sellerCall(fakePage, {
      service: SELLER_SERVICE.dashboard,
      url: "/shop/products",
      method: "GET",
    });

    expect(
      calls,
      "after a 401 and a refused renewal, the call must be sent once more",
    ).toEqual(["proxy", "refresh", "proxy"]);
    expect(
      answer.status,
      "the second send carried the app's new credential, so it must succeed",
    ).toBe(200);
  });

  it("does not send again when the refresh route says the call cannot be renewed", async () => {
    const { calls } = scriptFetch([
      { route: "proxy", status: 401, body: UNAUTHORIZED },
      { route: "refresh", status: 200, body: { eligible: false } },
    ]);

    const answer = await sellerCall(fakePage, {
      service: SELLER_SERVICE.dashboard,
      url: "/shop/products",
      method: "GET",
    });

    expect(calls, "a call that cannot be renewed is not sent again").toEqual([
      "proxy",
      "refresh",
    ]);
    expect(answer.status, "the 401 is reported as it came").toBe(401);
    expect(
      answer.message,
      "the failure must say the call could not be renewed",
    ).toContain("cannot be renewed");
  });

  it("still reports a dead session as a 401, and says it tried", async () => {
    scriptFetch([
      { route: "proxy", status: 401, body: UNAUTHORIZED },
      { route: "refresh", status: 401, body: { refreshed: false } },
      { route: "proxy", status: 401, body: UNAUTHORIZED },
    ]);

    const answer = await sellerCall(fakePage, {
      service: SELLER_SERVICE.dashboard,
      url: "/shop/products",
      method: "GET",
    });

    expect(answer.ok, "a dead session must stay a failure").toBe(false);
    expect(answer.status, "the last answer is the one reported").toBe(401);
    expect(
      answer.message,
      "the failure must say the session could not be renewed",
    ).toContain("could not be renewed");
  });
});

describe("throughProxyInPage after a 401", () => {
  it("sends again when the app already renewed the session", async () => {
    const { calls } = scriptFetch([
      { route: "proxy", status: 401, body: UNAUTHORIZED },
      { route: "refresh", status: 401, body: { refreshed: false } },
      { route: "proxy", status: 200, body: { data: [] } },
    ]);

    const answer = await throughProxyInPage(fakePage, {
      target: "/customer/address/list",
      method: "GET",
      country: "sy",
      language: "en",
    });

    expect(
      calls,
      "after a 401 and a refused renewal, the call must be sent once more",
    ).toEqual(["proxy", "refresh", "proxy"]);
    expect(answer.status, "the second send must succeed").toBe(200);
  });
});
