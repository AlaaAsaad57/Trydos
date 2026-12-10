import "styles/globals.css";
import { Suspense } from "react";
import { preload } from "react-dom";
import "styles/home.css";
// Every new screen needs it (`.font-quicksand`: real font files per weight, line
// height 1.25), not only the login, so it loads with the layout.
import "styles/rdb-auth.css";

import localFont from "next/font/local";
import { notFound } from "next/navigation";
import { lang as langParam } from "next/root-params";
import { SpeedInsights } from "@vercel/speed-insights/next";
import SpeedMetricsReporter from "components/SpeedMetricsReporter";
import Script from "next/script";
import { GA_MEASUREMENT_ID } from "utils/gtag";
import { IMAGE_FALLBACK_SCRIPT } from "utils/imageFallback";
import { LATE_BLUR_SCRIPT } from "utils/lateBlur";
import { HISTORY_HOLD_SCRIPT } from "utils/historyHold";
import RedeemedLuckScript from "components/Home/RedeemedLuckScript";
import { isSupportedLocaleSegment } from "utils/locale";
import CartProvider from "components/Cart/CartProvider";
import RdbLockGate from "components/Cart/RdbLockGate";
import Init from "components/Home/Init";
import NavbarClient from "components/Home/NavbarClient";
import AppShell from "components/DemoApp1/AppShell";
import AppScreens from "components/DemoApp1/AppScreens";
import ShellStartCover from "components/DemoApp1/ShellStartCover";
import {
  DEMO_KEYS,
  INTRO_DICTIONARY_KEYS,
  KEEP_CASE,
  PREVIEW_ONLY_KEYS,
  type DemoDictionary,
} from "components/DemoApp/demoKeys";
import { getMediaServerBaseUrl } from "utils/mediaUrl";
import { translateFunction } from "utils/server";
import NavigationLoaderSafetyNet from "components/global/NavigationLoaderSafetyNet";
import Organaization from "serverRequests/meta/StructuredData/Organaization";
import Website from "serverRequests/meta/StructuredData/Website";
import { General_Site_Data } from "serverRequests/meta/StructuredData/Constants";
import { mapLocaleToBCP47 } from "serverRequests/meta/StructuredData/utils";
import PathTracker from "components/PathTracker";
import ModalSlot from "components/ModalRoute/ModalSlot";
import {
  OverlayVisibilityProvider,
  MainContent,
} from "components/ModalRoute/OverlayVisibility";
import NavigationLoaderGate from "components/global/NavigationLoaderGate";
import PageCover from "components/global/PageCover";
// Non-critical, render-null / post-hydration client components — code-split and
// loaded after hydration (ssr:false) to trim main-thread hydration cost.
import DeferredLayoutClients from "components/global/DeferredLayoutClients";

export const metadata = {
  title: "TryDos",
  description: "TryDos E-Commerce Website",
  metadataBase: new URL(General_Site_Data.url),
  manifest: "/manifest.json",
  icons: {
    icon: "/favicon.ico",
    shortcut: "/favicon.ico",
  },
  verification: {
    google: [
      "iANrHdX9P3YTSLpnXZYxSv3Zlk9s0Vy9Oiympeu25oE",
      "t3AmV4IAkGgEHviuLtG_c1OI3Dlo7OlcM1TWPwx7OVk",
    ],
  },
  other: {
    google: "notranslate",
  },
};
export const viewport = {
  width: "device-width",
  initialScale: 1.0,
  maximumScale: 1.0,
  userScalable: false,
  viewportFit: "cover",
};
/** The icons of the bottom bar with no tab lit. */
const BAR_ICONS = ["navTry", "navSearch", "navCartCount", "navChatCount", "navUser"];

// The five Quicksand faces, one static woff2 file per weight. Each weight gets
// its own CSS variable so existing CSS (font-family: var(--Quicksand-*)) keeps
// working unchanged. Next.js injects these variables onto <html> via the
// className applied below.
//
// Not the variable file (public/fonts/quicksand-variable.ttf): its default
// weight is 300, and a browser that does not apply the weight to a variable
// font draws every face as Light. Playwright's WebKit did exactly that:
// Regular, Medium and Bold all drew the same thin strokes. The static files
// draw each weight in Chromium and WebKit (tests/styles/quicksandFaces.test.ts).
//
// `weight` is REQUIRED on every one of these. Without it next/font emits an
// @font-face with no font-weight descriptor, which CSS defaults to 400 — so a
// `font-weight: 700` on any of these families finds no matching face and the
// browser fakes bold by smearing the outlines.
const quicksand_regular = localFont({
  src: "../../../public/fonts/Quicksand-Regular.woff2",
  variable: "--Quicksand-Regular",
  weight: "400",
  style: "normal",
  display: "swap",
  preload: true,
  fallback: ["system-ui", "arial"],
});
const quicksand_light = localFont({
  src: "../../../public/fonts/Quicksand-Light.woff2",
  variable: "--Quicksand-Light",
  weight: "300",
  style: "normal",
  display: "swap",
  // Not on the first screen: it must not compete with the photos.
  preload: false,
  fallback: ["system-ui", "arial"],
});
const quicksand_bold = localFont({
  src: "../../../public/fonts/Quicksand-Bold.woff2",
  variable: "--Quicksand-Bold",
  weight: "700",
  style: "normal",
  display: "swap",
  preload: true,
  fallback: ["system-ui", "arial"],
});
const quicksand_medium = localFont({
  src: "../../../public/fonts/Quicksand-Medium.woff2",
  variable: "--Quicksand-Medium",
  weight: "500",
  style: "normal",
  display: "swap",
  preload: true,
  fallback: ["system-ui", "arial"],
});
const quicksand_semibold = localFont({
  src: "../../../public/fonts/Quicksand-SemiBold.woff2",
  variable: "--Quicksand-SemiBold",
  weight: "600",
  style: "normal",
  display: "swap",
  // Not on the first screen: it must not compete with the photos.
  preload: false,
  fallback: ["system-ui", "arial"],
});

