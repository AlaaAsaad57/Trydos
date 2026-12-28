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

  const memScopeLabel =
    (current?.memScope ?? baseline?.memScope) === "container"
      ? "Container RAM (cgroup)"
      : "Host RAM (MemAvailable)";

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
      after: after
        ? `${after.cpuPct}%`
        : current && baseline
          ? `${current.cpuPct}%`
          : "—",
      isLiveAfter: !after && Boolean(current && baseline),
      deltaStr: fmtDiff(baseline?.cpuPct, (after ?? peak)?.cpuPct, "%"),
      warn: (peak?.cpuPct ?? 0) >= 80,
    },
    {
      label: "تأخر Event Loop الحقيقي (Mean / p99)",
      before: baseline
        ? `${baseline.eventLoopLagMeanMs ?? 0} / ${baseline.eventLoopLagMs} ms`
        : "—",
      peak: peak
        ? `${peak.eventLoopLagMeanMs ?? 0} / ${peak.eventLoopLagMs} ms`
        : "—",
      after: after
        ? `${after.eventLoopLagMeanMs ?? 0} / ${after.eventLoopLagMs} ms`
        : current && baseline
          ? `${current.eventLoopLagMeanMs ?? 0} / ${current.eventLoopLagMs} ms`
          : "—",
      isLiveAfter: !after && Boolean(current && baseline),
      deltaStr: fmtDiff(
        baseline?.eventLoopLagMs,
        peak?.eventLoopLagMs,
        " ms",
      ),
      warn:
        (peak?.eventLoopLagMeanMs ?? 0) >= 30 ||
        (peak?.eventLoopLagMs ?? 0) >= 150,
    },
    {
      label: "ذاكرة السيرفر RSS (MB)",
      before: baseline ? `${baseline.rssMb} MB` : "—",
      peak: peak ? `${peak.rssMb} MB` : "—",
      after: after
        ? `${after.rssMb} MB`
        : current && baseline
          ? `${current.rssMb} MB`
          : "—",
      isLiveAfter: !after && Boolean(current && baseline),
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
          ? `${current.heapUsedMb} MB`
          : "—",
      isLiveAfter: !after && Boolean(current && baseline),
      deltaStr: fmtDiff(
        baseline?.heapUsedMb,
        (after ?? current)?.heapUsedMb,
        " MB",
      ),
      warn: false,
    },
    {
      label: `الذاكرة الكلية (${memScopeLabel})`,
      before: baseline
        ? `${baseline.hostMemUsedPct}% (${baseline.hostMemUsedGb}/${baseline.hostMemTotalGb} GB)`
        : "—",
      peak: peak ? `${peak.hostMemUsedPct}%` : "—",
      after: after
        ? `${after.hostMemUsedPct}%`
        : current && baseline
          ? `${current.hostMemUsedPct}%`
          : "—",
      isLiveAfter: !after && Boolean(current && baseline),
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
          ? `${current.httpRps} req/s`
          : "—",
      isLiveAfter: !after && Boolean(current && baseline),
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
          ? `${current.httpP95Ms} ms`
          : "—",
      isLiveAfter: !after && Boolean(current && baseline),
      deltaStr: fmtDiff(baseline?.httpP95Ms, peak?.httpP95Ms, " ms"),
      warn: (peak?.httpP95Ms ?? 0) >= 1500,
    },
  ];

  const backend5xx = delta?.backend5xx ?? 0;
  const backendNetErr = delta?.backendNetworkErrors ?? 0;
  const backend4xx = delta?.backend4xx ?? 0;
  const backendOther = delta?.backendOtherCalls ?? 0;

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
            تُسحب مباشرة من سجل Prometheus داخل{" "}
            <code className="font-mono">server.mjs</code> (بدون إعادة تصفير عدادات
            Grafana) مع لقطة «قبل» عند البدء و«الذروة» أثناء الضغط و«بعد» فور الانتهاء.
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
              dir="ltr"
              className={`inline-block font-mono text-2xl font-black ${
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
                الذروة:{" "}
                <span dir="ltr" className="inline-block">
                  {peak.cpuPct}%
                </span>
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
            <span>Event Loop Lag (صافي)</span>
            <span className="font-mono text-[11px] text-slate-500" dir="ltr">
              Mean: {current ? `${current.eventLoopLagMeanMs ?? 0}ms` : "—"}
            </span>
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span
              dir="ltr"
              className={`inline-flex items-baseline gap-1 font-mono text-2xl font-black ${
                (current?.eventLoopLagMs ?? 0) >= 150
                  ? "text-rose-400"
                  : (current?.eventLoopLagMs ?? 0) >= 50
                    ? "text-amber-300"
                    : "text-cyan-400"
              }`}
            >
              {current ? `${current.eventLoopLagMs}ms` : "—"}
              <span className="text-xs font-normal text-slate-500">p99</span>
            </span>
            {peak && (
              <span className="font-mono text-[11px] text-amber-300">
                الذروة:{" "}
                <span dir="ltr" className="inline-block">
                  {peak.eventLoopLagMs}ms
                </span>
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
            <span className="font-mono text-[11px] text-slate-500" dir="ltr">
              {current?.memScope === "container" ? "Ctr" : "Host"}:{" "}
              {current
                ? `${current.hostMemUsedPct}% (${current.hostMemUsedGb}/${current.hostMemTotalGb}G)`
                : "—"}
            </span>
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span
              dir="ltr"
              className="inline-block font-mono text-2xl font-black text-indigo-300"
            >
              {current ? `${current.rssMb} MB` : "—"}
            </span>
            <span
              dir="ltr"
              className="inline-block font-mono text-[11px] text-slate-400"
            >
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
            <span>HTTP RPS &amp; p95</span>
            <span className="font-mono text-[11px] text-slate-500" dir="ltr">
              p95: {current ? `${current.httpP95Ms}ms` : "—"}
            </span>
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span
              dir="ltr"
              className="inline-flex items-baseline gap-1 font-mono text-2xl font-black text-sky-400"
            >
              {current ? `${current.httpRps}` : "—"}
              <span className="text-xs font-normal text-slate-400">req/s</span>
            </span>
            {peak && (
              <span className="font-mono text-[11px] text-amber-300">
                الذروة:{" "}
                <span dir="ltr" className="inline-block">
                  {peak.httpRps}/s
                </span>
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
                      <span dir="ltr" className="inline-block">
                        {row.before}
                      </span>
                    </td>
                    <td
                      className={`px-2 py-2 font-mono font-bold ${
                        row.warn ? "text-rose-400" : "text-amber-300"
                      }`}
                    >
                      <span dir="ltr" className="inline-block">
                        {row.peak}
                      </span>
                    </td>
                    <td className="px-2 py-2 font-mono text-slate-200">
                      <span dir="ltr" className="inline-block">
                        {row.after}
                      </span>
                      {row.isLiveAfter && (
                        <span className="mr-1 text-[10px] text-cyan-400">
                          (حي)
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2 font-mono text-cyan-300">
                      <span dir="ltr" className="inline-block">
                        {row.deltaStr}
                      </span>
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
                    <div
                      dir="ltr"
                      className="mt-0.5 font-mono text-base font-black text-white"
                    >
                      {delta.httpTotal}
                    </div>
                    <div
                      dir="ltr"
                      className="font-mono text-[10px] text-slate-300"
                    >
                      <span className="text-rose-400">5xx:{delta.http5xx}</span>
                      {" • "}
                      <span className="text-amber-300">4xx:{delta.http4xx}</span>
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-900 p-2">
                    <div className="text-[10px] text-slate-400">
                      Core / GW / Other
                    </div>
                    <div
                      dir="ltr"
                      className="mt-0.5 flex flex-wrap items-center justify-center gap-1 font-mono text-[11px] font-black"
                    >
                      <span className="text-cyan-300">
                        Core:{delta.backendCoreCalls}
                      </span>
                      <span className="text-slate-600">|</span>
                      <span className="text-indigo-300">
                        GW:{delta.backendGatewayCalls}
                      </span>
                      {backendOther > 0 && (
                        <>
                          <span className="text-slate-600">|</span>
                          <span className="text-sky-300">
                            Oth:{backendOther}
                          </span>
                        </>
                      )}
                    </div>
                    <div className="font-mono text-[10px] text-slate-400">
                      المجموع:{" "}
                      <span dir="ltr" className="inline-block">
                        {delta.backendTotal}
                      </span>
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-900 p-2">
                    <div className="text-[10px] text-slate-400">
                      أخطاء الباكند (4xx/5xx/Net)
                    </div>
                    <div
                      dir="ltr"
                      className={`mt-0.5 font-mono text-base font-black ${
                        delta.backendErrors > 0
                          ? "text-rose-400"
                          : backend4xx > 0
                            ? "text-amber-300"
                            : "text-emerald-400"
                      }`}
                    >
                      {delta.backendErrors}
                    </div>
                    <div
                      dir="ltr"
                      className="font-mono text-[10px] text-slate-300"
                    >
                      <span className="text-amber-300">4xx:{backend4xx}</span>
                      {" • "}
                      <span className="text-rose-400">5xx:{backend5xx}</span>
                      {" • "}
                      <span className="text-rose-300">Net:{backendNetErr}</span>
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
                          <th className="pb-1 text-center">5xx</th>
                          <th className="pb-1 text-center">Net</th>
                          <th className="pb-1 text-left">Avg / p95</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {delta.topEndpoints.map((ep) => (
                          <tr
                            key={`${ep.service}-${ep.backend}-${ep.method}-${ep.path}`}
                          >
                            <td
                              className="max-w-[140px] truncate py-1.5 text-slate-200"
                              dir="ltr"
                            >
                              <span className="mr-1 rounded bg-slate-800 px-1 text-[10px] text-cyan-300">
                                {ep.backend !== "none"
                                  ? ep.backend
                                  : ep.service}
                              </span>
                              {ep.path}
                            </td>
                            <td className="py-1.5 text-center text-slate-300">
                              <span dir="ltr" className="inline-block">
                                {ep.calls}
                              </span>
                            </td>
                            <td
                              className={`py-1.5 text-center font-bold ${
                                ep.status4xx > 0
                                  ? "text-amber-300"
                                  : "text-slate-600"
                              }`}
                            >
                              <span dir="ltr" className="inline-block">
                                {ep.status4xx}
                              </span>
                            </td>
                            <td
                              className={`py-1.5 text-center font-bold ${
                                ep.status5xx > 0
                                  ? "text-rose-400"
                                  : "text-slate-600"
                              }`}
                            >
                              <span dir="ltr" className="inline-block">
                                {ep.status5xx}
                              </span>
                            </td>
                            <td
                              className={`py-1.5 text-center font-bold ${
                                (ep.networkErrors ?? 0) > 0
                                  ? "text-rose-300"
                                  : "text-slate-600"
                              }`}
                            >
                              <span dir="ltr" className="inline-block">
                                {ep.networkErrors ?? 0}
                              </span>
                            </td>
                            <td className="py-1.5 text-left text-amber-300">
                              <span dir="ltr" className="inline-block">
                                {ep.avgMs}/{ep.p95Ms}ms
                              </span>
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
