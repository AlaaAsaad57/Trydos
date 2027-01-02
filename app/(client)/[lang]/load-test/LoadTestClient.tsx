/* eslint-disable i18next/no-literal-string */
"use client";

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useParams } from "next/navigation";
import { useAppStore } from "store";
import {
  COOKIE_NAMES,
  setCookie,
  setLocaizationCookies,
} from "utils/cookies/cookie-manager";
import {
  ERROR_CATEGORY_LABELS,
  LOAD_TEST_STEPS,
  type ErrorCategory,
  type ParticipantState,
  type ProductMode,
  type RoomState,
  type SelectedProductSummary,
  type StepId,
  type StepResult,
  type TestMode,
  VARIANT_KIND_LABELS,
} from "utils/loadTest/types";
import { runLoadTestJourney } from "utils/loadTest/runner";
import {
  DiagnosticModal,
  exportRoomCsv,
  exportRoomJson,
  percentile,
} from "./DiagnosticModal";
// import { GrafanaTelemetryPanel } from "./GrafanaTelemetryPanel";

type UserRole = "choose" | "employee" | "manager";

const STORAGE_ID_KEY = "trydos_lt_participant_id";
const STORAGE_NAME_KEY = "trydos_lt_name";
const STORAGE_PHONE_KEY = "trydos_lt_phone";

