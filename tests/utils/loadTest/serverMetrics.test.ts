import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import client from "prom-client";

vi.mock("server-only", () => ({}));

import {
  captureAfterTelemetry,
  captureBaselineTelemetry,
  clearRunTelemetry,
  detectEffectiveCpuCores,
  histogramQuantile,
  isExcludedStorefrontRoute,
  readSystemMemoryStats,
  sampleServerMetrics,
} from "utils/loadTest/serverMetrics";

describe("serverMetrics helpers", () => {
  it("excludes internal load-test, observability, and unmatched routes from storefront HTTP totals", () => {
    expect(isExcludedStorefrontRoute("/api/internal/load-test/metrics")).toBe(true);
    expect(isExcludedStorefrontRoute("/api/internal/load-test/stream")).toBe(true);
    expect(isExcludedStorefrontRoute("/:locale/load-test")).toBe(true);
    expect(isExcludedStorefrontRoute("/sy-en/load-test")).toBe(true);
    expect(isExcludedStorefrontRoute("/metrics")).toBe(true);
    expect(isExcludedStorefrontRoute("/health")).toBe(true);
    expect(isExcludedStorefrontRoute("/vitals")).toBe(true);
    expect(isExcludedStorefrontRoute("/_next/image")).toBe(true);
    expect(isExcludedStorefrontRoute("/ingest/*")).toBe(true);
    expect(isExcludedStorefrontRoute("__unmatched__")).toBe(true);

    // Genuine storefront routes stay included
    expect(isExcludedStorefrontRoute("/:locale")).toBe(false);
    expect(isExcludedStorefrontRoute("/:locale/products/:productId")).toBe(false);
    expect(isExcludedStorefrontRoute("/api/proxy")).toBe(false);
    expect(isExcludedStorefrontRoute("/api/auth/login")).toBe(false);
    expect(isExcludedStorefrontRoute("/api/home/boutiques")).toBe(false);
  });

  it("computes Prometheus-compatible histogram_quantile including small sample counts and +Inf overflow", () => {
    // 1 request in (0.1, 0.25] -> 0.1 + 0.15 * 0.95 = 0.2425
    const single = new Map<string, number>([
      ["0.05", 0],
      ["0.1", 0],
      ["0.25", 1],
      ["0.5", 1],
      ["+Inf", 1],
    ]);
    expect(histogramQuantile(single, 0.95)).toBeCloseTo(0.2425, 4);

    // 100 requests: 90 <= 0.25, 10 in (0.25, 0.5] -> rank=95 is halfway -> 0.375
    const hundred = new Map<string, number>([
      ["0.1", 40],
      ["0.25", 90],
      ["0.5", 100],
      ["1", 100],
      ["+Inf", 100],
    ]);
    expect(histogramQuantile(hundred, 0.95)).toBeCloseTo(0.375, 4);

    // Overflow in +Inf caps at highest finite bucket (10s)
    const overflow = new Map<string, number>([
      ["1", 5],
      ["10", 8],
      ["+Inf", 10],
    ]);
    expect(histogramQuantile(overflow, 0.95)).toBe(10);

    // Empty histogram returns 0
    expect(histogramQuantile(new Map(), 0.95)).toBe(0);
  });

  it("reports valid CPU cores and memory bounds", () => {
    expect(detectEffectiveCpuCores()).toBeGreaterThanOrEqual(0.25);
    const mem = readSystemMemoryStats();
    expect(mem.totalBytes).toBeGreaterThan(0);
    expect(mem.usedBytes).toBeGreaterThanOrEqual(0);
    expect(mem.usedPct).toBeGreaterThanOrEqual(0);
    expect(mem.usedPct).toBeLessThanOrEqual(100);
    expect(["container", "host"]).toContain(mem.scope);
  });
});

