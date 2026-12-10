// Real-user speed metrics ("web vitals") for the Docker storefront.
//
// Browsers send batches to `POST /vitals` (see components/SpeedMetricsReporter).
// server.mjs calls handleSpeedMetricsRequest() before Next.js runs, so the
// values land in the same prom-client registry that `GET /metrics` serves.
//
// This module has no Next.js imports on purpose: it can later move to its own
// small container with no code change.
//
// Two histogram groups, one per question:
//   - web_vital_*{country, device}  overall score, by country, by device
//   - web_vital_route_*{route, device}  score by page
// A single group with route x country x device would be about 200,000 series.
// Two groups are about 11,000.
//
// Anyone on the internet can call /vitals, so every value is checked, and no
// label value ever comes straight from the client.

import { BlockList, isIP } from "node:net";
import client from "prom-client";
import { normalizeRoute } from "./httpObservability.mjs";

export const SPEED_METRICS_MAX_BODY_BYTES = 16384;
export const SPEED_METRICS_MAX_POINTS = 20;

// Rate limit per visitor IP. A page view sends about 2 batches, so a real
// visitor stays far below it. It is higher than a usual API limit because many
// mobile users in Syria share one carrier IP.
export const SPEED_METRICS_RATE_PER_SECOND = 20;
export const SPEED_METRICS_BURST = 40;
const MAX_TRACKED_VISITORS = 10000;

// Cloudflare's edge ranges, from https://www.cloudflare.com/ips-v4 and
// https://www.cloudflare.com/ips-v6 (checked 2026-12-05). Cloudflare changes
// them rarely. A stale list only means a Cloudflare call is counted under the
// edge IP: more visitors share one limit. Nothing breaks.
const CLOUDFLARE_RANGES = [
  "173.245.48.0/20",
  "103.21.244.0/22",
  "103.22.200.0/22",
  "103.31.4.0/22",
  "141.101.64.0/18",
  "108.162.192.0/18",
  "190.93.240.0/20",
  "188.114.96.0/20",
  "197.234.240.0/22",
  "198.41.128.0/17",
  "162.158.0.0/15",
  "104.16.0.0/13",
  "104.24.0.0/14",
  "172.64.0.0/13",
  "131.0.72.0/22",
  "2400:cb00::/32",
  "2606:4700::/32",
  "2803:f800::/32",
  "2405:b500::/32",
  "2405:8100::/32",
  "2a06:98c0::/29",
  "2c0f:f248::/32",
];

const cloudflareEdges = new BlockList();
for (const range of CLOUDFLARE_RANGES) {
  const [address, prefix] = range.split("/");
  cloudflareEdges.addSubnet(address, Number(prefix), isIP(address) === 6 ? "ipv6" : "ipv4");
}

const MAX_PATH_LENGTH = 512;
const MAX_TIME_MS = 60000;
const MAX_CLS = 10;

// Bucket edges include both score points of each metric (the "good" and the
// "poor" limit), so the colour of a P75 value is exact.
const METRICS = {
  TTFB: {
    name: "ttfb_seconds",
    isTime: true,
    buckets: [0.1, 0.2, 0.4, 0.6, 0.8, 1, 1.4, 1.8, 2.5, 4, 6, 10],
  },
  FCP: {
    name: "fcp_seconds",
    isTime: true,
    buckets: [0.4, 0.8, 1.2, 1.5, 1.8, 2.2, 2.6, 3, 4, 6, 10, 20],
  },
  LCP: {
    name: "lcp_seconds",
    isTime: true,
    buckets: [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 8, 10, 20],
  },
  INP: {
    name: "inp_seconds",
    isTime: true,
    buckets: [0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.75, 1, 2, 5],
  },
  CLS: {
    name: "cls",
    isTime: false,
    buckets: [0.01, 0.05, 0.1, 0.15, 0.2, 0.25, 0.4, 0.6, 1, 2],
  },
};

const BOT_UA_RE =
  /bot|crawl|spider|slurp|lighthouse|headless|preview|facebookexternalhit/i;
const MOBILE_UA_RE = /Mobi|Android|iPhone|iPod/i;
const COUNTRY_RE = /^[A-Z]{2}$/;
const UNKNOWN_COUNTRY = "XX";
const UNMATCHED_ROUTE = "__unmatched__";

function getOrCreateHistogram(register, fullName, help, labelNames, buckets) {
  return (
    register.getSingleMetric(fullName) ||
    new client.Histogram({
      name: fullName,
      help,
      labelNames,
      buckets,
      registers: [register],
    })
  );
}

