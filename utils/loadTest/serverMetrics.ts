import "server-only";
import fs from "node:fs";
import os from "node:os";
import { monitorEventLoopDelay, type IntervalHistogram } from "node:perf_hooks";
import type {
  BackendEndpointMetric,
  MetricsPoint,
  RunServerDelta,
  RunTelemetry,
} from "./types";

interface PromMetricValue {
  value: number;
  labels: Record<string, string>;
  metricName?: string;
}

interface PromMetricJson {
  name: string;
  type: string;
  values: PromMetricValue[];
}

interface PromRegistryLike {
  getMetricsAsJSON: () => Promise<PromMetricJson[]>;
}

interface RawPromSnapshot {
  ts: number;
  prometheusConnected: boolean;
  httpCountByStatus: { total: number; s2xx: number; s4xx: number; s5xx: number };
  httpBuckets: Map<string, number>;
  httpSum: number;
  httpObsCount: number;
  backendCalls: Map<
    string,
    {
      service: string;
      backend: string;
      method: string;
      path: string;
      calls: number;
      errors: number;
      status4xx: number;
      status5xx: number;
    }
  >;
  backendHist: Map<
    string,
    {
      sum: number;
      count: number;
      buckets: Map<string, number>;
    }
  >;
}

interface GlobalMetricsState {
  elMonitor: IntervalHistogram | null;
  cpuCoresTotal: number;
  lastCpu: { usage: NodeJS.CpuUsage; hrtimeNs: bigint } | null;
  lastProm: RawPromSnapshot | null;
  lastPoint: MetricsPoint | null;
  lastSampleTs: number;
  timeline: MetricsPoint[];
  runBaselineRaw: RawPromSnapshot | null;
  activeTelemetry: RunTelemetry | null;
  peakTimer: ReturnType<typeof setInterval> | null;
  peakStartedAt: number;
}

// Minimum interval between real CPU/RPS/EventLoop delta computations.
// Prevents concurrent callers (Manager 2s poll, 1.5s peakTimer, baseline/after)
// from stealing samples from each other over tiny 50ms slices and causing spikes
// or bogus 0 req/s baseline readings!
const MIN_SAMPLE_WINDOW_MS = 1000;

const g = globalThis as typeof globalThis & {
  __trydosPromMetrics?: { register?: PromRegistryLike };
  __trydosLoadTestMetrics?: GlobalMetricsState;
};

/**
 * Determine effective CPU core budget for this process:
 * honors Docker cgroup v2 (`cpu.max`) and v1 (`cpu.cfs_quota_us`) limits,
 * falling back to `os.cpus().length`.
 */
function detectEffectiveCpuCores(): number {
  const hostCores = Math.max(1, os.cpus().length);
  try {
    // Linux cgroup v2: "<quota> <period>" e.g. "200000 100000" or "max 100000"
    if (fs.existsSync("/sys/fs/cgroup/cpu.max")) {
      const text = fs.readFileSync("/sys/fs/cgroup/cpu.max", "utf8").trim();
      const [quotaStr, periodStr] = text.split(/\s+/);
      if (quotaStr !== "max") {
        const quota = Number(quotaStr);
        const period = Number(periodStr);
        if (quota > 0 && period > 0) {
          return Math.min(hostCores, Math.max(0.25, quota / period));
        }
      }
    }
    // Linux cgroup v1
    if (
      fs.existsSync("/sys/fs/cgroup/cpu/cpu.cfs_quota_us") &&
      fs.existsSync("/sys/fs/cgroup/cpu/cpu.cfs_period_us")
    ) {
      const quota = Number(
        fs.readFileSync("/sys/fs/cgroup/cpu/cpu.cfs_quota_us", "utf8").trim(),
      );
      const period = Number(
        fs.readFileSync("/sys/fs/cgroup/cpu/cpu.cfs_period_us", "utf8").trim(),
      );
      if (quota > 0 && period > 0) {
        return Math.min(hostCores, Math.max(0.25, quota / period));
      }
    }
  } catch {
    // Non-Linux or unreadable cgroup; use host core count
  }
  return hostCores;
}

