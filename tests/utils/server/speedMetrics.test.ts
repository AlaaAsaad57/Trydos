import { Readable } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getMetricsRegistry } from "utils/server/httpObservability.mjs";
import {
  SPEED_METRICS_BURST,
  SPEED_METRICS_MAX_BODY_BYTES,
  SPEED_METRICS_MAX_POINTS,
  SPEED_METRICS_RATE_PER_SECOND,
  createSpeedRateLimiter,
  handleSpeedMetricsRequest,
  readLimitedBody,
  recordSpeedBatch,
  resolveSpeedClientIp,
} from "utils/server/speedMetrics.mjs";

const MOBILE_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const DESKTOP_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const GOOGLEBOT_UA =
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

const FULL_BATCH = [
  { name: "TTFB", value: 300 },
  { name: "FCP", value: 1200 },
  { name: "LCP", value: 2100 },
  { name: "INP", value: 150 },
  { name: "CLS", value: 0.05 },
];

const COUNTRY_HISTOGRAMS = [
  "web_vital_ttfb_seconds",
  "web_vital_fcp_seconds",
  "web_vital_lcp_seconds",
  "web_vital_inp_seconds",
  "web_vital_cls",
];

function send(
  payload: unknown,
  headers: Record<string, string | undefined> = {},
) {
  recordSpeedBatch({
    body: typeof payload === "string" ? payload : JSON.stringify(payload),
    // The normal path: the visitor came through Cloudflare, so nginx's
    // X-Real-IP is a Cloudflare edge and CF-IPCountry is Cloudflare's own.
    headers: {
      "user-agent": MOBILE_UA,
      "x-real-ip": CLOUDFLARE_EDGE,
      "cf-ipcountry": "SY",
      ...headers,
    },
  });
}

async function metricText(name: string) {
  return (await getMetricsRegistry().getSingleMetricAsString(name)) ?? "";
}

async function rejected(reason: string) {
  const text = await metricText("speed_metrics_rejected_total");
  const match = text.match(
    new RegExp(`speed_metrics_rejected_total\\{reason="${reason}"\\} (\\d+)`),
  );
  return match ? Number(match[1]) : 0;
}

beforeEach(() => {
  getMetricsRegistry().resetMetrics();
});

