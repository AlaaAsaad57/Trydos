---
ticket: media-loading-stages
stage: implement
mode: standard
status: complete
owner: developer
updated: 2026-12-01
links:
  clickup:
  github:
---

# Implement — media-loading-stages

> Record of what was actually built, following `plan.md`.

Branch: `ticket/media-loading-stages`, cut from a clean `ui-migrations` at
`7c8a1e436` (2026-12-01).

## Spike (plan step 1 + review follow-up F-2) — passed

Script `C:\Users\DELL\xd-parity\perf\spinner-spike.cjs` (outside the repo). It
loads a page with the spinner rule and holds every media request, so nothing
arrives, in Chromium and in WebKit (Playwright 1.x, `webkit-2388`):

| Check | Chromium | WebKit |
|---|---|---|
| the SMIL-animated SVG background turns (two shots 300 ms apart differ) | yes | yes |
| `data-arrived` removes the spinner | yes | yes |
| a held `<video>` shows its background (the spinner) before its first frame (F-2) | yes | yes |
| the video's spinner turns | yes | yes |
| the spinner shows inside a 14 × 14 box | yes | yes |

The WebKit screenshot (`spinner-spike-webkit.png`) shows the light ring and the
purple dot on the held video. A held video without the rule stays empty.
Note: WebKit element screenshots wait for fonts while files are held, so the
spike sets `PW_TEST_SCREENSHOT_NO_FONTS_READY=1`.

## Changes made

- `utils/lateBlur.ts`
  - `tinyPhoto(src)` widened. It now covers any address on the configured media
    origin (`getMediaServerBaseUrl()`, compared by URL origin):
    - images → `/image/upload/w_24/f_webp/q_25/<path>`; leading segments made
      only of media-server settings (`w h c q f b fl so eo vc` + `_`) are dropped;
    - videos → `/video/upload/<path>?target=tiny`;
    - other hosts, relative paths and invalid addresses → `undefined`.
  - `loadingStages(src, "large" | "small")` added. It returns `data-stages`, plus
    `data-tiny` for "large".
  - `installLateBlur` extended. It still keeps the inline-script rules (no
    module-level reads, ES5-only syntax):
    - capture listeners on `document` for `load` / `loadeddata` / `error` set
      `data-arrived` on `[data-stages]` elements;
    - when an element is added and has already arrived (`complete && naturalWidth`,
      or `readyState >= 2` for video), it is marked at once;
    - the blur works for `video[data-tiny]` too (cleared on `loadeddata`), and it
      checks that `data-tiny` did not change while the tiny copy was loading;
    - the `MutationObserver` also watches `src`. A new `src` clears `data-arrived`
      and the blur and checks the element again, **except** when the element
      carries `data-img-fallback` (the placeholder swap).
- `public/styles/globals.css` — after `img[data-img-fallback]`:
  - `[data-stages]:not([data-arrived])` paints the admin spinner (inline SVG
    data URL: ring `#f5f6f8`, dot `#4a31e7`, SMIL rotate 1 s), `no-repeat`,
    `center`, `background-size: auto min(20px, 100%)`;
  - a `prefers-reduced-motion: reduce` variant uses the same drawing with no
    animation.

  Only `background-*` properties are set, so no size or position changes.
- Call sites, `loadingStages(src, "large")` (spinner + blur):
  - `ListingParts.tsx` — `OnePhoto`, and every photo of `SlidingPhotos`
    (was: first photo only);
  - `ProductPage.tsx` — every gallery photo (was: first 2), colour tile;
  - `ProductBuy.tsx` — buy-card photo;
  - `CheckoutPage.tsx` — bag photos;
  - `BagPage.tsx` — `ItemPhoto`;
  - `OrderDetailView.tsx` — `ItemRow`; `AppOrderDetail.tsx` — line-menu photo;
    `OrderReturnPanel.tsx`, `OrderActionSheets.tsx` (`HiddenCard`) — line photos;
  - `HomeSections.tsx` — `StoryCard` cover;
  - `StorePage.tsx` — `Categories` photo;
  - `AppProduct.tsx` — `VideoOverlay` video and the page video.
