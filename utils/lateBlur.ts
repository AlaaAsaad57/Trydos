// Loading stages for photos and videos: spinner, then (slow connections only) a
// blurry tiny copy, then the real file.
//
// 1. The spinner. Every in-scope <img>/<video> carries `data-stages`. A rule in
//    public/styles/globals.css paints the spinner as its CSS background until
//    the element carries `data-arrived`. The rule comes with the server HTML,
//    so the spinner is there at first paint, before any JavaScript.
//
// 2. The blur. A shopper on a good connection must not see or download a blur.
//    So nothing here measures the network, which Safari cannot do anyway. We wait
//    instead: a "large" element on screen that has not arrived after
//    LATE_BLUR_WAIT_MS asks for a tiny copy of itself (`data-tiny`), about 200
//    bytes, which the browser enlarges into a blur. Its inline background beats
//    the spinner rule, so the blur takes the spinner's place.
//
// 3. The real file paints over both. On arrival the script sets `data-arrived`
//    (the spinner rule stops) and clears the blur, so nothing shows through the
//    see-through parts of a logo.
//
// All of it lives on the element itself. That keeps three promises:
//  - no element is added and no size changes, so the page cannot jump;
//  - the real `src` and `alt` stay in the HTML for search engines;
//  - the real file paints over the stages by itself, with no `opacity` trick.
//
// Like utils/imageFallback.ts, the watcher ships as an inline <script> from the
// root layout, because on a slow connection our main JavaScript arrives last.

import { getMediaServerBaseUrl } from "utils/mediaUrl";

/** How long a photo on screen may take before it counts as late. Measured: */
/** 500 ms sends no tiny file on 1.6 Mbps or faster, with the connection open. */
export const LATE_BLUR_WAIT_MS = 500;

/**
 * A path segment of a media address that only holds settings ("h_400,w_300,c_pad",
 * "f_auto", "q_auto:good", "so_0"). Every comma part must be one of the media
 * server's own keys, so a folder name is never taken for one.
 */
const SETTINGS_PART = /^(w|h|c|q|f|b|fl|so|eo|vc)_[A-Za-z0-9:.]+$/;
const isSettings = (segment: string) =>
  segment.split(",").every((part) => SETTINGS_PART.test(part));

/**
 * The tiny copy of a file on our media server, or undefined when it has none.
 * It works like an image provider's loader: the address comes from the file's
 * own.
 *  - a photo  → `<origin>/image/upload/w_24/f_webp/q_25/<path>`, the exact
 *    address of the copy the media server makes at upload;
 *  - a video  → `<origin>/video/upload/<path>?target=tiny`.
 * Any other host, an app file, or a `data:`/`blob:` address has no tiny copy.
 */
export function tinyPhoto(src: string | null | undefined): string | undefined {
  if (!src) return undefined;
  const base = getMediaServerBaseUrl();
  if (!base) return undefined;
  let address: URL;
  let origin: string;
  try {
    address = new URL(src);
    origin = new URL(base).origin;
  } catch {
    return undefined;
  }
  if (address.origin !== origin) return undefined;
  // Some stored addresses carry a doubled slash ("…ramaaz.dev//image/upload/…").
  // The media server answers them, so their tiny copy must be found too.
  const pathname = address.pathname.replace(/^\/{2,}/, "/");

  const video = pathname.match(/^\/video\/upload\/(.+)$/);
  if (video) return `${origin}/video/upload/${video[1]}?target=tiny`;

  const photo = pathname.match(/^\/image\/upload\/(.+)$/);
  if (!photo) return undefined;
  const segments = photo[1].split("/");
  let first = 0;
  while (first < segments.length - 1 && isSettings(segments[first])) first++;
  return `${origin}/image/upload/w_24/f_webp/q_25/${segments.slice(first).join("/")}`;
}

/**
 * The attributes that put an element through the loading stages.
 *  - "large": spinner, then the blur on a slow connection, then the file;
 *  - "small" (drawn 30 px high or less): spinner, then the file. No blur.
 */
export function loadingStages(
  src: string | null | undefined,
  size: "large" | "small",
) {
  return {
    "data-stages": size,
    "data-tiny": size === "large" ? tinyPhoto(src) : undefined,
  };
}

/**
 * Watches every `[data-stages]` and `[data-tiny]` element. It runs as the source
 * text of an inline script, so the rules of installImageFallback apply: it reads
 * no module-level value, and it uses only syntax that needs no compiler helper.
 */
