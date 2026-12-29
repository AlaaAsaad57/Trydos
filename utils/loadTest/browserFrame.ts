"use client";

export interface BrowserPageMetrics {
  url: string;
  finalUrl: string;
  httpStatus: number;
  totalMs: number;
  ttfbMs: number | null;
  domInteractiveMs: number | null;
  domContentLoadedMs: number | null;
  loadEventMs: number | null;
  readyWaitMs: number;
  resourcesCount: number;
  scriptsCount: number;
  stylesheetsCount: number;
  imagesTotal: number;
  imagesLoaded: number;
  transferKb: number;
  failedResourceCount: number;
  title: string;
}

export interface BrowserNavigationResult {
  ok: boolean;
  httpStatus: number;
  durationMs: number;
  errorType?:
    | "TIMEOUT"
    | "HTTP_ERROR"
    | "ROUTE_ERROR"
    | "PRODUCT_NOT_FOUND"
    | "CROSS_ORIGIN_OR_EMPTY"
    | "CART_ERROR"
    | "READY_TIMEOUT";
  errorMessage?: string;
  metrics: BrowserPageMetrics;
  extra?: Record<string, unknown>;
}

export interface NavigateIframeOptions {
  iframe: HTMLIFrameElement;
  path: string;
  timeoutMs?: number;
  /**
   * Optional post-load readiness predicate polled every ~120ms until it returns
   * `{ ready: true }` or `readyTimeoutMs` elapses.
   */
  waitForReady?: (
    doc: Document,
    win: Window,
  ) => {
    ready: boolean;
    failed?: boolean;
    errorType?: BrowserNavigationResult["errorType"];
    errorMessage?: string;
    extra?: Record<string, unknown>;
  };
  readyTimeoutMs?: number;
}

const DEFAULT_NAV_TIMEOUT_MS = 30_000;
const DEFAULT_READY_TIMEOUT_MS = 8_000;
const READY_POLL_INTERVAL_MS = 120;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Safely unloads the current page inside the iframe (`about:blank`) so all
 * timers, React effects (`Init.tsx`, `CartProvider.tsx`), and background
 * fetches from the previous page are cleanly torn down before mutating auth
 * cookies (login/logout) or ending a run.
 */
export async function parkIframe(
  iframe: HTMLIFrameElement | null,
  waitMs = 120,
): Promise<void> {
  if (!iframe) return;

  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      iframe.removeEventListener("load", onLoad);
      clearTimeout(timer);
      resolve();
    };
    const onLoad = () => finish();
    const timer = setTimeout(finish, 400);

    try {
      const currentHref = iframe.contentWindow?.location?.href;
      if (currentHref === "about:blank") {
        finish();
        return;
      }
    } catch {
      // Cross-origin previous page — proceed with setting about:blank
    }

    iframe.addEventListener("load", onLoad, { once: true });
    try {
      iframe.src = "about:blank";
    } catch {
      finish();
    }
  });

  if (waitMs > 0) {
    await sleep(waitMs);
  }
}

function toSafeNumber(val: unknown): number | null {
  return typeof val === "number" && Number.isFinite(val) && val >= 0
    ? Math.round(val)
    : null;
}

