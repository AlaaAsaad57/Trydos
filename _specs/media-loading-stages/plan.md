---
ticket: media-loading-stages
stage: plan
mode: standard
status: complete
owner: developer
updated: 2026-12-01
links:
  clickup:
  github:
---

# Plan — media-loading-stages

> Decide the approach before changing code. Plan only — no implementation here.

## Approach

Extend the slow-only blur that `ui-migrations` already has (`utils/lateBlur.ts`).
It is an inline script that the root layout writes into the page. We add the
spinner to the same pipeline:

- **The spinner is a CSS background.** The CSS rule draws the admin spinner
  (as an SVG data URL) behind every in-scope `<img>`/`<video>` until the file
  arrives.
- **The inline script ends each stage.** It marks a file as arrived on `load` /
  `loadeddata` / `error`. It already swaps the blur in after 500 ms; now it does
  the same for videos too.

**Why this way, not a React wrapper (answers OQ-4):**

1. **The spinner shows at first paint.** It comes from the server HTML and CSS
   (FR-2 "at once"), before any JavaScript.
2. **Stages end before React wakes up.** On a slow network the main JavaScript
   comes last. A React spinner would cover a photo that already arrived, until
   hydration.
3. **No new element and no size change** (NFR-4).
4. **Almost no client JavaScript** (NFR-3). The script is inline HTML, not
   bundle code.
5. **It is the pattern already chosen** for `imageFallback.ts` and `lateBlur.ts`.

The React-wrapper way (like the admin `PhotoTile`) was rejected for reasons 2–4.

## How the stages work (the contract the code must keep)

Each in-scope element carries:

- `data-stages="large"` or `data-stages="small"` — a **permanent** marker.
  "small" = drawn 30 px high or less (spec Definitions).
- `data-tiny="<tiny copy address>"` — only on `large` elements whose file is on
  our media server (FR-4, FR-6, FR-7). It already exists for 3 places.

The CSS rule `[data-stages]:not([data-arrived])` paints the spinner:
- centred, no repeat;
- `background-size: auto min(20px, 100%)`, so it shrinks inside a box under
  20 px (FR-3);
- under `prefers-reduced-motion: reduce`, a still copy of the same drawing (FR-10).

The inline script:

1. **Marks arrival.** A capture listener on `document` for `load`,
   `loadeddata` and `error` sets `data-arrived` on any `[data-stages]` element.
   Capture is needed because these events do not bubble; `imageFallback.ts` uses
   the same trick. On `error` of an `<img>`, `imageFallback` puts the placeholder
   in place, and the spinner is gone (FR-8).
2. **Catches what the listener cannot see.** When an element is added (the
   `MutationObserver` it already has) and is already arrived (`img.complete &&
   naturalWidth > 0`, or `video.readyState >= 2`), it gets `data-arrived` at once.
   This covers a cached image that React loaded while it was still detached, so
   its `load` event never reached `document` (FR-9).
3. **Blur (existing, extended).** The 500 ms on-screen wait, then the tiny copy as
   the element's inline background. The inline `background-image` beats the CSS
   spinner, so the blur replaces the spinner (FR-4). It works for `video[data-tiny]`
   too: "arrived" for a video = `readyState >= 2`, and its event is `loadeddata`.
