"use client";

import { sendOtpAction } from "serverActions/sendOtp";
import { getProductDataForAddToCart } from "serverRequests/products";
import { toServiceToken } from "utils/serviceTokens";
import { readRdbLock } from "services/rdbPayment";
import {
  COOKIE_NAMES,
  setCookie,
  setLocaizationCookies,
} from "utils/cookies/cookie-manager";
import {
  extractProductSlug,
  pickVariantForAddToCart,
  type ResolvedAddToCartSelection,
} from "./variantPicker";
import {
  navigateIframe,
  parkIframe,
  type BrowserNavigationResult,
} from "./browserFrame";
import {
  type ErrorCategory,
  type ProductMode,
  type SelectedProductSummary,
  type StepId,
  type StepResult,
  type TestMode,
  VARIANT_KIND_LABELS,
} from "./types";

const FIXED_TEST_OTP = "999999";
const SUPPORTED_COUNTRIES = new Set(["sy", "lb", "tr", "iq"]);
const STEP_TIMEOUT_MS = 25_000;
const FULL_PAGE_TIMEOUT_MS = 35_000;
// Match services/auth.ts (login verifies core + chat/stories/comments in parallel)
const LOGIN_VERIFY_TIMEOUT_MS = 35_000;

export interface RunJourneyParams {
  participantId: string;
  participantIndex: number;
  phone: string;
  locale: string;
  runId: string;
  runStartEpochMs: number;
  testMode?: TestMode;
  productMode: ProductMode;
  specificProductSlug: string;
  iframe?: HTMLIFrameElement | null;
  onBrowserStage?: (stage: { url: string | null; label: string }) => void;
  onStepUpdate: (update: {
    stepId: StepId;
    result: StepResult;
    product?: SelectedProductSummary | null;
  }) => Promise<void> | void;
}

interface HttpCallOutcome {
  ok: boolean;
  httpStatus: number;
  durationMs: number;
  requestId: string | null;
  marketBackend: string | null;
  data: any;
  rawText: string;
  networkError?: string;
  refreshedToken?: boolean;
}

function normalizeLocale(rawLocale: string): {
  locale: string;
  country: string;
  language: string;
} {
  const parts = (rawLocale || "sy-en").toLowerCase().split("-");
  const rawCountry = parts[0] || "sy";
  const country = SUPPORTED_COUNTRIES.has(rawCountry) ? rawCountry : "sy";
  const language = ["en", "ar", "tr", "ku"].includes(parts[1]) ? parts[1] : "en";
  return { locale: `${country}-${language}`, country, language };
}

function truncateText(text: string, max = 900): string {
  if (!text) return "";
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

async function timedFetch(
  url: string,
  init: RequestInit = {},
  timeoutMs: number = STEP_TIMEOUT_MS,
): Promise<HttpCallOutcome> {
  const started = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      ...init,
      credentials: "include",
      cache: "no-store",
      signal: controller.signal,
    });
    const durationMs = Math.round(performance.now() - started);
    const requestId = res.headers.get("x-request-id");
    const marketBackend = res.headers.get("x-market-backend");
    const rawText = await res.text().catch(() => "");
    let data: any = null;
    try {
      data = rawText ? JSON.parse(rawText) : null;
    } catch {
      data = null;
    }
    return {
      ok: res.ok,
      httpStatus: res.status,
      durationMs,
      requestId,
      marketBackend,
      data,
      rawText: truncateText(rawText),
    };
  } catch (err: any) {
    const durationMs = Math.round(performance.now() - started);
    const isAbort = err?.name === "AbortError";
    return {
      ok: false,
      httpStatus: 0,
      durationMs,
      requestId: null,
      marketBackend: null,
      data: null,
      rawText: "",
      networkError: isAbort
        ? `انتهت المهلة بعد ${Math.round(timeoutMs / 1000)} ثانية (Timeout)`
        : err?.message || "فشل الاتصال بالشبكة",
    };
  } finally {
    clearTimeout(timer);
  }
}

async function proxyMarketCall(params: {
  method: "GET" | "POST";
  targetUrl: string;
  body?: unknown;
  country: string;
  language: string;
}): Promise<HttpCallOutcome> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "x-proxy-server": toServiceToken("market"),
    "x-proxy-url": encodeURI(params.targetUrl),
    "x-proxy-method": params.method,
    "x-country": params.country,
    "x-language": params.language,
    "x-need-decode": "true",
  };
  if (params.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const init: RequestInit = {
    method: "POST",
    headers,
    body: params.body !== undefined ? JSON.stringify(params.body) : undefined,
  };

  const first = await timedFetch("/api/proxy", init);
  if (first.httpStatus !== 401) {
    return first;
  }

  // Access tokens have a 60s TTL; mirror utils/fetchData.ts reactive refresh on 401
  // IMPORTANT: /api/auth/refresh requires { url, server } (bodyless is a no-op!)
  const refreshRes = await timedFetch("/api/auth/refresh", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      country: params.country,
      language: params.language,
    },
    body: JSON.stringify({
      url: params.targetUrl,
      server: "market",
    }),
  });

  if (!refreshRes.ok || refreshRes.data?.refreshed !== true) {
    return first;
  }

  const retry = await timedFetch("/api/proxy", init);
  return {
    ...retry,
    durationMs: first.durationMs + refreshRes.durationMs + retry.durationMs,
    refreshedToken: true,
  };
}

function classifyHttpError(httpStatus: number, message = ""): ErrorCategory {
  if (httpStatus === 0) return "NETWORK_OR_TIMEOUT";
  if (httpStatus === 401) return "UNAUTHORIZED";
  if (httpStatus === 429) return "RATE_LIMITED";
  if (httpStatus >= 500) return "SERVER_ERROR";
  if (httpStatus === 403) {
    if (/price|showed_price|سعر/i.test(message)) return "PRICE_MISMATCH";
    return "VALIDATION_ERROR";
  }
  if (httpStatus === 400 || httpStatus === 422) return "VALIDATION_ERROR";
  return "UNKNOWN";
}

function classifyBrowserError(res: BrowserNavigationResult): ErrorCategory {
  if (res.errorType === "PRODUCT_NOT_FOUND") return "PRODUCT_NOT_FOUND";
  if (res.errorType === "TIMEOUT" || res.errorType === "READY_TIMEOUT") {
    return "NETWORK_OR_TIMEOUT";
  }
  if (res.errorType === "ROUTE_ERROR" || res.errorType === "CART_ERROR") {
    return "SERVER_ERROR";
  }
  if (res.errorType === "HTTP_ERROR") {
    return classifyHttpError(res.httpStatus, res.errorMessage);
  }
  if (res.httpStatus >= 400) {
    return classifyHttpError(res.httpStatus, res.errorMessage);
  }
  return "NETWORK_OR_TIMEOUT";
}

function formatBrowserSummary(
  label: string,
  res: BrowserNavigationResult,
): string {
  const m = res.metrics;
  const parts: string[] = [];
  if (m.ttfbMs !== null) parts.push(`SSR ${m.ttfbMs}ms`);
  parts.push(`كامل ${m.totalMs}ms`);
  if (m.resourcesCount > 0) parts.push(`${m.resourcesCount} مورد`);
  if (m.imagesTotal > 0) parts.push(`${m.imagesLoaded}/${m.imagesTotal} صورة`);
  if (m.transferKb > 0) parts.push(`${m.transferKb}KB`);
  return `${label} (${parts.join(" • ")})`;
}