// Root parameters must have at least one value once Cache Components is on, or
// the build fails (next-root-params.md: "each root parameter must have at least
// one value or the build fails").
//
// One value on purpose (D-23). 20 locales times every category page is between
// roughly 1,860 and 7,420 pages; building them all would make every deploy pay
// for pages nobody may open, and would tie the build to Elasticsearch.
//
// Every locale not listed here still works: Next serves the App Shell and saves
// the page to disk after the first successful request. That is measured, not
// assumed — see docs/homepage-cache-phase-2-measurements.md, row M-5.
export function generateStaticParams() {
  return [{ lang: "sy-en" }];
}

export default async function RootLayout({ children, modal }) {
  const lang = await langParam();

  // Refuse a segment this app does not serve. proxy.ts validates the locale
  // pair, but its matcher's `missing:` clause skips RSC, prefetch and Server
  // Action requests, so /zz-qq/... reached this layout and rendered. Once these
  // routes are cached the segment is part of the cache key, and an unchecked
  // segment is an unbounded number of entries a stranger can create.
  if (!isSupportedLocaleSegment(lang)) notFound();

  const [country, language] = lang.split("-");
  // Opens the media connections while the page is still loading: each new one
  // costs about 0.25 s, and from Syria the first photo paid DNS + TCP + TLS
  // (about 3 round trips to Cloudflare London) before any byte. Products use
  // both hosts. One media origin since bfae3eb6e (utils/mediaUrl.ts).
  // <link> elements, not ReactDOM.preconnect(): on development the call from
  // this layout only put a hint in the page data, which the browser reads after
  // the JS loads (f912c2b35). React moves the <link>s into <head>, so they are
  // in the first HTML bytes. No crossOrigin: <img> requests are not CORS
  // requests, so a CORS connection would not be used for them.
  const mediaBase = getMediaServerBaseUrl();
  const mediaOrigins = [
    ...new Set(
      [mediaBase && new URL(mediaBase).origin, "https://media_server.ramaaz.dev"].filter(
        Boolean,
      ),
    ),
  ] as string[];
  // The bar mounts after hydration, so its icons used to start only then, and on
  // a slow line it stood empty. Low priority: they must not pass the page's JS.
  for (const icon of BAR_ICONS) {
    preload(`/assets/demo/xd/${icon}.svg`, {
      as: "image",
      fetchPriority: "low",
    });
  }
  // The words of the new screens, for the screen mount (S4-9 in
  // UI-MIGRATION-PLAN.md). The layout cannot know the path, so every page
  // gets them: 370 keys, Arabic 20 KB (7 KB gzip) on 2026-11-04. Built as the
  // /demo layout builds them: English keeps the design's case for KEEP_CASE.
  // The words of screens only /demo shows yet stay out (PREVIEW_ONLY_KEYS).
  const screenWords: DemoDictionary = Object.fromEntries(
    DEMO_KEYS.filter((key) => !PREVIEW_ONLY_KEYS.has(key)).map((key) => [
      key,
      language === "en" && KEEP_CASE.has(key)
        ? key
        : translateFunction(key, language),
    ]),
  );
  // The words of the start flow and the sign-in request (Stage 7e part 2),
  // for Init only: about 20 keys, built the same way as screenWords.
  const introWords: DemoDictionary = Object.fromEntries(
    INTRO_DICTIONARY_KEYS.map((key) => [
      key,
      language === "en" && KEEP_CASE.has(key)
        ? key
        : translateFunction(key, language),
    ]),
  );
  return (
    <html
      className={[
        quicksand_regular.variable,
        quicksand_light.variable,
        quicksand_medium.variable,
        quicksand_bold.variable,
        quicksand_semibold.variable,
        "overflow-x-clip",
      ].join(" ")}
      lang={mapLocaleToBCP47(lang)}
      translate="no"
      // dir={language === "ar" || language === "ku" ? "rtl" : "ltr"}
    >
      <body
        className={`${language === "ar" || language === "ku" ? "text-rtl" : ""} notranslate antialiased`}
        translate="no"
      >
        {/* First child of <body> on purpose. An inline script runs while the
            browser is still parsing, so this listener exists before any <img>
            below it does — and images in the server-rendered HTML start loading,
            and start failing, long before the app becomes interactive.

            A raw <script> rather than next/script: `beforeInteractive` is a
            client component whose position in the document the framework
            decides, while a plain element sits exactly where it is written.
            dangerouslySetInnerHTML is required — React escapes a text child of
            <script>, which would ship entities and throw on every page (the
            gtag-init script below does the same thing for the same reason).

            Costs the client bundle nothing: this is a Server Component, so
            utils/imageFallback.ts is rendered to a string here and never sent to
            the browser as JavaScript. */}
        <script
          id="image-fallback"
          dangerouslySetInnerHTML={{ __html: IMAGE_FALLBACK_SCRIPT }}
        />
        {mediaOrigins.map((origin) => (
          <link key={origin} rel="preconnect" href={origin} />
        ))}
        {/* Near the top for the same reason: see utils/lateBlur.ts. */}
        <script
          id="late-blur"
          dangerouslySetInnerHTML={{ __html: LATE_BLUR_SCRIPT }}
        />
        {/* It must run before any other script: see utils/historyHold.ts. */}
        <script
          id="history-hold"
          dangerouslySetInnerHTML={{ __html: HISTORY_HOLD_SCRIPT }}
        />
        {/* Also inline, also near the top of <body>, and for the same reason.
            The product grids are rendered inside a cached scope shared by every
            shopper, so a luck badge in the markup says only that the PRODUCT has
            an offer. This script reads the shopper's own redeemed cookie and
            hides the badges they can no longer use, before the browser paints
            them. Costs the client bundle nothing — see RedeemedLuckScript. */}
        <RedeemedLuckScript />
        <Organaization local={lang} />
        <Website local={lang} />
        <Script
          strategy="lazyOnload"
          src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
        />
        <Script
          id="gtag-init"
          strategy="lazyOnload"
          dangerouslySetInnerHTML={{
            __html: `
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              gtag('js', new Date());
              gtag('config', '${GA_MEASUREMENT_ID}', {
                page_path: window.location.pathname,
              });
            `,
          }}
        />
        {/* Our own server sends speed metrics to /vitals. Vercel keeps Speed Insights. */}
        {process.env.NEXT_PUBLIC_SPEED_METRICS_ENDPOINT ? (
          <SpeedMetricsReporter />
        ) : (
          <SpeedInsights />
        )}
        {/* The start flow's white, in the first piece of the HTML: the
            splash shows on every full load (Stage 7e part 2; the owner,
            2026-11-29). Init's own cover is in a Suspense and arrives later. */}
        <ShellStartCover />
        <div className="site-container items-center">
          <OverlayVisibilityProvider>
            <NavigationLoaderGate>
              <MainContent>
                {/* Draws a new screen on its path, the old page anywhere
                    else (see components/DemoApp1/appScreenPaths.ts). */}
                <AppScreens dictionary={screenWords}>{children}</AppScreens>
              </MainContent>
              <ModalSlot>{modal}</ModalSlot>
            </NavigationLoaderGate>
          </OverlayVisibilityProvider>
        </div>
        {/* These four call useSearchParams(), and an unwrapped
            useSearchParams() opts the WHOLE route out of prerendering. They sit
            in the layout, so before these boundaries they opted out every page
            under [lang] — the entire storefront. Measured in Phase A: a probe
            page with no imports at all was still dynamic until they were
            wrapped. See docs/homepage-cache-phase-2-measurements.md.

            All four render nothing visible — they are effect-only or provider
            components — so fallback={null} costs no layout shift. */}
        <Suspense fallback={null}>
          <Init words={introWords} />
        </Suspense>

        {/* The skeleton of the page a tap is going to. */}
        <PageCover />
        <NavbarClient />
        {/* The new bottom bar (Stage 3). Next to the page, not around it, so
            the page keeps its DOM and its server render. Its words are looked
            up here on the server, so only these six strings reach the page. */}
        <AppShell
          dictionary={{
            Home: translateFunction("Home", language),
            Search: translateFunction("Search", language),
            Cart: translateFunction("Cart", language),
            Chat: translateFunction("Chat", language),
            Profile: translateFunction("Profile", language),
            Main: translateFunction("Main", language),
          }}
        />
        <Suspense fallback={null}>
          <CartProvider language={language} country={country} />
        </Suspense>
        {/* Mounted globally, not inside the cart widget, so a pending RDB
            payment locks every page the shopper is on — including product
            pages, where AddToCart is called with the cart widget closed —
            not only the cart itself. Draws nothing when there is no lock. */}
        <RdbLockGate />
        <Suspense fallback={null}>
          <PathTracker />
        </Suspense>
        <Suspense fallback={null}>
          <NavigationLoaderSafetyNet />
        </Suspense>
        <DeferredLayoutClients />
        <svg className="opacity-0 absolute" width={0} height={0}>
          <defs>
            <linearGradient
              id={`heartGradient77`}
              x1="0%"
              y1="0%"
              x2="100%"
              y2="100%"
            >
              <stop offset="0%" stopColor="#FF6B6B" />
              <stop offset="100%" stopColor="#FF1E56" />
            </linearGradient>
          </defs>
        </svg>
      </body>
    </html>
  );
}
