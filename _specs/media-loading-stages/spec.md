---
ticket: media-loading-stages
stage: spec
mode: standard
status: complete
owner: developer
updated: 2026-12-01
links:
  clickup:
  github:
---

# Spec — media-loading-stages

> Define *what* must be true when done. **No implementation details, no file
> names, no code.**

## Feature Name

Staged loading for photos and videos (spinner → blur → real file).

## Business Goal

On a slow network a shopper today sees empty boxes until each photo arrives, so
the store looks broken or frozen. With staged loading every box shows at once
that something is coming, and large photos show a blurred preview before the
real photo. The owner's limit: the real photo must not arrive later than today,
and the app must not get heavier.

## User Story

> As a shopper on a slow network, I want each photo or video box to show a
> loading spinner at once, then a blurred preview of large photos and videos,
> and then the real file, so that I can see the store is working and what is
> coming.

## Definitions

- **In-scope image / video:** an image or video drawn in one of the places listed
  in FR-1.
- **Large image:** an in-scope image drawn **more than 30 px high**.
- **Small image:** an in-scope image drawn **30 px high or less** (owner,
  2026-12-01: "Height ≤ 30 px").
- **Our media server:** the media hosts the app is configured to use (today
  `media_server.ramaaz.dev` and `new-mediav3.ramaaz.dev`).
- **Tiny copy:** the media server's blurred-looking small copy of a file: the
  24 px wide webp copy of an image, or the new `?target=tiny` copy of a video.
- **On screen:** at least part of the box is inside the visible page area.
- **Arrived:** the browser can paint the real file (an image has decoded size;
  a video can show its first frame).

## Functional Requirements

- **FR-1 Scope (owner, 2026-12-01).** The stages apply in these places on the
  `ui-migrations` screens, and nowhere else in this ticket:
  - product photos on listing / store cards (every photo of every colour);
  - product page gallery (every photo) and colour tiles;
  - bag and checkout product photos;
  - order screens product photos (list, details);
  - home covers;
  - store categories;
  - store marks, brand logos and colour swatches (small images);
  - the product video.
- **FR-2 Spinner.** Every in-scope image or video that has not arrived shows the
  spinner **from its first paint** (owner: "At once"). The spinner is the admin
  dashboard design: a light ring `#f5f6f8` with a gap and one dot in brand purple
  `#4a31e7`, turning, centred in the box.
- **FR-3 Spinner size.** The spinner is 20 × 20 px. In a box less than 20 px high
  or wide it shrinks to fit inside the box.
- **FR-4 Blur stage (large images and videos only).** If a large image or the
  product video from our media server is on screen and has not arrived **500 ms**
  after it came on screen, the tiny copy is requested. When the tiny copy is
  ready (and the real file still has not arrived), the blurred tiny copy fills
  the box and the spinner is no longer shown.
- **FR-5 Real file.** When the real file arrives, it is shown and the spinner and
  the blur are no longer visible, at any stage.
- **FR-6 Small images.** Small images go spinner → real image. They never request
  a tiny copy.
- **FR-7 Other hosts.** An in-scope image or video that is not on our media
  server goes spinner → real file. It never requests a tiny copy.
- **FR-8 Failure.** If the real file fails, the existing broken-image placeholder
  is shown, and neither the spinner nor a blur stays visible. If the tiny copy
  fails, the spinner stays until the real file arrives (or fails).
- **FR-9 Already loaded.** A file that has arrived by its first paint (for
  example from the browser cache) shows no spinner and no blur.
- **FR-10 Reduced motion.** With `prefers-reduced-motion: reduce`, the spinner is
  shown but does not turn.
- **FR-11 Both media servers.** The video tiny copy is answered by both media
  servers (`?target=tiny`). (A precondition owned by MediaServing; see
  Constraints.)

## Non-Functional Requirements

- **NFR-1 Real file not later.** On a production build, the time until the real
  photo is painted (first listing card photo, first product-page photo) is not
  worse than before this change by more than 50 ms or 5 % (the larger), median of
  at least 5 runs, on 3 network profiles: no throttle, 4G, and 3G.