function getMetricsState(): GlobalMetricsState {
  if (!g.__trydosLoadTestMetrics) {
    let elMonitor: IntervalHistogram | null = null;
    try {
      elMonitor = monitorEventLoopDelay({ resolution: 20 });
      elMonitor.enable();
    } catch {
      elMonitor = null;
    }
    g.__trydosLoadTestMetrics = {
      elMonitor,
      cpuCoresTotal: Math.round(detectEffectiveCpuCores() * 100) / 100,
      lastCpu: {
        usage: process.cpuUsage(),
        hrtimeNs: process.hrtime.bigint(),
      },
      lastProm: null,
      lastPoint: null,
      lastSampleTs: 0,
      timeline: [],
      runBaselineRaw: null,
      activeTelemetry: null,
      peakTimer: null,
      peakStartedAt: 0,
    };
  }
  return g.__trydosLoadTestMetrics;
}

/**
 * Exclude internal load-test routes, observability probes, analytics beacons,
 * image optimizer, and unmatched/load-test page routes so Storefront HTTP RPS
 * and totals reflect genuine storefront pages & APIs.
 */
function isExcludedStorefrontRoute(route?: string): boolean {
  if (!route) return true;
  return (
    route.startsWith("/api/internal/load-test") ||
    route === "/metrics" ||
    route === "/health" ||
    route === "/vitals" ||
    route === "/_next/image" ||
    route.startsWith("/ingest") ||
    route === "__unmatched__"
  );
}

/**
 * Standard Prometheus histogram_quantile(q, buckets) interpolation on delta buckets.
 */
function histogramQuantile(
  buckets: Map<string, number>,
  quantile: number,
): number {
  const entries: Array<{ le: number; count: number }> = [];
  let total = 0;

  for (const [leStr, count] of buckets.entries()) {
    if (leStr === "+Inf") {
      total = count;
    } else {
      const le = Number(leStr);
      if (Number.isFinite(le)) {
        entries.push({ le, count });
      }
    }
  }

  entries.sort((a, b) => a.le - b.le);
  if (total <= 0) {
    total = entries.length ? entries[entries.length - 1].count : 0;
  }
  if (total <= 0 || entries.length === 0) return 0;

  const rank = quantile * total;
  let prevCount = 0;
  let prevLe = 0;

  for (const b of entries) {
    if (b.count >= rank) {
      const bucketCount = b.count - prevCount;
      if (bucketCount <= 0) return b.le;
      const fraction = (rank - prevCount) / bucketCount;
      return prevLe + (b.le - prevLe) * fraction;
    }
    prevCount = b.count;
    prevLe = b.le;
  }

  return entries[entries.length - 1].le;
}

function diffBuckets(
  cur: Map<string, number>,
  prev?: Map<string, number>,
): Map<string, number> {
  const out = new Map<string, number>();
  for (const [le, val] of cur.entries()) {
    const delta = Math.max(0, val - (prev?.get(le) ?? 0));
    out.set(le, delta);
  }
  return out;
}

