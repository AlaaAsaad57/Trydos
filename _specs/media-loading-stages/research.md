---
ticket: media-loading-stages
stage: research
mode: standard
status: complete
owner: ai_agent
updated: 2026-12-01
links:
  clickup:
  github:
---

# Research — media-loading-stages

> Read-only phase. **No implementation is allowed in this command.**

## Goal

Show photos and videos in stages that follow the network speed: a spinner,
then (for product photos and videos) a blurred tiny copy, then the real file.
A fast network must see none of the stages, and nothing may get slower.

## Correction to intake

`intake.md > Facts found before intake` says "No screen uses the tiny copy
today". That was checked on `development`. **On `ui-migrations` a blur stage
already exists** (see "What already exists" below). This ticket builds on it.

## Owner decisions given during research (2026-12-01)

- **D-1 Small images:** logos, brand marks and other small images get **spinner
  → real image**, with no blur. The owner wrote "30px>". This record reads it as
  "30 px or smaller". `spec` must confirm the exact size rule (OQ-2).
- **D-2 Product photos:** **spinner → blur → photo**.
- **D-3 Videos:** they get a tiny blurred copy too. The media server will make
  it (a new `?target=` variant). That work is in the MediaServing repository, not
  here (see "Dependency on MediaServing").
- Earlier decisions stay: the admin dashboard `Spinner`, dot colour `#4a31e7`
  everywhere, base branch `ui-migrations`.

## What already exists on `ui-migrations`

### The slow-only blur — `utils/lateBlur.ts`

- Added in `0dd33f744` (Phase 1 speed work) and tuned in `b0588ce9c`. It follows
  the owner's rule of 2026-11-05: **"blur only on slow internet, not for all
  users"**.
- It does not measure the network (Safari cannot). An `IntersectionObserver`
  starts a timer when a photo comes on screen. If the photo has not arrived
  after `LATE_BLUR_WAIT_MS = 500` ms, the script loads the tiny copy and sets it
  as the **CSS background of the same `<img>`**. The real photo paints over it.
  On `load` the background is cleared.
- It ships as an **inline `<script>`** from `app/(client)/[lang]/layout.tsx:245-248`,
  right after the broken-image script. So it costs the JS bundle nothing, and it
  runs before React on a slow network.
- Opt-in per photo: `data-tiny={tinyPhoto(src)}`. `tinyPhoto` builds
  `<…>/upload/w_24/f_webp/q_25/<path>` and only works for addresses that have a
  `…/so_0/` transform. Other addresses get `undefined` (no blur).
- It is used in 3 places only:
  - `components/DemoApp1/screens/ListingParts.tsx:540` — `OnePhoto` (a card colour
    with one photo);
  - `ListingParts.tsx:629` — the first photo of a card colour slider;
  - `components/DemoApp1/screens/ProductPage.tsx:380` — the first 2 product photos.
- Measured on 2026-11-05 (memory `new-pages-perf-findings`): fast, 4G and slow
  4G sent **0** tiny requests; 3G showed the blur after 292-556 ms.
- **No unit test** covers `utils/lateBlur.ts` (no `tests/utils/lateBlur.test.ts`).

### The broken-image fallback — `utils/imageFallback.ts`

- An inline capture-phase `error` listener. A failed remote `<img>` gets an
  inline placeholder `src` and `data-img-fallback`. `public/styles/globals.css:413`
  draws it with `object-fit: contain` and a `#f0f0f0` background.
- The placeholder fires `load`, so the blur's `load` handler clears the blur.
  A new spinner stage must also end on `load` **and** on this swap.

### Global image CSS — `public/styles/globals.css:390-399`

`img { object-fit: cover !important; display: block; color: transparent; … }`.
`color: transparent` hides the alt text while a photo loads, so a background
painted on the `<img>` box is visible during the wait. Tailwind runs with
`important: true` (memory `tailwind-important-inline-styles`): a `bg-*` class on
an `<img>` would beat the inline background that `lateBlur` sets.

### Spinners in the app today

- `components/global/Spinner.tsx` (+ `styles/spinner.css`) — an older 15 px
  spinner. `components/Home/Stories/StoryViewer.tsx:278,465` shows it on black
  while a story loads.
- The new spinner comes from `trydos-admin-dashboard/src/ui/Feedback.tsx`
  (`Spinner`): a 20 × 20 SVG, ring `#f5f6f8`, dot `#4a31e7`, Tailwind
  `animate-spin`. The storefront already uses `animate-spin` in 8 component
  files, so no new keyframes are needed for a React spinner.

