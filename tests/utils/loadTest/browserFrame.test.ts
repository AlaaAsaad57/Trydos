import { describe, expect, it } from "vitest";
import { navigateIframe, parkIframe } from "utils/loadTest/browserFrame";

function createMockIframe(opts: {
  finalHref?: string;
  bodyHtml?: string;
  title?: string;
  responseStatus?: number;
  navTiming?: Partial<PerformanceNavigationTiming>;
  resources?: Array<Partial<PerformanceResourceTiming> & { responseStatus?: number }>;
  autoFireLoad?: boolean;
  fireError?: boolean;
  onSrcSet?: (src: string, doc: Document) => void;
}) {
  const listeners = new Map<string, Set<EventListener>>();
  const doc = document.implementation.createHTMLDocument(opts.title ?? "TryDos");
  doc.body.innerHTML = opts.bodyHtml ?? `<nav class="home-navbar">Trydos Storefront Home</nav>`;

  const locationObj = {
    href: "about:blank",
  };

  const navEntry = {
    startTime: 0,
    requestStart: 20,
    responseStart: 180,
    domInteractive: 420,
    domContentLoadedEventEnd: 510,
    loadEventEnd: 890,
    transferSize: 24_576,
    responseStatus: opts.responseStatus ?? 200,
    ...opts.navTiming,
  };

  const resourceEntries = opts.resources ?? [
    { initiatorType: "script", transferSize: 50_000, responseStatus: 200 },
    { initiatorType: "css", transferSize: 10_000, responseStatus: 200 },
    { initiatorType: "img", transferSize: 40_000, responseStatus: 200 },
  ];

  const mockWin = {
    location: locationObj,
    performance: {
      getEntriesByType: (type: string) => {
        if (type === "navigation") return [navEntry];
        if (type === "resource") return resourceEntries;
        return [];
      },
    },
  };

  const dispatch = (eventName: string) => {
    const set = listeners.get(eventName);
    if (!set) return;
    for (const fn of Array.from(set)) {
      fn(new Event(eventName));
    }
  };

  let currentSrc = "about:blank";
  const iframe = {
    contentWindow: mockWin as unknown as Window,
    contentDocument: doc,
    addEventListener(type: string, fn: EventListener, options?: AddEventListenerOptions | boolean) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      const wrapped: EventListener =
        typeof options === "object" && options?.once
          ? (ev) => {
              listeners.get(type)?.delete(wrapped);
              fn(ev);
            }
          : fn;
      listeners.get(type)!.add(wrapped);
    },
    removeEventListener(type: string, fn: EventListener) {
      listeners.get(type)?.delete(fn);
    },
    get src() {
      return currentSrc;
    },
    set src(val: string) {
      currentSrc = val;
      if (val === "about:blank") {
        locationObj.href = "about:blank";
        setTimeout(() => dispatch("load"), 5);
        return;
      }
      locationObj.href = opts.finalHref ?? val;
      opts.onSrcSet?.(val, doc);
      if (opts.fireError) {
        setTimeout(() => dispatch("error"), 10);
      } else if (opts.autoFireLoad !== false) {
        setTimeout(() => dispatch("load"), 10);
      }
    },
  } as unknown as HTMLIFrameElement;

  return { iframe, doc, locationObj };
}