4. **Starts again on a new address.** The `MutationObserver` also watches the
   `src` attribute (`attributeFilter: ["src"]`). When a `[data-stages]` element
   gets a new `src`, it:
   - removes `data-arrived`;
   - clears the inline blur;
   - observes the element again for the blur.

   **Exception:** if the element now carries `data-img-fallback` (the placeholder
   swap from `imageFallback`), it stays arrived. Otherwise the spinner would come
   back over the placeholder (research R-3, spec edge case "same box gets a new
   address").

`tinyPhoto(src)` is widened so every in-scope large file gets a tiny copy:

- **Images:** an address on the **configured media origin**
  (`getMediaServerBaseUrl()`) with `/image/upload/`. The transform segments are
  dropped. A segment counts as a transform only if every comma part matches a
  known media-server key (`w h c q f b fl so eo vc` + `_`). The rest is the path,
  and the result is `…/image/upload/w_24/f_webp/q_25/<path>`, so the media
  server's ready copy is found.
- **Videos:** an address on the same origin with `/video/upload/` → the address
  without its query + `?target=tiny`. This also covers story-card covers that are
  `…mp4?target=snapshot`.
- **Anything else** (other hosts, app files, `data:`/`blob:`) → `undefined`, so
  no tiny copy (FR-7).

A small helper, `loadingStages(src, size)`, returns the two attributes so each
call site is one spread. It lives in `utils/lateBlur.ts`, which imports only
`utils/mediaUrl.ts` (client-safe; never `utils/server`).

No translation key is needed: the spinner is a decorative background with no
text and no `aria-label`.

## Steps

1. **Spike (R-2), before any call site.** Put the spinner rule on one listing
   photo. With a held network, confirm the SVG background turns in Chromium and
   in WebKit (Playwright WebKit locally; clear `HTTP(S)_PROXY`, use `localhost`).
   If WebKit does not turn it, keep the still drawing there and tell the owner
   before going on. That would be a small FR-2 gap on Safari, and the owner must
   accept it.
2. **`utils/lateBlur.ts`:** widen `tinyPhoto` (images + videos, configured origin
   only, strict transform-segment match); add `loadingStages`; extend
   `installLateBlur` with the arrival marking (1–2), `video` support (3) and the
   restart on a new `src` (4). Keep the inline-script rules written in that file:
   no module-level reads inside `installLateBlur`, no syntax that needs a compiler
   helper.
3. **`public/styles/globals.css`:** add the `[data-stages]:not([data-arrived])`
   spinner rule and its reduced-motion variant. Size and position must not change
   (`background-*` only), as the `img[data-img-fallback]` rule next to it already
   requires.
4. **Call sites — large (spinner + blur), `loadingStages(src, "large")`:**
   - `ListingParts.tsx` — `OnePhoto` (~538); `ColorPhotos` every photo (~626;
     today only the first has `data-tiny`).
   - `ProductPage.tsx` — gallery, every photo (~378; today only the first 2);
     colour tile 70 × 98 (~784).
   - `ProductBuy.tsx` — buy-sheet card photo (~1575).
   - `CheckoutPage.tsx` — bag photos 43 × 64 (~199).
   - `BagPage.tsx` — line photo 80 × 120 (~131).
   - `OrderDetailView.tsx` (~652), `AppOrderDetail.tsx` (~490),
     `OrderReturnPanel.tsx` (~185), `OrderActionSheets.tsx` (~583) — 80 × 120 line
     photos inside the order-details flow.
   - `HomeSections.tsx` — story-card cover (~327).
   - `StorePage.tsx` — store category 100 × 140 (~635).
   - `AppProduct.tsx` — the page video (~370) and the full-screen video player
     (~120).
5. **Call sites — small (spinner only), `loadingStages(src, "small")`:**
   - `ListingParts.tsx` — `StoreMark` both `<img>` (~68, ~83; heights 7–15);
     swatch 22 × 22 (~796).
   - `ProductPage.tsx` — swatch 14 × 14 (~1113).
   - `ProductBuy.tsx` — swatch 14 × 14 (~1053).
   - `OrderListView.tsx` — order thumbs 20 × 30 (~324).
   - `OrderTimelineWidget.tsx` — 14 px high photo (~39).
   - `HomeSections.tsx` — brand logos, height 20 (~622, ~691).
6. **Before committing:** confirm that no in-scope `<img>`/`<video>` has a
   Tailwind `bg-*` class on the element itself. With `important: true`, that
   class would beat both the spinner and the blur.
7. **Browser checks and measurements** on a production build (see Validation
   strategy), then push the branch and run the CI suite.

## Files to change

- `utils/lateBlur.ts` — widen `tinyPhoto`; add `loadingStages`; spinner arrival
  marking, video blur, restart on a new `src` inside `installLateBlur`.
- `public/styles/globals.css` — the spinner rule and its reduced-motion variant.
- `components/DemoApp1/screens/ListingParts.tsx` — `OnePhoto`, `ColorPhotos`,
  `StoreMark`, swatch.
- `components/DemoApp1/screens/ProductPage.tsx` — gallery, colour tile, swatch.
- `components/DemoApp1/screens/ProductBuy.tsx` — buy-sheet photo, swatch.
- `components/DemoApp1/screens/CheckoutPage.tsx` — bag photos.
- `components/DemoApp1/screens/BagPage.tsx` — line photo.
- `components/DemoApp1/screens/OrderListView.tsx` — thumbs (small).
- `components/DemoApp1/screens/OrderDetailView.tsx` — line photo.
- `components/DemoApp1/screens/AppOrderDetail.tsx` — line-menu photo.
- `components/DemoApp1/screens/OrderReturnPanel.tsx` — line photo.
- `components/DemoApp1/screens/OrderActionSheets.tsx` — line photo.
- `components/DemoApp1/screens/OrderTimelineWidget.tsx` — photo (small).
- `components/DemoApp1/screens/HomeSections.tsx` — story-card cover, brand logos.
- `components/DemoApp1/screens/StorePage.tsx` — category photo.
- `components/DemoApp1/screens/AppProduct.tsx` — both product videos.

Not changed: `app/(client)/[lang]/layout.tsx` (it already injects
`LATE_BLUR_SCRIPT`; the export keeps its name), and every protected path.

## Integration surface

- **Components / shared config touched:**
  - the inline script `LATE_BLUR_SCRIPT`, which runs on **every** page of the
    app through the root layout;
  - the global stylesheet `public/styles/globals.css`;
  - the MediaServing delivery routes (`/image/upload/w_24/f_webp/q_25/…` and
    `/video/upload/…?target=tiny`);
  - Cloudflare's media cache rules.
- **Who else depends on them:**
  - `utils/imageFallback.ts` (the same `error` events; its placeholder swap
    changes `src`, which step 4 must not treat as a new photo);
  - the 3 places that use `data-tiny` today;
  - `/demo` (the same `DemoApp1` components, with local pictures: spinner only,
    no tiny copy);
  - search engines (the real `src`/`alt` stay in the HTML, NFR-5).
- **Overlapping flows:**
  - React hydration. The script changes attributes (`data-arrived`, inline style)
    before hydration. `lateBlur` and `imageFallback` already do this. React does
    not put them back, but in dev it may log a hydration warning. Check that the
    production console has no new error.
  - The page-slide view transition and the tap skeletons use the same photo
    addresses (memory `tap-skeleton-matches-page`). The spinner must not show on a
    photo that the skeleton already loaded: FR-9 covers it through the
    "already arrived" check.
- **Ordering / lockstep dependencies:**
  - The MediaServing `?target=tiny` must be live on the configured media host
    **before** the video blur can show. It is live on both servers (checked
    2026-12-01).
  - The CSS rule and the script ship in one commit. A rule without the script
    means a spinner that never ends; a script without the rule means no spinner.
- **What breaks if this is wrong:**
  - A spinner stuck forever on an arrived photo. This is the main risk (cached,
    detached, or reused elements). It shows as a turning mark on top of transparent
    logos, or behind photos as a ring at their edges.
  - A tiny copy downloaded on fast networks (NFR-2), from a wrong wait.
  - A wrong tiny address (the server's ready copy not found, so slow first
    requests), from the transform-segment rule.
  - Layout shift, if a size property sneaks into the CSS rule.

## Tests

**No new tests in this ticket** — owner decision, 2026-12-01 (spec Constraints,
OQ-9), in line with the `ui-migrations` rule of 2026-11-04. Each `AC-n` is proven
by a named browser check at `verify` (see Validation strategy). Search for
existing coverage: `tests/` holds no test for `utils/lateBlur.ts`,
`tinyPhoto`, `data-tiny` or a loading spinner (searched `tests/**` for
`lateBlur|tinyPhoto|data-tiny|LATE_BLUR`).

| AC   | Existing coverage found | Disposition | Test file | Test case / name |
|------|-------------------------|-------------|-----------|------------------|
| AC-1 | none — searched `tests/**` | none — owner: no new tests | — | browser check B-1 |
| AC-2 | none — searched `tests/**` | none — owner: no new tests | — | B-2 |
| AC-3 | none — searched `tests/**` | none — owner: no new tests | — | B-3 |
| AC-4 | none — searched `tests/**` | none — owner: no new tests | — | B-4 |
| AC-5 | none — searched `tests/**` | none — owner: no new tests | — | B-5 |
| AC-6 | none — searched `tests/**` | none — owner: no new tests | — | B-6 |
| AC-7 | none — searched `tests/**` | none — owner: no new tests | — | B-7 |
| AC-8 | none — searched `tests/**` | none — owner: no new tests | — | B-8 |
| AC-9 | none — searched `tests/**` | none — owner: no new tests | — | B-9 |
| AC-10 | none — searched `tests/**` | none — owner: no new tests | — | B-10 (measurements) |
| AC-11 | none — searched `tests/**` | none — owner: no new tests | — | B-11 (place by place) |
| AC-12 | none — searched `tests/**` | none — owner: no new tests | — | B-12 (`curl`, both hosts) |
| AC-13 | none — searched `tests/**` | none — owner: no new tests | — | B-13 |

## Validation strategy

- **Validation profile:** `ui-change` (lint, i18n-parity, typecheck).
- **Profile source:** `pre-existing` (`.claude/project-config.yaml`; not edited).
- **How it runs:** in CI only, by `gh workflow run Tests --ref ticket/media-loading-stages`
  (parity, lint, types, unit). Owner rule: no local test runs on this laptop. The
  unit suite in that run is compared with the baseline on `ui-migrations`
  `7c8a1e436` (run 46594586426: 79 failing tests in 22 files). No new failing
  file may appear.
- **Browser checks** on a local production build (`pnpm build && pnpm start`),
  URLs under `/sy-en/…`, with Playwright scripts outside the repo
  (`C:\Users\DELL\xd-parity\perf\`; never in the tree). Networks are held or
  throttled with route interception and CDP throttling. Reduced motion is ON on
  this machine, so checks run with `reducedMotion: "no-preference"` unless the
  check is about FR-10.
  - **B-1** screenshot of a held photo in `en` and `ar`: drawing, colours, centre.
  - **B-2** hold every media request; every FR-1 place shows the spinner at first
    paint.
  - **B-3** 14 px swatch and 18–20 px logo: the spinner fits inside the box.
  - **B-4** 3G: a large photo shows the tiny copy after about 500 ms, the spinner
    is gone, then only the photo.
  - **B-5** small images: 0 `w_24/f_webp/q_25` requests on every profile.
  - **B-6** a photo from another host: spinner → image, no tiny request.
  - **B-7** product video on 3G: spinner → `?target=tiny` blur → playing video.
  - **B-8** an aborted real file → placeholder, no spinner; an aborted tiny copy →
    the spinner stays until the photo arrives.
  - **B-9** reload with a warm cache: no spinner and no blur; reduced motion ON:
    the spinner is still.
  - **B-10** before (`7c8a1e436`) vs after, production builds, median of ≥ 5 runs
    on no throttle / 4G / 3G: time to the first listing photo and the first
    product photo painted (NFR-1); tiny requests with no throttle on home, store
    and product page = 0 (NFR-2); first-load JS gzip of home, store and product
    (NFR-3). The numbers go into `verify.md`.
  - **B-11** each FR-1 place, one by one, on 3G; chat and stories unchanged.
  - **B-12** `curl` a real product video `?target=tiny` on `media_server` and
    `new-mediav3`: `200`, `image/webp`, under 1 KB.
  - **B-13** layout shift from the stages = 0 (PerformanceObserver
    `layout-shift`); the server HTML of each FR-1 place keeps the real `src` and
    `alt`.
- **Hard stop at verify:** if B-10 misses NFR-1 or NFR-3, `verify` records it as a
  failed AC. It is not argued away.

## Rollback

- The change is one commit on `ticket/media-loading-stages`, merged into
  `ui-migrations` by PR. To roll back: revert that merge. The removed
  `data-stages` attributes and the CSS rule go together, so nothing is left
  half-done.
- MediaServing's `?target=tiny` stays. It is harmless when nothing asks for it.
- Quick kill switch without a revert: delete the CSS spinner rule (no spinner),
  or set `LATE_BLUR_WAIT_MS` very high (no blur). Both are one-line changes.

## Out of scope

- Chat, story circles and the story viewer, profile, wallet, seller dashboard,
  `/demo`-only screens, and every screen not in spec FR-1.
- MediaServing, cf-worker and backend changes.
- New tests, and fixing the 79 old red unit tests (including
  `tests/utils/imageFallback.test.ts`).
- The `getConfiguredImage` object branch that checks `"media_server"` (R-4).
- A `poster` image for the product video.

## Plan ↔ requirement traceability

| Requirement | Plan element | AC |
|-------------|--------------|----|
| FR-1 | Steps 4–5 (call sites) | AC-11 |
| FR-2 | CSS spinner rule + first-paint HTML attribute | AC-1, AC-2 |
| FR-3 | `background-size: auto min(20px, 100%)` | AC-3 |
| FR-4 | Existing 500 ms blur, widened `tinyPhoto`, video support | AC-4, AC-7 |
| FR-5 | Arrival marking (script 1–2) | AC-4, AC-7 |
| FR-6 | `"small"` call sites get no `data-tiny` | AC-5 |
| FR-7 | `tinyPhoto` → `undefined` off the configured origin | AC-6 |
| FR-8 | `error` → arrived; `imageFallback` exception in the restart | AC-8 |
| FR-9 | "Already arrived" check on add | AC-9 |
| FR-10 | Reduced-motion still drawing | AC-9 |
| FR-11 | Precondition, checked live | AC-12 |
| NFR-1..3 | Approach (inline script, no wrapper); B-10 | AC-10 |
| NFR-4, NFR-5 | Background-only CSS; attributes only | AC-13 |
| OQ-4 (deferred) | Answered in **Approach** | — |
