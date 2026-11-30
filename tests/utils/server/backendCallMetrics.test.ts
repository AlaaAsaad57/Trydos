// @vitest-environment node
//
// Tests for the backend-call metrics: one count per call the proxy makes to a
// backend, served on /metrics. The labels must stay bounded, because every new
// label value is a new Prometheus series. So most tests here check that a value
// from the client can never become a label as it is.
import { beforeEach, describe, expect, it } from "vitest";

import {
  backendPathTemplate,
  installBackendCallRecorder,
  MAX_PATH_TEMPLATES,
  recordBackendCall,
} from "utils/server/backendCallMetrics.mjs";
import { getMetricsRegistry } from "utils/server/httpObservability.mjs";

const COUNTER = "backend_requests_total";
const HISTOGRAM = "backend_request_duration_seconds";

/** Every value of one metric, as { labels, value } rows. */
const rowsOf = async (name: string) => {
  const metric = getMetricsRegistry().getSingleMetric(name);
  if (!metric) return [];
  return (await metric.get()).values;
};

/** The counter value for one exact label set, or undefined if it has none. */
const countFor = async (labels: Record<string, string>) => {
  const rows = await rowsOf(COUNTER);
  const row = rows.find((r: any) =>
    Object.entries(labels).every(([k, v]) => r.labels[k] === v),
  );
  return row?.value;
};

const aCall = (overrides: Record<string, unknown> = {}) => ({
  service: "market",
  backend: "core",
  method: "GET",
  path: "/customer/info",
  status: 200,
  durationSeconds: 0.25,
  ...overrides,
});

beforeEach(() => {
  getMetricsRegistry().resetMetrics();
  delete (globalThis as any).__trydosBackendCallMetrics;
  delete (globalThis as any).__trydosRecordBackendCall;
});

describe("turning a backend path into a template", () => {
  it("keeps a path that has no dynamic part", () => {
    expect(
      backendPathTemplate("/api/v1/stories/users_stories"),
      "a fixed path, with an API version, must stay as it is",
    ).toBe("/api/v1/stories/users_stories");
  });

  it("drops the query string, which can hold search words and ids", () => {
    expect(
      backendPathTemplate("/customer/order/details?order_id=991"),
      "the query string must never reach a label",
    ).toBe("/customer/order/details");
  });

  it("replaces a numeric id", () => {
    expect(
      backendPathTemplate("/shop/boutiques/42/edit"),
      "a numeric id must become :id",
    ).toBe("/shop/boutiques/:id/edit");
  });

  it("replaces a UUID and a 24-character chat id", () => {
    expect(
      backendPathTemplate("/shop/carts/0b6f4a52-8c7d-4e1a-9f3b-2d5e6c7a8b9c"),
      "a UUID must become :id",
    ).toBe("/shop/carts/:id");
    expect(
      backendPathTemplate("/api/v1/channels/65a1f0c2e4b0a1b2c3d4e5f6/unread"),
      "a 24-character chat id must become :id",
    ).toBe("/api/v1/channels/:id/unread");
  });

  it("replaces a product slug that carries digits", () => {
    expect(
      backendPathTemplate("/web/product/qtyPriceDetails/nike-air-max-9912"),
      "a product slug must become :id",
    ).toBe("/web/product/qtyPriceDetails/:id");
  });

  it("replaces a long or escaped segment, such as a device token", () => {
    expect(
      backendPathTemplate(`/firebase_device_tokens/${"a".repeat(60)}`),
      "a segment over 40 characters must become :id",
    ).toBe("/firebase_device_tokens/:id");
    expect(
      backendPathTemplate("/customer/order/rdb-request/ab%2Fcd/cancel"),
      "a segment with an escape must become :id",
    ).toBe("/customer/order/rdb-request/:id/cancel");
  });

  it("gives __other__ for a value that is not a path", () => {
    expect(backendPathTemplate(""), "an empty path").toBe("__other__");
    expect(backendPathTemplate("customer/info"), "no leading slash").toBe(
      "__other__",
    );
    expect(
      backendPathTemplate(`/${"a/".repeat(200)}`),
      "a path over 300 characters",
    ).toBe("__other__");
    expect(backendPathTemplate(42 as any), "not a string").toBe("__other__");
  });
});

describe("counting a backend call", () => {
  it("counts the call with its service, backend, method, path template and status", async () => {
    recordBackendCall(aCall({ path: "/shop/boutiques/42/edit", status: 500 }));

    expect(
      await countFor({
        target_service: "market",
        backend: "core",
        method: "GET",
        path: "/shop/boutiques/:id/edit",
        status: "500",
      }),
      "backend_requests_total has no row for this market (core) call",
    ).toBe(1);
  });

  it("records the duration, without the status label", async () => {
    recordBackendCall(aCall({ durationSeconds: 0.25 }));

    const sum = (await rowsOf(HISTOGRAM)).find(
      (r: any) => r.metricName === `${HISTOGRAM}_sum`,
    );
    expect(sum?.value, "the duration was not added to the histogram").toBe(0.25);
    expect(
      sum?.labels.status,
      "the histogram must not carry status, to keep its series few",
    ).toBeUndefined();
  });

  it("labels a call that got no answer as status error", async () => {
    recordBackendCall(aCall({ status: "error" }));

    expect(
      await countFor({ path: "/customer/info", status: "error" }),
      "a call with no answer must be counted as status error",
    ).toBe(1);
  });

  it("never copies an odd value from the client into a label", async () => {
    recordBackendCall(
      aCall({
        service: "Market<script>",
        backend: "somewhere",
        method: "BREW",
        status: 99999,
      }),
    );

    expect(
      await countFor({
        target_service: "other",
        backend: "none",
        method: "OTHER",
        status: "error",
      }),
      "odd service, backend, method and status values must become fixed words",
    ).toBe(1);
  });

  it("stops adding new paths after the limit, and counts the rest as __other__", async () => {
    // Unique paths with letters only ("/fill/aa", "/fill/ab", …), so none of
    // them is turned into :id.
    const letters = (i: number) =>
      String.fromCharCode(97 + Math.floor(i / 26)) +
      String.fromCharCode(97 + (i % 26));
    for (let i = 0; i < MAX_PATH_TEMPLATES; i += 1) {
      recordBackendCall(aCall({ path: `/fill/${letters(i)}` }));
    }
    recordBackendCall(aCall({ path: "/one/more/path" }));
    recordBackendCall(aCall({ path: "/fill/aa" }));

    expect(
      await countFor({ path: "/one/more/path" }),
      "a new path after the limit must not get its own series",
    ).toBeUndefined();
    expect(
      await countFor({ path: "__other__" }),
      "a new path after the limit must be counted as __other__",
    ).toBe(1);
    expect(
      await countFor({ path: "/fill/aa" }),
      "a path seen before the limit must still be counted by name",
    ).toBe(2);
  });

  it("never throws, even when the input is broken", () => {
    expect(
      () => recordBackendCall(undefined as any),
      "a broken call record must not break the request it describes",
    ).not.toThrow();
  });
});

describe("making the recorder reachable from the Next.js code", () => {
  it("puts the recorder on globalThis, where the proxy route looks for it", async () => {
    installBackendCallRecorder();

    (globalThis as any).__trydosRecordBackendCall(aCall());

    expect(
      await countFor({ path: "/customer/info", status: "200" }),
      "a call through the global recorder was not counted",
    ).toBe(1);
  });
});