function checkHomeReady(doc: Document): { ready: boolean } {
  const hasShell = Boolean(
    doc.querySelector(".home-navbar") ||
      doc.querySelector('[data-pw="NavLogo"]') ||
      doc.querySelector("main") ||
      doc.querySelector("header"),
  );
  const textLen = (doc.body?.innerText ?? doc.body?.textContent ?? "").trim().length;
  return { ready: hasShell && textLen > 20 };
}

function checkProductReady(doc: Document): { ready: boolean } {
  const hasProductDom = Boolean(
    doc.querySelector(".product-details-container") ||
      doc.querySelector('[data-pw="productName_productPage"]') ||
      doc.querySelector(".product-details-body"),
  );
  const textLen = (doc.body?.innerText ?? doc.body?.textContent ?? "").trim().length;
  return { ready: hasProductDom && textLen > 20 };
}

function checkCartReady(doc: Document): {
  ready: boolean;
  failed?: boolean;
  errorType?: BrowserNavigationResult["errorType"];
  errorMessage?: string;
  extra?: Record<string, unknown>;
} {
  if (doc.querySelector("#cartErrorGradient")) {
    return {
      ready: false,
      failed: true,
      errorType: "CART_ERROR",
      errorMessage: "ظهرت شاشة خطأ السلة (CartErrorComponent) داخل المتصفح",
    };
  }
  const container = doc.querySelector('[data-pw="cartPage-container"]');
  if (!container) {
    return { ready: false };
  }
  const itemNodes = container.querySelectorAll('[data-pw="one-product"]');
  const emptyIcon = container.querySelector('[data-name="Group 3178"]');
  const lengthEl = container.querySelector('[data-pw="length-ofItems"]');
  if (itemNodes.length > 0 || emptyIcon) {
    return {
      ready: true,
      extra: {
        renderedCartItemsCount: itemNodes.length,
        renderedEmptyCart: Boolean(emptyIcon),
        renderedHeaderCount: (lengthEl?.textContent || "").trim() || null,
      },
    };
  }
  return { ready: false };
}

function extractBackendMessage(data: any, rawText: string): string {
  const msg =
    data?.message ||
    data?.data?.message ||
    data?.error ||
    data?.errors?.[0]?.message ||
    (Array.isArray(data?.errors) ? data.errors.join(", ") : null);
  if (msg && typeof msg === "string") return msg;
  if (rawText) return truncateText(rawText, 240);
  return "لم يرجع الباكند رسالة تفصيلية";
}

function classifyAddToCartFailure(params: {
  outcome: HttpCallOutcome;
  stockBeforeAdd: number | null;
}): { category: ErrorCategory; message: string } {
  const { outcome, stockBeforeAdd } = params;
  const { httpStatus, data, rawText, networkError } = outcome;

  if (networkError || httpStatus === 0) {
    return {
      category: "NETWORK_OR_TIMEOUT",
      message: networkError || "انقطع الاتصال أو انتهت المهلة أثناء إضافة المنتج",
    };
  }

  const rdbLock = readRdbLock(
    data && typeof data === "object" ? { ...data, httpStatus } : { httpStatus },
  );
  if (rdbLock) {
    return {
      category: "RDB_LOCK",
      message: `قفل دفع RDB معلق على الحساب: ${JSON.stringify(rdbLock)}`,
    };
  }

  const backendMsg = extractBackendMessage(data, rawText);
  const innerStatus = data?.data?.status ?? data?.status;
  const remainingQty = data?.data?.qty ?? data?.qty;

  if (httpStatus === 401) {
    return {
      category: "UNAUTHORIZED",
      message: `رفض التوثيق (401): ${backendMsg}`,
    };
  }

  if (httpStatus === 429) {
    return {
      category: "RATE_LIMITED",
      message: `حظر طلبات متكررة (429): ${backendMsg}`,
    };
  }

  if (httpStatus === 403) {
    const isPrice = /price|showed_price|سعر/i.test(backendMsg);
    return {
      category: isPrice ? "PRICE_MISMATCH" : "VALIDATION_ERROR",
      message: isPrice
        ? `رفض بسبب تعارض السعر المعروض (403): ${backendMsg}`
        : `رفض صلاحية/تحقق (403): ${backendMsg}`,
    };
  }

  if (httpStatus >= 500) {
    return {
      category: "SERVER_ERROR",
      message: `خطأ سيرفر (${httpStatus}): ${backendMsg}`,
    };
  }

  if (/price|showed_price|سعر/i.test(backendMsg)) {
    return {
      category: "PRICE_MISMATCH",
      message: `رفض بسبب تعارض السعر المعروض (HTTP ${httpStatus}): ${backendMsg}`,
    };
  }

  // Stock / out-of-stock / race condition detection (HTTP 200 with status=0, or 400/422 stock refusal)
  const looksLikeStockRefusal =
    innerStatus === 0 ||
    innerStatus === "0" ||
    /stock|qty|quantity|available|out of|out_of_stock|sold out|not enough|insufficient|unavailable|limit|max.*qty|نفد|غير متوفر|كمية|مخزون|الحد الأقصى/i.test(
      backendMsg,
    );

  if (looksLikeStockRefusal) {
    const qtyHint =
      stockBeforeAdd !== null
        ? `المخزون قبل الإضافة كان (${stockBeforeAdd})${remainingQty !== undefined ? `، المتبقي بالرد (${remainingQty})` : ""}`
        : remainingQty !== undefined
          ? `المتبقي بالرد (${remainingQty})`
          : "";
    return {
      category: "OUT_OF_STOCK",
      message: `رفض بسبب نفاد المخزون / التنافس على الكمية${qtyHint ? ` — ${qtyHint}` : ""} — رد الباكند: ${backendMsg}`,
    };
  }

  return {
    category: classifyHttpError(httpStatus, backendMsg),
    message: `فشلت الإضافة (HTTP ${httpStatus}, status=${String(innerStatus)}): ${backendMsg}`,
  };
}

/**
 * Check current HttpOnly auth state using POST /api/auth/me (route only accepts POST).
 */
async function readAuthMe(): Promise<{
  ok: boolean;
  hasMarketToken: boolean;
  isVerified: boolean;
  userId: string | null;
}> {
  const res = await timedFetch("/api/auth/me", { method: "POST" });
  if (!res.ok || !res.data) {
    return {
      ok: false,
      hasMarketToken: false,
      isVerified: false,
      userId: null,
    };
  }
  const user = res.data?.user ?? null;
  const isVerified = Boolean(
    user?.is_verified ||
      Number(user?.is_phone_verified) === 1 ||
      (user?.phone != null &&
        String(user.phone).replace(/[^0-9]/g, "").length >= 6),
  );
  return {
    ok: true,
    hasMarketToken: Boolean(res.data?.hasMarketToken),
    isVerified,
    userId: user?.id != null ? String(user.id) : null,
  };
}

