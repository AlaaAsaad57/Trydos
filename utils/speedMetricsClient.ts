// Browser side of the real-user speed metrics (web vitals).
//
// Measures TTFB, FCP, LCP, INP and CLS with Google's `web-vitals` library and
// sends them in batches to our own server (`POST /vitals`, handled in
// server.mjs by utils/server/speedMetrics.mjs). Same send moments as Vercel
// Speed Insights:
//   - once early, as soon as both TTFB and FCP are known
//   - then whatever is left when the page is hidden or closed
import { onCLS, onFCP, onINP, onLCP, onTTFB, type Metric } from "web-vitals";

export type SpeedPoint = {
  name: "TTFB" | "FCP" | "LCP" | "INP" | "CLS";
  value: number;
};

export function createSpeedQueue(path: string, send: (body: string) => void) {
  let queue: SpeedPoint[] = [];
  let sentEarly = false;

  const flush = () => {
    if (queue.length === 0) return;
    const body = JSON.stringify({ path, metrics: queue });
    queue = [];
    send(body);
  };

  const add = (point: SpeedPoint) => {
    queue.push(point);
    if (
      !sentEarly &&
      queue.some((p) => p.name === "TTFB") &&
      queue.some((p) => p.name === "FCP")
    ) {
      sentEarly = true;
      flush();
    }
  };

  return { add, flush };
}

export function sendSpeedBody(endpoint: string, body: string) {
  // A plain string (sent as text/plain), not a JSON Blob: some Chrome versions
  // refuse a Blob whose type is not on the CORS safe list. The server parses
  // the text and ignores the content type.
  try {
    if (
      typeof navigator.sendBeacon === "function" &&
      navigator.sendBeacon(endpoint, body)
    ) {
      return;
    }
  } catch {
    // Fall through to fetch.
  }
  fetch(endpoint, {
    method: "POST",
    body,
    keepalive: true,
    headers: { "Content-Type": "application/json" },
  }).catch(() => {
    // Speed metrics must never break the page.
  });
}

export function startSpeedMetrics(endpoint: string, sampleRate: number) {
  if (Math.random() >= sampleRate) return;

  // Read once: every value of this visit is counted under the page where the
  // visit started. Later in-app page changes are not full page loads.
  const queue = createSpeedQueue(window.location.pathname, (body) =>
    sendSpeedBody(endpoint, body),
  );

  const report = (metric: Metric) =>
    queue.add({
      name: metric.name,
      value:
        metric.name === "CLS"
          ? Math.round(metric.value * 10000) / 10000
          : Math.round(metric.value),
    });

  onTTFB(report);
  onFCP(report);
  onLCP(report);
  onINP(report);
  onCLS(report);

  // Registered after the web-vitals calls on purpose: web-vitals reports LCP,
  // INP and CLS from its own `visibilitychange` listener, and that listener
  // must run first, or those values miss the final send.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") queue.flush();
  });
  window.addEventListener("pagehide", () => queue.flush());
}