- **NFR-2 No extra bytes on a fast network.** With no throttle, loading home, a
  store listing and a product page requests **no** tiny copy.
- **NFR-3 App weight.** First-load JavaScript (gzip) of home, store and product
  pages grows by at most 1 KB each.
- **NFR-4 No layout shift.** No stage changes the size or position of any box
  (layout shift from this change = 0).
- **NFR-5 Search engines.** The real file address and its alt text stay in the
  server HTML of every in-scope image.

## Constraints

- Base branch and PR target: `ui-migrations` (owner, 2026-12-01).
- **No new tests** in this ticket (owner, 2026-12-01; the `ui-migrations` rule of
  2026-11-04). Old red tests are listed, not fixed. Checks are done in a browser
  on a production build, and the existing unit suite runs only in CI.
- No change to protected paths (`proxy.ts`, `next.config.ts`, instrumentation,
  Sentry config, `.github/workflows/**`).
- No change in MediaServing, cf-worker or any backend in this ticket. The video
  `?target=tiny` is MediaServing's work: the owner reports it is deployed on both
  servers (2026-12-01). Checked live on 2026-12-01: `new-mediav3` accepts it;
  `media_server` returned Cloudflare 502 for every uncached request at that time
  (origin unreachable), so it is **unconfirmed** there. FR-11 must be confirmed
  before `verify`.
- Every user-visible or assistive text (for example a spinner label) uses a
  translation key in `ar`, `tr` and `ku`.
- No new runtime dependency.
- Names follow the repository's stack-agnostic naming rule.
- Keep the owner's 2026-11-05 rule: the blur appears only on a slow network (the
  500 ms wait in FR-4).

## Edge Cases

- **Fast network:** the spinner may show for a moment before the photo (accepted
  by the owner when choosing "At once"). No tiny copy is requested (NFR-2).
- **Image from the browser cache:** no spinner, no blur (FR-9).
- **Photo below the fold (lazy):** its 500 ms wait starts only when it comes on
  screen.
- **Slider photos shown on swipe:** a photo that comes on screen later follows the
  same stages from that moment.
- **Same box gets a new address** (a list or slider reusing a box for another
  photo): the stages start again for the new address.
- **Transparent images** (logos, PNG cut-outs): after arrival no spinner or blur
  shows through the transparent parts.
- **Real file fails:** placeholder, no spinner, no blurred placeholder (FR-8).
- **Tiny copy fails or is missing** (old upload never backfilled): spinner stays
  until the real file (FR-8).
- **Real file arrives before the tiny copy:** the tiny copy is never shown.
- **Very small boxes** (14 px swatch): the spinner fits inside (FR-3).
- **Right-to-left pages** (`ar`, `ku`): the spinner is centred the same way.
- **Video with no tiny copy** (other host, or the target not answered): spinner →
  video.

## Research Questions Resolved

| OQ   | Answer | Lands in |
|------|--------|----------|
| OQ-1 | Shopping screens (listing/store cards, product page gallery + colour tiles, bag/checkout, orders) **plus home covers and store categories**, small images (store marks, brand logos, swatches) and the product video. Chat, stories and other screens are not in this ticket. Owner, 2026-12-01. | FR-1, AC-11, Out of Scope |
| OQ-2 | Small = drawn **height ≤ 30 px** (owner). The 20 px spinner shrinks to fit a smaller box. | Definitions, FR-3, FR-6, AC-3, AC-5 |
| OQ-3 | The spinner shows **at once** (owner). The blur keeps the 500 ms slow-only wait. When the blur shows, it replaces the spinner. | FR-2, FR-4, AC-2, AC-4 |
| OQ-4 | **Deferred to `plan`:** how the spinner is drawn (inside the existing inline script as the box background, or as a component with its own element). It is an approach question. | Open Questions (OQ-4) |
| OQ-5 | The owner reports the MediaServing `?target=tiny` is deployed on both servers, so the video blur ships **in this ticket**. Live check: confirmed on `new-mediav3`; `media_server` unreachable at check time. No new `poster` is added to the product video. | FR-4, FR-11, Constraints, AC-7, AC-12 |
| OQ-6 | Stories are out of scope (OQ-1), so the story viewer keeps its current spinner. | Out of Scope |
| OQ-7 | Default chosen here, open to change at review: with reduced motion the spinner is shown **still** (not turning). | FR-10, AC-9 |
| OQ-8 | Measured on a production build with browser scripts: time to real photo on no throttle / 4G / 3G, median of ≥ 5 runs, before vs after; plus tiny-copy request count and first-load JS size. | NFR-1, NFR-2, NFR-3, AC-10 |
| OQ-9 | **No new tests** (owner, 2026-12-01). | Constraints |