describe("speed metrics handler — recording", () => {
  it("records each metric in its own histogram in seconds, labelled by country and device", async () => {
    send({ path: "/sy-en", metrics: FULL_BATCH });

    for (const name of COUNTRY_HISTOGRAMS) {
      expect(
        await metricText(name),
        `${name} should hold one point for a mobile visitor from SY`,
      ).toContain(`${name}_count{country="SY",device="mobile"} 1`);
    }
    expect(
      await metricText("web_vital_lcp_seconds"),
      "LCP 2100 ms should be stored as 2.1 seconds",
    ).toContain('web_vital_lcp_seconds_sum{country="SY",device="mobile"} 2.1');
    expect(
      await metricText("web_vital_cls"),
      "CLS has no unit and should be stored as sent",
    ).toContain('web_vital_cls_sum{country="SY",device="mobile"} 0.05');
  });

  it("records the route group by route and device", async () => {
    send({ path: "/sy-en/products/nike-9912", metrics: FULL_BATCH });

    expect(
      await metricText("web_vital_route_lcp_seconds"),
      "a product page visit should be counted under the product route template",
    ).toContain(
      'web_vital_route_lcp_seconds_count{route="/:locale/products/:productId",device="mobile"} 1',
    );
  });

  it("route label only holds storefront page templates", async () => {
    const unmatched: unknown[] = [
      "/api/a1",
      "/",
      "/simulateUser",
      "x".repeat(600),
      5,
      undefined,
    ];
    for (const path of unmatched) {
      getMetricsRegistry().resetMetrics();
      send({ path, metrics: [{ name: "LCP", value: 2000 }] });
      expect(
        await metricText("web_vital_route_lcp_seconds"),
        `path ${JSON.stringify(path)?.slice(0, 40)} should be counted as __unmatched__`,
      ).toContain(
        'web_vital_route_lcp_seconds_count{route="__unmatched__",device="mobile"} 1',
      );
    }

    getMetricsRegistry().resetMetrics();
    send({
      path: "/sy-en/settings/orders/55123",
      metrics: [{ name: "LCP", value: 2000 }],
    });
    expect(
      await metricText("web_vital_route_lcp_seconds"),
      "an order page should be stored as its template, never with the order id",
    ).toContain(
      'web_vital_route_lcp_seconds_count{route="/:locale/settings/orders/:id",device="mobile"} 1',
    );
  });

  it("country label accepts only two capital letters", async () => {
    send(
      { path: "/sy-en", metrics: [{ name: "LCP", value: 2000 }] },
      { "cf-ipcountry": "sy" },
    );
    expect(
      await metricText("web_vital_lcp_seconds"),
      "a lower-case country code should be stored in upper case",
    ).toContain('web_vital_lcp_seconds_count{country="SY",device="mobile"} 1');

    for (const country of ["T1", "XX", "USA", "S Y", undefined]) {
      getMetricsRegistry().resetMetrics();
      send(
        { path: "/sy-en", metrics: [{ name: "LCP", value: 2000 }] },
        { "cf-ipcountry": country },
      );
      expect(
        await metricText("web_vital_lcp_seconds"),
        `country header ${JSON.stringify(country)} should be stored as XX`,
      ).toContain('web_vital_lcp_seconds_count{country="XX",device="mobile"} 1');
    }
  });

  it("ignores CF-IPCountry from a caller that skipped Cloudflare", async () => {
    // The server's own IP answers without Cloudflare. There a caller can send
    // any CF-IPCountry, and 676 fake two-letter codes would add about 100,000
    // series to /metrics.
    send(
      { path: "/sy-en", metrics: [{ name: "LCP", value: 2000 }] },
      { "x-real-ip": VISITOR, "cf-ipcountry": "QZ" },
    );
    const text = await metricText("web_vital_lcp_seconds");
    expect(
      text,
      "a country header from a caller that skipped Cloudflare became a label",
    ).not.toContain('country="QZ"');
    expect(
      text,
      "a caller that skipped Cloudflare should be counted under country XX",
    ).toContain('web_vital_lcp_seconds_count{country="XX",device="mobile"} 1');
  });

  it("reads CF-IPCountry when nginx real_ip already turned X-Real-IP into the visitor", async () => {
    // With real_ip, nginx takes the visitor's IP from CF-Connecting-IP (only
    // when the peer is a Cloudflare edge). Then X-Real-IP is the visitor, never
    // an edge, and it equals CF-Connecting-IP.
    send(
      { path: "/sy-en", metrics: [{ name: "LCP", value: 2000 }] },
      { "x-real-ip": VISITOR, "cf-connecting-ip": VISITOR, "cf-ipcountry": "SY" },
    );
    expect(
      await metricText("web_vital_lcp_seconds"),
      "behind nginx real_ip, a Cloudflare visitor from SY was stored as XX",
    ).toContain('web_vital_lcp_seconds_count{country="SY",device="mobile"} 1');
  });

  it("ignores CF-IPCountry when nginx is not in front (local run)", async () => {
    send(
      { path: "/sy-en", metrics: [{ name: "LCP", value: 2000 }] },
      { "x-real-ip": undefined, "cf-ipcountry": "QZ" },
    );
    expect(
      await metricText("web_vital_lcp_seconds"),
      "with no nginx in front, the country header should not be trusted",
    ).toContain('web_vital_lcp_seconds_count{country="XX",device="mobile"} 1');
  });

  it("device is desktop unless the user agent looks like a phone", async () => {
    send(
      { path: "/sy-en", metrics: [{ name: "LCP", value: 2000 }] },
      { "user-agent": DESKTOP_UA },
    );
    expect(
      await metricText("web_vital_lcp_seconds"),
      "a Windows Chrome visitor should be counted as desktop",
    ).toContain('web_vital_lcp_seconds_count{country="SY",device="desktop"} 1');
  });
});