/**
 * Guarantee a valid guest MARKET-TOKEN cookie before sendOtpAction + /api/auth/login.
 * Mirrors services/home.ts RegisterDevice() -> POST /api/auth/register-device.
 *
 * When 30 testers share one office NAT IP, `/api/auth/register-device`'s 30/10m
 * per-IP rate limit can return 429 on Step 6 or Run #2+. In that case we fall
 * through cleanly to `sendOtpAction`, whose `resolveOtpIdentity({ ensureUserId: true })`
 * calls `GO_BACKEND_URL/auth/register-guest` directly and sets the exact same
 * HttpOnly `MARKET-TOKEN` / `MARKET-REFRESH-TOKEN` / `User-Data` cookies.
 */
async function ensureGuestSession(params: {
  locale: string;
  country: string;
  language: string;
  forceFresh?: boolean;
  clearLogoutGuard?: boolean;
}): Promise<{
  ok: boolean;
  registered: boolean;
  durationMs: number;
  httpStatus?: number;
  requestId?: string | null;
  errorMessage?: string;
  diagnostics: Record<string, unknown>;
}> {
  const started = performance.now();

  if (!params.forceFresh) {
    const me = await readAuthMe();
    if (me.hasMarketToken && !me.isVerified) {
      return {
        ok: true,
        registered: false,
        durationMs: Math.round(performance.now() - started),
        diagnostics: { reusedGuest: true, userId: me.userId },
      };
    }
  }

  // Only hit GET /${locale} to clear LOGOUT-GUARD when we actually just logged out
  let guardClearStatus: number | null = null;
  if (params.clearLogoutGuard) {
    let guardClear = await timedFetch(`/${params.locale}`, { method: "GET" });
    if (!guardClear.ok) {
      guardClear = await timedFetch(`/${params.locale}`, { method: "GET" });
    }
    guardClearStatus = guardClear.httpStatus;
  }

  const callRegister = () =>
    timedFetch("/api/auth/register-device", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "x-country": params.country,
        "x-language": params.language,
      },
    });

  let regRes = await callRegister();

  // If LOGOUT-GUARD was still set (e.g. Step 1 home failed after pre-flight logout),
  // clear it via proxy.ts and retry register-device once.
  if (regRes.ok && regRes.data?.loggingOut === true) {
    const retryGuard = await timedFetch(`/${params.locale}`, { method: "GET" });
    guardClearStatus = retryGuard.httpStatus;
    regRes = await callRegister();
  }

  const durationMs = Math.round(performance.now() - started);

  // Shared office IP hit register-device's 30 req / 10 min cap:
  // fall through cleanly to sendOtpAction's built-in registerGuestForOtp()!
  if (regRes.httpStatus === 429) {
    return {
      ok: true,
      registered: false,
      durationMs,
      httpStatus: 429,
      requestId: regRes.requestId,
      diagnostics: {
        registerDeviceRateLimited: true,
        fallbackToSendOtpGuestRegistration: true,
        guardClearStatus,
        registerDeviceMs: regRes.durationMs,
        requestId: regRes.requestId,
      },
    };
  }

  const ok =
    regRes.ok &&
    regRes.data?.loggingOut !== true &&
    Boolean(regRes.data?.data?.user?.id);

  if (!ok) {
    return {
      ok: false,
      registered: false,
      durationMs,
      httpStatus: regRes.httpStatus,
      requestId: regRes.requestId,
      errorMessage: `فشل تسجيل جلسة ضيف (register-device HTTP ${regRes.httpStatus}): ${
        regRes.networkError ||
        extractBackendMessage(regRes.data, regRes.rawText)
      }`,
      diagnostics: {
        phase: "register-device",
        guardClearStatus,
        httpStatus: regRes.httpStatus,
        requestId: regRes.requestId,
        response: regRes.data ?? regRes.rawText,
      },
    };
  }

  return {
    ok: true,
    registered: true,
    durationMs,
    httpStatus: regRes.httpStatus,
    requestId: regRes.requestId,
    diagnostics: {
      registeredGuest: true,
      guardClearStatus,
      guestRegisterMs: regRes.durationMs,
      guestUserId: regRes.data?.data?.user?.id ?? null,
    },
  };
}

async function performOtpLogin(params: {
  phone: string;
  locale: string;
  country: string;
  language: string;
  forceFreshGuest?: boolean;
  clearLogoutGuard?: boolean;
}): Promise<{
  ok: boolean;
  guestMs: number;
  sendOtpMs: number;
  verifyOtpMs: number;
  httpStatus?: number;
  requestId?: string | null;
  errorCategory?: ErrorCategory;
  errorMessage?: string;
  diagnostics: Record<string, unknown>;
}> {
  // 0. Guarantee a valid guest MARKET-TOKEN exists before sendOtp + /api/auth/login
  const guestRes = await ensureGuestSession({
    locale: params.locale,
    country: params.country,
    language: params.language,
    forceFresh: params.forceFreshGuest,
    clearLogoutGuard: params.clearLogoutGuard,
  });
  if (!guestRes.ok) {
    return {
      ok: false,
      guestMs: guestRes.durationMs,
      sendOtpMs: 0,
      verifyOtpMs: 0,
      httpStatus: guestRes.httpStatus,
      requestId: guestRes.requestId,
      errorCategory: classifyHttpError(
        guestRes.httpStatus ?? 0,
        guestRes.errorMessage,
      ),
      errorMessage: guestRes.errorMessage,
      diagnostics: guestRes.diagnostics,
    };
  }

  const sendStart = performance.now();
  let otpResult: any;
  try {
    otpResult = await sendOtpAction({
      phone: params.phone,
      isWhatsapp: 1,
    });
  } catch (err: any) {
    return {
      ok: false,
      guestMs: guestRes.durationMs,
      sendOtpMs: Math.round(performance.now() - sendStart),
      verifyOtpMs: 0,
      httpStatus: 0,
      errorCategory: "NETWORK_OR_TIMEOUT",
      errorMessage: `فشل sendOtpAction: ${err?.message || "خطأ غير متوقع"}`,
      diagnostics: {
        phase: "sendOtpAction",
        ...guestRes.diagnostics,
        error: String(err),
      },
    };
  }
  const sendOtpMs = Math.round(performance.now() - sendStart);

  if (!otpResult?.success || !otpResult?.verificationId) {
    const isBlocked = Boolean(otpResult?.blocked || otpResult?.lockSeconds);
    return {
      ok: false,
      guestMs: guestRes.durationMs,
      sendOtpMs,
      verifyOtpMs: 0,
      httpStatus: isBlocked ? 429 : 400,
      errorCategory: isBlocked ? "RATE_LIMITED" : "VALIDATION_ERROR",
      errorMessage: isBlocked
        ? `تم تقييد إرسال OTP (${otpResult?.reason || "rate limit"}, قفل ${otpResult?.lockSeconds ?? "?"}ث) — تأكد من إضافة الرقم في OTP_TEST_PHONES: ${otpResult?.message || ""}`
        : `فشل إرسال OTP: ${otpResult?.message || "لم يرجع verificationId"}`,
      diagnostics: {
        phase: "sendOtpAction",
        ...guestRes.diagnostics,
        sendOtpMs,
        otpResult,
      },
    };
  }

  const verifyUrl = `/api/auth/login?verificationId=${encodeURIComponent(
    otpResult.verificationId,
  )}&otp=${FIXED_TEST_OTP}`;
  const verifyRes = await timedFetch(
    verifyUrl,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
        country: params.country,
        language: params.language,
        lang: params.language,
      },
    },
    LOGIN_VERIFY_TIMEOUT_MS,
  );

  const loginSucceeded =
    verifyRes.ok &&
    verifyRes.data?.isSuccessful !== false &&
    Boolean(
      verifyRes.data?.original_user_id || verifyRes.data?.data?.user?.id,
    );

  if (!loginSucceeded) {
    const backendMsg = extractBackendMessage(verifyRes.data, verifyRes.rawText);
    return {
      ok: false,
      guestMs: guestRes.durationMs,
      sendOtpMs,
      verifyOtpMs: verifyRes.durationMs,
      httpStatus: verifyRes.httpStatus,
      requestId: verifyRes.requestId,
      errorCategory: verifyRes.ok
        ? "VALIDATION_ERROR"
        : classifyHttpError(verifyRes.httpStatus, backendMsg),
      errorMessage: verifyRes.ok
        ? `الباكند رجّع HTTP 200 لكن بدون جلسة مستخدم/توكن (فشل تأكيد OTP 999999): ${backendMsg}`
        : `فشل تأكيد OTP 999999 (HTTP ${verifyRes.httpStatus}): ${backendMsg}`,
      diagnostics: {
        phase: "verifyOtp",
        ...guestRes.diagnostics,
        sendOtpMs,
        verifyOtpMs: verifyRes.durationMs,
        verificationId: otpResult.verificationId,
        allowlisted: otpResult.allowlisted,
        httpStatus: verifyRes.httpStatus,
        requestId: verifyRes.requestId,
        response: verifyRes.data ?? verifyRes.rawText,
      },
    };
  }

  return {
    ok: true,
    guestMs: guestRes.durationMs,
    sendOtpMs,
    verifyOtpMs: verifyRes.durationMs,
    httpStatus: verifyRes.httpStatus,
    requestId: verifyRes.requestId,
    diagnostics: {
      ...guestRes.diagnostics,
      sendOtpMs,
      verifyOtpMs: verifyRes.durationMs,
      allowlisted: otpResult.allowlisted,
      userId:
        verifyRes.data?.original_user_id ??
        verifyRes.data?.data?.user?.id ??
        null,
      subServiceFailures: verifyRes.data?.is_failed ?? null,
    },
  };
}

