---
ticket: media-loading-stages
stage: intake
mode: standard
status: complete
owner: developer
updated: 2026-12-01
links:
  clickup:
  github:
---

# Intake — media-loading-stages

> First stage. Qualify the request only. **No technical planning allowed.**

## Ticket Reference

- Slug: `media-loading-stages`
- Source: the owner's request in the session of 2026-11-30 / 2026-12-01. There is
  no ClickUp task.
- Base branch and PR target: **`ui-migrations`** (owner's decision, 2026-12-01).
  `ui-migrations` is the next version of the app. About 80 files that draw photos
  on `development` no longer exist there.
- Before this ticket: `development` up to `9637c646a` was merged into
  `ui-migrations` as `7c8a1e436` (pushed 2026-12-01).

## Ticket Summary

The app owns its media server. Every photo and video should load in 3 stages,
and the network speed decides how many stages a shopper sees:

1. a small loading spinner,
2. then the media server's blurred tiny copy of the photo,
3. then the real photo or video.

The owner's limit: this must not make the app slower.

## Ticket Metadata

- id / slug: `media-loading-stages`
- title: Photos and videos load in 3 stages: spinner, then blur copy, then the real file
- owner: developer
- created: 2026-12-01
- links: none yet

## User Story

> As a shopper on a slow network, I want to see that a photo or video is coming
> (a spinner, then a blurred preview) instead of an empty box, so that the store
> feels alive and I know the page is working.

## Owner decisions already made (2026-11-30 / 2026-12-01)

- **Spinner:** the `Spinner` of `trydos-admin-dashboard`
  (`src/ui/Feedback.tsx`). It is an inline 20 × 20 SVG: a light ring (`#f5f6f8`)
  with a gap and one dot. It turns with Tailwind `animate-spin`. The admin's
  `src/ui/PhotoTile.tsx` is the reference use.
- **Dot colour:** brand purple `#4a31e7`, **everywhere**.
- **Branch:** `ui-migrations`.
- **Cloudflare (outside this repo, already done 2026-12-01):** Smart Tiered Cache
  is on, and `new-mediav3.ramaaz.dev` is now in the media cache rules (in the
  dashboard only; `cf-worker/infra/main.tf` is not updated yet). Measured after
  the change: a file first fetched in Europe was a HIT in Mumbai (8 of 8).

## Facts found before intake (for research to confirm)

- The media server already makes the blurred tiny copy at upload time:
  `/image/upload/w_24/f_webp/q_25/<path>` (`MediaServing/src/services/tinyPreview.js`).
  For one test photo it was 98 bytes. The address must match exactly, or the
  ready copy is never found.
- Videos already get a still frame, `poster.webp`, on the media server.
- No screen uses the tiny copy today.
- Both media hosts answer over HTTP/2 (and offer HTTP/3), so one more small
  request per photo does not wait in a queue.
- A global script, `utils/imageFallback.ts`, swaps any failed remote `<img>` to
  an inline placeholder. The new loader must work together with it.

## Acceptance Criteria Presence Check

- Present? **Partly.**
- Notes: the request gives the 3 stages, their order, the spinner and its colour,
  and the "no slower" limit. It does not give measurable criteria (for example,
  when the spinner may appear, or how "no slower" is measured), and it does not
  name which screens are in scope. `spec` must turn these into `AC-n` items.

## Test Cases Presence Check

- Present? **No.**
- Notes: no test cases came with the request. The `ui-migrations` owner rule of
  2026-11-04 says "no new tests, no local test runs" (the laptop is low on
  memory), while the repository's CLAUDE.md asks for tests on new behaviour.
  `plan` must say which rule applies here and declare the tests in `plan.md > Tests`.

## Workflow Type Check

- Is the goal to *understand* something that already exists? **No.**
- Is the goal to *choose between options*? **No.** The owner chose the stages,
  the spinner, the colour and the branch. One smaller choice is still open (see
  Missing Information): where the blur copy comes from. It is a design detail
  inside this change, not the goal of the work item.
- Does a command reproduce behaviour contradicting a *sourced* expectation?
  **No.** This is new behaviour, not a broken one.
- Is the change to make already known, leaving only building it? **Yes.**

**How the type was resolved** (CU-7):

| | |
|---|---|
| Resolved type | `development` |
| Source | `argument` |
| ClickUp field said | — |
| Argument said | `development` |

## Missing Information

These do not block research. Research and spec must answer them:

- **Where the blur copy comes from.** Option A: the app loads
  `w_24/f_webp/q_25` from the media server (no backend change). Option B: the
  backend sends a base64 blur inside the product data. In the session I
  recommended A first; the owner has not said A or B in words.
- **Which screens come first.** I proposed product cards, listings, the product
  page and stories first, and the other screens later. Not confirmed.
- **Video stages.** Spinner → poster → playing video, or spinner → blur → poster
  → video? Can the media server make a tiny copy of `poster.webp`? Not checked.
- **How "no slower" is measured.** For example: the time until the real photo
  shows, with and without the change, on a slow-3G throttle.
- **Test rule** for this ticket (see Test Cases Presence Check).

## Readiness Status

`READY`

- Justification: the goal, the stages and their order, the spinner, its colour
  and the base branch are all decided by the owner. The open points above are
  design details that research and spec exist to settle. None of them changes
  whether the work should be done.