describe("speed metrics handler — rejecting", () => {
  it("drops a bot batch and counts it once", async () => {
    send({ path: "/sy-en", metrics: FULL_BATCH }, { "user-agent": GOOGLEBOT_UA });
    expect(
      await metricText("web_vital_lcp_seconds"),
      "a Googlebot batch should record no LCP point",
    ).not.toMatch(/web_vital_lcp_seconds_count\{[^}]*\} [1-9]/);
    expect(await rejected("bot"), "a Googlebot batch should count as one bot rejection").toBe(1);

    getMetricsRegistry().resetMetrics();
    send({ path: "/sy-en", metrics: FULL_BATCH }, { "user-agent": "" });
    expect(await rejected("bot"), "a batch with an empty user agent should count as a bot").toBe(1);
  });

  it("counts a body that is not JSON as bad_json", async () => {
    for (const body of ["", "not json", "[]", '{"metrics":5}']) {
      getMetricsRegistry().resetMetrics();
      send(body);
      expect(await rejected("bad_json"), `body ${JSON.stringify(body)} should count as bad_json`).toBe(1);
      expect(
        await metricText("web_vital_lcp_seconds"),
        `body ${JSON.stringify(body)} should record nothing`,
      ).not.toMatch(/web_vital_lcp_seconds_count\{[^}]*\} [1-9]/);
    }
  });

  it(`drops a batch with more than ${SPEED_METRICS_MAX_POINTS} points`, async () => {
    const metrics = Array.from({ length: SPEED_METRICS_MAX_POINTS + 1 }, () => ({
      name: "LCP",
      value: 2000,
    }));
    send({ path: "/sy-en", metrics });
    expect(await rejected("too_many_points"), "a 21-point batch should count as too_many_points").toBe(1);
    expect(
      await metricText("web_vital_lcp_seconds"),
      "a 21-point batch should record nothing",
    ).not.toMatch(/web_vital_lcp_seconds_count\{[^}]*\} [1-9]/);
  });

  it("drops only the bad point and keeps the rest", async () => {
    send({
      path: "/sy-en",
      metrics: [
        { name: "LCP", value: 2000 },
        { name: "FID", value: 10 },
        { name: "LCP", value: -1 },
        { name: "LCP", value: 60001 },
        { name: "CLS", value: 11 },
        { name: "INP", value: "200" },
        { name: "INP", value: null },
      ],
    });
    expect(
      await metricText("web_vital_lcp_seconds"),
      "the one good LCP point should still be recorded",
    ).toContain('web_vital_lcp_seconds_count{country="SY",device="mobile"} 1');
    expect(await rejected("bad_metric"), "FID is not an allowed metric").toBe(1);
    expect(
      await rejected("bad_value"),
      "-1, 60001, CLS 11, a string and null should each count as bad_value",
    ).toBe(5);
  });
});

describe("speed metrics handler — reading the body", () => {
  function streamOf(text: string, headers: Record<string, string> = {}) {
    return Object.assign(Readable.from([Buffer.from(text)]), { headers });
  }

  it("readLimitedBody returns the text of a small body", async () => {
    expect(
      await readLimitedBody(streamOf('{"a":1}'), SPEED_METRICS_MAX_BODY_BYTES),
      "a 7-byte body should be returned as text",
    ).toBe('{"a":1}');
  });

  it("readLimitedBody gives up on a body over the limit", async () => {
    expect(
      await readLimitedBody(streamOf("x".repeat(20 * 1024)), SPEED_METRICS_MAX_BODY_BYTES),
      "a 20 KB body with no content-length should be refused",
    ).toBeNull();
    expect(
      await readLimitedBody(
        streamOf("{}", { "content-length": "999999" }),
        SPEED_METRICS_MAX_BODY_BYTES,
      ),
      "a body that announces 999999 bytes should be refused before reading",
    ).toBeNull();
  });
});

// A Cloudflare edge address (inside 172.64.0.0/13) and two visitor addresses.
const CLOUDFLARE_EDGE = "172.68.10.20";
const CLOUDFLARE_EDGE_V6 = "2606:4700:10::6816:1";
const VISITOR = "5.155.10.1";
const OTHER_VISITOR = "31.9.44.2";

