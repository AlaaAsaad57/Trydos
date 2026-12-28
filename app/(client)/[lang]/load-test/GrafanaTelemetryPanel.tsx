/* eslint-disable i18next/no-literal-string */
"use client";

import React, { useEffect, useState } from "react";
import type {
  MetricsPoint,
  RoomState,
  RunTelemetry,
} from "utils/loadTest/types";

interface SparklineProps {
  values: number[];
  stroke: string;
  fill: string;
  height?: number;
}

function Sparkline({ values, stroke, fill, height = 42 }: SparklineProps) {
  const width = 180;
  if (values.length < 2) {
    return (
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="mt-2 h-[42px] w-full overflow-visible"
      >
        <line
          x1={0}
          y1={height - 4}
          x2={width}
          y2={height - 4}
          stroke={stroke}
          strokeOpacity={0.3}
          strokeWidth={1.5}
          strokeDasharray="3 3"
        />
      </svg>
    );
  }

  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = Math.max(max - min, 0.001);

  const points = values.map((v, idx) => {
    const x = (idx / (values.length - 1)) * width;
    const y = height - 4 - ((v - min) / span) * (height - 8);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const polylinePoints = points.join(" ");
  const areaPoints = `0,${height} ${polylinePoints} ${width},${height}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="mt-2 h-[42px] w-full overflow-visible"
    >
      <polygon points={areaPoints} fill={fill} />
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
        points={polylinePoints}
      />
    </svg>
  );
}

interface GrafanaTelemetryPanelProps {
  room: RoomState | null;
}

export function GrafanaTelemetryPanel({ room }: GrafanaTelemetryPanelProps) {
  const [current, setCurrent] = useState<MetricsPoint | null>(null);
  const [timeline, setTimeline] = useState<MetricsPoint[]>([]);
  const [liveTelemetry, setLiveTelemetry] = useState<RunTelemetry | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);

  // Poll /api/internal/load-test/metrics every 2s (Manager screen ONLY)
  useEffect(() => {
    let active = true;

    const sample = async () => {
      try {
        const res = await fetch("/api/internal/load-test/metrics", {
          cache: "no-store",
        });
        if (!res.ok) return;
        const json = await res.json();
        if (!active || !json?.ok) return;
        if (json.current) setCurrent(json.current);
        if (Array.isArray(json.timeline)) setTimeline(json.timeline);
        if (json.telemetry !== undefined) setLiveTelemetry(json.telemetry);
        setLastUpdatedAt(Date.now());
      } catch {
        // ignore transient errors
      }
    };

    sample();
    const timer = setInterval(sample, 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const telemetry = liveTelemetry ?? room?.telemetry ?? null;
  const baseline = telemetry?.baseline ?? null;
  const peak = telemetry?.peak ?? null;
  const after = telemetry?.after ?? null;
  const delta = telemetry?.delta ?? null;

  const cpuSeries = timeline.map((p) => p.cpuPct);
  const lagSeries = timeline.map((p) => p.eventLoopLagMs);
  const rssSeries = timeline.map((p) => p.rssMb);
  const rpsSeries = timeline.map((p) => p.httpRps);

  const fmtDiff = (
    a: number | null | undefined,
    b: number | null | undefined,
    unit = "",
  ) => {
    if (a == null || b == null) return "—";
    const diff = Math.round((b - a) * 10) / 10;
    const sign = diff > 0 ? "+" : "";
    return `${sign}${diff}${unit}`;
  };

  const compareRows = [
    {
      label: "استهلاك المعالج (Node CPU %)",
      before: baseline ? `${baseline.cpuPct}%` : "—",
      peak: peak ? `${peak.cpuPct}%` : "—",
      after: after ? `${after.cpuPct}%` : current && baseline ? `${current.cpuPct}% (حي)` : "—",
      deltaStr: fmtDiff(baseline?.cpuPct, (after ?? peak)?.cpuPct, "%"),
      warn: (peak?.cpuPct ?? 0) >= 80,
    },
    {
      label: "تأخر Event Loop p99 (ms)",
      before: baseline ? `${baseline.eventLoopLagMs} ms` : "—",
      peak: peak ? `${peak.eventLoopLagMs} ms` : "—",
      after: after
        ? `${after.eventLoopLagMs} ms`
        : current && baseline
          ? `${current.eventLoopLagMs} ms (حي)`
          : "—",
      deltaStr: fmtDiff(
        baseline?.eventLoopLagMs,
        peak?.eventLoopLagMs,
        " ms",
      ),
      warn: (peak?.eventLoopLagMs ?? 0) >= 100,
    },
    {
      label: "ذاكرة السيرفر RSS (MB)",
      before: baseline ? `${baseline.rssMb} MB` : "—",
      peak: peak ? `${peak.rssMb} MB` : "—",
      after: after
        ? `${after.rssMb} MB`
        : current && baseline
          ? `${current.rssMb} MB (حي)`
          : "—",
      deltaStr: fmtDiff(baseline?.rssMb, (after ?? current)?.rssMb, " MB"),
      warn: (peak?.rssMb ?? 0) >= 2048,
    },
    {
      label: "ذاكرة V8 Heap Used (MB)",
      before: baseline ? `${baseline.heapUsedMb} MB` : "—",
      peak: peak ? `${peak.heapUsedMb} MB` : "—",
      after: after
        ? `${after.heapUsedMb} MB`
        : current && baseline
          ? `${current.heapUsedMb} MB (حي)`
          : "—",
      deltaStr: fmtDiff(
        baseline?.heapUsedMb,
        (after ?? current)?.heapUsedMb,
        " MB",
      ),
      warn: false,
    },
    {
      label: "ذاكرة الاستضافة الكلية (Host RAM)",
      before: baseline
        ? `${baseline.hostMemUsedPct}% (${baseline.hostMemUsedGb}/${baseline.hostMemTotalGb} GB)`
        : "—",
      peak: peak ? `${peak.hostMemUsedPct}%` : "—",
      after: after
        ? `${after.hostMemUsedPct}%`
        : current && baseline
          ? `${current.hostMemUsedPct}% (حي)`
          : "—",
      deltaStr: fmtDiff(
        baseline?.hostMemUsedPct,
        (after ?? peak)?.hostMemUsedPct,
        "%",
      ),
      warn: (peak?.hostMemUsedPct ?? 0) >= 85,
    },
    {
      label: "معدل طلبات الموقع (HTTP RPS)",
      before: baseline ? `${baseline.httpRps} req/s` : "—",
      peak: peak ? `${peak.httpRps} req/s` : "—",
      after: after
        ? `${after.httpRps} req/s`
        : current && baseline
          ? `${current.httpRps} req/s (حي)`
          : "—",
      deltaStr: fmtDiff(baseline?.httpRps, peak?.httpRps, " req/s"),
      warn: false,
    },
    {
      label: "زمن استجابة السيرفر HTTP p95",
      before: baseline ? `${baseline.httpP95Ms} ms` : "—",
      peak: peak ? `${peak.httpP95Ms} ms` : "—",
      after: after
        ? `${after.httpP95Ms} ms`
        : current && baseline
          ? `${current.httpP95Ms} ms (حي)`
          : "—",
      deltaStr: fmtDiff(baseline?.httpP95Ms, peak?.httpP95Ms, " ms"),
      warn: (peak?.httpP95Ms ?? 0) >= 1500,
    },
  ];

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/85 p-5 shadow-xl">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-extrabold text-white">
              قراءات السيرفر و Grafana المباشرة (قبل / الذروة / بعد)
            </h3>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                current?.prometheusConnected
                  ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/35"
                  : "bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/35"
              }`}
            >
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
              {current?.prometheusConnected
                ? "Prometheus / Grafana Registry Live"
                : "Node Runtime Telemetry Live"}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            تُسحب مباشرة من سجل Prometheus داخل <code className="font-mono">server.mjs</code> (نفس مصدر لوحات Grafana) مع أخذ لقطة «قبل» تلقائياً عند البدء و«الذروة» أثناء الضغط و«بعد» فور الانتهاء.
          </p>
        </div>

        {lastUpdatedAt && (
          <span className="font-mono text-[11px] text-slate-500">
            آخر تحديث: {new Date(lastUpdatedAt).toLocaleTimeString("ar-SY")}
          </span>
        )}
      </div>

      {/* 4 Live Sparkline Cards */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* CPU */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Storefront CPU (0–100%)</span>
            <span className="font-mono text-[11px] text-slate-500" dir="ltr">
              {current
                ? `${current.cpuCoresUsed}/${current.cpuCoresTotal}c • Load ${current.loadAvg1m}`
                : "—"}
            </span>
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span
              className={`font-mono text-2xl font-black ${
                (current?.cpuPct ?? 0) >= 80
                  ? "text-rose-400"
                  : (current?.cpuPct ?? 0) >= 50
                    ? "text-amber-300"
                    : "text-emerald-400"
              }`}
            >
              {current ? `${current.cpuPct}%` : "—"}
            </span>
            {peak && (
              <span className="font-mono text-[11px] text-amber-300">
                الذروة: {peak.cpuPct}%
              </span>
            )}
          </div>
          <Sparkline
            values={cpuSeries}
            stroke="#34d399"
            fill="rgba(52, 211, 153, 0.14)"
          />
        </div>

        {/* Event Loop Lag */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Event Loop Lag (p99)</span>
            <span className="text-[11px] text-slate-500">اختناق Node</span>
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span
              className={`font-mono text-2xl font-black ${
                (current?.eventLoopLagMs ?? 0) >= 100
                  ? "text-rose-400"
                  : (current?.eventLoopLagMs ?? 0) >= 40
                    ? "text-amber-300"
                    : "text-cyan-400"
              }`}
            >
              {current ? `${current.eventLoopLagMs}ms` : "—"}
            </span>
            {peak && (
              <span className="font-mono text-[11px] text-amber-300">
                الذروة: {peak.eventLoopLagMs}ms
              </span>
            )}
          </div>
          <Sparkline
            values={lagSeries}
            stroke="#22d3ee"
            fill="rgba(34, 211, 238, 0.14)"
          />
        </div>

        {/* Memory */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>RAM (RSS / Heap)</span>
            <span className="font-mono text-[11px] text-slate-500">
              Host: {current ? `${current.hostMemUsedPct}%` : "—"}
            </span>
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-black text-indigo-300">
              {current ? `${current.rssMb} MB` : "—"}
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              Heap: {current ? `${current.heapUsedMb}MB` : "—"}
            </span>
          </div>
          <Sparkline
            values={rssSeries}
            stroke="#818cf8"
            fill="rgba(129, 140, 248, 0.14)"
          />
        </div>

        {/* HTTP RPS & Latency */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>HTTP RPS & p95</span>
            <span className="font-mono text-[11px] text-slate-500">
              p95: {current ? `${current.httpP95Ms}ms` : "—"}
            </span>
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-black text-sky-400">
              {current ? `${current.httpRps}` : "—"}
              <span className="mr-1 text-xs font-normal text-slate-400">
                req/s
              </span>
            </span>
            {peak && (
              <span className="font-mono text-[11px] text-amber-300">
                الذروة: {peak.httpRps}/s
              </span>
            )}
          </div>
          <Sparkline
            values={rpsSeries}
            stroke="#38bdf8"
            fill="rgba(56, 189, 248, 0.14)"
          />
        </div>
      </div>

      {/* Before / Peak / After Comparison Table */}
      <div className="mt-5 grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <div className="mb-2 flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-300">
              مقارنة السيرفر: قبل الاختبار ← ذروة الضغط ← بعد الاختبار
            </h4>
            {!baseline && (
              <span className="text-[11px] text-slate-500">
                تُلتقط تلقائياً فور الضغط على «بدء الاختبار»
              </span>
            )}
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/60">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="px-3 py-2">المؤشر</th>
                  <th className="px-2 py-2 font-mono">قبل</th>
                  <th className="px-2 py-2 font-mono text-amber-300">الذروة</th>
                  <th className="px-2 py-2 font-mono">بعد</th>
                  <th className="px-2 py-2 font-mono">التغيّر</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {compareRows.map((row) => (
                  <tr key={row.label} className="hover:bg-slate-800/25">
                    <td className="px-3 py-2 font-semibold text-slate-200">
                      {row.label}
                    </td>
                    <td className="px-2 py-2 font-mono text-slate-400">
                      {row.before}
                    </td>
                    <td
                      className={`px-2 py-2 font-mono font-bold ${
                        row.warn ? "text-rose-400" : "text-amber-300"
                      }`}
                    >
                      {row.peak}
                    </td>
                    <td className="px-2 py-2 font-mono text-slate-200">
                      {row.after}
                    </td>
                    <td className="px-2 py-2 font-mono text-cyan-300">
                      {row.deltaStr}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Backend Requests Delta (Same as Grafana backend-requests.json) */}
        <div className="lg:col-span-5">
          <div className="mb-2 flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-300">
              ملخص استدعاءات الباكند أثناء هذه الجولة (Grafana Backend Calls)
            </h4>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
            {delta && (delta.httpTotal > 0 || delta.backendTotal > 0) ? (
              <>
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-lg bg-slate-900 p-2">
                    <div className="text-[10px] text-slate-400">
                      طلبات Storefront
                    </div>
                    <div className="mt-0.5 font-mono text-base font-black text-white">
                      {delta.httpTotal}
                    </div>
                    <div className="font-mono text-[10px] text-rose-400">
                      5xx: {delta.http5xx} • 4xx: {delta.http4xx}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-900 p-2">
                    <div className="text-[10px] text-slate-400">
                      Core / Gateway
                    </div>
                    <div
                      dir="ltr"
                      className="mt-0.5 flex items-center justify-center gap-1.5 font-mono text-xs font-black"
                    >
                      <span className="text-cyan-300">
                        Core: {delta.backendCoreCalls}
                      </span>
                      <span className="text-slate-600">|</span>
                      <span className="text-indigo-300">
                        GW: {delta.backendGatewayCalls}
                      </span>
                    </div>
                    <div className="font-mono text-[10px] text-slate-400">
                      المجموع: {delta.backendTotal}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-900 p-2">
                    <div className="text-[10px] text-slate-400">
                      أخطاء الباكند
                    </div>
                    <div
                      className={`mt-0.5 font-mono text-base font-black ${
                        delta.backendErrors > 0
                          ? "text-rose-400"
                          : "text-emerald-400"
                      }`}
                    >
                      {delta.backendErrors}
                    </div>
                    <div className="font-mono text-[10px] text-amber-300">
                      p95: {delta.httpP95Ms}ms
                    </div>
                  </div>
                </div>

                {delta.topEndpoints.length > 0 && (
                  <div className="mt-3 max-h-56 overflow-y-auto">
                    <div className="mb-1.5 text-[11px] font-bold text-slate-400">
                      أبطأ Endpoints للباكند خلال الجولة (مرتبة حسب p95):
                    </div>
                    <table className="w-full text-right font-mono text-[11px]">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-500">
                          <th className="pb-1">Endpoint</th>
                          <th className="pb-1 text-center">Calls</th>
                          <th className="pb-1 text-center">4xx</th>
                          <th className="pb-1 text-center">5xx/Err</th>
                          <th className="pb-1 text-left">Avg / p95</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {delta.topEndpoints.map((ep) => (
                          <tr
                            key={`${ep.service}-${ep.backend}-${ep.method}-${ep.path}`}
                          >
                            <td className="max-w-[150px] truncate py-1.5 text-slate-200" dir="ltr">
                              <span className="mr-1 rounded bg-slate-800 px-1 text-[10px] text-cyan-300">
                                {ep.backend !== "none" ? ep.backend : ep.service}
                              </span>
                              {ep.path}
                            </td>
                            <td className="py-1.5 text-center text-slate-300">
                              {ep.calls}
                            </td>
                            <td
                              className={`py-1.5 text-center font-bold ${
                                ep.status4xx > 0
                                  ? "text-amber-300"
                                  : "text-slate-600"
                              }`}
                            >
                              {ep.status4xx}
                            </td>
                            <td
                              className={`py-1.5 text-center font-bold ${
                                ep.errors > 0
                                  ? "text-rose-400"
                                  : "text-slate-600"
                              }`}
                            >
                              {ep.errors}
                            </td>
                            <td className="py-1.5 text-left text-amber-300">
                              {ep.avgMs}/{ep.p95Ms}ms
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            ) : (
              <div className="py-8 text-center text-xs text-slate-500">
                {current?.prometheusConnected
                  ? "ستظهر هنا أرقام استدعاءات Core و Gateway وأبطأ Endpoints للباكند بمجرد بدء الجولة."
                  : "في بيئة التطوير المحلية (next dev) لا يعمل server.mjs، لذلك قراءات CPU / RAM / Event Loop تعمل حية الآن، وبمجرد التشغيل على سيرفر Docker ستظهر أيضاً قراءات HTTP و Backend Requests من Prometheus تلقائياً."}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
