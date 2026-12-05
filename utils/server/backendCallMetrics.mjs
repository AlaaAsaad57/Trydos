// Backend-call metrics for the Docker storefront (`node server.mjs`).
//
// Every API call from the browser goes through /api/proxy, so the HTTP metrics
// in httpObservability.mjs count all of them under one route, "/api/proxy".
// They cannot say which backend endpoint failed. This module counts each call
// the proxy makes to a backend, by service, backend, method, path and status:
//
//   backend_requests_total{target_service, backend, method, path, status}
//   backend_request_duration_seconds{target_service, backend, method, path}
//
// The histogram has no status label. Status would multiply its series (one per
// bucket) by the number of status codes, and the error rate comes from the
// counter anyway.
//
// HOW THE PROXY REACHES THIS MODULE
// The proxy route runs inside the Next.js bundle. If it imported prom-client,
// it could get its own bundled copy, and its numbers would never reach the
// registry that GET /metrics serves. So server.mjs calls
// installBackendCallRecorder(), which puts recordBackendCall on globalThis, the
// same way server.mjs shares its request context. On Vercel and in `next dev`
// there is no server.mjs, so the proxy finds no recorder and counts nothing.
//
// LABELS STAY BOUNDED
// Every new label value is a new Prometheus series. The path comes from the
// client, so it becomes a template (ids become ":id"), and after
// MAX_PATH_TEMPLATES different templates every new one is counted as
// "__other__". Every other label is mapped to a fixed list of words.

import client from "prom-client";
import { DEFAULT_HTTP_BUCKETS, getMetricsRegistry } from "./httpObservability.mjs";

/** Upper limit of different path templates per process. The app calls about
 *  150 different endpoints, so 300 leaves room without letting a client fill
 *  Prometheus. */
export const MAX_PATH_TEMPLATES = 300;

const MAX_PATH_LENGTH = 300;
const MAX_STATIC_SEGMENT_LENGTH = 40;
const OTHER_PATH = "__other__";

const API_VERSION_RE = /^v\d+$/i;
const STATIC_SEGMENT_RE = /^[A-Za-z_-]+$/;
const SERVICE_RE = /^[a-z_]{1,32}$/;
const BACKENDS = new Set(["core", "gateway"]);
const METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);

/**
 * Turn a backend path into a template with a fixed set of possible values.
 *
 * A segment stays as it is only when it looks like a fixed word of the API:
 * letters, "_" and "-" only, at most 40 characters. An API version ("v1")
 * also stays. Anything else (a number, a UUID, a chat id, a slug with digits,
 * a token, an escaped value) becomes ":id". The query string is dropped, since
 * it can hold search words and ids.
 */
export function backendPathTemplate(path) {
  if (typeof path !== "string") return OTHER_PATH;
  const pathOnly = path.split("?")[0].split("#")[0];
  if (!pathOnly.startsWith("/") || pathOnly.length > MAX_PATH_LENGTH) {
    return OTHER_PATH;
  }

  const segments = pathOnly.split("/").filter(Boolean);
  const template = segments.map((segment) =>
    API_VERSION_RE.test(segment) ||
    (STATIC_SEGMENT_RE.test(segment) &&
      segment.length <= MAX_STATIC_SEGMENT_LENGTH)
      ? segment
      : ":id",
  );
  return "/" + template.join("/");
}

function getBackendCallMetrics() {
  const g = globalThis;
  if (g.__trydosBackendCallMetrics) return g.__trydosBackendCallMetrics;

  const register = getMetricsRegistry();

  const requestsTotal =
    register.getSingleMetric("backend_requests_total") ||
    new client.Counter({
      name: "backend_requests_total",
      help: "Calls the storefront proxy made to a backend.",
      labelNames: ["target_service", "backend", "method", "path", "status"],
      registers: [register],
    });

  const requestDuration =
    register.getSingleMetric("backend_request_duration_seconds") ||
    new client.Histogram({
      name: "backend_request_duration_seconds",
      help: "Time until the backend answered a storefront proxy call, in seconds.",
      labelNames: ["target_service", "backend", "method", "path"],
      buckets: DEFAULT_HTTP_BUCKETS,
      registers: [register],
    });

  g.__trydosBackendCallMetrics = {
    requestsTotal,
    requestDuration,
    knownPaths: new Set(),
  };
  return g.__trydosBackendCallMetrics;
}

/** The template, or "__other__" once the limit of different templates is
 *  reached. A template seen before the limit is always kept. */
function boundedPath(state, path) {
  const template = backendPathTemplate(path);
  if (template === OTHER_PATH || state.knownPaths.has(template)) return template;
  if (state.knownPaths.size >= MAX_PATH_TEMPLATES) return OTHER_PATH;
  state.knownPaths.add(template);
  return template;
}

/** A status code from 100 to 599, or "error" when the call got no answer. */
function statusLabel(status) {
  return Number.isInteger(status) && status >= 100 && status <= 599
    ? String(status)
    : "error";
}

/**
 * Count one backend call.
 *
 * @param {object} call
 * @param {string} call.service  service role name (market, chat, wallet …)
 * @param {string} [call.backend]  "core" or "gateway" for market calls
 * @param {string} call.method
 * @param {string} call.path  the target path, as the client sent it
 * @param {number|"error"} call.status  the backend's status, or "error"
 * @param {number} call.durationSeconds
 *
 * Never throws: a metrics problem must not break the request it describes.
 */
export function recordBackendCall(call) {
  try {
    const state = getBackendCallMetrics();
    const service = String(call.service || "");
    const method = String(call.method || "GET").toUpperCase();

    const labels = {
      target_service: SERVICE_RE.test(service) ? service : "other",
      backend: BACKENDS.has(call.backend) ? call.backend : "none",
      method: METHODS.has(method) ? method : "OTHER",
      path: boundedPath(state, call.path),
    };

    state.requestsTotal.inc({ ...labels, status: statusLabel(call.status) });
    const seconds = Number(call.durationSeconds);
    if (Number.isFinite(seconds)) {
      state.requestDuration.observe(labels, Math.max(0, seconds));
    }
  } catch {
    // Metrics are best effort.
  }
}

/** Make recordBackendCall reachable from the Next.js bundle. server.mjs calls
 *  this once at start. See "HOW THE PROXY REACHES THIS MODULE" above. */
export function installBackendCallRecorder() {
  globalThis.__trydosRecordBackendCall = recordBackendCall;
}