async function readRawPromSnapshot(): Promise<RawPromSnapshot> {
  const ts = Date.now();
  const snap: RawPromSnapshot = {
    ts,
    prometheusConnected: false,
    httpCountByStatus: { total: 0, s2xx: 0, s4xx: 0, s5xx: 0 },
    httpBuckets: new Map(),
    httpSum: 0,
    httpObsCount: 0,
    backendCalls: new Map(),
    backendHist: new Map(),
  };

  const register = g.__trydosPromMetrics?.register;
  if (!register || typeof register.getMetricsAsJSON !== "function") {
    return snap;
  }

  try {
    const metrics = await register.getMetricsAsJSON();
    snap.prometheusConnected = true;

    for (const metric of metrics) {
      if (metric.name === "http_requests_total") {
        for (const v of metric.values || []) {
          if (isExcludedStorefrontRoute(v.labels?.route)) continue;
          const count = Number(v.value) || 0;
          const code = Number(v.labels?.status);
          snap.httpCountByStatus.total += count;
          if (code >= 200 && code < 400) snap.httpCountByStatus.s2xx += count;
          else if (code >= 400 && code < 500) snap.httpCountByStatus.s4xx += count;
          else if (code >= 500) snap.httpCountByStatus.s5xx += count;
        }
      } else if (metric.name === "http_request_duration_seconds") {
        for (const v of metric.values || []) {
          if (isExcludedStorefrontRoute(v.labels?.route)) continue;
          const val = Number(v.value) || 0;
          if (v.metricName?.endsWith("_bucket")) {
            const le = String(v.labels?.le ?? "+Inf");
            snap.httpBuckets.set(le, (snap.httpBuckets.get(le) ?? 0) + val);
          } else if (v.metricName?.endsWith("_sum")) {
            snap.httpSum += val;
          } else if (v.metricName?.endsWith("_count")) {
            snap.httpObsCount += val;
          }
        }
      } else if (metric.name === "backend_requests_total") {
        for (const v of metric.values || []) {
          const service = v.labels?.target_service || "unknown";
          const backend = v.labels?.backend || "none";
          const method = v.labels?.method || "GET";
          const path = v.labels?.path || "/";
          const statusStr = String(v.labels?.status ?? "");
          const count = Number(v.value) || 0;
          const key = `${service}|${backend}|${method}|${path}`;

          const entry = snap.backendCalls.get(key) ?? {
            service,
            backend,
            method,
            path,
            calls: 0,
            errors: 0,
            status4xx: 0,
            status5xx: 0,
          };
          entry.calls += count;
          const code = Number(statusStr);
          if (statusStr === "error" || !Number.isFinite(code)) {
            entry.errors += count;
          } else if (code >= 500) {
            entry.status5xx += count;
            entry.errors += count;
          } else if (code >= 400) {
            entry.status4xx += count;
          }
          snap.backendCalls.set(key, entry);
        }
      } else if (metric.name === "backend_request_duration_seconds") {
        for (const v of metric.values || []) {
          const service = v.labels?.target_service || "unknown";
          const backend = v.labels?.backend || "none";
          const method = v.labels?.method || "GET";
          const path = v.labels?.path || "/";
          const key = `${service}|${backend}|${method}|${path}`;
          const val = Number(v.value) || 0;

          const hist = snap.backendHist.get(key) ?? {
            sum: 0,
            count: 0,
            buckets: new Map<string, number>(),
          };
          if (v.metricName?.endsWith("_bucket")) {
            const le = String(v.labels?.le ?? "+Inf");
            hist.buckets.set(le, (hist.buckets.get(le) ?? 0) + val);
          } else if (v.metricName?.endsWith("_sum")) {
            hist.sum += val;
          } else if (v.metricName?.endsWith("_count")) {
            hist.count += val;
          }
          snap.backendHist.set(key, hist);
        }
      }
    }
  } catch {
    // Graceful fallback to Node runtime metrics
  }

  return snap;
}

