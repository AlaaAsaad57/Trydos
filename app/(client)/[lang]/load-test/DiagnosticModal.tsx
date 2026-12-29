/* eslint-disable i18next/no-literal-string */
"use client";

import React, { useState } from "react";
import {
  ERROR_CATEGORY_LABELS,
  LOAD_TEST_STEPS,
  type ParticipantState,
  type RoomState,
  type StepId,
  type StepResult,
  VARIANT_KIND_LABELS,
} from "utils/loadTest/types";

export function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return Math.round(sorted[idx]);
}

export function exportRoomJson(room: RoomState): void {
  const blob = new Blob([JSON.stringify(room, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `trydos-load-test-${room.runId || Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportRoomCsv(room: RoomState): void {
  const header = [
    "Participant",
    "Phone",
    "Status",
    "TotalMs",
    "ProductSlug",
    "VariantKind",
    "Color",
    "Size",
    "StockBeforeAdd",
    ...LOAD_TEST_STEPS.flatMap((s) => [
      `${s.id}_status`,
      `${s.id}_ms`,
      `${s.id}_http`,
      `${s.id}_errorCategory`,
      `${s.id}_errorMessage`,
      `${s.id}_requestId`,
    ]),
  ];

  const escapeCsv = (val: unknown) => {
    const s = val === null || val === undefined ? "" : String(val);
    return `"${s.replace(/"/g, '""')}"`;
  };

  const rows = room.participants.map((p) => [
    p.name,
    p.phone,
    p.status,
    p.totalDurationMs ?? "",
    p.product?.slug ?? "",
    p.product?.variantKind ?? "",
    p.product?.colorName ?? "",
    p.product?.sizeName ?? "",
    p.product?.stockBeforeAdd ?? "",
    ...LOAD_TEST_STEPS.flatMap((s) => {
      const r = p.steps?.[s.id];
      return [
        r?.status ?? "pending",
        r?.durationMs ?? "",
        r?.httpStatus ?? "",
        r?.errorCategory ?? "",
        r?.errorMessage ?? "",
        r?.requestId ?? "",
      ];
    }),
  ]);

  const csv = [header, ...rows]
    .map((line) => line.map(escapeCsv).join(","))
    .join("\n");

  const blob = new Blob(["\uFEFF" + csv], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `trydos-load-test-${room.runId || Date.now()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

interface DiagnosticModalProps {
  participant: ParticipantState;
  stepId: StepId;
  onClose: () => void;
}

export function DiagnosticModal({
  participant,
  stepId,
  onClose,
}: DiagnosticModalProps) {
  const [copiedId, setCopiedId] = useState(false);
  const stepDef = LOAD_TEST_STEPS.find((s) => s.id === stepId);
  const result: StepResult | undefined = participant.steps?.[stepId];

  const copyRequestId = async () => {
    if (!result?.requestId) return;
    try {
      await navigator.clipboard.writeText(result.requestId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // ignore clipboard error
    }
  };

  const isFailed = result?.status === "failed";
  const isSuccess = result?.status === "success";

  return (
    <div
      className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
      dir="rtl"
    >
      <div
        className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-900 p-6 text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-3 py-0.5 text-xs font-bold ${
                  isFailed
                    ? "bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40"
                    : isSuccess
                      ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                      : "bg-slate-700/60 text-slate-300"
                }`}
              >
                {isFailed
                  ? "فشلت الخطوة"
                  : isSuccess
                    ? "نجحت الخطوة"
                    : result?.status || "قيد الانتظار"}
              </span>
              <span className="text-sm text-slate-400">
                {participant.name} ({participant.phone})
              </span>
            </div>
            <h3 className="mt-2 text-lg font-bold text-white">
              {stepDef ? `${stepDef.order}. ${stepDef.label}` : stepId}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-700 hover:text-white"
          >
            إغلاق ✕
          </button>
        </div>

        {/* Key Metrics */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="text-xs text-slate-400">HTTP Status</div>
            <div
              className={`mt-1 font-mono text-lg font-bold ${
                result?.httpStatus && result.httpStatus >= 200 && result.httpStatus < 300
                  ? "text-emerald-400"
                  : "text-rose-400"
              }`}
            >
              {result?.httpStatus ?? "—"}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="text-xs text-slate-400">مدة التنفيذ</div>
            <div
              dir="ltr"
              className="mt-1 text-right font-mono text-lg font-bold text-sky-400"
            >
              {result?.durationMs != null ? `${result.durationMs} ms` : "—"}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="text-xs text-slate-400">توقيت الطلب من البدء</div>
            <div
              dir="ltr"
              className="mt-1 text-right font-mono text-lg font-bold text-amber-300"
            >
              {result?.offsetFromStartMs != null
                ? `+${result.offsetFromStartMs} ms`
                : "—"}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="text-xs text-slate-400">X-Request-ID (Loki)</div>
            <div className="mt-1 flex items-center gap-1.5">
              <span className="truncate font-mono text-xs text-slate-200">
                {result?.requestId || "—"}
              </span>
              {result?.requestId && (
                <button
                  type="button"
                  onClick={copyRequestId}
                  className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-sky-300 hover:bg-slate-700"
                >
                  {copiedId ? "نُسخ ✓" : "نسخ"}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Why & How Summary */}
        {isFailed && (
          <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-950/40 p-4">
            <div className="text-xs font-bold tracking-wide text-rose-300">
              ليش فشل؟ (التصنيف والسبب)
            </div>
            <div className="mt-1 text-base font-bold text-rose-100">
              {result?.errorCategory
                ? `${ERROR_CATEGORY_LABELS[result.errorCategory]} (${result.errorCategory})`
                : "خطأ غير مصنّف"}
            </div>
            {result?.errorMessage && (
              <p className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-black/30 p-3 text-sm text-rose-200">
                {result.errorMessage}
              </p>
            )}
          </div>
        )}

        {isSuccess && result?.summary && (
          <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-4 text-sm text-emerald-200">
            {result.summary}
          </div>
        )}

        {/* Real Browser Page Performance Breakdown (Full Mode) */}
        {result?.diagnostics &&
          typeof result.diagnostics.browserMetrics === "object" &&
          result.diagnostics.browserMetrics !== null && (() => {
            const bm = result.diagnostics.browserMetrics as Record<string, any>;
            return (
              <div className="mt-4 rounded-xl border border-cyan-500/30 bg-cyan-950/20 p-4">
                <div className="text-xs font-bold text-cyan-300">
                  قياسات المتصفح الحقيقي (Full-Site Render Metrics)
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
                  <div className="rounded-lg bg-black/30 p-2.5">
                    <div className="text-[11px] text-slate-400">SSR (TTFB)</div>
                    <div className="mt-0.5 font-mono font-bold text-white">
                      {bm.ttfbMs != null ? `${bm.ttfbMs} ms` : "—"}
                    </div>
                  </div>
                  <div className="rounded-lg bg-black/30 p-2.5">
                    <div className="text-[11px] text-slate-400">DOM Interactive</div>
                    <div className="mt-0.5 font-mono font-bold text-white">
                      {bm.domInteractiveMs != null ? `${bm.domInteractiveMs} ms` : "—"}
                    </div>
                  </div>
                  <div className="rounded-lg bg-black/30 p-2.5">
                    <div className="text-[11px] text-slate-400">window.load</div>
                    <div className="mt-0.5 font-mono font-bold text-sky-300">
                      {bm.loadEventMs != null ? `${bm.loadEventMs} ms` : "—"}
                    </div>
                  </div>
                  <div className="rounded-lg bg-black/30 p-2.5">
                    <div className="text-[11px] text-slate-400">الموارد المحمّلة</div>
                    <div className="mt-0.5 font-mono font-bold text-emerald-300">
                      {bm.resourcesCount ?? 0} ({bm.scriptsCount ?? 0} JS)
                    </div>
                  </div>
                  <div className="rounded-lg bg-black/30 p-2.5">
                    <div className="text-[11px] text-slate-400">الصور المحمّلة</div>
                    <div className="mt-0.5 font-mono font-bold text-amber-300">
                      {bm.imagesLoaded ?? 0} / {bm.imagesTotal ?? 0}
                    </div>
                  </div>
                  <div className="rounded-lg bg-black/30 p-2.5">
                    <div className="text-[11px] text-slate-400">حجم التحميل</div>
                    <div className="mt-0.5 font-mono font-bold text-white">
                      {bm.transferKb != null ? `${bm.transferKb} KB` : "—"}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

        {/* Product Context */}
        {participant.product && (
          <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="text-xs font-bold text-slate-400">
              المنتج المختار وحالته قبل الإضافة
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
              <div>
                <span className="text-slate-400">الاسم: </span>
                <span className="font-semibold text-white">
                  {participant.product.name}
                </span>
              </div>
              <div>
                <span className="text-slate-400">النوع: </span>
                <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 font-semibold text-indigo-300">
                  {VARIANT_KIND_LABELS[participant.product.variantKind]}
                </span>
              </div>
              <div>
                <span className="text-slate-400">المخزون قبل الإضافة: </span>
                <span className="font-mono font-bold text-amber-300">
                  {participant.product.packedAfterOrdering
                    ? "تجميع بعد الطلب"
                    : (participant.product.stockBeforeAdd ?? "غير محدد")}
                </span>
              </div>
              <div>
                <span className="text-slate-400">اللون: </span>
                <span className="text-slate-200">
                  {participant.product.colorName || "—"}
                </span>
              </div>
              <div>
                <span className="text-slate-400">القياس: </span>
                <span className="text-slate-200">
                  {participant.product.sizeName || "—"}
                </span>
              </div>
              <div>
                <span className="text-slate-400">Variation ID: </span>
                <span className="font-mono text-slate-200">
                  {participant.product.variationId ?? "null"}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Full Diagnostics JSON */}
        {result?.diagnostics && (
          <div className="mt-4">
            <div className="mb-1.5 text-xs font-bold text-slate-400">
              كيف صار؟ (الـ Payload المرسل + رد الباكند الكامل + التفاصيل التقنية)
            </div>
            <pre
              dir="ltr"
              className="max-h-72 overflow-auto rounded-xl border border-slate-800 bg-black/70 p-3 text-left font-mono text-xs leading-relaxed text-emerald-200"
            >
              {JSON.stringify(result.diagnostics, null, 2)}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