- Call sites, `loadingStages(src, "small")` (spinner only):
  - `ListingParts.tsx` — both `StoreMark` `<img>`, `SwatchPicker` swatch;
  - `ProductBuy.tsx` — `SizeSheetBody` swatch (14 px);
  - `OrderListView.tsx` — `OrderListCard` thumbs (20 × 30);
  - `OrderTimelineWidget.tsx` — `MiniThumb`;
  - `HomeSections.tsx` — both brand-logo `<img>` (`BrandCardContents`, height 20).

## Changes prepared (uncommitted)

The 16 files of `plan.md > Files to change`, and no other file:

- `utils/lateBlur.ts`, `public/styles/globals.css`
- `components/DemoApp1/screens/`: `ListingParts.tsx`, `ProductPage.tsx`,
  `ProductBuy.tsx`, `CheckoutPage.tsx`, `BagPage.tsx`, `OrderListView.tsx`,
  `OrderDetailView.tsx`, `AppOrderDetail.tsx`, `OrderReturnPanel.tsx`,
  `OrderActionSheets.tsx`, `OrderTimelineWidget.tsx`, `HomeSections.tsx`,
  `StorePage.tsx`, `AppProduct.tsx`

## Deviations from plan

- **`ProductPage.tsx` ~1113 left unchanged.** The plan (step 5) called it a
  "swatch 14 × 14". It is `Avatar`, the 14 px reviewer avatar. Avatars are not in
  spec FR-1, so it gets no stages. Research labelled it wrong; scope did not grow.