function computeRunDelta(
  cur: RawPromSnapshot,
  base: RawPromSnapshot,
): RunServerDelta {
  const httpTotal = Math.max(
    0,
    cur.httpCountByStatus.total - base.httpCountByStatus.total,
  );
  const http2xx = Math.max(
    0,
    cur.httpCountByStatus.s2xx - base.httpCountByStatus.s2xx,
  );
  const http4xx = Math.max(
    0,
    cur.httpCountByStatus.s4xx - base.httpCountByStatus.s4xx,
  );
  const http5xx = Math.max(
    0,
    cur.httpCountByStatus.s5xx - base.httpCountByStatus.s5xx,
  );

  const obsDelta = Math.max(0, cur.httpObsCount - base.httpObsCount);
  const sumDelta = Math.max(0, cur.httpSum - base.httpSum);
  const httpAvgMs = obsDelta > 0 ? Math.round((sumDelta / obsDelta) * 1000) : 0;
  const httpDeltaBuckets = diffBuckets(cur.httpBuckets, base.httpBuckets);
  const httpP95Ms =
    obsDelta > 0
      ? Math.round(histogramQuantile(httpDeltaBuckets, 0.95) * 1000)
      : 0;

  let backendTotal = 0;
  let backendCoreCalls = 0;
  let backendGatewayCalls = 0;
  let backendErrors = 0;
  const endpoints: BackendEndpointMetric[] = [];

  for (const [key, curEntry] of cur.backendCalls.entries()) {
    const baseEntry = base.backendCalls.get(key);
    const calls = Math.max(0, curEntry.calls - (baseEntry?.calls ?? 0));
    if (calls <= 0) continue;

    const errors = Math.max(0, curEntry.errors - (baseEntry?.errors ?? 0));
    const status4xx = Math.max(
      0,
      curEntry.status4xx - (baseEntry?.status4xx ?? 0),
    );
    const status5xx = Math.max(
      0,
      curEntry.status5xx - (baseEntry?.status5xx ?? 0),
    );

    backendTotal += calls;
    if (curEntry.backend === "core") backendCoreCalls += calls;
    else if (curEntry.backend === "gateway") backendGatewayCalls += calls;
    backendErrors += errors;

    const curHist = cur.backendHist.get(key);
    const baseHist = base.backendHist.get(key);
    const hCount = Math.max(0, (curHist?.count ?? 0) - (baseHist?.count ?? 0));
    const hSum = Math.max(0, (curHist?.sum ?? 0) - (baseHist?.sum ?? 0));
    const avgMs = hCount > 0 ? Math.round((hSum / hCount) * 1000) : 0;
    const p95Ms =
      hCount > 0 && curHist
        ? Math.round(
            histogramQuantile(
              diffBuckets(curHist.buckets, baseHist?.buckets),
              0.95,
            ) * 1000,
          )
        : 0;

    endpoints.push({
      service: curEntry.service,
      backend: curEntry.backend,
      method: curEntry.method,
      path: curEntry.path,
      calls,
      errors,
      status4xx,
      status5xx,
      avgMs,
      p95Ms,
    });
  }

  endpoints.sort((a, b) => b.p95Ms - a.p95Ms || b.calls - a.calls);

  return {
    httpTotal,
    http2xx,
    http4xx,
    http5xx,
    httpAvgMs,
    httpP95Ms,
    backendTotal,
    backendCoreCalls,
    backendGatewayCalls,
    backendErrors,
    topEndpoints: endpoints.slice(0, 12),
  };
}

function mergePeak(prev: MetricsPoint | null, cur: MetricsPoint): MetricsPoint {
  if (!prev) return { ...cur };
  return {
    ts: cur.ts,
    cpuPct: Math.max(prev.cpuPct, cur.cpuPct),
    cpuCoresUsed: Math.max(prev.cpuCoresUsed, cur.cpuCoresUsed),
    cpuCoresTotal: cur.cpuCoresTotal,
    rssMb: Math.max(prev.rssMb, cur.rssMb),
    heapUsedMb: Math.max(prev.heapUsedMb, cur.heapUsedMb),
    heapTotalMb: Math.max(prev.heapTotalMb, cur.heapTotalMb),
    hostMemUsedPct: Math.max(prev.hostMemUsedPct, cur.hostMemUsedPct),
    hostMemUsedGb: Math.max(prev.hostMemUsedGb, cur.hostMemUsedGb),
    hostMemTotalGb: cur.hostMemTotalGb,
    loadAvg1m: Math.max(prev.loadAvg1m, cur.loadAvg1m),
    eventLoopLagMs: Math.max(prev.eventLoopLagMs, cur.eventLoopLagMs),
    httpRps: Math.max(prev.httpRps, cur.httpRps),
    httpAvgMs: Math.max(prev.httpAvgMs, cur.httpAvgMs),
    httpP95Ms: Math.max(prev.httpP95Ms, cur.httpP95Ms),
    http5xxRate: Math.max(prev.http5xxRate, cur.http5xxRate),
    prometheusConnected: prev.prometheusConnected || cur.prometheusConnected,
  };
}

