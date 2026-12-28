"use client";

import { sendOtpAction } from "serverActions/sendOtp";
import { getProductDataForAddToCart } from "serverRequests/products";
import { toServiceToken } from "utils/serviceTokens";
import { readRdbLock } from "services/rdbPayment";
import {
  extractProductSlug,
  pickVariantForAddToCart,
  type ResolvedAddToCartSelection,
} from "./variantPicker";
import {
  type ErrorCategory,
  type ProductMode,
  type SelectedProductSummary,
  type StepId,
  type StepResult,
  VARIANT_KIND_LABELS,
} from "./types";

const FIXED_TEST_OTP = "999999";
const SUPPORTED_COUNTRIES = new Set(["sy", "lb", "tr", "iq"]);
const STEP_TIMEOUT_MS = 25_000;

export interface RunJourneyParams {
  participantId: string;
  participantIndex: number;
  phone: string;
  locale: string;
  runId: string;
  runStartEpochMs: number;
  productMode: ProductMode;
  specificProductSlug: string;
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
): Promise<HttpCallOutcome> {
  const started = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), STEP_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      ...init,
      credentials: "include",
      cache: "no-store",
      signal: controller.signal,
    });
    const durationMs = Math.round(performance.now() - started);
    const requestId = res.headers.get("x-request-id");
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
      data: null,
      rawText: "",
      networkError: isAbort
        ? `انتهت المهلة بعد ${STEP_TIMEOUT_MS / 1000} ثانية (Timeout)`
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
  const refreshRes = await timedFetch("/api/auth/refresh", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      country: params.country,
      language: params.language,
    },
    body: JSON.stringify({}),
  });

  if (!refreshRes.ok) {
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

  const rdbLock = readRdbLock(data);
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

  // Stock / out-of-stock / race condition detection (HTTP 200 with status=0, or 400/422 stock refusal)
  const looksLikeStockRefusal =
    innerStatus === 0 ||
    innerStatus === "0" ||
    /stock|qty|quantity|available|out of|sold out|limit|نفد|غير متوفر|كمية|مخزون/i.test(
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

async function performOtpLogin(params: {
  phone: string;
  country: string;
  language: string;
}): Promise<{
  ok: boolean;
  sendOtpMs: number;
  verifyOtpMs: number;
  httpStatus?: number;
  requestId?: string | null;
  errorCategory?: ErrorCategory;
  errorMessage?: string;
  diagnostics: Record<string, unknown>;
}> {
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
      sendOtpMs: Math.round(performance.now() - sendStart),
      verifyOtpMs: 0,
      httpStatus: 0,
      errorCategory: "NETWORK_OR_TIMEOUT",
      errorMessage: `فشل sendOtpAction: ${err?.message || "خطأ غير متوقع"}`,
      diagnostics: { phase: "sendOtpAction", error: String(err) },
    };
  }
  const sendOtpMs = Math.round(performance.now() - sendStart);

  if (!otpResult?.success || !otpResult?.verificationId) {
    const isBlocked = Boolean(otpResult?.blocked || otpResult?.lockSeconds);
    return {
      ok: false,
      sendOtpMs,
      verifyOtpMs: 0,
      httpStatus: isBlocked ? 429 : 400,
      errorCategory: isBlocked ? "RATE_LIMITED" : "VALIDATION_ERROR",
      errorMessage: isBlocked
        ? `تم تقييد إرسال OTP (${otpResult?.reason || "rate limit"}, قفل ${otpResult?.lockSeconds ?? "?"}ث) — تأكد من إضافة الرقم في OTP_TEST_PHONES: ${otpResult?.message || ""}`
        : `فشل إرسال OTP: ${otpResult?.message || "لم يرجع verificationId"}`,
      diagnostics: {
        phase: "sendOtpAction",
        sendOtpMs,
        otpResult,
      },
    };
  }

  const verifyUrl = `/api/auth/login?verificationId=${encodeURIComponent(
    otpResult.verificationId,
  )}&otp=${FIXED_TEST_OTP}`;
  const verifyRes = await timedFetch(verifyUrl, {
    method: "GET",
    headers: {
      Accept: "application/json",
      country: params.country,
      language: params.language,
      lang: params.language,
    },
  });

  const loginSucceeded =
    verifyRes.ok &&
    Boolean(
      verifyRes.data?.original_user_id || verifyRes.data?.data?.user?.id,
    );

  if (!loginSucceeded) {
    const backendMsg = extractBackendMessage(verifyRes.data, verifyRes.rawText);
    return {
      ok: false,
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
    sendOtpMs,
    verifyOtpMs: verifyRes.durationMs,
    httpStatus: verifyRes.httpStatus,
    requestId: verifyRes.requestId,
    diagnostics: {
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

  // Pre-flight clean guest check (NOT counted in Step 1 timing):
  // On Run #2+ (or if the tester was already signed in), clear the existing
  // verified session first so Step 1 visits home as a clean guest (which also
  // clears LOGOUT-GUARD via proxy.ts) and Step 2 verifies OTP cleanly.
  try {
    const meRes = await timedFetch("/api/auth/me", { method: "GET" });
    const meUser = meRes.data?.user ?? meRes.data?.data?.user ?? meRes.data;
    const isAlreadyVerified = Boolean(
      meUser?.is_verified ||
        meUser?.is_phone_verified === 1 ||
        (typeof meUser?.phone === "string" &&
          meUser.phone.replace(/[^0-9]/g, "").length >= 6),
    );
    if (isAlreadyVerified) {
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
    // Non-fatal; proceed with journey
  }

  const journeyStart = performance.now();
  let selectedProduct: SelectedProductSummary | null = null;
  let addToCartSucceeded = false;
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

    const t0 = performance.now();
    const loginRes = await performOtpLogin({
      phone: params.phone,
      country,
      language,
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
              product: selectedProduct,
              requestPayload: resolved.payload,
              backendResponse: addOutcome.data ?? addOutcome.rawText,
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
              stockBeforeAdd: selectedProduct.stockBeforeAdd,
              packedAfterOrdering: selectedProduct.packedAfterOrdering,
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
          url: productPath,
          httpStatus: res.httpStatus,
          durationMs: res.durationMs,
          requestId: res.requestId,
        },
      });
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
        url: `/${locale}`,
        httpStatus: res.httpStatus,
        durationMs: res.durationMs,
        requestId: res.requestId,
      },
    });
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
      // Clear LOGOUT-GUARD cookie via normal locale navigation through proxy.ts
      const guardClearRes = await timedFetch(`/${locale}`, { method: "GET" });
      const reLoginRes = await performOtpLogin({
        phone: params.phone,
        country,
        language,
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
          ? `خروج (${logoutRes.durationMs}ms) + إعادة دخول (${
              reLoginRes.sendOtpMs + reLoginRes.verifyOtpMs
            }ms)`
          : undefined,
        errorCategory: reLoginRes.errorCategory,
        errorMessage: reLoginRes.errorMessage,
        diagnostics: {
          logoutMs: logoutRes.durationMs,
          logoutRequestId: logoutRes.requestId,
          guardClearStatus: guardClearRes.httpStatus,
          guardClearMs: guardClearRes.durationMs,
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

    const cartRes = await proxyMarketCall({
      method: "GET",
      targetUrl: "/cart/cart_shipping",
      country,
      language,
    });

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
        durationMs: cartRes.durationMs,
        offsetFromStartMs,
        httpStatus: cartRes.httpStatus,
        requestId: cartRes.requestId,
        errorCategory: classifyHttpError(cartRes.httpStatus, errMsg),
        errorMessage: errMsg,
        diagnostics: {
          httpStatus: cartRes.httpStatus,
          requestId: cartRes.requestId,
          backendResponse: cartRes.data ?? cartRes.rawText,
        },
      });
    } else {
      const cartItems: any[] =
        cartRes.data?.data?.cart ??
        cartRes.data?.cart ??
        (Array.isArray(cartRes.data?.data) ? cartRes.data.data : []);

      const foundAddedItem =
        selectedProduct &&
        cartItems.some((item) => {
          const sameProduct =
            String(item?.product_id ?? item?.id) ===
            String(selectedProduct!.id);
          if (!sameProduct) return false;
          if (selectedProduct!.variationId == null) return true;
          return (
            String(item?.product_variation_id ?? "") ===
            String(selectedProduct!.variationId)
          );
        });

      if (addToCartSucceeded && !foundAddedItem) {
        allStepsPassed = false;
        await emitStep("open_cart", {
          stepId: "open_cart",
          status: "failed",
          startedAt,
          finishedAt: Date.now(),
          durationMs: cartRes.durationMs,
          offsetFromStartMs,
          httpStatus: cartRes.httpStatus,
          requestId: cartRes.requestId,
          errorCategory: "CART_VERIFICATION_FAILED",
          errorMessage: `السلة فتحت (${cartItems.length} عناصر) لكن المنتج المضاف (ID: ${selectedProduct?.id}) غير موجود بعد إعادة الدخول!`,
          diagnostics: {
            expectedProductId: selectedProduct?.id,
            expectedVariationId: selectedProduct?.variationId,
            cartItemCount: cartItems.length,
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
        await emitStep("open_cart", {
          stepId: "open_cart",
          status: "success",
          startedAt,
          finishedAt: Date.now(),
          durationMs: cartRes.durationMs,
          offsetFromStartMs,
          httpStatus: cartRes.httpStatus,
          requestId: cartRes.requestId,
          summary: addToCartSucceeded
            ? `السلة فتحت (${cartItems.length} عنصر) والمنتج مؤكد ✓`
            : `السلة فتحت (${cartItems.length} عنصر) — الإضافة كانت مرفوضة مسبقاً`,
          diagnostics: {
            cartItemCount: cartItems.length,
            verifiedAddedProduct: Boolean(foundAddedItem),
            addToCartSucceeded,
            requestId: cartRes.requestId,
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
}
