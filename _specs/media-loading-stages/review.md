---
ticket: media-loading-stages
stage: review
mode: standard
status: complete
owner: reviewer
updated: 2026-12-01
links:
  clickup:
  github:
---

# Review — media-loading-stages

> Review gate — run by the ticket owner themselves (self-review). A comprehension
> check at the gate is the integrity control. Evaluates the spec and plan before
> any implementation.

## Review Scope

`spec.md` and `plan.md` of `media-loading-stages`, with `research.md` for context.
Code read for context only: `utils/lateBlur.ts`, `utils/imageFallback.ts`,
`public/styles/globals.css` (image rules) and the call sites the plan lists.

## Plan Summary

The plan adds the spinner to the existing slow-only blur pipeline instead of
building a React wrapper:

- **Spinner:** a CSS background rule, `[data-stages]:not([data-arrived])`, draws
  the admin spinner behind every in-scope `<img>`/`<video>`.
- **Stage ends:** the existing inline script (`LATE_BLUR_SCRIPT`) marks
  `data-arrived` on `load` / `loadeddata` / `error`, and on add when the file has
  already arrived.
- **Blur:** the script keeps the 500 ms blur and extends it to videos
  (`?target=tiny`).
- **Restart:** the stages start again when `src` changes, except for the
  `imageFallback` placeholder swap.
- **Call sites:** each one gets `loadingStages(src, "large" | "small")`;
  `tinyPhoto` is widened to any address on the configured media origin.
- **Size and checks:** 16 files, no protected path, no new tests (owner).
  Browser checks B-1…B-13 on a production build, and the CI suite.

## Risks

- The spinner stays stuck on an element that has arrived (cached, detached or
  reused element).
- Many animated backgrounds repaint at once on a slow page (see Panel Findings).
- Safari behaviour (SVG animation in a background image, video background before
  the first frame).
- No automated test guards the new script; a regression shows only in a browser.

## Assumptions

- The MediaServing `?target=tiny` stays live on both media servers (checked
  2026-12-01).
- The tiny image copy exists for most product photos (backfill of 2026-11-05).
- React does not put back the attributes that the script changes before
  hydration (already true for `lateBlur` and `imageFallback`).

## Open Questions

- none (OQ-4 is answered in `plan.md > Approach`).

## Panel Findings (advisory)

> The panel's three lenses (senior / security / performance) were run **in this
> session, one after another, by the same agent**, using the lens instructions in
> `agents/<lens>.md`. They were not separate subagents, because this account does
> not allow subagents (account rule). They read only `spec.md`, `plan.md` and the
> files those reference.

| Lens | Severity | Finding | Ref (AC-n / step / file) | Owner's disposition |
|------|----------|---------|--------------------------|---------------------|
| performance | major | Every in-scope element shows an **animated SVG background** from first paint ("at once"). A background image is not composited, so each turning spinner repaints its box every frame. A slow listing can show 20+ of them at once, plus the gallery, on a weak phone, and NFR-1 measures only the time to the photo, not the main-thread cost. | spec FR-2, NFR-1; plan Approach, B-10 | **mitigate** — follow-up F-1: add to B-10 a 4x CPU-throttled run on a slow listing that records main-thread long-task time before vs after, reported in `verify.md`. |
| performance | minor | More places are now eligible for the tiny copy (every gallery photo, every card photo, covers, categories, bag, orders). On 3G these extra small requests start at 500 ms next to the real photos. NFR-1 covers the effect, but only for the first listing and first product photo. | plan steps 4, B-10 | |
| performance | minor | The `MutationObserver` now also watches every `src` change in the whole document (`attributeFilter: ["src"]`, subtree). The filter is cheap, but it runs for every image in every screen, chat included. | plan "How the stages work" 4 | |
| performance | info | The server HTML grows: `data-stages` on every in-scope element and `data-tiny` (~120 bytes) on every large one. NFR-3 measures JS only. | plan Approach; spec NFR-3 | |
| senior | major | The step-1 spike checks only that the SVG background **turns** (Chromium, WebKit). It does not check that a `<video>` element **shows its background before its first frame**. If a browser paints the empty video black, the video's spinner and blur (AC-7) never show. | plan step 1; spec AC-7 | **mitigate** — follow-up F-2: the step-1 spike also holds a product video in Chromium and WebKit and confirms its background (spinner) shows before the first frame. |
| senior | minor | `data-arrived` and the inline blur style are changed before hydration. React 19 may log a hydration warning in development. The plan checks the production console only. | plan Integration surface | |
| senior | minor | For a transparent small image (logo PNG) served from the cache in the server HTML, the spinner can show through for the moment between first paint and the `load` event. FR-9 says "no spinner". | spec FR-9; plan "How the stages work" 2 | |
| senior | info | `/demo` uses the same components with local pictures, so it gets the spinner and no tiny copy. That is acceptable, because `/demo` is out of test scope. | plan Integration surface | |
| security | info | The tiny address is built only for the configured media origin, and the script sets it through `tiny.src` (a resolved URL) inside `url("…")`. No new endpoint, secret or permission. No material security concerns. | plan Approach (`tinyPhoto`) | |

## Decision

`APPROVED`

- Rationale: the owner passed the comprehension gate 5/5 (`comprehension.md`,
  attempt 1) and chose `approved` on 2026-12-01. The plan builds on the existing
  slow-only blur, names every file, and keeps to the owner's decisions (scope,
  spinner at once, height rule, no new tests). Both major findings are
  mitigated with an extra check, not with a design change. The minor and info
  findings are noted; no disposition is required for them.
- Gate note: the panel lenses and the CG-8 falsification ran in-session by the
  authoring agent, not as subagents (account rule). `comprehension.md >
  degraded` records this.

## Approvals

> Single self-approval by the ticket owner (no distinct reviewer, no second approver).

- Approver (owner): developer (the ticket owner), 2026-12-01.

## ADR reference

- ADR: none

## Required Follow-up Actions

These bind `implement` and `verify` together with `plan.md`:

- **F-1 (performance major, mitigate):** B-10 adds a run with 4x CPU throttle on a
  slow listing (3G profile) that records the main-thread long-task time, before
  (`7c8a1e436`) vs after. The result goes into `verify.md`.
- **F-2 (senior major, mitigate):** the step-1 spike also holds a product video
  (its file not answered) in Chromium and WebKit, and confirms that the video's
  background, the spinner, is visible before the first frame. If a browser paints
  the empty video black, stop and tell the owner before any call site changes.