export async function sampleServerMetrics(options?: {
  recordPeak?: boolean;
}): Promise<{
  current: MetricsPoint;
  timeline: MetricsPoint[];
  telemetry: RunTelemetry | null;
  raw: RawPromSnapshot;
}> {
  const state = getMetricsState();
  const now = Date.now();
  const raw = await readRawPromSnapshot();

  // Reuse the last valid sample if called within < 1s so concurrent callers
  // never divide CPU/RPS/EventLoop over tiny 50ms windows or reset to 0!
  if (state.lastPoint && now - state.lastSampleTs < MIN_SAMPLE_WINDOW_MS) {
    if (state.activeTelemetry && state.runBaselineRaw) {
      if (options?.recordPeak) {
        state.activeTelemetry.peak = mergePeak(
          state.activeTelemetry.peak,
          state.lastPoint,
        );
      }
      state.activeTelemetry.delta = computeRunDelta(raw, state.runBaselineRaw);
    }
    return {
      current: state.lastPoint,
      timeline: state.timeline,
      telemetry: state.activeTelemetry,
      raw,
    };
  }

  const nowNs = process.hrtime.bigint();
  const cpuNow = process.cpuUsage();

  let cpuCoresUsed = 0;
  let cpuPct = 0;
  if (state.lastCpu) {
    const elapsedUs = Number(nowNs - state.lastCpu.hrtimeNs) / 1000;
    if (elapsedUs >= 200_000) {
      const userDelta = Math.max(0, cpuNow.user - state.lastCpu.usage.user);
      const sysDelta = Math.max(0, cpuNow.system - state.lastCpu.usage.system);
      const rawCores = (userDelta + sysDelta) / elapsedUs;
      cpuCoresUsed = Math.min(
        state.cpuCoresTotal,
        Math.round(rawCores * 100) / 100,
      );
      // Normalized 0..100% of total container/host CPU cores (never > 100%)
      cpuPct = Math.min(
        100,
        Math.max(
          0,
          Math.round((rawCores / state.cpuCoresTotal) * 1000) / 10,
        ),
      );
      state.lastCpu = { usage: cpuNow, hrtimeNs: nowNs };
    }
  }

  let eventLoopLagMs = 0;
  if (state.elMonitor) {
    const p99Ns = state.elMonitor.percentile(99);
    // perf_hooks returns NaN or very large sentinel when no samples recorded yet
    eventLoopLagMs =
      Number.isFinite(p99Ns) && p99Ns >= 0 && p99Ns < 60_000_000_000
        ? Math.round((p99Ns / 1e6) * 10) / 10
        : 0;
    state.elMonitor.reset();
  }

  const mem = process.memoryUsage();
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = Math.max(0, totalMem - freeMem);

  let httpRps = 0;
  let httpAvgMs = 0;
  let httpP95Ms = 0;
  let http5xxRate = 0;

  if (state.lastProm && raw.prometheusConnected) {
    const dtSec = (raw.ts - state.lastProm.ts) / 1000;
    if (dtSec >= 0.8) {
      const dTotal = Math.max(
        0,
        raw.httpCountByStatus.total - state.lastProm.httpCountByStatus.total,
      );
      const d5xx = Math.max(
        0,
        raw.httpCountByStatus.s5xx - state.lastProm.httpCountByStatus.s5xx,
      );
      const dObs = Math.max(0, raw.httpObsCount - state.lastProm.httpObsCount);
      const dSum = Math.max(0, raw.httpSum - state.lastProm.httpSum);

      httpRps = Math.round((dTotal / dtSec) * 10) / 10;
      http5xxRate = Math.round((d5xx / dtSec) * 10) / 10;
      httpAvgMs = dObs > 0 ? Math.round((dSum / dObs) * 1000) : 0;
      httpP95Ms =
        dObs > 0
          ? Math.round(
              histogramQuantile(
                diffBuckets(raw.httpBuckets, state.lastProm.httpBuckets),
                0.95,
              ) * 1000,
            )
          : 0;

      state.lastProm = raw;
    }
  } else if (!state.lastProm) {
    state.lastProm = raw;
  }

  const point: MetricsPoint = {
    ts: raw.ts,
    cpuPct,
    cpuCoresUsed,
    cpuCoresTotal: state.cpuCoresTotal,
    rssMb: Math.round(mem.rss / (1024 * 1024)),
    heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
    heapTotalMb: Math.round(mem.heapTotal / (1024 * 1024)),
    hostMemUsedPct:
      totalMem > 0 ? Math.round((usedMem / totalMem) * 1000) / 10 : 0,
    hostMemUsedGb: Math.round((usedMem / 1024 ** 3) * 10) / 10,
    hostMemTotalGb: Math.round((totalMem / 1024 ** 3) * 10) / 10,
    loadAvg1m: Math.round((os.loadavg()[0] || 0) * 100) / 100,
    eventLoopLagMs,
    httpRps,
    httpAvgMs,
    httpP95Ms,
    http5xxRate,
    prometheusConnected: raw.prometheusConnected,
  };

  state.lastPoint = point;
  state.lastSampleTs = now;

  state.timeline.push(point);
  if (state.timeline.length > 60) {
    state.timeline.shift();
  }

  if (state.activeTelemetry && state.runBaselineRaw) {
    if (options?.recordPeak) {
      state.activeTelemetry.peak = mergePeak(state.activeTelemetry.peak, point);
    }
    state.activeTelemetry.delta = computeRunDelta(raw, state.runBaselineRaw);
  }

  return {
    current: point,
    timeline: state.timeline,
    telemetry: state.activeTelemetry,
    raw,
  };
}