## Open Questions

- **OQ-4** (deferred to `plan`): how the spinner is drawn and how it hands over to
  the existing slow-only blur, within NFR-3 and NFR-4.

## Acceptance Criteria Mapping

| ID   | Acceptance criterion | Maps to requirement |
|------|----------------------|---------------------|
| AC-1 | The spinner matches the admin dashboard design: 20 × 20 px, ring `#f5f6f8` with a gap, one `#4a31e7` dot, turning, centred in the image box (in `en` and `ar`). | FR-2 |
| AC-2 | With the network held (the real file not yet answered), every in-scope image and the product video shows the spinner from its first paint. | FR-2, FR-1 |
| AC-3 | In a box under 20 px (for example a 14 px swatch, an 18 px logo) the spinner fits fully inside the box. | FR-3 |
| AC-4 | On a 3G profile, a large image from our media server that is on screen and not arrived after 500 ms shows its blurred tiny copy, and the spinner is no longer visible. When the real photo arrives, only the real photo is visible. | FR-4, FR-5 |
| AC-5 | A small image (≤ 30 px high) never requests a tiny copy, on any network profile; it goes spinner → image. | FR-6 |
| AC-6 | An in-scope image from a host that is not our media server goes spinner → image and requests no tiny copy. | FR-7 |
| AC-7 | The product video shows the spinner, then (on 3G, not arrived after 500 ms) its `?target=tiny` blur, then the playing video; at the end no spinner or blur is visible. | FR-4, FR-5, FR-11 |
| AC-8 | When the real file fails, the broken-image placeholder is visible and no spinner or blurred placeholder is visible. When only the tiny copy fails, the spinner stays until the real file arrives. | FR-8 |
| AC-9 | A file already in the browser cache at first paint shows no spinner and no blur. With `prefers-reduced-motion: reduce` the spinner is visible and does not turn. | FR-9, FR-10 |
| AC-10 | Production-build measurements meet NFR-1 (time to real photo), NFR-2 (0 tiny requests with no throttle on home, store listing, product page) and NFR-3 (first-load JS gzip +≤ 1 KB on home, store, product). The numbers are recorded in `verify.md`. | NFR-1, NFR-2, NFR-3 |
| AC-11 | Every place listed in FR-1 shows the stages (checked one by one in a browser on a throttled network); chat and stories are unchanged. | FR-1 |
| AC-12 | Both media servers answer `?target=tiny` for a real product video with `200`, `image/webp`, under 1 KB. | FR-11 |
| AC-13 | No box changes size or position across the stages (layout shift from this change = 0), and each in-scope image keeps its real address and alt text in the server HTML. | NFR-4, NFR-5 |

## Out of Scope

- Chat photos and videos, story circles and the story viewer (and its spinner),
  profile, wallet, seller dashboard, and any other screen not in FR-1.
- The old screens on `development`.
- Any MediaServing, cf-worker (Terraform) or backend change. The backend base64
  blur ("Option B") is not part of this ticket.
- Fixing old red unit tests, including `tests/utils/imageFallback.test.ts`
  (red because it reads a deleted file). They are listed, not fixed.
- The `getConfiguredImage` object branch that still checks `"media_server"`
  (research R-4).
- A `poster` image for the product video.
- Purging old Cloudflare entries (research R-5).