function getSpeedMetrics() {
  const g = globalThis;
  if (g.__trydosSpeedMetrics) return g.__trydosSpeedMetrics;

  const register = client.register;
  const byCountry = {};
  const byRoute = {};
  for (const [metric, def] of Object.entries(METRICS)) {
    byCountry[metric] = getOrCreateHistogram(
      register,
      `web_vital_${def.name}`,
      `Real-user ${metric} by country and device.`,
      ["country", "device"],
      def.buckets,
    );
    byRoute[metric] = getOrCreateHistogram(
      register,
      `web_vital_route_${def.name}`,
      `Real-user ${metric} by route and device.`,
      ["route", "device"],
      def.buckets,
    );
  }

  const rejected =
    register.getSingleMetric("speed_metrics_rejected_total") ||
    new client.Counter({
      name: "speed_metrics_rejected_total",
      help: "Speed metric batches or points dropped by the /vitals checks.",
      labelNames: ["reason"],
      registers: [register],
    });

  g.__trydosSpeedMetrics = { byCountry, byRoute, rejected };
  return g.__trydosSpeedMetrics;
}

function headerValue(headers, name) {
  const value = headers?.[name];
  return Array.isArray(value) ? value[0] : value;
}

// CF-IPCountry is Cloudflare's own header only when the request came through
// Cloudflare. A caller that skips Cloudflare can send any value, and every new
// two-letter code would add series to /metrics. So the header counts only when
// one of these is true:
//   - nginx's X-Real-IP is a Cloudflare edge (nginx without real_ip).
//   - X-Real-IP equals CF-Connecting-IP (nginx with real_ip: it took the
//     visitor's IP from CF-Connecting-IP, which it does only for an edge).
// A caller that skips Cloudflare can still pass the second check by sending its
// own IP as CF-Connecting-IP. That gap closes when nginx accepts only
// Cloudflare's ranges; COUNTRY_RE keeps it to at most 676 codes until then.
function resolveCountry(headers) {
  const nginxPeer = plainIp(headerValue(headers, "x-real-ip"));
  if (!nginxPeer) return UNKNOWN_COUNTRY;
  const viaCloudflare =
    isCloudflareEdge(nginxPeer) ||
    plainIp(headerValue(headers, "cf-connecting-ip")) === nginxPeer;
  if (!viaCloudflare) return UNKNOWN_COUNTRY;
  const raw = String(headerValue(headers, "cf-ipcountry") ?? "").toUpperCase();
  return COUNTRY_RE.test(raw) && raw !== UNKNOWN_COUNTRY ? raw : UNKNOWN_COUNTRY;
}

// Only storefront page templates may become a label. normalizeRoute() copies
// raw segments for /api paths, so those would let a client create new series.
function resolveRoute(path) {
  if (typeof path !== "string" || path.length > MAX_PATH_LENGTH) {
    return UNMATCHED_ROUTE;
  }
  const route = normalizeRoute(path, 200);
  if (route === "/:locale" || route?.startsWith("/:locale/")) return route;
  return UNMATCHED_ROUTE;
}

function isValidValue(def, value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return false;
  }
  return value <= (def.isTime ? MAX_TIME_MS : MAX_CLS);
}

/**
 * Check one batch from the browser and record its values. Never throws.
 * Expected body: {"path":"/sy-en/...","metrics":[{"name":"LCP","value":1234}]}
 */
export function recordSpeedBatch({ body, headers }) {
  const { byCountry, byRoute, rejected } = getSpeedMetrics();

  const userAgent = String(headerValue(headers, "user-agent") ?? "");
  if (!userAgent || BOT_UA_RE.test(userAgent)) {
    rejected.inc({ reason: "bot" });
    return;
  }

  let batch;
  try {
    batch = JSON.parse(body);
  } catch {
    batch = null;
  }
  if (!batch || typeof batch !== "object" || !Array.isArray(batch.metrics)) {
    rejected.inc({ reason: "bad_json" });
    return;
  }
  if (batch.metrics.length > SPEED_METRICS_MAX_POINTS) {
    rejected.inc({ reason: "too_many_points" });
    return;
  }

  const device = MOBILE_UA_RE.test(userAgent) ? "mobile" : "desktop";
  const country = resolveCountry(headers);
  const route = resolveRoute(batch.path);

  for (const point of batch.metrics) {
    const metric = point?.name;
    const def = Object.hasOwn(METRICS, metric) ? METRICS[metric] : undefined;
    if (!def) {
      rejected.inc({ reason: "bad_metric" });
      continue;
    }
    if (!isValidValue(def, point.value)) {
      rejected.inc({ reason: "bad_value" });
      continue;
    }
    const value = def.isTime ? point.value / 1000 : point.value;
    byCountry[metric].observe({ country, device }, value);
    byRoute[metric].observe({ route, device }, value);
  }
}