export async function runLoadTestJourney(params: RunJourneyParams): Promise<{
  passed: boolean;
  totalDurationMs: number;
  product: SelectedProductSummary | null;
}> {
  const { locale, country, language } = normalizeLocale(params.locale);
  const useFullBrowser =
    (params.testMode ?? "full") === "full" && Boolean(params.iframe);

  // Align client locale cookies (`local`, `country`, `lang`, `language`) so
  // `sendOtpAction`, `otpIdentity`, `authRefresh`, and `proxy.ts` all see the
  // exact active locale (instead of defaulting to `gb-en` or redirecting).
  try {
    setLocaizationCookies(country, language);
    setCookie(COOKIE_NAMES.LOCAL, locale, {
      path: "/",
      sameSite: "lax",
      secure: window.location.protocol === "https:",
    });
  } catch {
    // Non-fatal in non-browser contexts
  }

  // Park iframe before pre-flight auth check/logout so no stale page timers
  // interfere with cookie state.
  if (useFullBrowser && params.iframe) {
    params.onBrowserStage?.({
      url: null,
      label: "تهيئة الجلسة والمتصفح...",
    });
    await parkIframe(params.iframe, 80);
  }

  // Pre-flight clean guest check (NOT counted in Step 1 timing):
  // On Run #2+ (or if the tester was already signed in), log out cleanly so
  // Step 1 visits home as a clean visitor (which also clears LOGOUT-GUARD via
  // proxy.ts) and Step 2 mints a fresh guest session before OTP.
  try {
    const me = await readAuthMe();
    if (me.isVerified) {
      await timedFetch("/api/auth/logout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-country": country,
          "x-language": language,
        },
        body: JSON.stringify({}),
      });
    }
  } catch {
    // Non-fatal; Step 2 also verifies guest session before OTP
  }

  const journeyStart = performance.now();
  let selectedProduct: SelectedProductSummary | null = null;
  let addToCartSucceeded = false;
  let cartItemIdToDelete: number | string | null = null;
  let allStepsPassed = true;

  const emitStep = async (
    stepId: StepId,
    result: StepResult,
    product?: SelectedProductSummary | null,
  ) => {
    await params.onStepUpdate({
      stepId,
      result,
      ...(product !== undefined ? { product } : {}),
    });
  };

  const nowOffset = () => Math.max(0, Date.now() - params.runStartEpochMs);

  try {
    // =========================================================================
    // STEP 1: زيارة الصفحة الرئيسية
    // =========================================================================
    {
      const startedAt = Date.now();
      const offsetFromStartMs = nowOffset();
      await emitStep("home", {
        stepId: "home",
        status: "running",
        startedAt,
        offsetFromStartMs,
      });

      if (useFullBrowser && params.iframe) {
        params.onBrowserStage?.({
          url: `/${locale}`,
          label: "1. زيارة الصفحة الرئيسية (متصفح كامل)",
        });
        const navRes = await navigateIframe({
          iframe: params.iframe,
          path: `/${locale}`,
          timeoutMs: FULL_PAGE_TIMEOUT_MS,
          waitForReady: checkHomeReady,
          readyTimeoutMs: 10_000,
        });
        if (!navRes.ok) allStepsPassed = false;

        await emitStep("home", {
          stepId: "home",
          status: navRes.ok ? "success" : "failed",
          startedAt,
          finishedAt: Date.now(),
          durationMs: navRes.durationMs,
          offsetFromStartMs,
          httpStatus: navRes.httpStatus,
          summary: navRes.ok
            ? formatBrowserSummary("الرئيسية كاملة", navRes)
            : undefined,
          errorCategory: navRes.ok ? undefined : classifyBrowserError(navRes),
          errorMessage: navRes.ok ? undefined : navRes.errorMessage,
          diagnostics: {
            mode: "full_browser_iframe",
            errorType: navRes.errorType ?? null,
            browserMetrics: navRes.metrics,
          },
        });
      } else {
        const t0 = performance.now();
        const [pageRes, boutiquesRes] = await Promise.all([
          timedFetch(`/${locale}`, { method: "GET" }),
          timedFetch(`/api/home/boutiques?limit=10`, {
            method: "GET",
            headers: { country, language, lang: language },
          }),
        ]);
        const durationMs = Math.round(performance.now() - t0);
        const ok = pageRes.ok && boutiquesRes.ok;
        if (!ok) allStepsPassed = false;

        const failedCall = !pageRes.ok ? pageRes : boutiquesRes;
        const errMsg = !ok
          ? `${!pageRes.ok ? `صفحة /${locale}` : "/api/home/boutiques"} فشل (HTTP ${failedCall.httpStatus}): ${
              failedCall.networkError ||
              extractBackendMessage(failedCall.data, failedCall.rawText)
            }`
          : undefined;

        await emitStep("home", {
          stepId: "home",
          status: ok ? "success" : "failed",
          startedAt,
          finishedAt: Date.now(),
          durationMs,
          offsetFromStartMs,
          httpStatus: failedCall.httpStatus,
          requestId: pageRes.requestId || boutiquesRes.requestId,
          summary: ok
            ? `الرئيسية (${pageRes.durationMs}ms) + البوتيكات (${boutiquesRes.durationMs}ms)`
            : undefined,
          errorCategory: ok
            ? undefined
            : classifyHttpError(failedCall.httpStatus, errMsg),
          errorMessage: errMsg,
          diagnostics: {
            mode: "api_ssr_fetch",
            homePage: {
              url: `/${locale}`,
              httpStatus: pageRes.httpStatus,
              durationMs: pageRes.durationMs,
              requestId: pageRes.requestId,
            },
            boutiquesApi: {
              url: "/api/home/boutiques?limit=10",
              httpStatus: boutiquesRes.httpStatus,
              durationMs: boutiquesRes.durationMs,
              requestId: boutiquesRes.requestId,
              count: boutiquesRes.data?.data?.boutiques?.length ?? null,
            },
          },
        });
      }
    }

    // =========================================================================
    // STEP 2: تسجيل الدخول الأول (OTP 999999)
    // =========================================================================
    {
      const startedAt = Date.now();
      const offsetFromStartMs = nowOffset();
      await emitStep("login1", {
        stepId: "login1",
        status: "running",
        startedAt,
        offsetFromStartMs,
      });

      // Park iframe before mutating auth cookies so Step 1's Init/CartProvider
      // timers cannot race with OTP login or fire 401 -> /api/auth/expire.
      if (useFullBrowser && params.iframe) {
        params.onBrowserStage?.({
          url: null,
          label: "2. تسجيل الدخول عبر OTP 999999...",
        });
        await parkIframe(params.iframe, 120);
      }

      const t0 = performance.now();
      const loginRes = await performOtpLogin({
        phone: params.phone,
        locale,
        country,
        language,
        forceFreshGuest: false,
      });
      const durationMs = Math.round(performance.now() - t0);

      if (!loginRes.ok) allStepsPassed = false;

      await emitStep("login1", {
        stepId: "login1",
        status: loginRes.ok ? "success" : "failed",
        startedAt,
        finishedAt: Date.now(),
        durationMs,
        offsetFromStartMs,
        httpStatus: loginRes.httpStatus,
        requestId: loginRes.requestId,
        summary: loginRes.ok
          ? `OTP (${loginRes.sendOtpMs}ms) + تحقق (${loginRes.verifyOtpMs}ms)`
          : undefined,
        errorCategory: loginRes.errorCategory,
        errorMessage: loginRes.errorMessage,
        diagnostics: loginRes.diagnostics,
      });
    }

    // =========================================================================
    // STEP 3: إضافة منتج للسلة (مع معالجة الحالات الـ 4 وتشخيص مفصل للفشل)
    // =========================================================================
    {
      const startedAt = Date.now();
      const offsetFromStartMs = nowOffset();
      await emitStep("add_to_cart", {
        stepId: "add_to_cart",
        status: "running",
        startedAt,
        offsetFromStartMs,
      });

      if (useFullBrowser) {
        params.onBrowserStage?.({
          url: null,
          label: "3. اختيار منتج وإضافته للسلة...",
        });
      }

    const t0 = performance.now();
    let resolved: ResolvedAddToCartSelection | null = null;
    const candidateLogs: Array<Record<string, unknown>> = [];

    try {
      if (params.productMode === "specific" && params.specificProductSlug) {
        const slug = extractProductSlug(params.specificProductSlug);
        const productData = await getProductDataForAddToCart({
          language,
          country,
          slug,
        });
        resolved = pickVariantForAddToCart(productData, slug);
        candidateLogs.push({
          mode: "specific",
          slug,
          found: Boolean(resolved),
          hasStock: resolved?.hasStock ?? false,
          stockBeforeAdd: resolved?.summary.stockBeforeAdd ?? null,
          variantKind: resolved?.summary.variantKind ?? null,
        });
      } else {
        const listOutcome = await timedFetch(
          `/api/internal/load-test/products?country=${encodeURIComponent(
            country,
          )}&language=${encodeURIComponent(language)}`,
          { method: "GET" },
        );
        const list: Array<{ slug: string; name?: string }> =
          listOutcome.data?.products || [];

        if (list.length > 0) {
          const maxAttempts = Math.min(list.length, 8);
          for (let attempt = 0; attempt < maxAttempts; attempt++) {
            const idx = (params.participantIndex + attempt * 3) % list.length;
            const candidate = list[idx];
            if (!candidate?.slug) continue;
            try {
              const productData = await getProductDataForAddToCart({
                language,
                country,
                slug: candidate.slug,
              });
              const picked = pickVariantForAddToCart(
                productData,
                candidate.slug,
              );
              candidateLogs.push({
                slug: candidate.slug,
                found: Boolean(picked),
                hasStock: picked?.hasStock ?? false,
                stockBeforeAdd: picked?.summary.stockBeforeAdd ?? null,
                variantKind: picked?.summary.variantKind ?? null,
              });
              if (picked && picked.hasStock) {
                resolved = picked;
                break;
              }
              if (picked && !resolved) {
                // Keep as fallback if every checked candidate has 0 stock
                resolved = picked;
              }
            } catch (err: any) {
              candidateLogs.push({
                slug: candidate.slug,
                error: err?.message || String(err),
              });
            }
          }
        }
      }
    } catch (err: any) {
      candidateLogs.push({ fatalError: err?.message || String(err) });
    }

    if (!resolved) {
      allStepsPassed = false;
      const durationMs = Math.round(performance.now() - t0);
      await emitStep("add_to_cart", {
        stepId: "add_to_cart",
        status: "failed",
        startedAt,
        finishedAt: Date.now(),
        durationMs,
        offsetFromStartMs,
        httpStatus: 404,
        errorCategory: "PRODUCT_NOT_FOUND",
        errorMessage:
          params.productMode === "specific"
            ? `لم يتم العثور على المنتج المحدد (${params.specificProductSlug})`
            : "تعذر العثور على أي منتج فعّال من الكتالوج",
        diagnostics: {
          productMode: params.productMode,
          specificProductSlug: params.specificProductSlug,
          candidateLogs,
        },
      });
    } else {
      selectedProduct = resolved.summary;
      const addOffsetMs = nowOffset();
      const addOutcome = await proxyMarketCall({
        method: "POST",
        targetUrl: "/cart/add",
        body: resolved.payload,
        country,
        language,
      });

      const durationMs = Math.round(performance.now() - t0);
      const idCart =
        addOutcome.data?.data?.id_cart ?? addOutcome.data?.id_cart ?? null;
      const backendStatus =
        addOutcome.data?.data?.status ?? addOutcome.data?.status;
      const ok =
        addOutcome.ok &&
        (backendStatus === 1 || backendStatus === "1") &&
        Boolean(idCart);

      if (ok) {
        addToCartSucceeded = true;
        cartItemIdToDelete = idCart;
        selectedProduct = { ...selectedProduct, cartItemId: idCart };
        const variantLabel = VARIANT_KIND_LABELS[selectedProduct.variantKind];
        await emitStep(
          "add_to_cart",
          {
            stepId: "add_to_cart",
            status: "success",
            startedAt,
            finishedAt: Date.now(),
            durationMs,
            offsetFromStartMs: addOffsetMs,
            httpStatus: addOutcome.httpStatus,
            requestId: addOutcome.requestId,
            summary: `أُضيف بنجاح (${variantLabel}${
              selectedProduct.stockBeforeAdd !== null
                ? ` • مخزون قبل: ${selectedProduct.stockBeforeAdd}`
                : ""
            })`,
            diagnostics: {
              cartItemId: idCart,
              apiDurationMs: addOutcome.durationMs,
              offsetFromStartMs: addOffsetMs,
              requestId: addOutcome.requestId,
              marketBackend: addOutcome.marketBackend,
              product: selectedProduct,
              requestPayload: resolved.payload,
              backendStatus,
              remainingQty:
                addOutcome.data?.data?.qty ?? addOutcome.data?.qty ?? null,
            },
          },
          selectedProduct,
        );
      } else {
        allStepsPassed = false;
        const failure = classifyAddToCartFailure({
          outcome: addOutcome,
          stockBeforeAdd: selectedProduct.stockBeforeAdd,
        });
        await emitStep(
          "add_to_cart",
          {
            stepId: "add_to_cart",
            status: "failed",
            startedAt,
            finishedAt: Date.now(),
            durationMs,
            offsetFromStartMs: addOffsetMs,
            httpStatus: addOutcome.httpStatus,
            requestId: addOutcome.requestId,
            errorCategory: failure.category,
            errorMessage: failure.message,
            diagnostics: {
              why: failure.category,
              how: `POST /api/proxy -> /cart/add عند +${addOffsetMs}ms من بدء الاختبار (استغرق ${addOutcome.durationMs}ms)`,
              httpStatus: addOutcome.httpStatus,
              requestId: addOutcome.requestId,
              marketBackend: addOutcome.marketBackend,
              stockBeforeAdd: selectedProduct.stockBeforeAdd,
              packedAfterOrdering: selectedProduct.packedAfterOrdering,
              isActive: resolved.isActive,
              isCountryRestricted: resolved.isCountryRestricted,
              totalVariations: resolved.totalVariations,
              inStockVariations: resolved.inStockVariations,
              product: selectedProduct,
              requestPayload: resolved.payload,
              backendResponse: addOutcome.data ?? addOutcome.rawText,
              candidateLogs,
            },
          },
          selectedProduct,
        );
      }
    }
  }

  // =========================================================================
  // STEP 4: دخول لصفحة المنتج
  // =========================================================================
  {
    const startedAt = Date.now();
    const offsetFromStartMs = nowOffset();
    await emitStep("product_page", {
      stepId: "product_page",
      status: "running",
      startedAt,
      offsetFromStartMs,
    });

    if (!selectedProduct?.slug) {
      allStepsPassed = false;
      await emitStep("product_page", {
        stepId: "product_page",
        status: "failed",
        startedAt,
        finishedAt: Date.now(),
        durationMs: 0,
        offsetFromStartMs,
        errorCategory: "PRODUCT_NOT_FOUND",
        errorMessage: "لا يوجد Slug منتج لزيارته لأن الخطوة السابقة لم تحدد منتجاً",
      });
    } else {
      const productPath = `/${locale}/products/${encodeURIComponent(
        selectedProduct.slug,
      )}`;
      if (useFullBrowser && params.iframe) {
        params.onBrowserStage?.({
          url: productPath,
          label: "4. فتح صفحة المنتج (متصفح كامل)",
        });
        const navRes = await navigateIframe({
          iframe: params.iframe,
          path: productPath,
          timeoutMs: FULL_PAGE_TIMEOUT_MS,
          waitForReady: checkProductReady,
          readyTimeoutMs: 10_000,
        });
        if (!navRes.ok) allStepsPassed = false;

        await emitStep("product_page", {
          stepId: "product_page",
          status: navRes.ok ? "success" : "failed",
          startedAt,
          finishedAt: Date.now(),
          durationMs: navRes.durationMs,
          offsetFromStartMs,
          httpStatus: navRes.httpStatus,
          summary: navRes.ok
            ? formatBrowserSummary("صفحة المنتج كاملة", navRes)
            : undefined,
          errorCategory: navRes.ok ? undefined : classifyBrowserError(navRes),
          errorMessage: navRes.ok ? undefined : navRes.errorMessage,
          diagnostics: {
            mode: "full_browser_iframe",
            errorType: navRes.errorType ?? null,
            browserMetrics: navRes.metrics,
          },
        });
      } else {
        const res = await timedFetch(productPath, { method: "GET" });
        if (!res.ok) allStepsPassed = false;

        await emitStep("product_page", {
          stepId: "product_page",
          status: res.ok ? "success" : "failed",
          startedAt,
          finishedAt: Date.now(),
          durationMs: res.durationMs,
          offsetFromStartMs,
          httpStatus: res.httpStatus,
          requestId: res.requestId,
          summary: res.ok
            ? `صفحة المنتج (${res.durationMs}ms)`
            : undefined,
          errorCategory: res.ok
            ? undefined
            : classifyHttpError(res.httpStatus, res.networkError || res.rawText),
          errorMessage: res.ok
            ? undefined
            : `فشل فتح ${productPath} (HTTP ${res.httpStatus}): ${
                res.networkError || truncateText(res.rawText, 180)
              }`,
          diagnostics: {
            mode: "api_ssr_fetch",
            url: productPath,
            httpStatus: res.httpStatus,
            durationMs: res.durationMs,
            requestId: res.requestId,
          },
        });
      }
    }
  }

  // =========================================================================
  // STEP 5: رجوع للصفحة الرئيسية
  // =========================================================================
  {
    const startedAt = Date.now();
    const offsetFromStartMs = nowOffset();
    await emitStep("home_return", {
      stepId: "home_return",
      status: "running",
      startedAt,
      offsetFromStartMs,
    });

    if (useFullBrowser && params.iframe) {
      params.onBrowserStage?.({
        url: `/${locale}`,
        label: "5. رجوع للصفحة الرئيسية (متصفح كامل)",
      });
      const navRes = await navigateIframe({
        iframe: params.iframe,
        path: `/${locale}`,
        timeoutMs: FULL_PAGE_TIMEOUT_MS,
        waitForReady: checkHomeReady,
        readyTimeoutMs: 10_000,
      });
      if (!navRes.ok) allStepsPassed = false;

      await emitStep("home_return", {
        stepId: "home_return",
        status: navRes.ok ? "success" : "failed",
        startedAt,
        finishedAt: Date.now(),
        durationMs: navRes.durationMs,
        offsetFromStartMs,
        httpStatus: navRes.httpStatus,
        summary: navRes.ok
          ? formatBrowserSummary("رجوع للرئيسية كاملة", navRes)
          : undefined,
        errorCategory: navRes.ok ? undefined : classifyBrowserError(navRes),
        errorMessage: navRes.ok ? undefined : navRes.errorMessage,
        diagnostics: {
          mode: "full_browser_iframe",
          errorType: navRes.errorType ?? null,
          browserMetrics: navRes.metrics,
        },
      });
    } else {
      const res = await timedFetch(`/${locale}`, { method: "GET" });
      if (!res.ok) allStepsPassed = false;

      await emitStep("home_return", {
        stepId: "home_return",
        status: res.ok ? "success" : "failed",
        startedAt,
        finishedAt: Date.now(),
        durationMs: res.durationMs,
        offsetFromStartMs,
        httpStatus: res.httpStatus,
        requestId: res.requestId,
        summary: res.ok ? `رجوع للرئيسية (${res.durationMs}ms)` : undefined,
        errorCategory: res.ok
          ? undefined
          : classifyHttpError(res.httpStatus, res.networkError || res.rawText),
        errorMessage: res.ok
          ? undefined
          : `فشل الرجوع إلى /${locale} (HTTP ${res.httpStatus}): ${
              res.networkError || truncateText(res.rawText, 180)
            }`,
        diagnostics: {
          mode: "api_ssr_fetch",
          url: `/${locale}`,
          httpStatus: res.httpStatus,
          durationMs: res.durationMs,
          requestId: res.requestId,
        },
      });
    }
  }

  // =========================================================================
  // STEP 6: تسجيل خروج بعدا تسجيل دخول (مع تصفير LOGOUT-GUARD)
  // =========================================================================
  {
    const startedAt = Date.now();
    const offsetFromStartMs = nowOffset();
    await emitStep("logout_login", {
      stepId: "logout_login",
      status: "running",
      startedAt,
      offsetFromStartMs,
    });

    // Tear down authenticated iframe before logout so its background timers
    // cannot get 401 and call /api/auth/expire over the new session.
    if (useFullBrowser && params.iframe) {
      params.onBrowserStage?.({
        url: null,
        label: "6. تسجيل خروج ثم إعادة دخول (OTP 999999)...",
      });
      await parkIframe(params.iframe, 120);
    }

    const t0 = performance.now();
    const logoutRes = await timedFetch("/api/auth/logout", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-country": country,
        "x-language": language,
      },
      body: JSON.stringify({}),
    });

    if (!logoutRes.ok) {
      allStepsPassed = false;
      const durationMs = Math.round(performance.now() - t0);
      const errMsg = `فشل تسجيل الخروج (HTTP ${logoutRes.httpStatus}): ${
        logoutRes.networkError ||
        extractBackendMessage(logoutRes.data, logoutRes.rawText)
      }`;
      await emitStep("logout_login", {
        stepId: "logout_login",
        status: "failed",
        startedAt,
        finishedAt: Date.now(),
        durationMs,
        offsetFromStartMs,
        httpStatus: logoutRes.httpStatus,
        requestId: logoutRes.requestId,
        errorCategory: classifyHttpError(logoutRes.httpStatus, errMsg),
        errorMessage: errMsg,
        diagnostics: {
          phase: "logout",
          logoutStatus: logoutRes.httpStatus,
          logoutResponse: logoutRes.data ?? logoutRes.rawText,
        },
      });
    } else {
      // Clear LOGOUT-GUARD + mint a fresh guest MARKET-TOKEN via register-device
      // (with clean 429 fallback to sendOtpAction's registerGuestForOtp on shared office IP),
      // then run sendOtpAction + /api/auth/login (exact real app logout->login flow).
      const reLoginRes = await performOtpLogin({
        phone: params.phone,
        locale,
        country,
        language,
        forceFreshGuest: true,
        clearLogoutGuard: true,
      });
      const durationMs = Math.round(performance.now() - t0);

      if (!reLoginRes.ok) allStepsPassed = false;

      await emitStep("logout_login", {
        stepId: "logout_login",
        status: reLoginRes.ok ? "success" : "failed",
        startedAt,
        finishedAt: Date.now(),
        durationMs,
        offsetFromStartMs,
        httpStatus: reLoginRes.httpStatus,
        requestId: reLoginRes.requestId || logoutRes.requestId,
        summary: reLoginRes.ok
          ? `خروج (${logoutRes.durationMs}ms) + ضيف (${reLoginRes.guestMs}ms) + إعادة دخول (${
              reLoginRes.sendOtpMs + reLoginRes.verifyOtpMs
            }ms)`
          : undefined,
        errorCategory: reLoginRes.errorCategory,
        errorMessage: reLoginRes.errorMessage,
        diagnostics: {
          logoutMs: logoutRes.durationMs,
          logoutRequestId: logoutRes.requestId,
          ...reLoginRes.diagnostics,
        },
      });
    }
  }

  // =========================================================================
  // STEP 7: فتح السلة والتحقق من وجود المنتج
  // =========================================================================
  {
    const startedAt = Date.now();
    const offsetFromStartMs = nowOffset();
    await emitStep("open_cart", {
      stepId: "open_cart",
      status: "running",
      startedAt,
      offsetFromStartMs,
    });

    const stepT0 = performance.now();
    let cartUiNav: BrowserNavigationResult | null = null;

    if (useFullBrowser && params.iframe) {
      const cartPath = `/${locale}?cart=true`;
      params.onBrowserStage?.({
        url: cartPath,
        label: "7. فتح واجهة السلة في المتصفح والتحقق...",
      });
      cartUiNav = await navigateIframe({
        iframe: params.iframe,
        path: cartPath,
        timeoutMs: FULL_PAGE_TIMEOUT_MS,
        waitForReady: checkCartReady,
        readyTimeoutMs: 12_000,
      });

      if (!cartUiNav.ok) {
        allStepsPassed = false;
        await emitStep("open_cart", {
          stepId: "open_cart",
          status: "failed",
          startedAt,
          finishedAt: Date.now(),
          durationMs: Math.round(performance.now() - stepT0),
          offsetFromStartMs,
          httpStatus: cartUiNav.httpStatus,
          errorCategory: classifyBrowserError(cartUiNav),
          errorMessage: cartUiNav.errorMessage,
          diagnostics: {
            mode: "full_browser_iframe",
            errorType: cartUiNav.errorType ?? null,
            browserMetrics: cartUiNav.metrics,
            uiState: cartUiNav.extra ?? null,
          },
        });
      }
    }

    if (!cartUiNav || cartUiNav.ok) {
      const cartRes = await proxyMarketCall({
        method: "GET",
        targetUrl: "/cart/cart_shipping",
        country,
        language,
      });
      const totalStepMs = Math.round(performance.now() - stepT0);

      if (!cartRes.ok) {
        allStepsPassed = false;
        const errMsg = `فشل فتح السلة (HTTP ${cartRes.httpStatus}): ${
          cartRes.networkError ||
          extractBackendMessage(cartRes.data, cartRes.rawText)
        }`;
        await emitStep("open_cart", {
          stepId: "open_cart",
          status: "failed",
          startedAt,
          finishedAt: Date.now(),
          durationMs: totalStepMs,
          offsetFromStartMs,
          httpStatus: cartRes.httpStatus,
          requestId: cartRes.requestId,
          errorCategory: classifyHttpError(cartRes.httpStatus, errMsg),
          errorMessage: errMsg,
          diagnostics: {
            mode: useFullBrowser ? "full_browser_iframe" : "api_ssr_fetch",
            httpStatus: cartRes.httpStatus,
            requestId: cartRes.requestId,
            browserMetrics: cartUiNav?.metrics ?? null,
            uiState: cartUiNav?.extra ?? null,
            backendResponse: cartRes.data ?? cartRes.rawText,
          },
        });
      } else {
        const cartItems: any[] =
          cartRes.data?.data?.cart ??
          cartRes.data?.cart ??
          (Array.isArray(cartRes.data?.data) ? cartRes.data.data : []);

        const matchedCartRow =
          selectedProduct &&
          ((cartItemIdToDelete != null
            ? cartItems.find(
                (item) => String(item?.id) === String(cartItemIdToDelete),
              )
            : undefined) ??
            cartItems.find((item) => {
              const sameProduct =
                String(item?.product_id ?? item?.id) ===
                String(selectedProduct!.id);
              if (!sameProduct) return false;
              if (selectedProduct!.variationId == null) return true;
              return (
                String(
                  item?.product_variation_id ?? item?.variation_id ?? "",
                ) === String(selectedProduct!.variationId)
              );
            }));
        const foundAddedItem = Boolean(matchedCartRow);
        if (matchedCartRow?.id != null) {
          cartItemIdToDelete = matchedCartRow.id;
        }

        const renderedCount =
          typeof cartUiNav?.extra?.renderedCartItemsCount === "number"
            ? cartUiNav.extra.renderedCartItemsCount
            : null;

        if (addToCartSucceeded && !foundAddedItem) {
          allStepsPassed = false;
          await emitStep("open_cart", {
            stepId: "open_cart",
            status: "failed",
            startedAt,
            finishedAt: Date.now(),
            durationMs: totalStepMs,
            offsetFromStartMs,
            httpStatus: cartRes.httpStatus,
            requestId: cartRes.requestId,
            errorCategory: "CART_VERIFICATION_FAILED",
            errorMessage: `السلة فتحت (${cartItems.length} عناصر) لكن المنتج المضاف (ID: ${selectedProduct?.id}) غير موجود بعد إعادة الدخول!`,
            diagnostics: {
              mode: useFullBrowser ? "full_browser_iframe" : "api_ssr_fetch",
              expectedProductId: selectedProduct?.id,
              expectedVariationId: selectedProduct?.variationId,
              cartItemCount: cartItems.length,
              renderedCartItemsCount: renderedCount,
              browserMetrics: cartUiNav?.metrics ?? null,
              cartItemsPreview: cartItems.slice(0, 10).map((i) => ({
                id: i?.id,
                product_id: i?.product_id,
                product_variation_id: i?.product_variation_id,
                quantity: i?.quantity,
                name: i?.name,
              })),
              requestId: cartRes.requestId,
            },
          });
        } else {
          const uiSuffix = cartUiNav
            ? ` • واجهة السلة (${cartUiNav.durationMs}ms • ${renderedCount ?? cartItems.length} عنصر معروض)`
            : "";
          await emitStep("open_cart", {
            stepId: "open_cart",
            status: "success",
            startedAt,
            finishedAt: Date.now(),
            durationMs: totalStepMs,
            offsetFromStartMs,
            httpStatus: cartRes.httpStatus,
            requestId: cartRes.requestId,
            summary: addToCartSucceeded
              ? `السلة فتحت (${cartItems.length} عنصر) والمنتج مؤكد ✓${uiSuffix}`
              : `السلة فتحت (${cartItems.length} عنصر) — الإضافة كانت مرفوضة مسبقاً${uiSuffix}`,
            diagnostics: {
              mode: useFullBrowser ? "full_browser_iframe" : "api_ssr_fetch",
              cartItemCount: cartItems.length,
              renderedCartItemsCount: renderedCount,
              verifiedAddedProduct: foundAddedItem,
              matchedCartItemId: matchedCartRow?.id ?? null,
              addToCartSucceeded,
              apiVerifyMs: cartRes.durationMs,
              browserMetrics: cartUiNav?.metrics ?? null,
              uiState: cartUiNav?.extra ?? null,
              requestId: cartRes.requestId,
            },
          });
        }
      }
    }
  }

  // =========================================================================
  // STEP 8: حذف المنتج من السلة (تنظيف السلة + اختبار /cart/remove تحت الضغط)
  // =========================================================================
  {
    const startedAt = Date.now();
    const offsetFromStartMs = nowOffset();
    await emitStep("remove_from_cart", {
      stepId: "remove_from_cart",
      status: "running",
      startedAt,
      offsetFromStartMs,
    });

    if (useFullBrowser && params.iframe) {
      params.onBrowserStage?.({
        url: null,
        label: "8. حذف المنتج من السلة وتنظيف الجلسة...",
      });
      await parkIframe(params.iframe, 80);
    }

    if (!addToCartSucceeded || cartItemIdToDelete == null) {
      await emitStep("remove_from_cart", {
        stepId: "remove_from_cart",
        status: "success",
        startedAt,
        finishedAt: Date.now(),
        durationMs: 0,
        offsetFromStartMs,
        summary: "لا يوجد منتج مضاف لحذفه (الإضافة كانت مرفوضة مسبقاً)",
        diagnostics: {
          skipped: true,
          addToCartSucceeded,
          cartItemIdToDelete,
        },
      });
    } else {
      const removePayload = { key: cartItemIdToDelete };
      const removeRes = await proxyMarketCall({
        method: "POST",
        targetUrl: "/cart/remove",
        body: removePayload,
        country,
        language,
      });

      const rdbLock = readRdbLock(
        removeRes.data && typeof removeRes.data === "object"
          ? { ...removeRes.data, httpStatus: removeRes.httpStatus }
          : { httpStatus: removeRes.httpStatus },
      );
      const innerStatus =
        removeRes.data?.data?.status ?? removeRes.data?.status;
      const ok =
        removeRes.ok &&
        !rdbLock &&
        innerStatus !== 0 &&
        innerStatus !== "0";

      if (!ok) {
        allStepsPassed = false;
        const backendMsg = extractBackendMessage(
          removeRes.data,
          removeRes.rawText,
        );
        const category: ErrorCategory = rdbLock
          ? "RDB_LOCK"
          : classifyHttpError(removeRes.httpStatus, backendMsg);

        await emitStep("remove_from_cart", {
          stepId: "remove_from_cart",
          status: "failed",
          startedAt,
          finishedAt: Date.now(),
          durationMs: removeRes.durationMs,
          offsetFromStartMs,
          httpStatus: removeRes.httpStatus,
          requestId: removeRes.requestId,
          errorCategory: category,
          errorMessage: rdbLock
            ? `تعذر حذف المنتج بسبب قفل دفع RDB: ${JSON.stringify(rdbLock)}`
            : `فشل حذف المنتج من السلة (HTTP ${removeRes.httpStatus}): ${backendMsg}`,
          diagnostics: {
            requestPayload: removePayload,
            httpStatus: removeRes.httpStatus,
            requestId: removeRes.requestId,
            marketBackend: removeRes.marketBackend,
            refreshedToken: Boolean(removeRes.refreshedToken),
            backendResponse: removeRes.data ?? removeRes.rawText,
          },
        });
      } else {
        await emitStep("remove_from_cart", {
          stepId: "remove_from_cart",
          status: "success",
          startedAt,
          finishedAt: Date.now(),
          durationMs: removeRes.durationMs,
          offsetFromStartMs,
          httpStatus: removeRes.httpStatus,
          requestId: removeRes.requestId,
          summary: `تم حذف المنتج من السلة بنجاح (key: ${cartItemIdToDelete}) ✓`,
          diagnostics: {
            requestPayload: removePayload,
            httpStatus: removeRes.httpStatus,
            requestId: removeRes.requestId,
            marketBackend: removeRes.marketBackend,
            refreshedToken: Boolean(removeRes.refreshedToken),
          },
        });
      }
    }
  }

  return {
    passed: allStepsPassed,
    totalDurationMs: Math.round(performance.now() - journeyStart),
    product: selectedProduct,
  };
  } finally {
    if (useFullBrowser && params.iframe) {
      await parkIframe(params.iframe, 0);
    }
    params.onBrowserStage?.({
      url: null,
      label: "اكتملت الرحلة",
    });
  }
}