function collectPerformanceMetrics(
  win: Window,
  doc: Document,
  requestedUrl: string,
  totalMs: number,
  readyWaitMs: number,
): BrowserPageMetrics {
  let navEntry: PerformanceNavigationTiming | undefined;
  let resources: PerformanceResourceTiming[] = [];

  try {
    const perf = win.performance;
    if (perf && typeof perf.getEntriesByType === "function") {
      const navs = perf.getEntriesByType(
        "navigation",
      ) as PerformanceNavigationTiming[];
      navEntry = navs?.[0];
      resources = (perf.getEntriesByType("resource") ||
        []) as PerformanceResourceTiming[];
    }
  } catch {
    // Performance API unavailable in some synthetic test environments
  }

  const rawResponseStatus = (navEntry as any)?.responseStatus;
  const httpStatus =
    typeof rawResponseStatus === "number" && rawResponseStatus > 0
      ? rawResponseStatus
      : 200;

  const ttfbMs =
    navEntry && navEntry.responseStart > 0 && navEntry.requestStart >= 0
      ? toSafeNumber(navEntry.responseStart - navEntry.requestStart)
      : null;
  const domInteractiveMs = navEntry
    ? toSafeNumber(navEntry.domInteractive - navEntry.startTime)
    : null;
  const domContentLoadedMs = navEntry
    ? toSafeNumber(navEntry.domContentLoadedEventEnd - navEntry.startTime)
    : null;
  const loadEventMs =
    navEntry && navEntry.loadEventEnd > 0
      ? toSafeNumber(navEntry.loadEventEnd - navEntry.startTime)
      : null;

  let scriptsCount = 0;
  let stylesheetsCount = 0;
  let failedResourceCount = 0;
  let transferBytes =
    typeof navEntry?.transferSize === "number" && navEntry.transferSize > 0
      ? navEntry.transferSize
      : 0;

  for (const r of resources) {
    if (r.initiatorType === "script") scriptsCount += 1;
    if (r.initiatorType === "link" || r.initiatorType === "css") {
      stylesheetsCount += 1;
    }
    if (typeof r.transferSize === "number" && r.transferSize > 0) {
      transferBytes += r.transferSize;
    }
    const rStatus = (r as any)?.responseStatus;
    if (typeof rStatus === "number" && rStatus >= 500) {
      failedResourceCount += 1;
    }
  }

  let imagesTotal = 0;
  let imagesLoaded = 0;
  try {
    const imgs = doc.querySelectorAll("img");
    imagesTotal = imgs.length;
    imgs.forEach((img) => {
      if (img.complete && img.naturalWidth > 0) {
        imagesLoaded += 1;
      }
    });
  } catch {
    // ignore DOM query failures
  }

  let finalUrl = requestedUrl;
  try {
    finalUrl = win.location.href || requestedUrl;
  } catch {
    // keep requestedUrl
  }

  return {
    url: requestedUrl,
    finalUrl,
    httpStatus,
    totalMs: Math.round(totalMs),
    ttfbMs,
    domInteractiveMs,
    domContentLoadedMs,
    loadEventMs,
    readyWaitMs: Math.round(readyWaitMs),
    resourcesCount: resources.length,
    scriptsCount,
    stylesheetsCount,
    imagesTotal,
    imagesLoaded,
    transferKb: Math.round((transferBytes / 1024) * 10) / 10,
    failedResourceCount,
    title: doc.title || "",
  };
}

function detectDocumentErrors(
  doc: Document,
  win: Window,
  requestedPath: string,
  httpStatus: number,
): {
  errorType: BrowserNavigationResult["errorType"];
  httpStatus: number;
  errorMessage: string;
} | null {
  if (httpStatus >= 400) {
    return {
      errorType: "HTTP_ERROR",
      httpStatus,
      errorMessage: `الصفحة أعادت خطأ HTTP ${httpStatus}`,
    };
  }

  let finalHref = "";
  try {
    finalHref = win.location.href || "";
  } catch {
    finalHref = "";
  }

  // Detect product-not-found redirect issued by /products/[productId]/page.tsx
  if (
    requestedPath.includes("/products/") &&
    finalHref.includes("message=product_not_found")
  ) {
    return {
      errorType: "PRODUCT_NOT_FOUND",
      httpStatus: 404,
      errorMessage:
        "تم تحويل صفحة المنتج إلى الرئيسية بسبب product_not_found (المنتج غير موجود أو محذوف)",
    };
  }

  // Detect Trydos [lang]/error.tsx route boundary
  const routeErrorEl = doc.querySelector('[data-pw="route-error"]');
  if (routeErrorEl) {
    const text = (routeErrorEl.textContent || "").trim().slice(0, 180);
    return {
      errorType: "ROUTE_ERROR",
      httpStatus: 500,
      errorMessage: `ظهر خطأ في واجهة الصفحة (Route Error Boundary): ${text || "Something went wrong"}`,
    };
  }

  // Detect Next.js fatal error shell
  const nextErrorEl =
    doc.querySelector("#__next_error__") ||
    doc.querySelector('meta[name="next-error"]');
  if (nextErrorEl) {
    const content =
      nextErrorEl.getAttribute?.("content") ||
      (doc.title || "Next.js error page");
    const inferredStatus = /404|not[_ -]?found/i.test(content) ? 404 : 500;
    return {
      errorType: "ROUTE_ERROR",
      httpStatus: inferredStatus,
      errorMessage: `فشل عرض الصفحة داخل المتصفح (${content})`,
    };
  }

  const bodyText = (doc.body?.innerText ?? doc.body?.textContent ?? "").trim();
  if (!doc.body || bodyText.length === 0) {
    return {
      errorType: "CROSS_ORIGIN_OR_EMPTY",
      httpStatus: 500,
      errorMessage: "الصفحة فُتحت بدون محتوى (Empty Body)",
    };
  }

  if (
    /application error: a client-side exception/i.test(bodyText) ||
    /internal server error/i.test(doc.title || "")
  ) {
    return {
      errorType: "ROUTE_ERROR",
      httpStatus: 500,
      errorMessage: `حدث استثناء في واجهة المتصفح: ${bodyText.slice(0, 180)}`,
    };
  }

  return null;
}