describe("serverMetrics Prometheus integration & non-interference", () => {
  const g = globalThis as any;
  let registry: client.Registry;
  let httpTotal: client.Counter;
  let httpDur: client.Histogram;
  let backendTotal: client.Counter;
  let backendDur: client.Histogram;
  let eventLoopCollectSpy: ReturnType<typeof vi.fn<() => void>>;

  beforeEach(() => {
    clearRunTelemetry();
    delete g.__trydosLoadTestMetrics;

    registry = new client.Registry();
    eventLoopCollectSpy = vi.fn();

    // Register a mock default event-loop gauge whose collect() MUST NOT be invoked
    // by serverMetrics sampling (otherwise Grafana's 15s histogram would be wiped!)
    new client.Gauge({
      name: "nodejs_eventloop_lag_seconds",
      help: "Mock default event loop gauge",
      registers: [registry],
      collect() {
        eventLoopCollectSpy();
      },
    });

    httpTotal = new client.Counter({
      name: "http_requests_total",
      help: "HTTP requests",
      labelNames: ["method", "route", "status"],
      registers: [registry],
    });
    httpDur = new client.Histogram({
      name: "http_request_duration_seconds",
      help: "HTTP duration",
      labelNames: ["method", "route", "status"],
      buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
      registers: [registry],
    });
    backendTotal = new client.Counter({
      name: "backend_requests_total",
      help: "Backend requests",
      labelNames: ["target_service", "backend", "method", "path", "status"],
      registers: [registry],
    });
    backendDur = new client.Histogram({
      name: "backend_request_duration_seconds",
      help: "Backend duration",
      labelNames: ["target_service", "backend", "method", "path"],
      buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
      registers: [registry],
    });

    g.__trydosPromMetrics = { register: registry };
  });

  afterEach(() => {
    clearRunTelemetry();
    delete g.__trydosLoadTestMetrics;
    delete g.__trydosPromMetrics;
  });

  it("NEVER calls collect() on default prom-client metrics (protects Grafana event-loop histogram)", async () => {
    await sampleServerMetrics();
    expect(eventLoopCollectSpy).not.toHaveBeenCalled();
  });

  it("accurately separates core, gateway, other services, 4xx, 5xx, and network errors in run delta", async () => {
    await captureBaselineTelemetry("run_test_1");

    // Excluded internal route must NOT count in Storefront HTTP totals
    httpTotal.inc({
      method: "GET",
      route: "/api/internal/load-test/metrics",
      status: "200",
    }, 50);

    // Genuine storefront HTTP traffic
    httpTotal.inc({ method: "GET", route: "/:locale", status: "200" }, 10);
    httpDur.observe({ method: "GET", route: "/:locale", status: "200" }, 0.15);
    httpTotal.inc({ method: "POST", route: "/api/proxy", status: "403" }, 2);
    httpTotal.inc({ method: "POST", route: "/api/proxy", status: "502" }, 1);

    // Backend calls across core, gateway, and chat + separated 4xx, 5xx, network errors
    backendTotal.inc(
      { target_service: "market", backend: "core", method: "POST", path: "/cart/add", status: "200" },
      5,
    );
    backendTotal.inc(
      { target_service: "market", backend: "core", method: "POST", path: "/cart/add", status: "403" },
      2,
    );
    backendTotal.inc(
      { target_service: "market", backend: "core", method: "POST", path: "/cart/add", status: "500" },
      1,
    );
    backendTotal.inc(
      { target_service: "market", backend: "core", method: "POST", path: "/cart/add", status: "error" },
      3,
    );
    backendDur.observe(
      { target_service: "market", backend: "core", method: "POST", path: "/cart/add" },
      0.3,
    );

    backendTotal.inc(
      { target_service: "market", backend: "gateway", method: "GET", path: "/web/home/startingSettings", status: "200" },
      4,
    );
    backendTotal.inc(
      { target_service: "chat", backend: "none", method: "GET", path: "/api/v1/chats", status: "200" },
      2,
    );

    const after = await captureAfterTelemetry("run_test_1");
    expect(after).not.toBeNull();
    expect(after!.after).not.toBeNull();
    expect(after!.delta).not.toBeNull();

    const d = after!.delta!;
    expect(d.httpTotal).toBe(13);
    expect(d.http2xx).toBe(10);
    expect(d.http4xx).toBe(2);
    expect(d.http5xx).toBe(1);

    expect(d.backendTotal).toBe(17);
    expect(d.backendCoreCalls).toBe(11);
    expect(d.backendGatewayCalls).toBe(4);
    expect(d.backendOtherCalls).toBe(2);
    expect(d.backend4xx).toBe(2);
    expect(d.backend5xx).toBe(1);
    expect(d.backendNetworkErrors).toBe(3);
    expect(d.backendErrors).toBe(4); // 5xx (1) + network errors (3)

    const cartEp = d.topEndpoints.find((e) => e.path === "/cart/add");
    expect(cartEp).toBeDefined();
    expect(cartEp!.calls).toBe(11);
    expect(cartEp!.status4xx).toBe(2);
    expect(cartEp!.status5xx).toBe(1);
    expect(cartEp!.networkErrors).toBe(3);
    expect(cartEp!.errors).toBe(4);

    // Still never touched default collectors!
    expect(eventLoopCollectSpy).not.toHaveBeenCalled();
  });

  it("single-flights concurrent sampleServerMetrics() calls without racing to bogus zeros", async () => {
    const [a, b, c] = await Promise.all([
      sampleServerMetrics({ recordPeak: true }),
      sampleServerMetrics({ recordPeak: true }),
      sampleServerMetrics({ recordPeak: true }),
    ]);

    expect(a.current.ts).toBe(b.current.ts);
    expect(b.current.ts).toBe(c.current.ts);
    expect(a.current.cpuPct).toBeGreaterThanOrEqual(0);
    expect(a.current.cpuPct).toBeLessThanOrEqual(100);
    expect(a.current.prometheusConnected).toBe(true);
  });
});