## Where photos and videos are drawn on `ui-migrations`

- 169 files under `app/` and `components/` draw an `<img>` or `next/image`
  (`development` has 249). 32 of them are in `components/DemoApp1/` (the new
  screens).
- **Product photos** (D-2 target):
  - listing cards — `ListingParts.tsx` (`OnePhoto`, `ColorPhotos`);
  - product page gallery — `ProductPage.tsx:378`;
  - colour tiles — `ProductPage.tsx:784` (`color.tile`, 70 px wide);
  - bag / checkout photos — `CheckoutPage.tsx` (`BagPhotos`), `BagPage.tsx`;
  - order screens — `OrderListView.tsx`, `OrderDetailView.tsx`, `AppOrderDetail.tsx`.
- **Other media photos:** home covers and story avatars (`HomeSections.tsx:327,384`),
  store categories (`StorePage.tsx:635`), product video poster
  (`ProductScreen.tsx:217`), chat photos (`chat/messages.tsx`).
- **Small images** (D-1 target): store marks `ListingParts.tsx:68,83`
  (`StoreMark`, height `h`), brand logos `HomeSections.tsx:622,691`, swatches
  `ProductPage.tsx:1113` and `ProductBuy.tsx:1053` (14 × 14).
- **Videos:** product video `AppProduct.tsx:120,370` (`getVideoUrl(…)`, autoplay,
  no `poster`), stories `StoryViewer.tsx:365` (`?target=story`, own loader), chat
  `chat/messages.tsx:471`, `chat/ExtraSheets.tsx:221`.

## Media server facts (read in `../../MediaServing`, HEAD `6f27693`)

- Image tiny copy: `src/services/tinyPreview.js`, made at upload and by
  `pnpm preprocess-images`. Key = the exact `w_24/f_webp/q_25` params.
- **Videos ignore URL transforms.** `handleVideo` (`src/api/transform.js:709`)
  serves only fixed `?target=` variants: `snapshot`, `webp` (720 px poster),
  `preview`, `story`, `story-fallback`, or none (`full`). **There is no tiny
  video copy today.**
- The poster is made in 4 places: `gatedUpload.js:91-110`, `upload.js:272-282`
  and `:427-437`, `videoPreprocessor.js:189-200` (worker/backfill). On demand,
  `transform.js:1004-1006` makes it from the **whole original video**.
- Cloudflare: the `/video/upload/*` cache rule keeps the query string in the
  cache key (`cf-worker/infra/cache.tf`, rule 2), so a new `?target=` value gets
  its own cache entry with no Cloudflare change.

## Dependency on MediaServing (D-3)

The video blur needs a new `?target=tiny` variant in MediaServing. That repo
runs its own workflow (Engineering Workflow v1, `ticket/<slug>` from `main`, see
its `CLAUDE.md`). This ticket must not change MediaServing. `spec` decides
whether the video blur waits for that change, or ships later behind it (OQ-5).

## Relevant directories

- `utils/` — `lateBlur.ts`, `imageFallback.ts`, `tinyUtils.tsx` (`GetImageUrl`,
  `getVideoUrl`), `functions.tsx` (`getConfiguredImage`), `mediaUrl.ts`.
- `components/DemoApp1/screens/` — the new screens that draw most photos.
- `components/DemoApp1/chat/` — chat photos and videos.
- `components/Home/Stories/` — story viewer and its loader.
- `app/(client)/[lang]/layout.tsx` — where the inline scripts are injected.
- `public/styles/globals.css` — global `img` rules.
- `tests/utils/`, `tests/components/` — unit tests, mirroring the source paths.

## Relevant config files

- `next.config.ts` — `images.unoptimized: true`. Protected path; this ticket
  should not need it.
- `vitest.config.*` — project `unit`, `environment: 'jsdom'`, setup
  `tests/setup.ts`.
- `public/translations/translations.{ar,tr,ku}.js` — a spinner `aria-label`
  ("Loading") needs keys here if used.

## Possibly affected services

- **MediaServing** — every new stage request (tiny copy) hits it. Images already
  have the copy; videos need the new target (D-3).
- **Cloudflare** — serves the tiny copies; Smart Tiered Cache is on since
  2026-12-01. `cf-worker/infra/main.tf` still lacks `new-mediav3.ramaaz.dev`
  (dashboard-only change).
- No core or gateway backend change.

## Test / validation commands available (not run here)