/**
 * Navigates a real visible same-origin `<iframe>` to `path`, waits for full
 * browser load (HTML + CSS + JS + fonts + synchronous assets) plus optional
 * React hydration/UI readiness, and returns real Web Performance metrics.
 */
export async function navigateIframe(
  options: NavigateIframeOptions,
): Promise<BrowserNavigationResult> {
  const {
    iframe,
    path,
    timeoutMs = DEFAULT_NAV_TIMEOUT_MS,
    waitForReady,
    readyTimeoutMs = DEFAULT_READY_TIMEOUT_MS,
  } = options;

  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "";
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const fullUrl = origin ? `${origin}${normalizedPath}` : normalizedPath;

  const emptyMetrics = (durationMs: number, status = 0): BrowserPageMetrics => ({
    url: normalizedPath,
    finalUrl: fullUrl,
    httpStatus: status,
    totalMs: Math.round(durationMs),
    ttfbMs: null,
    domInteractiveMs: null,
    domContentLoadedMs: null,
    loadEventMs: null,
    readyWaitMs: 0,
    resourcesCount: 0,
    scriptsCount: 0,
    stylesheetsCount: 0,
    imagesTotal: 0,
    imagesLoaded: 0,
    transferKb: 0,
    failedResourceCount: 0,
    title: "",
  });

  // If the iframe is already on the exact same URL, park first so setting `src`
  // is guaranteed to trigger a genuine fresh full navigation + `load` event.
  try {
    const currentHref = iframe.contentWindow?.location?.href;
    if (currentHref === fullUrl) {
      await parkIframe(iframe, 40);
    }
  } catch {
    // Ignore cross-origin check errors
  }

  const startedAt = performance.now();

  const loadOutcome = await new Promise<{
    timedOut: boolean;
    error?: string;
  }>((resolve) => {
    let settled = false;
    const finish = (res: { timedOut: boolean; error?: string }) => {
      if (settled) return;
      settled = true;
      iframe.removeEventListener("load", onLoad);
      iframe.removeEventListener("error", onError);
      clearTimeout(timer);
      resolve(res);
    };

    const onLoad = () => {
      // Ignore stray about:blank load events fired before the target navigation
      try {
        const href = iframe.contentWindow?.location?.href;
        if (href === "about:blank") return;
      } catch {
        // Cross-origin error page — settle so caller can report it
      }
      finish({ timedOut: false });
    };

    const onError = () => {
      finish({
        timedOut: false,
        error: "فشل تحميل إطار المتصفح (iframe error event)",
      });
    };

    const timer = setTimeout(() => {
      finish({ timedOut: true });
    }, timeoutMs);

    iframe.addEventListener("load", onLoad);
    iframe.addEventListener("error", onError);
    iframe.src = fullUrl;
  });

  if (loadOutcome.timedOut) {
    const elapsed = performance.now() - startedAt;
    let partialMetrics = emptyMetrics(elapsed, 0);
    let extraNote = "";
    let inferredType: BrowserNavigationResult["errorType"] = "TIMEOUT";
    let inferredStatus = 0;

    try {
      const w = iframe.contentWindow;
      const d = iframe.contentDocument;
      if (w && d && w.location?.href && w.location.href !== "about:blank") {
        partialMetrics = collectPerformanceMetrics(
          w,
          d,
          normalizedPath,
          elapsed,
          0,
        );
        const docErr = detectDocumentErrors(
          d,
          w,
          normalizedPath,
          partialMetrics.httpStatus,
        );
        if (docErr) {
          extraNote = ` — ${docErr.errorMessage}`;
          inferredType = docErr.errorType;
          inferredStatus = docErr.httpStatus;
          partialMetrics = { ...partialMetrics, httpStatus: inferredStatus };
        }
      }
    } catch {
      // Cross-origin or inaccessible partially loaded frame
    }

    return {
      ok: false,
      httpStatus: inferredStatus,
      durationMs: Math.round(elapsed),
      errorType: inferredType,
      errorMessage: `انتهت مهلة تحميل الصفحة الكاملة (${Math.round(timeoutMs / 1000)}ث) لـ ${normalizedPath}${extraNote}`,
      metrics: partialMetrics,
    };
  }

  if (loadOutcome.error) {
    const elapsed = performance.now() - startedAt;
    return {
      ok: false,
      httpStatus: 0,
      durationMs: Math.round(elapsed),
      errorType: "CROSS_ORIGIN_OR_EMPTY",
      errorMessage: loadOutcome.error,
      metrics: emptyMetrics(elapsed, 0),
    };
  }

  let win: Window | null = null;
  let doc: Document | null = null;
  try {
    win = iframe.contentWindow;
    doc = iframe.contentDocument;
    // Touching location.href confirms same-origin access
    void win?.location?.href;
  } catch {
    const elapsed = performance.now() - startedAt;
    return {
      ok: false,
      httpStatus: 0,
      durationMs: Math.round(elapsed),
      errorType: "CROSS_ORIGIN_OR_EMPTY",
      errorMessage:
        "تعذر قراءة الصفحة داخل المتصفح (قد تكون صفحة خطأ من السيرفر/الشبكة أو تم حظر التضمين)",
      metrics: emptyMetrics(elapsed, 0),
    };
  }

  if (!win || !doc) {
    const elapsed = performance.now() - startedAt;
    return {
      ok: false,
      httpStatus: 0,
      durationMs: Math.round(elapsed),
      errorType: "CROSS_ORIGIN_OR_EMPTY",
      errorMessage: "لم يُنشئ المتصفح مستنداً صالحاً للصفحة",
      metrics: emptyMetrics(elapsed, 0),
    };
  }

  const initialMetrics = collectPerformanceMetrics(
    win,
    doc,
    normalizedPath,
    performance.now() - startedAt,
    0,
  );

  const initialError = detectDocumentErrors(
    doc,
    win,
    normalizedPath,
    initialMetrics.httpStatus,
  );
  if (initialError) {
    return {
      ok: false,
      httpStatus: initialError.httpStatus,
      durationMs: initialMetrics.totalMs,
      errorType: initialError.errorType,
      errorMessage: initialError.errorMessage,
      metrics: { ...initialMetrics, httpStatus: initialError.httpStatus },
    };
  }

  // Optional hydration / UI readiness polling phase
  let readyWaitMs = 0;
  let extra: Record<string, unknown> | undefined;

  if (waitForReady) {
    const readyStart = performance.now();
    const remainingBudget = Math.max(
      1_000,
      Math.min(readyTimeoutMs, timeoutMs - (readyStart - startedAt)),
    );
    const deadline = readyStart + remainingBudget;

    let readyPassed = false;
    let readyFailure: {
      errorType?: BrowserNavigationResult["errorType"];
      errorMessage?: string;
    } | null = null;

    while (performance.now() < deadline) {
      try {
        const docErr = detectDocumentErrors(
          doc,
          win,
          normalizedPath,
          initialMetrics.httpStatus,
        );
        if (docErr) {
          readyFailure = {
            errorType: docErr.errorType,
            errorMessage: docErr.errorMessage,
          };
          break;
        }

        const check = waitForReady(doc, win);
        if (check.extra) extra = check.extra;
        if (check.failed) {
          readyFailure = {
            errorType: check.errorType ?? "ROUTE_ERROR",
            errorMessage:
              check.errorMessage ?? "فشل تحقق جاهزية واجهة الصفحة بعد التحميل",
          };
          break;
        }
        if (check.ready) {
          readyPassed = true;
          break;
        }
      } catch {
        // Ignore transient DOM mutation exceptions during hydration
      }
      await sleep(READY_POLL_INTERVAL_MS);
    }

    readyWaitMs = performance.now() - readyStart;
    const finalMetrics = collectPerformanceMetrics(
      win,
      doc,
      normalizedPath,
      performance.now() - startedAt,
      readyWaitMs,
    );

    if (readyFailure) {
      const errStatus =
        readyFailure.errorType === "PRODUCT_NOT_FOUND"
          ? 404
          : finalMetrics.httpStatus >= 400
            ? finalMetrics.httpStatus
            : 500;
      return {
        ok: false,
        httpStatus: errStatus,
        durationMs: finalMetrics.totalMs,
        errorType: readyFailure.errorType,
        errorMessage: readyFailure.errorMessage,
        metrics: { ...finalMetrics, httpStatus: errStatus },
        extra,
      };
    }

    if (!readyPassed) {
      return {
        ok: false,
        httpStatus: finalMetrics.httpStatus,
        durationMs: finalMetrics.totalMs,
        errorType: "READY_TIMEOUT",
        errorMessage: `الصفحة تحمّلت لكن عناصر الواجهة لم تجهز خلال ${Math.round(remainingBudget / 1000)}ث (${normalizedPath})`,
        metrics: finalMetrics,
        extra,
      };
    }

    return {
      ok: true,
      httpStatus: finalMetrics.httpStatus,
      durationMs: finalMetrics.totalMs,
      metrics: finalMetrics,
      extra,
    };
  }

  return {
    ok: true,
    httpStatus: initialMetrics.httpStatus,
    durationMs: initialMetrics.totalMs,
    metrics: initialMetrics,
  };
}