- **Plan step 6 (no Tailwind `bg-*` on a staged element):** checked by reading
  each changed tag. None has a `bg-*` class on the element itself. (Parents with
  a background, e.g. `CheckoutPage` `<li>` `background: C.card`, do not affect
  the element's own background.)
- Line endings: `utils/lateBlur.ts` was rewritten and saved with CRLF, like the
  rest of the tree.

## Tests written

No new tests — owner decision, 2026-12-01 (`spec.md > Constraints`,
`plan.md > Tests`). Each `AC-n` is proven by a browser check at `verify`.

| AC   | Test file | Test case | Disposition carried out |
|------|-----------|-----------|-------------------------|
| AC-1 … AC-13 | — | browser checks B-1 … B-13 (`plan.md > Validation strategy`) | none — owner: no new tests |

## Findings — confirmed bugs, out of scope

none

## Validation run during implementation

- Spike (Chromium + WebKit): passed, see above.
- `eslint` on the 15 changed `.ts`/`.tsx` files: 0 errors, 1 old warning
  (`OrderDetailView.tsx:462`, `i18next/no-literal-string`, a line this change
  did not touch).
- `pnpm build` (production, includes the TypeScript check): passed, 0 TS errors.
  The first try failed only on a stale `.next/dev/types/validator.ts` left by an
  old `next dev` run on `development` (it named `/navigation`, `Bank-Cards`).
  `.next/dev` is generated and gitignored; it was deleted and the build passed.
- **Fix found by the browser checks (inside a planned file):** some story covers
  are stored with a doubled slash (`…ramaaz.dev//image/upload/…`), so
  `tinyPhoto` found no tiny copy for them. `tinyPhoto` now collapses a leading
  doubled slash. Re-checked: such a cover gets
  `…/image/upload/w_24/f_webp/q_25/stories/<file>`.
- Browser checks on the production build (`next start`, `/sy-en`; script
  `C:\Users\DELL\xd-parity\perf\stages-check.cjs`, guest with `country=sy`,
  `lang=en` cookies). Results, 2026-12-01:
  - **B-2** every media file held: listing 16 of 16 on-screen staged elements show
    the spinner, all turning; product 4 of 4. WebKit listing 16 of 16, turning.
  - **B-1** screenshots en + ar (`stages-held-listing*.png`).
  - **B-3** smallest staged box on screen 20 × 20 (listing swatch); the 14 px
    case passed in the spike.
  - **B-4** 3G listing: 13 large seen, blur shown on 6 (all before the photo), 0
    left without arrival after 25 s. Product (3G): its photos arrived before
    500 ms on screen, so no blur (correct by the slow-only rule). Home covers:
    the same on 3G; with only the covers delayed 6 s, the tiny copies were
    requested for the 2 media-server covers on screen.
  - **B-5** small elements with `data-tiny`: 0. Tiny requests not owned by a large
    element: 0 (listing 9 of 9, product 3 of 3 owned).
  - **B-6** large elements off the media origin with `data-tiny`: 0 (a real
    Cloudinary story cover has none).
  - **B-7** product video (`/sy-en/products/Anwar-Smart-Solar-Carport--Charging-System-2730`):
    3G — spinner at 5.5 s, `?target=tiny` blur at 10.9–14.3 s, video data at
    ~29.8 s, blur cleared at arrival. With only the video held: the blurred tiny
    copy is visible on the floating video card, then the real frame
    (`stages-video-visible-page.png`, `stages-video-arrived.png`).
  - **B-8** every real photo aborted: 18 of 18 show the placeholder, 0 spinners,
    0 blur. Tiny copies aborted, photos 4 s late: 14 of 14 keep the spinner at
    1.5 s, then 14 of 14 arrive with 0 spinners left.
  - **B-9** warm reload: 18 of 18 loaded, 0 still marked as not arrived. Reduced
    motion: 16 spinners, 0 turning.
  - **B-11** home 30 staged (9 large, 21 small), listing 44 (20/24), product 6
    (4/2) plus the product video. Bag, checkout and orders need a signed-in
    shopper with data: **not checked in the browser yet.**
  - **B-12** real product video `?target=tiny`: `media_server` and `new-mediav3`
    both `200`, `image/webp`, 128 B, `immutable`, `X-Cache: HIT`.
  - **B-13** layout shift from staged elements: 0.0000 on listing, product, home
    (3G). Server HTML: home 21, listing 44, product 6 staged `<img>`, none missing
    `src` or `alt`.
- **B-10 / F-1 (speed, before vs after): not finished.** "After" numbers so far
  (median of 5, ms to the first photo):

  | Page | no throttle | 4G | 3G |
  |---|---|---|---|
  | listing | 2649 | 2374 | 8202 |
  | product | 1320 | 1969 | 4005 |

  NFR-2: home, no throttle, tiny requests 0. The run was stopped by the system
  (low memory) before the store/product NFR-2/3 rows and F-1. The "before"
  build (`7c8a1e436`) is not measured yet.
- CI suite on the branch: not run yet (needs a push; `implement` does not push).

## Rework after `verify` (2026-12-01, attempt 2)

`verify` failed AC-10 (`verify.md`). This run answers its rework list. The only
code change is inside a planned file (`utils/lateBlur.ts`). The diff is still
the same 16 files: `16 files changed, 232 insertions(+), 45 deletions(-)`.

1. **NFR-3, fixed.** `LATE_BLUR_SCRIPT` is now built inside a function call
   marked `/* @__PURE__ */`. Before, the bundler had to keep the `toString()`
   call, and with it all of `installLateBlur`, in every client chunk that
   imports `loadingStages`. Now it drops both from bundles that never read
   `LATE_BLUR_SCRIPT`. The export name and its value are unchanged, so the root
   layout (not in the plan) needs no edit.
   - Build (`pnpm build`, exit 0, log `build-stages-rework.log`): client chunks
     containing `__trydosLateBlurInstalled`: **0** (before the change: 2). The
     server output still has it, for the HTML.
   - Quick check (`stages-quick.cjs`): the listing HTML carries the script, it
     installs, and 44 of 44 loaded staged elements carry `data-arrived`.
   - Script bytes on the wire (`stages-check.cjs measure rework`) against
     `before`: listing **+593 B**, product **+626 B** (limit +1 KB). Home
     −14.8 KB. That drop is too large to come from this change: the page loaded
     a different set of late chunks in that run.
   - Deviation from the plan's wording: the plan named no technique for keeping
     the inline script out of the client bundle. The `@__PURE__` mark is the
     smallest change that does it inside a planned file.
2. **NFR-2, diagnosed. No code change.** Script `stages-nfr2.cjs`, listing,
   no throttle, 8 loads: 5 loads asked for 0 tiny copies.
   - In 2 loads (9 requests each), each tiny copy was asked for while its real
     photo was **still downloading** (resource timing). Those photos took
     0.6–1.5 s. That is the owner's slow-only rule working on a slow moment of
     this connection.
   - In 1 load (8 requests), the photo bytes had arrived (0.5–0.8 s), but the
     page had not marked them yet when the 500 ms wait ended. The likely cause
     is a busy main thread. Cost: 8 × about 200 B.
   - **Fast media** (`FAST=1`: each media file fetched once, then answered from
     memory): listing, home and product, 5 loads each: **0** tiny requests in
     all 15.
   - The full run `measure rework`: home 0, listing 0, product 0.
3. **NFR-1: not judged here.** In the `measure rework` run, long-task time on
   the listing doubled by itself (1150–1227 ms; before 450–826 ms), and 2 of 5
   no-throttle listing loads timed out. The machine was busy: the other session
   was running `dotnet test`. Those NFR-1 numbers cannot judge the change. They
   are kept in `stages-measure-rework.log`. `verify` must measure before and
   after **in turns** on a quiet machine. That needs both builds at the same
   time, for example the before commit in a second folder on another port.
4. **AC-11 checkout:** unchanged. It needs an item in the test shopper's bag,
   which is a staging write the owner decides on.

State after this run: `.next` holds the **rework** build. No server is
running. Nothing is committed or pushed.

## Rework 2 after `verify` run 2 (2026-12-01, attempt 3): owner decision, no code change

`verify` run 2 failed one row of AC-10. NFR-1, listing on 3G: the first photo
came **+273 ms** later, and the limit is +237 ms (11 rounds, before and after
in turns). The measured cause is the blur on the 5 store-category photos that
are on screen at the top of the listing (100 × 140 px, so "large"). Their tiny
requests start while the first product photo is still downloading.

The owner was offered three ways (`verify.md > What implement must do`):
categories spinner-only, holding the blur while the high-priority photo
loads, or accepting the cost.

- **Owner decision, 2026-12-01: "Accept the 273 ms".** The category photos keep
  the blur. NFR-1 gets an owner exception for one row only: **listing, 3G, up to
  +273 ms as measured** in `verify.md` run 2. Every other NFR-1 row keeps the
  spec's limit (+50 ms or +5 %).
- **No code change** in this run. The working tree is the build that `verify`
  run 2 measured: the same 16 files, `16 files changed, 232 insertions(+),
  45 deletions(-)`.
- `spec.md` was not edited. The approved spec stays as it is. This section and
  `verify.md` carry the exception and quote the decision.

State: `.next` = this build. The before build is parked outside the repo
(`C:\Users\DELL\xd-parity\builds\.next-before`). No server is running. Nothing
is committed or pushed.

## Left for `verify`

These are checks from `plan.md > Validation strategy`; the planned change itself
is complete.

- **B-10 / F-1:** finish the "after" rows (store/product NFR-2/3, F-1 long tasks)
  and measure the "before" build `7c8a1e436` with the same script
  (`stages-check.cjs measure before`). Run one heavy job at a time: on
  2026-12-01 the system stopped the server and the measurement for low memory.
- **B-11 bag / checkout / orders:** needs a signed-in test shopper with a bag and
  an order.
- **CI** (`ui-change` profile: parity, lint, types; plus the unit suite) on the
  pushed branch, against the baseline of 79 old failing tests in 22 files.
- Plan step 7 says "push the branch and run the CI suite". `implement` may not
  push (IM-9), so that part moves to `verify` / `/wf:publish-pr`.