- `pnpm test:run` — unit suite (Vitest, project `unit`).
- `pnpm lint` — ESLint, includes the i18n key check.
- `pnpm lint:i18n-parity` — ar/tr/ku keys in step.
- `pnpm knip` — unused files and exports.
- `pnpm build` — production build (needed for speed measurements).
- `gh workflow run Tests --ref <branch>` — the unit suite in CI (the way
  `ui-migrations` work is tested, because the laptop is low on memory).
- Speed probes from earlier work: `C:\Users\DELL\xd-parity\perf\` (e.g.
  `lateblur2.cjs` measured the slow-only blur on 4 network speeds).

**Test layout:** tests live in `tests/`, mirroring the source path
(`utils/imageFallback.ts` → `tests/utils/imageFallback.test.ts`). Files end in
`.test.ts` / `.test.tsx`. Runner: Vitest, jsdom. No expected-failure marker is
used in the unit suite (Vitest's `it.fails` exists but appears nowhere).
jsdom lacks `IntersectionObserver` (memory `unit-suite-jsdom-gaps`): a test of
`installLateBlur` must stub it.

## Risks and unknowns

- **R-1 Spinner cost on many photos.** A listing shows 20+ cards. Many spinners
  turning at once cost CPU on a weak phone. The wait before the spinner shows
  keeps this to slow networks only. It still needs a measurement.
- **R-2 A spinner inside the `<img>` box.** The existing blur needs no extra DOM.
  A spinner drawn as the `<img>`'s background (an animated SVG data URL) would
  keep that. Unknown: whether Safari animates a CSS animation inside an SVG used
  as a background image. Needs a spike.
- **R-3 Reused nodes.** `lateBlur` observes each `<img>` once. A slider or list
  that keeps the node and changes `src` gets no second stage.
- **R-4 `getConfiguredImage` object branch** (`utils/functions.tsx:122`) still
  checks `"media_server"`. A photo given as `{ file_path }` on another host is not
  sized, so it has no `so_0` and `tinyPhoto` returns nothing. Out of scope; noted.
- **R-5 Old Cloudflare entries.** Memory `new-pages-perf-findings` (2026-11-05):
  some old `.jfif` tiny addresses were cached full size by Cloudflare and needed a
  purge. Not re-checked here.
- **R-6 Reduced motion.** This machine runs `prefers-reduced-motion: reduce`. The
  admin `Spinner` turns regardless.
- **R-7 Test rule clash.** The `ui-migrations` owner rule (2026-11-04: no new
  tests, no local runs) against the repository CLAUDE.md (tests for new
  behaviour). Unresolved.

## Open questions

| ID | Question | Why it matters |
|------|----------|----------------|
| OQ-1 | Which screens and photos are in scope for this ticket: only the product-photo places listed above, or every remote image (home covers, store categories, chat, orders, stories)? | Sets the size of the change. Today only 3 places opt in to the blur. |
| OQ-2 | What exactly is "small" for D-1? Drawn height ≤ 30 px, or both sides ≤ 30 px? Does a 20 px spinner shrink to fit a 14 px swatch or an 18 px logo? | The admin spinner is 20 × 20; it does not fit inside a 14 px or 18 px box. |
| OQ-3 | When does the spinner appear? At once, after ~200 ms, or at the same 500 ms mark as the blur? And for product photos, does the spinner hand over to the blur, or show on top of it until the photo comes? | The owner wants nothing extra on a fast network. The blur already uses 500 ms. |
| OQ-4 | How is the spinner drawn: inside the existing inline script as the `<img>` background (no DOM change, no JS bundle, R-2 unknown), or as a React wrapper with an extra element, like the admin `PhotoTile`? | Changes cost, DOM shape, and which files change. |
| OQ-5 | Videos (D-3): does this ticket wait for the MediaServing `?target=tiny` change, or ship spinner → video now and add the blur when the target is live? Do product videos also get a `poster`? | Cross-repo order of work. |
| OQ-6 | Does the story viewer switch from its old `components/global/Spinner` to the new admin spinner? | Two spinner styles would live side by side. |
| OQ-7 | Reduced motion: does the spinner turn under `prefers-reduced-motion: reduce`? | Accessibility; R-6. |
| OQ-8 | How is "no slower" proven: time to the real photo on a production build, on fast / 4G / 3G, before and after, with the `xd-parity/perf` scripts? | Gives the owner's limit a measurable AC. |
| OQ-9 | Which test rule applies to this ticket (R-7)? | `plan.md > Tests` must declare tests or record the owner's exception. |

## Notes

- No code was changed during research.
- No observability runtime configs were modified.
- MediaServing and cf-worker were read only.