function getOrCreateParticipantId(): string {
  if (typeof window === "undefined") return "";
  const existing = window.localStorage.getItem(STORAGE_ID_KEY);
  if (existing) return existing;
  const fresh =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `p_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  window.localStorage.setItem(STORAGE_ID_KEY, fresh);
  return fresh;
}

interface ProductPreviewState {
  loading: boolean;
  error: string | null;
  product: SelectedProductSummary | null;
  hasStock: boolean;
  totalVariations: number;
  inStockVariations: number;
}

export default function LoadTestClient() {
  const params = useParams<{ lang?: string }>();
  const rawLang = typeof params?.lang === "string" ? params.lang : "sy-en";
  const [countryFromUrl, languageFromUrl] = rawLang.split("-");
  const activeCountry = ["sy", "lb", "tr", "iq"].includes(
    (countryFromUrl || "").toLowerCase(),
  )
    ? countryFromUrl.toLowerCase()
    : "sy";
  const activeLanguage = ["en", "ar", "tr", "ku"].includes(
    (languageFromUrl || "").toLowerCase(),
  )
    ? languageFromUrl.toLowerCase()
    : "en";
  const activeLocale = `${activeCountry}-${activeLanguage}`;

  const [role, setRole] = useState<UserRole>("choose");
  const [room, setRoom] = useState<RoomState | null>(null);
  const [connectionMode, setConnectionMode] = useState<
    "connecting" | "sse" | "polling"
  >("connecting");
  const serverOffsetRef = useRef<number>(0);

  // Employee state
  const [participantId, setParticipantId] = useState<string>("");
  const [empName, setEmpName] = useState<string>("");
  const [empPhone, setEmpPhone] = useState<string>("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinBusy, setJoinBusy] = useState<boolean>(false);
  const [otpAllowlisted, setOtpAllowlisted] = useState<boolean | null>(null);

  // Manager controls
  const [testMode, setTestMode] = useState<TestMode>("full");
  const [productMode, setProductMode] = useState<ProductMode>("auto");
  const [specificSlug, setSpecificSlug] = useState<string>("");
  const [countdownSeconds, setCountdownSeconds] = useState<number>(4);
  const [controlError, setControlError] = useState<string | null>(null);
  const [controlBusy, setControlBusy] = useState<boolean>(false);
  const [preview, setPreview] = useState<ProductPreviewState>({
    loading: false,
    error: null,
    product: null,
    hasStock: true,
    totalVariations: 0,
    inStockVariations: 0,
  });

  // Live full-site browser viewport ref (always mounted in employee view)
  const liveIframeRef = useRef<HTMLIFrameElement | null>(null);
  const [browserStage, setBrowserStage] = useState<{
    url: string | null;
    label: string;
  }>({
    url: null,
    label: "بانتظار إطلاق الاختبار لفتح الموقع الفعلي...",
  });

  // Countdown tick + diagnostic modal
  const [countdownRemainingMs, setCountdownRemainingMs] = useState<number>(0);
  const [inspected, setInspected] = useState<{
    participantId: string;
    stepId: StepId;
  } | null>(null);

  // Track which runId this employee tab already executed so we never double-run
  const launchedRunIdRef = useRef<string | null>(null);
  const lastUpdatedAtRef = useRef<number>(0);
  const roomRef = useRef<RoomState | null>(null);
  roomRef.current = room;

  // Isolate the load-test route from background layout-mounted components
  // (Init.tsx CheckLogin/RegisterDevice, CartProvider.tsx getClientData/chat.getChats,
  // NavbarClient SessionExpiredWidget). Runs in useLayoutEffect BEFORE sibling
  // layout effects fire, preventing stray 401 -> /api/auth/expire cookie nukes
  // and preventing Init from consuming register-device IP quota on page open.
  useLayoutEffect(() => {
    const store = useAppStore.getState();
    store.setLoggingOut(true);
    store.setIsRegisteringReady(false);
    try {
      setLocaizationCookies(activeCountry, activeLanguage);
      setCookie(COOKIE_NAMES.LOCAL, activeLocale, {
        path: "/",
        sameSite: "lax",
        secure: window.location.protocol === "https:",
      });
    } catch {
      // non-fatal
    }
    return () => {
      const s = useAppStore.getState();
      s.setLoggingOut(false);
      s.setIsRegisteringReady(true);
    };
  }, [activeCountry, activeLanguage, activeLocale]);

  // Hydrate saved participant identity
  useEffect(() => {
    setParticipantId(getOrCreateParticipantId());
    const savedName = window.localStorage.getItem(STORAGE_NAME_KEY);
    const savedPhone = window.localStorage.getItem(STORAGE_PHONE_KEY);
    if (savedName) setEmpName(savedName);
    if (savedPhone) setEmpPhone(savedPhone);
  }, []);

  // Apply room snapshot + calibrate server clock offset (ignoring stale out-of-order frames)
  const applySnapshot = useCallback(
    (
      payload: { serverTime?: number; room?: RoomState },
      clientReferenceNowMs?: number,
    ) => {
      if (typeof payload.serverTime === "number") {
        const refNow = clientReferenceNowMs ?? Date.now();
        serverOffsetRef.current = payload.serverTime - refNow;
      }
      if (payload.room) {
        const incomingTs = payload.room.updatedAt ?? 0;
        const isResetToLobby =
          payload.room.status === "lobby" &&
          roomRef.current?.status !== "lobby";
        if (
          !isResetToLobby &&
          incomingTs > 0 &&
          incomingTs < lastUpdatedAtRef.current
        ) {
          return;
        }
        lastUpdatedAtRef.current = incomingTs;
        setRoom(payload.room);
      }
    },
    [],
  );

  // Real-time SSE stream with automatic Polling fallback
  useEffect(() => {
    let closed = false;
    let fallbackTimer: ReturnType<typeof setInterval> | null = null;
    let es: EventSource | null = null;

    const fetchStateFallback = async () => {
      try {
        const t0 = Date.now();
        const res = await fetch("/api/internal/load-test/state", {
          cache: "no-store",
        });
        if (!res.ok) return;
        const json = await res.json();
        const t1 = Date.now();
        // NTP midpoint clock estimation removes RTT bias on slow mobile links
        if (!closed) applySnapshot(json, Math.round((t0 + t1) / 2));
      } catch {
        // retry on next tick
      }
    };

    const startPolling = () => {
      if (fallbackTimer || closed) return;
      setConnectionMode("polling");
      fetchStateFallback();
      fallbackTimer = setInterval(fetchStateFallback, 1500);
    };

    const stopPolling = () => {
      if (fallbackTimer) {
        clearInterval(fallbackTimer);
        fallbackTimer = null;
      }
    };

    // Initial immediate snapshot so UI is instant even before SSE first frame
    fetchStateFallback();

    if (typeof EventSource !== "undefined") {
      const streamUrl =
        participantId && role === "employee"
          ? `/api/internal/load-test/stream?participantId=${encodeURIComponent(
              participantId,
            )}`
          : "/api/internal/load-test/stream";
      es = new EventSource(streamUrl);

      es.addEventListener("open", () => {
        if (closed) return;
        stopPolling();
        setConnectionMode("sse");
      });

      es.addEventListener("state", (ev: MessageEvent) => {
        if (closed) return;
        stopPolling();
        setConnectionMode("sse");
        try {
          const parsed = JSON.parse(ev.data);
          applySnapshot(parsed);
        } catch {
          // ignore malformed frame
        }
      });

      es.onerror = () => {
        if (closed) return;
        // EventSource auto-reconnects; meanwhile keep UI live with fallback polling
        startPolling();
      };
    } else {
      startPolling();
    }

    return () => {
      closed = true;
      stopPolling();
      if (es) es.close();
    };
  }, [applySnapshot, participantId, role]);

  // Immediately notify server when an employee closes the tab or leaves the page.
  // Avoid firing on mobile `pagehide` backgrounding during active runs (let the
  // server's 10s SSE grace period distinguish brief app-switches from real drops),
  // and deduplicate `beforeunload` + `pagehide` on desktop browsers.
  useEffect(() => {
    if (role !== "employee" || !participantId) return;

    let sent = false;
    const sendDisconnect = () => {
      if (sent) return;
      sent = true;
      const payload = JSON.stringify({
        action: "disconnect",
        participantId,
      });
      try {
        if (typeof navigator !== "undefined" && navigator.sendBeacon) {
          const blob = new Blob([payload], { type: "application/json" });
          navigator.sendBeacon("/api/internal/load-test/join", blob);
          return;
        }
      } catch {
        // fallback below
      }
      fetch("/api/internal/load-test/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    };

    const onPageHide = (ev: PageTransitionEvent) => {
      if (ev.persisted) return;
      const st = roomRef.current?.status;
      if (st === "running" || st === "countdown") return;
      sendDisconnect();
    };

    window.addEventListener("beforeunload", sendDisconnect);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("beforeunload", sendDisconnect);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [role, participantId]);

  // Synchronized countdown timer driven by server clock offset
  useEffect(() => {
    if (!room?.startAt || room.status !== "countdown") {
      setCountdownRemainingMs(0);
      return;
    }

    const tick = () => {
      const serverNow = Date.now() + serverOffsetRef.current;
      const diff = (room.startAt || 0) - serverNow;
      setCountdownRemainingMs(Math.max(0, diff));
    };

    tick();
    const id = setInterval(tick, 60);
    return () => clearInterval(id);
  }, [room?.startAt, room?.status]);

  const myParticipant = useMemo(() => {
    if (!room || !participantId) return null;
    return room.participants.find((p) => p.id === participantId) ?? null;
  }, [room, participantId]);

  const myRunId = myParticipant?.runId ?? null;
  const myId = myParticipant?.id ?? "";

  // Automatically execute the 8-step journey on Employee devices when Manager launches!
  // Uses roomRef so SSE updates during the countdown never cancel the scheduled timer.
  useEffect(() => {
    if (role !== "employee") return;
    const currentRunId = room?.runId ?? null;
    const targetStartAt = room?.startAt ?? null;
    if (!currentRunId || !targetStartAt || !myId) return;
    if (myRunId !== currentRunId) return;
    if (launchedRunIdRef.current === currentRunId) return;

    const snapshot = roomRef.current;
    if (!snapshot) return;
    if (snapshot.status !== "countdown" && snapshot.status !== "running") return;

    const me = snapshot.participants.find((p) => p.id === myId);
    if (!me) return;
    // Prevent a refreshed tab from re-launching a run that already started/finished
    const allPending = Object.values(me.steps || {}).every(
      (s) => s.status === "pending",
    );
    if (me.status !== "countdown" && !allPending) return;

    const participantIndex = Math.max(
      0,
      snapshot.participants.findIndex((p) => p.id === myId),
    );
    const runTestMode: TestMode = snapshot.testMode === "api" ? "api" : "full";
    const runProductMode = snapshot.productMode;
    const runSpecificSlug = snapshot.specificProductSlug;
    const myPhone = me.phone;

    launchedRunIdRef.current = currentRunId;

    const serverNow = Date.now() + serverOffsetRef.current;
    const waitMs = Math.max(0, targetStartAt - serverNow);
    let started = false;
    let reportQueue: Promise<void> = Promise.resolve();

    const enqueueReport = (payload: {
      stepId?: StepId;
      stepResult?: StepResult;
      product?: SelectedProductSummary | null;
      participantStatus?: ParticipantState["status"];
      totalDurationMs?: number;
    }) => {
      // Ordered, non-blocking background report queue so reporting never slows down the 8-step journey
      reportQueue = reportQueue
        .then(async () => {
          await fetch("/api/internal/load-test/report", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              participantId: myId,
              runId: currentRunId,
              ...payload,
            }),
          });
        })
        .catch(() => {
          // best effort reporting
        });
      return reportQueue;
    };

    const launchJourney = async () => {
      if (started) return;
      started = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityWake);

      const startedAtPerf = performance.now();
      enqueueReport({ participantStatus: "running" });

      try {
        const outcome = await runLoadTestJourney({
          participantId: myId,
          participantIndex,
          phone: myPhone,
          locale: activeLocale,
          runId: currentRunId,
          runStartEpochMs: targetStartAt - serverOffsetRef.current,
          testMode: runTestMode,
          productMode: runProductMode,
          specificProductSlug: runSpecificSlug,
          iframe: runTestMode === "full" ? liveIframeRef.current : null,
          onBrowserStage: (stage) => {
            setBrowserStage(stage);
          },
          onStepUpdate: ({ stepId, result, product }) => {
            enqueueReport({
              stepId,
              stepResult: result,
              ...(product !== undefined ? { product } : {}),
              participantStatus: "running",
            });
          },
        });

        await enqueueReport({
          participantStatus: outcome.passed ? "passed" : "failed",
          totalDurationMs: outcome.totalDurationMs,
          product: outcome.product,
        });
      } catch (err: any) {
        await enqueueReport({
          stepId: "home",
          stepResult: {
            stepId: "home",
            status: "failed",
            finishedAt: Date.now(),
            durationMs: Math.round(performance.now() - startedAtPerf),
            errorCategory: "UNKNOWN",
            errorMessage: `خطأ غير متوقع أثناء تشغيل الرحلة: ${err?.message || String(err)}`,
          },
          participantStatus: "failed",
          totalDurationMs: Math.round(performance.now() - startedAtPerf),
        });
      }
    };

    // Wake immediately if mobile tab throttling delayed setTimeout past targetStartAt
    const onVisibilityWake = () => {
      if (started || document.visibilityState !== "visible") return;
      if (Date.now() + serverOffsetRef.current >= targetStartAt) {
        void launchJourney();
      }
    };

    const timer = setTimeout(() => {
      void launchJourney();
    }, waitMs);

    document.addEventListener("visibilitychange", onVisibilityWake);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityWake);
      if (!started) {
        clearTimeout(timer);
        if (launchedRunIdRef.current === currentRunId) {
          launchedRunIdRef.current = null;
        }
      }
    };
  }, [role, room?.runId, room?.startAt, myId, myRunId, activeLocale]);

  // Reset launchedRunIdRef when room goes back to lobby
  useEffect(() => {
    if (room?.status === "lobby") {
      launchedRunIdRef.current = null;
    }
  }, [room?.status]);

  // Employee: Register / Toggle Ready
  const handleEmployeeReady = async (nextReady: boolean) => {
    setJoinError(null);
    const trimmedName = empName.trim();
    const trimmedPhone = empPhone.trim();

    if (!trimmedName) {
      setJoinError("يرجى كتابة اسمك أولاً ليظهر عند المدير.");
      return;
    }
    if (trimmedPhone.replace(/[^0-9]/g, "").length < 6) {
      setJoinError("يرجى إدخال رقم الهاتف مع الرمز الدولي (مثال: 9639...).");
      return;
    }

    window.localStorage.setItem(STORAGE_NAME_KEY, trimmedName);
    window.localStorage.setItem(STORAGE_PHONE_KEY, trimmedPhone);

    setJoinBusy(true);
    try {
      const t0 = Date.now();
      const res = await fetch("/api/internal/load-test/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          participantId,
          name: trimmedName,
          phone: trimmedPhone,
          locale: activeLocale,
          ready: nextReady,
        }),
      });
      const json = await res.json();
      const t1 = Date.now();
      if (!res.ok || !json.ok) {
        setJoinError(json.error || "تعذر التسجيل بالغرفة");
      } else {
        setOtpAllowlisted(Boolean(json.otpAllowlisted));
        applySnapshot(json, Math.round((t0 + t1) / 2));
      }
    } catch {
      setJoinError("فشل الاتصال بالسيرفر، حاول مرة أخرى.");
    } finally {
      setJoinBusy(false);
    }
  };

  // Manager: Inspect specific product before starting
  const handleInspectProduct = async () => {
    const slugInput = specificSlug.trim();
    if (!slugInput) {
      setPreview({
        loading: false,
        error: "أدخل رابط المنتج أو الـ Slug أولاً.",
        product: null,
        hasStock: false,
        totalVariations: 0,
        inStockVariations: 0,
      });
      return;
    }

    setPreview((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const res = await fetch(
        `/api/internal/load-test/products?country=${encodeURIComponent(
          activeCountry,
        )}&language=${encodeURIComponent(
          activeLanguage,
        )}&slug=${encodeURIComponent(slugInput)}`,
        { cache: "no-store" },
      );
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setPreview({
          loading: false,
          error: json.error || "لم يتم العثور على المنتج",
          product: null,
          hasStock: false,
          totalVariations: 0,
          inStockVariations: 0,
        });
      } else {
        setPreview({
          loading: false,
          error: null,
          product: json.product,
          hasStock: Boolean(json.hasStock),
          totalVariations: Number(json.totalVariations || 0),
          inStockVariations: Number(json.inStockVariations || 0),
        });
      }
    } catch {
      setPreview({
        loading: false,
        error: "فشل فحص المنتج من السيرفر",
        product: null,
        hasStock: false,
        totalVariations: 0,
        inStockVariations: 0,
      });
    }
  };

  // Manager: Control Actions (Start, Reset, Clear, Kick)
  const callManagerControl = async (body: Record<string, unknown>) => {
    setControlError(null);
    setControlBusy(true);
    try {
      const res = await fetch("/api/internal/load-test/control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setControlError(json.error || "فشل تنفيذ الأمر");
      } else {
        applySnapshot(json);
      }
    } catch {
      setControlError("تعذر الاتصال بالسيرفر");
    } finally {
      setControlBusy(false);
    }
  };

  // Computed analytics for Manager Dashboard
  const analytics = useMemo(() => {
    const participants = room?.participants || [];
    const onlineParticipants = participants.filter((p) => p.online !== false);
    const readyList = participants.filter((p) => p.ready && p.online !== false);
    const activeRunParticipants = room?.runId
      ? participants.filter((p) => p.runId === room.runId)
      : participants;

    const runningCount = activeRunParticipants.filter(
      (p) => p.status === "running" || p.status === "countdown",
    ).length;
    const passedCount = activeRunParticipants.filter(
      (p) => p.status === "passed",
    ).length;
    const failedCount = activeRunParticipants.filter(
      (p) => p.status === "failed",
    ).length;

    const totalDurations = activeRunParticipants
      .map((p) => p.totalDurationMs)
      .filter((d): d is number => typeof d === "number" && d > 0);
    const avgJourneyMs = totalDurations.length
      ? Math.round(
          totalDurations.reduce((a, b) => a + b, 0) / totalDurations.length,
        )
      : 0;
    const p95JourneyMs = percentile(totalDurations, 95);

    const stepStats = LOAD_TEST_STEPS.map((step) => {
      const results = activeRunParticipants
        .map((p) => p.steps?.[step.id])
        .filter((r): r is StepResult => Boolean(r));
      const succeeded = results.filter((r) => r.status === "success");
      const failed = results.filter((r) => r.status === "failed");
      const completed = succeeded.length + failed.length;
      const durations = results
        .map((r) => r.durationMs)
        .filter((d): d is number => typeof d === "number" && d >= 0);

      const avgMs = durations.length
        ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
        : 0;

      return {
        step,
        succeeded: succeeded.length,
        failed: failed.length,
        completed,
        passRate: completed
          ? Math.round((succeeded.length / completed) * 100)
          : null,
        avgMs,
        p95Ms: percentile(durations, 95),
        maxMs: durations.length ? Math.max(...durations) : 0,
      };
    });

    const slowestStep = [...stepStats]
      .filter((s) => s.avgMs > 0)
      .sort((a, b) => b.avgMs - a.avgMs)[0];

    // Add-to-cart race condition & failure reason breakdown
    const addWinners = activeRunParticipants
      .filter((p) => p.steps?.add_to_cart?.status === "success")
      .sort(
        (a, b) =>
          (a.steps.add_to_cart?.offsetFromStartMs ?? 0) -
          (b.steps.add_to_cart?.offsetFromStartMs ?? 0),
      );

    const addFailures = activeRunParticipants.filter(
      (p) => p.steps?.add_to_cart?.status === "failed",
    );

    const failureReasonCounts: Partial<Record<ErrorCategory, number>> = {};
    for (const p of activeRunParticipants) {
      for (const s of LOAD_TEST_STEPS) {
        const res = p.steps?.[s.id];
        if (res?.status === "failed") {
          const cat: ErrorCategory = res.errorCategory || "UNKNOWN";
          failureReasonCounts[cat] = (failureReasonCounts[cat] || 0) + 1;
        }
      }
    }

    // Detect duplicate normalized phone numbers so two employees don't collide on the same account
    const phoneCounts = new Map<string, number>();
    for (const p of participants) {
      const norm = p.phone.replace(/[^0-9]/g, "");
      if (norm) phoneCounts.set(norm, (phoneCounts.get(norm) || 0) + 1);
    }
    const duplicatePhones = new Set(
      Array.from(phoneCounts.entries())
        .filter(([, count]) => count > 1)
        .map(([phone]) => phone),
    );

    return {
      totalCount: participants.length,
      onlineCount: onlineParticipants.length,
      readyCount: readyList.length,
      runningCount,
      passedCount,
      failedCount,
      avgJourneyMs,
      p95JourneyMs,
      stepStats,
      slowestStep,
      addWinners,
      addFailures,
      failureReasonCounts,
      duplicatePhones,
    };
  }, [room]);

  const inspectedParticipant = useMemo(() => {
    if (!inspected || !room) return null;
    return (
      room.participants.find((p) => p.id === inspected.participantId) ?? null
    );
  }, [inspected, room]);

  const countdownSecDisplay = Math.ceil(countdownRemainingMs / 1000);
  const showCountdownOverlay =
    room?.status === "countdown" && countdownRemainingMs > 0;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[2147483640] overflow-y-auto bg-[#060913] text-slate-100 selection:bg-cyan-500/30"
      style={{
        backgroundImage:
          "radial-gradient(circle at 15% 10%, rgba(14,165,233,0.14), transparent 38%), radial-gradient(circle at 85% 15%, rgba(99,102,241,0.14), transparent 40%)",
      }}
    >
      {/* Hide storefront layout chrome (.home-navbar uses z-999999996) on this page */}
      <style>{`
        .home-navbar,
        [data-pw="NavLogo"],
        .bottom-nav,
        .mobile-bottom-nav {
          display: none !important;
        }
        html, body {
          overflow: hidden !important;
          background: #060913 !important;
        }
      `}</style>
      {/* Synced Countdown Overlay */}
      {showCountdownOverlay && (
        <div className="fixed inset-0 z-[2147483645] flex flex-col items-center justify-center bg-slate-950/85 backdrop-blur-md">
          <div className="text-sm font-semibold tracking-wider text-cyan-300">
            تم إطلاق الاختبار المتزامن لجميع الأجهزة
          </div>
          <div className="mt-4 flex h-36 w-36 items-center justify-center rounded-full border-4 border-cyan-400/70 bg-cyan-500/15 font-mono text-7xl font-black text-white shadow-[0_0_60px_rgba(34,211,238,0.45)]">
            {countdownSecDisplay}
          </div>
          <div className="mt-5 text-base text-slate-300">
            {room?.productMode === "specific"
              ? `اختبار منتج محدد: ${room.specificProductSlug}`
              : "اختبار منتجات متوفرة تلقائياً"}
          </div>
          <div className="mt-2 rounded-full border border-cyan-500/40 bg-cyan-500/15 px-4 py-1 text-xs font-bold text-cyan-200">
            {room?.testMode === "api"
              ? "وضع سريع: SSR + APIs"
              : "الوضع الكامل: فتح وتصيير الموقع الفعلي (JS + CSS + صور + Hydration)"}
          </div>
        </div>
      )}

      {/* Diagnostic Modal */}
      {inspected && inspectedParticipant && (
        <DiagnosticModal
          participant={inspectedParticipant}
          stepId={inspected.stepId}
          onClose={() => setInspected(null)}
        />
      )}

      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-[#060913]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 text-lg font-black text-white shadow-lg shadow-cyan-500/20">
              LT
            </div>
            <div>
              <h1 className="text-base font-extrabold text-white sm:text-lg">
                Trydos Live Load Test
              </h1>
              <div className="text-xs text-slate-400">
                غرفة اختبار الضغط المتزامن • بيئة {activeLocale.toUpperCase()}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Connection status pill */}
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                connectionMode === "sse"
                  ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
                  : connectionMode === "polling"
                    ? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30"
                    : "bg-slate-800 text-slate-300"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  connectionMode === "sse"
                    ? "animate-pulse bg-emerald-400"
                    : connectionMode === "polling"
                      ? "bg-amber-400"
                      : "bg-slate-400"
                }`}
              />
              {connectionMode === "sse"
                ? "بث لحظي SSE"
                : connectionMode === "polling"
                  ? "تحديث تلقائي"
                  : "جاري الاتصال..."}
            </span>

            <span className="rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-semibold text-slate-200">
              جاهز: <span className="font-mono text-cyan-400">{analytics.readyCount}</span> /{" "}
              <span className="font-mono">{analytics.totalCount}</span>
            </span>

            {role !== "choose" && (
              <button
                type="button"
                onClick={() => setRole("choose")}
                className="rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                تغيير الدور
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6">
        {/* ================================================================ */}
        {/* SCREEN 1: ROLE CHOOSER (مدير أم موظف؟)                            */}
        {/* ================================================================ */}
        {role === "choose" && (
          <div className="mx-auto mt-6 max-w-4xl">
            <div className="text-center">
              <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-4 py-1 text-xs font-bold text-cyan-300">
                محاكاة متزامنة لرحلة المستخدم الكاملة (8 خطوات • OTP 999999)
              </div>
              <h2 className="mt-4 text-2xl font-black text-white sm:text-4xl">
                اختر دورك للدخول إلى غرفة الاختبار
              </h2>
              <p className="mt-2 text-sm text-slate-400 sm:text-base">
                الموظفون يسجلون أسماءهم وأرقامهم ويضغطون «جاهز»، والمدير يطلق الاختبار للجميع بنفس اللحظة ويتابع التقارير الحية.
              </p>
            </div>

            <div className="mt-8 grid gap-5 sm:grid-cols-2">
              {/* Employee Card */}
              <button
                type="button"
                onClick={() => setRole("employee")}
                className="group relative overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/75 p-7 text-right transition hover:-translate-y-1 hover:border-cyan-500/60 hover:bg-slate-900 hover:shadow-[0_0_40px_rgba(6,182,212,0.18)]"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-cyan-500/15 text-3xl text-cyan-300 ring-1 ring-cyan-500/30">
                  👤
                </div>
                <h3 className="mt-5 text-xl font-extrabold text-white">
                  دخول كموظف (مشارك)
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">
                  أدخل اسمك ورقم هاتفك واضغط «جاهز». سيقوم جهازك تلقائياً بتنفيذ الرحلة الكاملة فور إطلاق المدير بدون أي نقر يدوي.
                </p>
                <div className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-cyan-400 group-hover:gap-3">
                  <span>الدخول كموظف</span>
                  <span>←</span>
                </div>
              </button>

              {/* Manager Card */}
              <button
                type="button"
                onClick={() => setRole("manager")}
                className="group relative overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/75 p-7 text-right transition hover:-translate-y-1 hover:border-indigo-500/60 hover:bg-slate-900 hover:shadow-[0_0_40px_rgba(99,102,241,0.2)]"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-500/15 text-3xl text-indigo-300 ring-1 ring-indigo-500/30">
                  📊
                </div>
                <h3 className="mt-5 text-xl font-extrabold text-white">
                  دخول كمدير (التحكم والتقارير)
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">
                  شاهد الموظفين الجاهزين بالاسم والرقم، اختر منتجاً محدداً أو تلقائياً، أطلق الاختبار للجميع، وراقب الأداء وأسباب الأخطاء لحظة بلحظة.
                </p>
                <div className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-indigo-400 group-hover:gap-3">
                  <span>فتح غرفة العمليات</span>
                  <span>←</span>
                </div>
              </button>
            </div>

            {/* Journey Preview */}
            <div className="mt-8 rounded-2xl border border-slate-800/80 bg-slate-900/50 p-5">
              <div className="text-xs font-bold text-slate-400">
                الرحلة التلقائية التي سيجريها كل جهاز (8 خطوات):
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {LOAD_TEST_STEPS.map((s) => (
                  <span
                    key={s.id}
                    className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-1.5 text-xs font-semibold text-slate-200"
                  >
                    <span className="ml-1.5 font-mono text-cyan-400">
                      {s.order}.
                    </span>
                    {s.label}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* SCREEN 2: EMPLOYEE VIEW (واجهة الموظف)                            */}
        {/* ================================================================ */}
        {role === "employee" && (
          <div className="mx-auto grid max-w-6xl gap-5 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-7">
            {/* Identity & Ready Card */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 shadow-xl">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold text-white">
                  بيانات المشارك
                </h2>
                <span className="rounded-full bg-cyan-500/15 px-3 py-1 font-mono text-xs font-bold text-cyan-300 ring-1 ring-cyan-500/30">
                  OTP: 999999 تلقائياً
                </span>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    اسمك (يظهر للمدير)
                  </label>
                  <input
                    type="text"
                    value={empName}
                    onChange={(e) => setEmpName(e.target.value)}
                    disabled={
                      myParticipant?.status === "running" ||
                      myParticipant?.status === "countdown"
                    }
                    placeholder="مثال: أحمد محمد"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    رقم الهاتف (مع الرمز الدولي)
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={empPhone}
                    onChange={(e) => setEmpPhone(e.target.value)}
                    disabled={
                      myParticipant?.status === "running" ||
                      myParticipant?.status === "countdown"
                    }
                    placeholder="+9639xxxxxxxx"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-left font-mono text-sm text-white placeholder-slate-500 outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              {joinError && (
                <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-950/40 px-3.5 py-2.5 text-xs font-semibold text-rose-200">
                  {joinError}
                </div>
              )}

              {otpAllowlisted === false && (
                <div className="mt-3 rounded-xl border border-amber-500/40 bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-200">
                  ملاحظة: هذا الرقم غير مضاف حالياً في <code className="font-mono">OTP_TEST_PHONES</code>، فقد يطبّق السيرفر حد إرسال OTP (مرة/دقيقة) عند تسجيل الدخول الثاني.
                </div>
              )}

              {empPhone.replace(/[^0-9]/g, "") &&
                analytics.duplicatePhones.has(
                  empPhone.replace(/[^0-9]/g, ""),
                ) && (
                  <div className="mt-3 rounded-xl border border-rose-500/50 bg-rose-950/40 px-3.5 py-2.5 text-xs font-bold text-rose-200">
                    تحذير: يوجد مشارك آخر مسجّل بنفس رقم الهاتف! استخدام نفس الحساب من جهازين سيسبب تضارباً في الجلسة والسلة.
                  </div>
                )}

              <div className="mt-5 flex flex-wrap items-center gap-3">
                {!myParticipant?.ready ? (
                  <button
                    type="button"
                    disabled={joinBusy}
                    onClick={() => handleEmployeeReady(true)}
                    className="flex-1 rounded-xl bg-gradient-to-l from-cyan-500 to-emerald-500 px-5 py-3 text-sm font-black text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:brightness-110 disabled:opacity-50"
                  >
                    {joinBusy ? "جاري التسجيل..." : "تأكيد الجاهزية — أنا جاهز ✓"}
                  </button>
                ) : (
                  <>
                    <div className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-sm font-bold text-emerald-300">
                      <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-400" />
                      {myParticipant.status === "running"
                        ? "جاري تنفيذ الاختبار على جهازك الآن..."
                        : myParticipant.status === "passed"
                          ? "اكتملت رحلتك بنجاح!"
                          : myParticipant.status === "failed"
                            ? "اكتملت رحلتك مع وجود ملاحظات/أخطاء"
                            : "أنت جاهز! بانتظار المدير لإطلاق الاختبار..."}
                    </div>
                    {myParticipant.status !== "running" &&
                      myParticipant.status !== "countdown" && (
                        <button
                          type="button"
                          disabled={joinBusy}
                          onClick={() => handleEmployeeReady(false)}
                          className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-xs font-bold text-slate-300 hover:bg-slate-700"
                        >
                          تعديل / إلغاء الجاهزية
                        </button>
                      )}
                  </>
                )}
              </div>

              {/* Ready teammates strip */}
              {room && room.participants.length > 0 && (
                <div className="mt-5 border-t border-slate-800 pt-4">
                  <div className="text-xs text-slate-400">
                    المشاركون في الغرفة حالياً ({analytics.readyCount} جاهز من{" "}
                    {analytics.totalCount}):
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {room.participants.map((p) => (
                      <span
                        key={p.id}
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                          p.id === participantId
                            ? "bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/50"
                            : p.ready
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-slate-800 text-slate-400"
                        }`}
                      >
                        {p.name}
                        {p.ready ? " ✓" : ""}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Employee Live Journey Progress */}
            {myParticipant && (
              <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-extrabold text-white">
                    تقدم رحلتك المباشر (8 خطوات)
                  </h3>
                  {myParticipant.totalDurationMs != null && (
                    <span className="rounded-full bg-slate-800 px-3 py-1 font-mono text-xs font-bold text-cyan-300">
                      الزمن الكلي: {(myParticipant.totalDurationMs / 1000).toFixed(2)}s
                    </span>
                  )}
                </div>

                {myParticipant.product && (
                  <div className="mt-3 rounded-xl border border-indigo-500/30 bg-indigo-950/30 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-indigo-200">
                        المنتج: {myParticipant.product.name}
                      </span>
                      <span className="rounded bg-indigo-500/25 px-2 py-0.5 font-semibold text-indigo-200">
                        {VARIANT_KIND_LABELS[myParticipant.product.variantKind]}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-3 text-slate-300">
                      {myParticipant.product.colorName && (
                        <span>اللون: {myParticipant.product.colorName}</span>
                      )}
                      {myParticipant.product.sizeName && (
                        <span>القياس: {myParticipant.product.sizeName}</span>
                      )}
                      {myParticipant.product.stockBeforeAdd !== null && (
                        <span>
                          المخزون قبل الإضافة:{" "}
                          <strong className="font-mono text-amber-300">
                            {myParticipant.product.stockBeforeAdd}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>
                )}

                <div className="mt-4 space-y-2.5">
                  {LOAD_TEST_STEPS.map((step) => {
                    const res = myParticipant.steps?.[step.id];
                    const status = res?.status || "pending";
                    return (
                      <div
                        key={step.id}
                        onClick={() =>
                          status !== "pending" &&
                          setInspected({
                            participantId: myParticipant.id,
                            stepId: step.id,
                          })
                        }
                        className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 transition ${
                          status === "running"
                            ? "border-cyan-500/60 bg-cyan-500/10"
                            : status === "success"
                              ? "cursor-pointer border-emerald-500/30 bg-emerald-500/10 hover:border-emerald-400/60"
                              : status === "failed"
                                ? "cursor-pointer border-rose-500/50 bg-rose-500/10 hover:border-rose-400"
                                : "border-slate-800/80 bg-slate-950/50"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <span
                            className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold ${
                              status === "success"
                                ? "bg-emerald-500 text-slate-950"
                                : status === "failed"
                                  ? "bg-rose-500 text-white"
                                  : status === "running"
                                    ? "animate-pulse bg-cyan-400 text-slate-950"
                                    : "bg-slate-800 text-slate-400"
                            }`}
                          >
                            {status === "success"
                              ? "✓"
                              : status === "failed"
                                ? "✕"
                                : step.order}
                          </span>
                          <div>
                            <div className="text-sm font-bold text-white">
                              {step.label}
                            </div>
                            {res?.summary && (
                              <div className="mt-0.5 text-xs text-emerald-300">
                                {res.summary}
                              </div>
                            )}
                            {status === "failed" && res?.errorMessage && (
                              <div className="mt-1 text-xs text-rose-200">
                                {res.errorCategory && (
                                  <span className="ml-1.5 rounded bg-rose-500/30 px-1.5 py-0.5 font-bold text-rose-100">
                                    {ERROR_CATEGORY_LABELS[res.errorCategory]}
                                  </span>
                                )}
                                {res.errorMessage}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="shrink-0 text-left font-mono text-xs">
                          {res?.durationMs != null ? (
                            <span className="text-slate-300">
                              {res.durationMs} ms
                            </span>
                          ) : status === "running" ? (
                            <span className="text-cyan-300">جاري...</span>
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
                          {status === "failed" && (
                            <div className="mt-1 text-[11px] text-rose-300 underline">
                              التفاصيل
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
            </div>

            {/* Live Full-Site Browser Viewport (always mounted & visible so real layout/paint/images/hydration run!) */}
            <aside className="lg:col-span-5">
              <section className="sticky top-20 rounded-2xl border border-slate-800 bg-slate-900/85 p-4 shadow-xl">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-white">
                      متصفح الموقع الحي (الوضع الكامل)
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      يفتح الصفحات الفعلية (الرئيسية، المنتج، السلة) مع تحميل الصور والـ JS والـ Hydration
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      browserStage.url
                        ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                        : "bg-slate-800 text-slate-400"
                    }`}
                  >
                    {browserStage.url ? "LIVE" : "IDLE"}
                  </span>
                </div>

                {/* Simulated browser address bar */}
                <div className="mt-3 flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-cyan-400" />
                  <span
                    dir="ltr"
                    className="truncate font-mono text-[11px] text-slate-300"
                  >
                    {browserStage.url || "about:blank"}
                  </span>
                </div>

                <div className="mt-2 text-xs font-semibold text-cyan-300">
                  {browserStage.label}
                </div>

                {/* Real visible mobile-width viewport frame */}
                <div className="relative mx-auto mt-3 h-[560px] w-full max-w-[390px] overflow-hidden rounded-2xl border-2 border-slate-700 bg-white shadow-2xl">
                  <iframe
                    ref={liveIframeRef}
                    title="Trydos Live Full-Site Load Test Viewport"
                    src="about:blank"
                    className="h-full w-full border-0 bg-white"
                  />
                  {!browserStage.url && (
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-slate-950/85 p-6 text-center backdrop-blur-[2px]">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-500/15 text-2xl text-cyan-300 ring-1 ring-cyan-500/30">
                        🌐
                      </div>
                      <div className="mt-3 text-sm font-bold text-white">
                        {browserStage.label}
                      </div>
                      <div className="mt-1.5 text-xs leading-relaxed text-slate-400">
                        عند بدء الاختبار سيعرض هذا الإطار الموقع الحقيقي خطوة بخطوة: الرئيسية → صفحة المنتج → الرئيسية → السلة.
                      </div>
                    </div>
                  )}
                </div>
              </section>
            </aside>
          </div>
        )}

        {/* ================================================================ */}
        {/* SCREEN 3: MANAGER MISSION CONTROL (لوحة تحكم المدير والتقارير)    */}
        {/* ================================================================ */}
        {role === "manager" && (
          <div className="space-y-6">
            {/* Control Deck */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/85 p-5 shadow-xl">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-extrabold text-white">
                    لوحة إطلاق الاختبار والتحكم بالمنتج
                  </h2>
                  <p className="text-xs text-slate-400">
                    اختر وضع المنتج ثم اضغط «بدء الاختبار للجميع» لإطلاق كل الأجهزة الجاهزة بنفس الثانية.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={
                      controlBusy ||
                      analytics.readyCount === 0 ||
                      room?.status === "countdown" ||
                      room?.status === "running"
                    }
                    onClick={() =>
                      callManagerControl({
                        action: "start",
                        testMode,
                        productMode,
                        specificProductSlug: specificSlug,
                        countdownSeconds,
                      })
                    }
                    className="rounded-xl bg-gradient-to-l from-cyan-500 via-sky-500 to-indigo-500 px-6 py-3 text-sm font-black text-white shadow-lg shadow-cyan-500/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {room?.status === "countdown" || room?.status === "running"
                      ? "⏳ الاختبار قيد التنفيذ..."
                      : `🚀 بدء الاختبار للجميع (${analytics.readyCount} جاهز)`}
                  </button>

                  <button
                    type="button"
                    disabled={controlBusy}
                    onClick={() => callManagerControl({ action: "reset" })}
                    className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-xs font-bold text-slate-200 hover:bg-slate-700"
                  >
                    إعادة ضبط لجولة جديدة
                  </button>

                  <button
                    type="button"
                    disabled={controlBusy}
                    onClick={() => callManagerControl({ action: "clear_all" })}
                    className="rounded-xl border border-rose-500/30 bg-rose-950/40 px-4 py-3 text-xs font-bold text-rose-300 hover:bg-rose-900/50"
                  >
                    تفريغ الغرفة
                  </button>
                </div>
              </div>

              {/* Test Mode Selector: Full Real Browser vs Fast API/SSR */}
              <div className="mt-5 border-t border-slate-800 pt-4">
                <div className="mb-2 text-xs font-bold text-slate-300">
                  وضع تنفيذ الاختبار على أجهزة الموظفين:
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setTestMode("full")}
                    className={`rounded-xl border px-3.5 py-2.5 text-right text-xs font-bold transition ${
                      testMode === "full"
                        ? "border-emerald-500 bg-emerald-500/15 text-emerald-200 ring-1 ring-emerald-500/30"
                        : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span>🌐 الوضع الكامل — الموقع الفعلي (موصى به)</span>
                      {testMode === "full" && (
                        <span className="rounded bg-emerald-500/25 px-1.5 py-0.5 text-[10px] text-emerald-200">
                          مفعّل
                        </span>
                      )}
                    </div>
                    <div className="mt-1 font-normal text-[11px] opacity-85">
                      يفتح الصفحات الحقيقية داخل المتصفح (SSR + JS + CSS + صور + Hydration + واجهة السلة + APIs)
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTestMode("api")}
                    className={`rounded-xl border px-3.5 py-2.5 text-right text-xs font-bold transition ${
                      testMode === "api"
                        ? "border-cyan-500 bg-cyan-500/15 text-cyan-200 ring-1 ring-cyan-500/30"
                        : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span>⚡ وضع سريع — SSR + APIs فقط</span>
                      {testMode === "api" && (
                        <span className="rounded bg-cyan-500/25 px-1.5 py-0.5 text-[10px] text-cyan-200">
                          مفعّل
                        </span>
                      )}
                    </div>
                    <div className="mt-1 font-normal text-[11px] opacity-85">
                      يرسل طلبات HTTP مباشرة للسيرفر والـ APIs بدون تصيير الواجهة أو تحميل الصور
                    </div>
                  </button>
                </div>
              </div>

              {/* Product mode selector + 1-piece product inspector */}
              <div className="mt-5 grid gap-4 border-t border-slate-800 pt-4 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <div className="mb-2 text-xs font-bold text-slate-300">
                    وضع اختيار المنتج في الخطوة 3:
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setProductMode("auto")}
                      className={`rounded-xl border px-3 py-2.5 text-right text-xs font-bold transition ${
                        productMode === "auto"
                          ? "border-cyan-500 bg-cyan-500/15 text-cyan-200"
                          : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700"
                      }`}
                    >
                      <div>تلقائي ذكي</div>
                      <div className="mt-0.5 font-normal text-[11px] opacity-80">
                        منتجات فعالة ومتوفرة موزعة
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setProductMode("specific")}
                      className={`rounded-xl border px-3 py-2.5 text-right text-xs font-bold transition ${
                        productMode === "specific"
                          ? "border-amber-500 bg-amber-500/15 text-amber-200"
                          : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700"
                      }`}
                    >
                      <div>منتج محدد (قطعة وحدة!)</div>
                      <div className="mt-0.5 font-normal text-[11px] opacity-80">
                        الكل يضيف نفس المنتج معاً
                      </div>
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-5">
                  {productMode === "specific" ? (
                    <div>
                      <div className="mb-2 text-xs font-bold text-amber-300">
                        رابط المنتج أو الـ Slug (مثال: منتج فيه قطعة وحدة):
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          dir="ltr"
                          value={specificSlug}
                          onChange={(e) => setSpecificSlug(e.target.value)}
                          placeholder="product-slug أو https://.../products/slug"
                          className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-left font-mono text-xs text-white placeholder-slate-500 outline-none focus:border-amber-500"
                        />
                        <button
                          type="button"
                          disabled={preview.loading}
                          onClick={handleInspectProduct}
                          className="shrink-0 rounded-xl bg-amber-500/20 px-4 py-2 text-xs font-bold text-amber-200 ring-1 ring-amber-500/40 hover:bg-amber-500/30"
                        >
                          {preview.loading ? "جاري..." : "فحص المنتج"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex h-full items-center rounded-xl border border-slate-800/80 bg-slate-950/60 px-4 py-3 text-xs text-slate-400">
                      كل موظف سيختار تلقائياً منتجاً فعالاً ومتوفراً من الكتالوج، مع معالجة تلقائية لجميع الحالات (لون+قياس، لون فقط، قياس فقط، أو بدون).
                    </div>
                  )}
                </div>

                <div className="lg:col-span-2">
                  <div className="mb-2 text-xs font-bold text-slate-300">
                    عد تنازلي للانطلاق:
                  </div>
                  <select
                    value={countdownSeconds}
                    onChange={(e) =>
                      setCountdownSeconds(Number(e.target.value))
                    }
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-white outline-none focus:border-cyan-500"
                  >
                    <option value={3}>3 ثواني</option>
                    <option value={4}>4 ثواني (موصى به)</option>
                    <option value={5}>5 ثواني</option>
                  </select>
                </div>
              </div>

              {/* Specific product preview result */}
              {productMode === "specific" && preview.error && (
                <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-2.5 text-xs text-rose-200">
                  {preview.error}
                </div>
              )}
              {productMode === "specific" && preview.product && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-950/25 px-4 py-3 text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-bold text-white">
                      {preview.product.name}
                    </span>
                    <span className="rounded bg-indigo-500/25 px-2 py-0.5 font-bold text-indigo-200">
                      {VARIANT_KIND_LABELS[preview.product.variantKind]}
                    </span>
                    {preview.product.colorName && (
                      <span className="text-slate-300">
                        اللون: {preview.product.colorName}
                      </span>
                    )}
                    {preview.product.sizeName && (
                      <span className="text-slate-300">
                        القياس: {preview.product.sizeName}
                      </span>
                    )}
                    <span className="font-mono text-slate-300">
                      السعر: {preview.product.price ?? "—"}
                    </span>
                  </div>
                  <div
                    className={`rounded-full px-3 py-1 font-mono font-bold ${
                      preview.product.stockBeforeAdd === 1
                        ? "bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/50"
                        : preview.hasStock
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-rose-500/20 text-rose-300"
                    }`}
                  >
                    المخزون الحالي:{" "}
                    {preview.product.packedAfterOrdering
                      ? "تجميع بعد الطلب"
                      : (preview.product.stockBeforeAdd ?? "غير محدد")}{" "}
                    {preview.totalVariations > 0
                      ? `(${preview.inStockVariations}/${preview.totalVariations} متغير متوفر)`
                      : ""}
                  </div>
                </div>
              )}

              {controlError && (
                <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-2.5 text-xs font-semibold text-rose-200">
                  {controlError}
                </div>
              )}

              {analytics.duplicatePhones.size > 0 && (
                <div className="mt-3 rounded-xl border border-rose-500/50 bg-rose-950/40 px-4 py-2.5 text-xs font-bold text-rose-200">
                  ⚠ تنبيه: يوجد {analytics.duplicatePhones.size} رقم هاتف مكرر بين أكثر من موظف (معلّمين بـ «مكرر» في الجدول أدناه). يُفضّل أن يكون لكل موظف رقم مستقل قبل بدء الاختبار.
                </div>
              )}
            </section>

            {/* KPI Cards */}
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
                <div className="text-xs text-slate-400">الأجهزة الجاهزة</div>
                <div className="mt-1 font-mono text-2xl font-black text-cyan-400">
                  {analytics.readyCount}
                  <span className="text-sm font-normal text-slate-500">
                    /{analytics.totalCount}
                  </span>
                </div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
                <div className="text-xs text-slate-400">قيد التنفيذ</div>
                <div className="mt-1 font-mono text-2xl font-black text-sky-400">
                  {analytics.runningCount}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
                <div className="text-xs text-slate-400">رحلة ناجحة 100%</div>
                <div className="mt-1 font-mono text-2xl font-black text-emerald-400">
                  {analytics.passedCount}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
                <div className="text-xs text-slate-400">رحلة بها فشل</div>
                <div className="mt-1 font-mono text-2xl font-black text-rose-400">
                  {analytics.failedCount}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
                <div className="text-xs text-slate-400">متوسط / p95 الرحلة</div>
                <div className="mt-1 flex flex-wrap items-baseline gap-2 font-mono text-lg font-black text-white">
                  <span>
                    {analytics.avgJourneyMs
                      ? `${(analytics.avgJourneyMs / 1000).toFixed(1)}s`
                      : "—"}
                  </span>
                  {analytics.p95JourneyMs > 0 && (
                    <span className="text-xs font-semibold text-amber-300">
                      p95: {(analytics.p95JourneyMs / 1000).toFixed(1)}s
                    </span>
                  )}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
                <div className="text-xs text-slate-400">أبطأ خطوة (Bottleneck)</div>
                <div className="mt-1 truncate text-sm font-extrabold text-amber-300">
                  {analytics.slowestStep
                    ? `${analytics.slowestStep.step.shortLabel} (${analytics.slowestStep.avgMs}ms)`
                    : "—"}
                </div>
              </div>
            </section>

            {/* Live Grafana / Prometheus Server Telemetry (Before / Peak / After) */}
            {/* <GrafanaTelemetryPanel room={room} /> */}

            {/* Add-to-Cart Race Condition & Failure Diagnostics Summary */}
            {(analytics.addWinners.length > 0 ||
              analytics.addFailures.length > 0 ||
              Object.keys(analytics.failureReasonCounts).length > 0) && (
              <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-extrabold text-white">
                    تحليل الإضافة للسلة وأسباب الفشل (ليش وكيف؟)
                  </h3>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="rounded-full bg-emerald-500/15 px-3 py-1 font-bold text-emerald-300">
                      نجحوا بالإضافة: {analytics.addWinners.length}
                    </span>
                    <span className="rounded-full bg-rose-500/15 px-3 py-1 font-bold text-rose-300">
                      فشلوا بالإضافة: {analytics.addFailures.length}
                    </span>
                  </div>
                </div>

                {/* Winners list (super clear for 1-piece stock tests!) */}
                {analytics.addWinners.length > 0 &&
                  room?.productMode === "specific" && (
                    <div className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-950/25 p-3 text-xs">
                      <span className="font-bold text-emerald-300">
                        الناجحون في حجز المنتج المحدد (مرتبين حسب التوقيت):{" "}
                      </span>
                      {analytics.addWinners.map((w, i) => (
                        <span
                          key={w.id}
                          className="ml-2 inline-block rounded bg-emerald-500/20 px-2 py-0.5 font-semibold text-emerald-100"
                        >
                          #{i + 1} {w.name} (
                          {w.steps.add_to_cart?.offsetFromStartMs != null
                            ? `+${w.steps.add_to_cart.offsetFromStartMs}ms`
                            : `${w.steps.add_to_cart?.durationMs}ms`}
                          )
                        </span>
                      ))}
                    </div>
                  )}

                {/* Failure reasons breakdown */}
                {Object.keys(analytics.failureReasonCounts).length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {(
                      Object.entries(analytics.failureReasonCounts) as Array<
                        [ErrorCategory, number]
                      >
                    ).map(([cat, count]) => (
                      <div
                        key={cat}
                        className="rounded-xl border border-rose-500/30 bg-rose-950/35 px-3.5 py-2 text-xs"
                      >
                        <span className="font-bold text-rose-200">
                          {ERROR_CATEGORY_LABELS[cat]}
                        </span>
                        <span className="mr-2 rounded-full bg-rose-500/30 px-2 py-0.5 font-mono font-black text-white">
                          {count}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* 8-Step Performance Summary Table */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-extrabold text-white">
                  ملخص أداء الخطوات الثماني
                </h3>
                {room && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => exportRoomCsv(room)}
                      className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700"
                    >
                      تصدير CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => exportRoomJson(room)}
                      className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700"
                    >
                      تصدير JSON
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[640px] text-right text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="pb-2.5 pr-2">الخطوة</th>
                      <th className="pb-2.5">ناجح</th>
                      <th className="pb-2.5">فاشل</th>
                      <th className="pb-2.5">نسبة النجاح</th>
                      <th className="pb-2.5">المتوسط (Avg)</th>
                      <th className="pb-2.5">أسوأ 5% (p95)</th>
                      <th className="pb-2.5">الأبطأ (Max)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {analytics.stepStats.map((row) => (
                      <tr key={row.step.id} className="hover:bg-slate-800/30">
                        <td className="py-2.5 pr-2 font-bold text-slate-100">
                          <span className="ml-1.5 font-mono text-cyan-400">
                            {row.step.order}.
                          </span>
                          {row.step.label}
                        </td>
                        <td className="py-2.5 font-mono font-bold text-emerald-400">
                          {row.succeeded}
                        </td>
                        <td className="py-2.5 font-mono font-bold text-rose-400">
                          {row.failed}
                        </td>
                        <td className="py-2.5 font-mono">
                          {row.passRate !== null ? (
                            <span
                              className={`rounded-full px-2 py-0.5 font-bold ${
                                row.passRate === 100
                                  ? "bg-emerald-500/20 text-emerald-300"
                                  : row.passRate >= 70
                                    ? "bg-amber-500/20 text-amber-300"
                                    : "bg-rose-500/20 text-rose-300"
                              }`}
                            >
                              {row.passRate}%
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-2.5 font-mono text-slate-200">
                          {row.avgMs ? `${row.avgMs} ms` : "—"}
                        </td>
                        <td className="py-2.5 font-mono text-amber-300">
                          {row.p95Ms ? `${row.p95Ms} ms` : "—"}
                        </td>
                        <td className="py-2.5 font-mono text-slate-400">
                          {row.maxMs ? `${row.maxMs} ms` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Live Participants Matrix */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-extrabold text-white">
                    مصفوفة الموظفين المباشرة ({analytics.totalCount})
                  </h3>
                  <p className="text-xs text-slate-400">
                    اضغط على أي خانة خطوة (خصوصاً الحمراء) لعرض التفاصيل الكاملة: ليش فشل وكيف صار والـ Request ID.
                  </p>
                </div>
              </div>

              {!room || room.participants.length === 0 ? (
                <div className="mt-6 rounded-xl border border-dashed border-slate-800 py-12 text-center text-sm text-slate-500">
                  بانتظار دخول الموظفين وتسجيل أسمائهم وأرقامهم...
                </div>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full min-w-[980px] text-right text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="pb-2.5 pr-2">الموظف</th>
                        <th className="pb-2.5">المنتج المختار</th>
                        {LOAD_TEST_STEPS.map((s) => (
                          <th key={s.id} className="pb-2.5 text-center">
                            {s.order}. {s.shortLabel}
                          </th>
                        ))}
                        <th className="pb-2.5 text-center">الكلّي</th>
                        <th className="pb-2.5 text-center">إجراء</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {room.participants.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-800/30">
                          <td className="py-3 pr-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                                  p.status === "passed"
                                    ? "bg-emerald-400"
                                    : p.status === "failed"
                                      ? "bg-rose-400"
                                      : p.status === "running" ||
                                          p.status === "countdown"
                                        ? "animate-pulse bg-cyan-400"
                                        : p.ready
                                          ? "bg-emerald-400/80"
                                          : "bg-slate-600"
                                }`}
                              />
                              <div>
                                <div className="flex items-center gap-1.5 font-bold text-white">
                                  <span>{p.name}</span>
                                  {p.online === false && (
                                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400">
                                      أغلق التاب
                                    </span>
                                  )}
                                </div>
                                <div className="font-mono text-[11px] text-slate-400" dir="ltr">
                                  {p.phone}
                                  {!p.otpAllowlisted && (
                                    <span
                                      title="الرقم غير موجود في OTP_TEST_PHONES"
                                      className="mr-1 text-amber-400"
                                    >
                                      ⚠
                                    </span>
                                  )}
                                  {analytics.duplicatePhones.has(
                                    p.phone.replace(/[^0-9]/g, ""),
                                  ) && (
                                    <span className="mr-1 rounded bg-rose-500/30 px-1 text-[10px] font-bold text-rose-200">
                                      مكرر
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-3 max-w-[180px]">
                            {p.product ? (
                              <div>
                                <div className="truncate font-semibold text-slate-200">
                                  {p.product.name}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px]">
                                  <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-indigo-300">
                                    {VARIANT_KIND_LABELS[p.product.variantKind]}
                                  </span>
                                  {p.product.stockBeforeAdd !== null && (
                                    <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-amber-300">
                                      qty:{p.product.stockBeforeAdd}
                                    </span>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-600">—</span>
                            )}
                          </td>

                          {LOAD_TEST_STEPS.map((s) => {
                            const r = p.steps?.[s.id];
                            const st = r?.status || "pending";
                            return (
                              <td key={s.id} className="px-1 py-3 text-center">
                                <button
                                  type="button"
                                  disabled={st === "pending"}
                                  onClick={() =>
                                    setInspected({
                                      participantId: p.id,
                                      stepId: s.id,
                                    })
                                  }
                                  title={
                                    r?.errorMessage ||
                                    r?.summary ||
                                    s.label
                                  }
                                  className={`w-full min-w-[68px] rounded-lg px-2 py-1.5 font-mono text-[11px] font-bold transition ${
                                    st === "success"
                                      ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30 hover:bg-emerald-500/25"
                                      : st === "failed"
                                        ? "bg-rose-500/20 text-rose-200 ring-1 ring-rose-500/50 hover:bg-rose-500/35"
                                        : st === "running"
                                          ? "animate-pulse bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/50"
                                          : "cursor-default bg-slate-950/60 text-slate-600"
                                  }`}
                                >
                                  {st === "success"
                                    ? `${r?.durationMs ?? 0}ms`
                                    : st === "failed"
                                      ? `✕ ${r?.httpStatus ?? "ERR"}`
                                      : st === "running"
                                        ? "..."
                                        : "—"}
                                </button>
                              </td>
                            );
                          })}

                          <td className="py-3 text-center font-mono font-bold text-slate-200">
                            {p.totalDurationMs != null
                              ? `${(p.totalDurationMs / 1000).toFixed(2)}s`
                              : p.ready
                                ? "جاهز"
                                : "غير جاهز"}
                          </td>

                          <td className="py-3 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                callManagerControl({
                                  action: "kick",
                                  participantId: p.id,
                                })
                              }
                              className="rounded-lg border border-slate-800 px-2 py-1 text-[11px] text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                            >
                              إزالة
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Previous Runs History */}
            {room && room.history.length > 0 && (
              <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
                <h3 className="text-sm font-extrabold text-white">
                  سجل الجولات السابقة
                </h3>
                <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {room.history.map((h) => (
                    <div
                      key={h.runId}
                      className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between text-slate-400">
                        <span>
                          {new Date(h.startedAt).toLocaleTimeString("ar-SY")}
                        </span>
                        <span className="font-mono text-cyan-400">
                          {(h.avgTotalMs / 1000).toFixed(1)}s
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <span className="truncate font-bold text-white">
                          {h.productMode === "specific"
                            ? `منتج: ${h.specificProductSlug}`
                            : "منتجات تلقائية"}
                        </span>
                        <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                          {h.testMode === "api" ? "SSR+API" : "موقع كامل"}
                        </span>
                      </div>
                      <div className="mt-1 flex gap-2 font-mono text-[11px]">
                        <span className="text-emerald-400">
                          نجح: {h.passedCount}
                        </span>
                        <span className="text-rose-400">
                          فشل: {h.failedCount}
                        </span>
                        <span className="text-slate-400">
                          (سلة: {h.addToCartPassed}✓/{h.addToCartFailed}✕)
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
