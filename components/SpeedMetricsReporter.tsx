"use client";

// Sends real-user speed metrics (web vitals) to our own server. Mounted in the
// locale layout only when NEXT_PUBLIC_SPEED_METRICS_ENDPOINT is set (the Docker
// server). The Vercel copy keeps <SpeedInsights /> instead.
import { useEffect } from "react";
import { startSpeedMetrics } from "utils/speedMetricsClient";

// Module-level, so React's double effect run in development and a remount of
// the layout never start a second set of observers.
let started = false;

// An empty value counts as 1, not 0: Number("") is 0, which would switch the
// feature off by mistake.
function readSampleRate() {
  const raw = process.env.NEXT_PUBLIC_SPEED_METRICS_SAMPLE_RATE;
  if (!raw || !raw.trim()) return 1;
  const rate = Number(raw);
  return Number.isFinite(rate) && rate >= 0 && rate <= 1 ? rate : 1;
}

export default function SpeedMetricsReporter() {
  useEffect(() => {
    const endpoint = process.env.NEXT_PUBLIC_SPEED_METRICS_ENDPOINT;
    if (started || !endpoint || process.env.NODE_ENV !== "production") return;
    started = true;
    startSpeedMetrics(endpoint, readSampleRate());
  }, []);

  return null;
}