function stopPeakSampler(state: GlobalMetricsState): void {
  if (state.peakTimer) {
    clearInterval(state.peakTimer);
    state.peakTimer = null;
  }
}

export async function captureBaselineTelemetry(
  runId: string,
): Promise<RunTelemetry> {
  const state = getMetricsState();
  stopPeakSampler(state);
  const { current, raw } = await sampleServerMetrics();
  state.runBaselineRaw = raw;
  state.activeTelemetry = {
    runId,
    baseline: { ...current },
    peak: { ...current },
    after: null,
    delta: computeRunDelta(raw, raw),
  };

  // Sample peak every 1.5s server-side during the run (auto-stops on completion or after 5m)
  state.peakStartedAt = Date.now();
  state.peakTimer = setInterval(() => {
    if (
      !state.activeTelemetry ||
      state.activeTelemetry.runId !== runId ||
      Date.now() - state.peakStartedAt > 5 * 60_000
    ) {
      stopPeakSampler(state);
      return;
    }
    sampleServerMetrics({ recordPeak: true }).catch(() => {});
  }, 1500);
  state.peakTimer.unref?.();

  return state.activeTelemetry;
}

export async function captureAfterTelemetry(
  runId: string,
): Promise<RunTelemetry | null> {
  const state = getMetricsState();
  stopPeakSampler(state);
  const { current, raw } = await sampleServerMetrics({ recordPeak: true });
  if (!state.activeTelemetry || state.activeTelemetry.runId !== runId) {
    return state.activeTelemetry;
  }
  state.activeTelemetry.after = { ...current };
  if (state.runBaselineRaw) {
    state.activeTelemetry.delta = computeRunDelta(raw, state.runBaselineRaw);
  }
  return state.activeTelemetry;
}

export function clearRunTelemetry(): void {
  const state = getMetricsState();
  stopPeakSampler(state);
  state.runBaselineRaw = null;
  state.activeTelemetry = null;
}