export function installLateBlur(waitMs: number) {
  if (typeof document === "undefined") return;

  var installedOn = window as any;
  if (installedOn.__trydosLateBlurInstalled) return;
  installedOn.__trydosLateBlurInstalled = true;

  var isVideo = function (el: any) {
    return el.tagName === "VIDEO";
  };

  var arrived = function (el: any) {
    if (isVideo(el)) return el.readyState >= 2;
    return el.complete && el.naturalWidth > 0;
  };

  var markArrived = function (el: any) {
    if (el.hasAttribute("data-stages")) el.setAttribute("data-arrived", "");
  };

  // The end of the spinner. These events do not bubble, so only the capture
  // phase on the document sees them, as in installImageFallback. A failed image
  // ends its stages too: installImageFallback has put the placeholder in.
  var onDone = function (event: any) {
    var el = event.target;
    if (el && el.nodeType === 1) markArrived(el);
  };
  document.addEventListener("load", onDone, true);
  document.addEventListener("loadeddata", onDone, true);
  document.addEventListener("error", onDone, true);

  if (!installedOn.IntersectionObserver || !installedOn.MutationObserver) return;

  var clearBlur = function (el: any) {
    el.style.backgroundImage = "";
    el.style.backgroundSize = "";
    el.style.backgroundPosition = "";
  };

  var showTiny = function (el: any) {
    if (arrived(el)) return;
    var asked = el.getAttribute("data-tiny");
    if (!asked) return;
    var tiny = new Image();
    tiny.onload = function () {
      // The file came first, or the element moved on to another file.
      if (arrived(el) || el.getAttribute("data-tiny") !== asked) return;
      el.style.backgroundImage = 'url("' + tiny.src + '")';
      el.style.backgroundSize = "cover";
      el.style.backgroundPosition = "center";
      // A file with see-through parts must not keep the blur behind it.
      el.addEventListener(
        isVideo(el) ? "loadeddata" : "load",
        function () {
          el.style.backgroundImage = "";
        },
        { once: true },
      );
    };
    tiny.src = asked;
  };

  // The wait starts when an element comes on screen, so a lazy photo far below
  // costs nothing until the shopper reaches it.
  var onScreen = new IntersectionObserver(function (entries) {
    for (var i = 0; i < entries.length; i++) {
      if (!entries[i].isIntersecting) continue;
      var el = entries[i].target;
      onScreen.unobserve(el);
      if (!arrived(el)) setTimeout(showTiny, waitMs, el);
    }
  });

  var check = function (el: any) {
    // React may have loaded a cached file while the element was not yet in
    // the page, so its event never reached the document: look, do not wait.
    if (arrived(el)) {
      markArrived(el);
      return;
    }
    if (el.hasAttribute("data-tiny")) onScreen.observe(el);
  };

  var watch = function (node: any) {
    if (node.nodeType !== 1) return;
    if (node.matches("[data-stages],[data-tiny]")) check(node);
    var found = node.querySelectorAll("[data-stages],[data-tiny]");
    for (var i = 0; i < found.length; i++) check(found[i]);
  };

  // A box that is given another file (a list or a slider re-using it) starts
  // the stages again. Not after the placeholder swap of a failed image: that
  // element stays arrived, or the spinner would turn over the placeholder.
  var restart = function (el: any) {
    if (!el.hasAttribute("data-stages") && !el.hasAttribute("data-tiny")) return;
    if (el.hasAttribute("data-img-fallback")) return;
    el.removeAttribute("data-arrived");
    clearBlur(el);
    check(el);
  };

  new MutationObserver(function (changes) {
    for (var i = 0; i < changes.length; i++) {
      if (changes[i].type === "attributes") {
        restart(changes[i].target);
        continue;
      }
      var added = changes[i].addedNodes;
      for (var j = 0; j < added.length; j++) watch(added[j]);
    }
  }).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["src"],
  });
}

/**
 * The inline script, sent once in the HTML by the root layout.
 *
 * The screens import `loadingStages` from this file too, so this value must not
 * reach their JavaScript. Building it calls `toString()`, and a bundler keeps any
 * call it cannot prove harmless, with the whole `installLateBlur` behind it. The
 * `@__PURE__` mark tells the bundler the call has no side effect. So a bundle
 * that never reads LATE_BLUR_SCRIPT drops it, and `installLateBlur` with it.
 */
export const LATE_BLUR_SCRIPT = /* @__PURE__ */ (() =>
  `(${installLateBlur.toString()})(${LATE_BLUR_WAIT_MS});`)();