describe("speed metrics handler — who is the visitor", () => {
  it("uses CF-Connecting-IP when nginx says the request came from Cloudflare", () => {
    expect(
      resolveSpeedClientIp({ "x-real-ip": CLOUDFLARE_EDGE, "cf-connecting-ip": VISITOR }),
      "a call through Cloudflare should be counted under the visitor's IP, not the edge's",
    ).toBe(VISITOR);
    expect(
      resolveSpeedClientIp({ "x-real-ip": CLOUDFLARE_EDGE_V6, "cf-connecting-ip": VISITOR }),
      "an IPv6 Cloudflare edge should be recognised too",
    ).toBe(VISITOR);
  });

  it("ignores CF-Connecting-IP from a caller that skipped Cloudflare", () => {
    expect(
      resolveSpeedClientIp({ "x-real-ip": VISITOR, "cf-connecting-ip": OTHER_VISITOR }),
      "a direct caller can fake CF-Connecting-IP, so the address nginx saw must win",
    ).toBe(VISITOR);
  });

  it("falls back to the edge address when CF-Connecting-IP is not an IP", () => {
    expect(
      resolveSpeedClientIp({ "x-real-ip": CLOUDFLARE_EDGE, "cf-connecting-ip": "not-an-ip" }),
      "a broken CF-Connecting-IP must not become a rate-limit key",
    ).toBe(CLOUDFLARE_EDGE);
  });

  it("uses the socket address when nginx is not in front (local run)", () => {
    expect(
      resolveSpeedClientIp({ "cf-connecting-ip": OTHER_VISITOR }, "::ffff:127.0.0.1"),
      "with no X-Real-IP, the socket address is the only address that cannot be faked",
    ).toBe("127.0.0.1");
  });
});

describe("speed metrics handler — rate limit per visitor", () => {
  it(`allows a burst of ${SPEED_METRICS_BURST}, then refuses, then refills at ${SPEED_METRICS_RATE_PER_SECOND} a second`, () => {
    const limiter = createSpeedRateLimiter();
    const start = 1_000_000;
    for (let i = 1; i <= SPEED_METRICS_BURST; i++) {
      expect(limiter.allow(VISITOR, start), `call ${i} of the burst should pass`).toBe(true);
    }
    expect(
      limiter.allow(VISITOR, start),
      "the call right after a full burst should be refused",
    ).toBe(false);
    expect(
      limiter.allow(OTHER_VISITOR, start),
      "another visitor has their own limit and should pass",
    ).toBe(true);
    expect(
      limiter.allow(VISITOR, start + 1000 / SPEED_METRICS_RATE_PER_SECOND),
      "one refill step later the visitor should get one call again",
    ).toBe(true);
  });

  it("never keeps more visitors in memory than its maximum", () => {
    const limiter = createSpeedRateLimiter({ maxTracked: 2 });
    limiter.allow("1.1.1.1", 0);
    limiter.allow("2.2.2.2", 0);
    limiter.allow("3.3.3.3", 0);
    expect(
      limiter.size,
      "a flood of new addresses must not grow the table past maxTracked",
    ).toBeLessThanOrEqual(2);
  });

  it("answers 204 to a call over the limit and records nothing from it", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(5_000_000);
    try {
      const call = async (metric: string) => {
        const body = JSON.stringify({ path: "/sy-en", metrics: [{ name: metric, value: 120 }] });
        const req = Object.assign(Readable.from([Buffer.from(body)]), {
          headers: {
            "user-agent": MOBILE_UA,
            "cf-ipcountry": "SY",
            "x-real-ip": CLOUDFLARE_EDGE,
            "cf-connecting-ip": "5.155.99.99",
          },
          socket: { remoteAddress: "127.0.0.1" },
        });
        const res = {
          statusCode: 200,
          writableEnded: false,
          destroyed: false,
          writeHead(code: number) {
            this.statusCode = code;
          },
          end() {
            this.writableEnded = true;
          },
        };
        await handleSpeedMetricsRequest(req as any, res as any);
        return res.statusCode;
      };

      for (let i = 0; i < SPEED_METRICS_BURST; i++) await call("TTFB");
      expect(await call("INP"), "a call over the limit should still answer 204").toBe(204);
      expect(
        await metricText("web_vital_inp_seconds"),
        "the INP point sent over the limit should not be recorded",
      ).not.toContain('web_vital_inp_seconds_count{country="SY",device="mobile"}');
      expect(
        await rejected("rate_limited"),
        "the refused call should be counted as rate_limited",
      ).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