describe("browserFrame iframe navigation driver", () => {
  it("loads a healthy page, waits for readiness, and collects real browser performance metrics", async () => {
    const { iframe } = createMockIframe({
      bodyHtml: `<div class="home-navbar">Trydos Live Home Page</div><img src="/a.jpg" />`,
      onSrcSet(_src, doc) {
        // Simulate React hydration mounting content shortly after load
        setTimeout(() => {
          const el = doc.createElement("main");
          el.textContent = "Hydrated Boutiques & Products Content";
          doc.body.appendChild(el);
        }, 40);
      },
    });

    const res = await navigateIframe({
      iframe,
      path: "/sy-en",
      timeoutMs: 3000,
      readyTimeoutMs: 2000,
      waitForReady: (doc) => ({
        ready: Boolean(doc.querySelector("main")),
      }),
    });

    expect(res.ok).toBe(true);
    expect(res.httpStatus).toBe(200);
    expect(res.metrics.ttfbMs).toBe(160);
    expect(res.metrics.domInteractiveMs).toBe(420);
    expect(res.metrics.loadEventMs).toBe(890);
    expect(res.metrics.resourcesCount).toBe(3);
    expect(res.metrics.scriptsCount).toBe(1);
    expect(res.metrics.stylesheetsCount).toBe(1);
    expect(res.metrics.imagesTotal).toBe(1);
    expect(res.metrics.transferKb).toBeGreaterThan(100);
  });

  it("fails with HTTP_ERROR when navigation timing reports HTTP 500", async () => {
    const { iframe } = createMockIframe({
      responseStatus: 500,
      bodyHtml: `<div>Server error</div>`,
    });

    const res = await navigateIframe({
      iframe,
      path: "/sy-en",
      timeoutMs: 2000,
    });

    expect(res.ok).toBe(false);
    expect(res.httpStatus).toBe(500);
    expect(res.errorType).toBe("HTTP_ERROR");
  });

  it("detects Trydos [data-pw='route-error'] error boundary", async () => {
    const { iframe } = createMockIframe({
      bodyHtml: `<div role="alert" data-pw="route-error">Something went wrong</div>`,
    });

    const res = await navigateIframe({
      iframe,
      path: "/sy-en/products/broken-item",
      timeoutMs: 2000,
    });

    expect(res.ok).toBe(false);
    expect(res.httpStatus).toBe(500);
    expect(res.errorType).toBe("ROUTE_ERROR");
  });

  it("detects product_not_found redirect on product pages as 404 PRODUCT_NOT_FOUND", async () => {
    const { iframe } = createMockIframe({
      finalHref: "http://localhost:3000/sy-en?message=product_not_found",
      bodyHtml: `<div class="home-navbar">Trydos Home Page Content</div>`,
    });

    const res = await navigateIframe({
      iframe,
      path: "/sy-en/products/deleted-slug",
      timeoutMs: 2000,
    });

    expect(res.ok).toBe(false);
    expect(res.httpStatus).toBe(404);
    expect(res.errorType).toBe("PRODUCT_NOT_FOUND");
  });

  it("detects CartErrorComponent (#cartErrorGradient) during cart readiness check", async () => {
    const { iframe } = createMockIframe({
      bodyHtml: `<div data-pw="cartPage-container"><svg><linearGradient id="cartErrorGradient"></linearGradient></svg>Cart failed</div>`,
    });

    const res = await navigateIframe({
      iframe,
      path: "/sy-en?cart=true",
      timeoutMs: 2000,
      readyTimeoutMs: 1000,
      waitForReady: (doc) => {
        if (doc.querySelector("#cartErrorGradient")) {
          return {
            ready: false,
            failed: true,
            errorType: "CART_ERROR",
            errorMessage: "Cart error UI displayed",
          };
        }
        return { ready: false };
      },
    });

    expect(res.ok).toBe(false);
    expect(res.errorType).toBe("CART_ERROR");
  });

  it("returns TIMEOUT when the iframe never fires load within timeoutMs", async () => {
    const { iframe } = createMockIframe({
      autoFireLoad: false,
    });

    const res = await navigateIframe({
      iframe,
      path: "/sy-en",
      timeoutMs: 120,
    });

    expect(res.ok).toBe(false);
    expect(res.httpStatus).toBe(0);
    expect(res.errorType).toBe("TIMEOUT");
  });

  it("parkIframe safely unloads the iframe back to about:blank", async () => {
    const { iframe, locationObj } = createMockIframe({});
    iframe.src = "http://localhost:3000/sy-en";
    await parkIframe(iframe, 10);
    expect(locationObj.href).toBe("about:blank");
  });
});
