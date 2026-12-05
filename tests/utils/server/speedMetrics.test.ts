import { Readable } from "node:stream";
import { beforeEach, describe, expect, it } from "vitest";
import { getMetricsRegistry } from "utils/server/httpObservability.mjs";
import {
  SPEED_METRICS_MAX_BODY_BYTES,
  SPEED_METRICS_MAX_POINTS,
  readLimitedBody,
  recordSpeedBatch,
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
    headers: { "user-agent": MOBILE_UA, "cf-ipcountry": "SY", ...headers },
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