// "::ffff:1.2.3.4" is how Node shows an IPv4 socket on a dual-stack port.
function plainIp(value) {
  const ip = String(value ?? "").trim().replace(/^::ffff:/i, "");
  return isIP(ip) ? ip : null;
}

function isCloudflareEdge(ip) {
  return cloudflareEdges.check(ip, isIP(ip) === 6 ? "ipv6" : "ipv4");
}

/**
 * The visitor's IP, for the rate limit. The request path is
 * visitor -> Cloudflare -> nginx -> this server.
 *   - nginx writes X-Real-IP itself, so a client cannot fake it.
 *   - Our server also answers callers that skip Cloudflare. Those callers can
 *     send any CF-Connecting-IP. So that header counts only when X-Real-IP is
 *     a Cloudflare edge.
 *   - With no nginx in front (a local run), the socket address is used.
 */
export function resolveSpeedClientIp(headers, socketAddress) {
  const nginxPeer = plainIp(headerValue(headers, "x-real-ip"));
  if (!nginxPeer) return plainIp(socketAddress) ?? "unknown";
  if (!isCloudflareEdge(nginxPeer)) return nginxPeer;
  return plainIp(headerValue(headers, "cf-connecting-ip")) ?? nginxPeer;
}

/**
 * Token bucket per IP: up to `burst` calls at once, refilled at
 * `ratePerSecond`. Memory stays bounded: past `maxTracked` IPs, idle IPs are
 * dropped first, and if that is not enough the table starts again.
 */
export function createSpeedRateLimiter({
  ratePerSecond = SPEED_METRICS_RATE_PER_SECOND,
  burst = SPEED_METRICS_BURST,
  maxTracked = MAX_TRACKED_VISITORS,
} = {}) {
  const buckets = new Map();

  const refill = (bucket, now) => {
    const elapsedSeconds = Math.max(0, now - bucket.at) / 1000;
    bucket.tokens = Math.min(burst, bucket.tokens + elapsedSeconds * ratePerSecond);
    bucket.at = now;
  };

  const makeRoom = (now) => {
    for (const [ip, bucket] of buckets) {
      refill(bucket, now);
      if (bucket.tokens >= burst) buckets.delete(ip);
    }
    if (buckets.size >= maxTracked) buckets.clear();
  };

  return {
    allow(ip, now = Date.now()) {
      let bucket = buckets.get(ip);
      if (!bucket) {
        if (buckets.size >= maxTracked) makeRoom(now);
        bucket = { tokens: burst, at: now };
        buckets.set(ip, bucket);
      }
      refill(bucket, now);
      if (bucket.tokens < 1) return false;
      bucket.tokens -= 1;
      return true;
    },
    get size() {
      return buckets.size;
    },
  };
}

const speedRateLimiter = createSpeedRateLimiter();

/**
 * Read the request body as text, up to maxBytes. Resolves null when the body
 * is larger, and stops reading it.
 */
export function readLimitedBody(req, maxBytes) {
  const announced = Number(headerValue(req.headers, "content-length"));
  if (Number.isFinite(announced) && announced > maxBytes) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      resolve(value);
    };

    req.on("data", (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > maxBytes) {
        finish(null);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => finish(Buffer.concat(chunks).toString("utf8")));
    req.on("error", () => finish(null));
    req.on("close", () => finish(null));
  });
}

/**
 * Handle `POST /vitals`. Always answers 204 with no body, so bad input tells
 * the sender nothing. Never throws.
 */
export async function handleSpeedMetricsRequest(req, res) {
  try {
    const ip = resolveSpeedClientIp(req.headers, req.socket?.remoteAddress);
    if (!speedRateLimiter.allow(ip)) {
      getSpeedMetrics().rejected.inc({ reason: "rate_limited" });
      req.resume(); // throw the body away unread
    } else {
      await recordFromBody(req);
    }
  } catch {
    // Never let a bad beacon break the server.
  }

  if (!res.writableEnded && !res.destroyed) {
    res.writeHead(204, { "Cache-Control": "no-store" });
    res.end();
  }
}

async function recordFromBody(req) {
  const body = await readLimitedBody(req, SPEED_METRICS_MAX_BODY_BYTES);
  if (body === null) {
    getSpeedMetrics().rejected.inc({ reason: "body_too_large" });
  } else {
    recordSpeedBatch({ body, headers: req.headers });
  }
}
