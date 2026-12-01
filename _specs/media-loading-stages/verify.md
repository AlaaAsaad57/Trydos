---
ticket: media-loading-stages
stage: verify
mode: standard
status: complete
owner: developer
updated: 2026-12-01
links:
  clickup:
  github:
---

# Verify — media-loading-stages

> Final validation and impact review before the ticket is closed.

**Outcome of run 3 (final): `passed`.** Every AC is met. AC-10 is met with the
owner's recorded exception for one NFR-1 row (listing on 3G, +273 ms). The
comprehension gate passed 5/5 (`comprehension.md`, attempt 1, owner).

## Run 3 (2026-12-01): what changed since run 2

- **Owner decision, 2026-12-01: "Accept the 273 ms"** (recorded in
  `implement.md > Rework 2`). The store-category photos keep the blur. NFR-1
  gets an exception for **one row only: listing, 3G, up to +273 ms** as
  measured below. Every other row keeps the spec's limit (+50 ms or +5 %).
  `spec.md` was not edited. This file and `implement.md` carry the exception.
- **No code changed** after run 2. Checked at the start of run 3: the same 16
  files, `16 files changed, 232 insertions(+), 45 deletions(-)`, and
  `utils/lateBlur.ts` unchanged since 13:13, before the measured run. So run 2's
  browser evidence below still describes this code, and it was not run again.
- **AC-10 judged again:** NFR-3 met, NFR-2 met, NFR-1 met on 5 of 6 rows by the
  spec's limit, and on the 6th row (listing 3G, +273 ms) by the owner's
  exception. Result: passed.
- **Gate:** 5 questions, owner 5/5.

**Outcome of run 2: `failed`** (kept as the record of that run). AC-10 was not
met on one row: NFR-1, listing on 3G. The first photo came **+273 ms** later
(limit +237 ms), measured in turns over 11 rounds. `plan.md` makes a miss of
NFR-1 a hard stop. So the work item went back to `implement`, where the owner
decided to accept the cost (see Run 3).

## Run 1 (earlier the same day), summary

Run 1 failed AC-10 on three counts: NFR-3 (+1.67 to +1.95 KB of script),
NFR-2 (3 tiny requests on the listing with no throttle), and NFR-1 (product
on 4G, unclear). The rework (`implement.md > Rework after verify`) fixed NFR-3
with a `/* @__PURE__ */` mark in `utils/lateBlur.ts`. It also showed that the
NFR-2 requests came only from slow moments of this connection. Run 2 checks
everything again.

## Checks performed

- Validation profile: `ui-change` (lint, i18n-parity, typecheck), pre-existing.
  Runs in CI on the pushed branch. Not run: nothing is pushed (verify creates no
  commit and no push). Lint and typecheck passed locally in `implement`, and the
  rework build (`pnpm build`, which type-checks) passed.
- `plan.md > Tests`: none (owner decision 2026-12-01, no new tests). Each AC is
  proven by a browser check B-n.
- Browser checks on local production builds, `/sy-en/…`, scripts outside the
  repo in `C:\Users\DELL\xd-parity\perf\`.

| AC ID | Check / test case | Command (resolved) | Exit | Output summary | Result |
|-------|-------------------|--------------------|------|----------------|--------|
| AC-1 | B-1 + spike | `spinner-spike.cjs`; `stages-check.cjs checks` | 0 | ring `#f5f6f8`, dot `#4a31e7`, turning, centred, `en` + `ar` (run 1 evidence; the CSS did not change in the rework) | passed |
| AC-2 | B-2 + B-11 held | `stages-check.cjs checks`; `stages-signed-in.cjs` | 0 | spinners on every held staged element: listing 16/16, product 4/4, bag 5/5, checkout 1/1, order list 6/6, order detail 1/1 | passed |
| AC-3 | B-3 + spike | as above | 0 | 14 × 14 box: fits (both engines); smallest on screen 20 × 20 | passed |
| AC-4 | B-4 + B-11 on 3G | as above | 0 | listing: blur on 6, all before the photo; bag: 2 blurs at once; 0 spinner or blur left at arrival on every page | passed |
| AC-5 | B-5 | as above | 0 | small elements with `data-tiny`: 0 everywhere | passed |
| AC-6 | B-6 | `stages-check.cjs checks` | 0 | a Cloudinary story cover has no `data-tiny` | passed |
| AC-7 | B-7 | `stages-video*.cjs` | 0 | spinner → `?target=tiny` blur → video; blur cleared at arrival | passed |
| AC-8 | B-8 | `stages-check.cjs checks` | 0 | aborted photos: 18/18 placeholders, 0 spinners, 0 blur; aborted tiny copies: spinner stays, then 14/14 arrive | passed |
| AC-9 | B-9 | `stages-check.cjs checks` | 0 | warm reload: 18/18 arrived; reduced motion: 16 spinners, 0 turning | passed |
| AC-10 | B-10 + F-1, before vs after **in turns** | `stages-ab.cjs 5`; `ONLY="3G listing,4G product" stages-ab.cjs 11` | 0 | NFR-3 met (listing +593 B, product +626 B). NFR-2 met (0 / 0 / 0). NFR-1 met on 5 of 6 rows; listing 3G +273 ms (limit +237 ms) is covered by the owner's exception of 2026-12-01 | run 2: failed; **run 3: passed (owner exception)** |
| AC-11 | B-11, every FR-1 place | `stages-check.cjs checks`; `stages-signed-in.cjs` (+ `CHECKOUT=1`) | 0 | home, listing, product (+ video), bag, **checkout**, order list, order detail: stages shown. Chat and stories: none of their files is in the diff | passed |
| AC-12 | B-12 | `curl` (no `-k`) | 0 | both media servers: `200`, `image/webp`, 128 B | passed |
| AC-13 | B-13 | `stages-check.cjs checks` | 0 | layout shift 0.0000; server HTML keeps `src` + `alt` on every staged `<img>` | passed |

### AC-10 in detail

**How it was measured.** One production build of each version, kept side by
side (`.next-before` = `7c8a1e436`, `.next-after` = the rework). In every
round, both builds take a turn: the script renames one to `.next`, runs
`next start`, measures, and stops. The order flips each round. So a slow network
moment or a busy machine hits both builds the same way. The other two Claude
sessions on this machine agreed to run no `dotnet` build or test during the
measurement.

**NFR-1, 5 rounds** (median ms to the first photo; limit +50 ms or +5 %, the larger):

| Page / profile | Before | After | Change | Limit | Result |
|---|---|---|---|---|---|
| listing, no throttle | 3045 | 3170 | +125 | +152 | within |
| product, no throttle | 1591 | 1575 | −16 | +80 | within |
| listing, 4G | 2248 | 2265 | +17 | +112 | within |
| product, 4G | 1174 | 1242 | +68 | +59 | over by 9 → re-run |
| listing, 3G | 4752 | 6149 | +1397 | +238 | over → re-run |
| product, 3G | 4190 | 4193 | +3 | +210 | within |

On 3G the listing's first photo takes either about 4–5 s or about 8 s, in both
builds, so a median of 5 can land in either group. A 2-load check right after
showed the opposite order (before 8057 / 8309 ms, after 5384 / 6091 ms). So,
**decided before running it**: one 11-round in-turns run of the two rows that
missed, and its medians decide.

**NFR-1, 11 rounds (the deciding run):**

| Page / profile | Before (median) | After (median) | Change | Limit | Result |
|---|---|---|---|---|---|
| product, 4G | 2501 | 2452 | −49 | +125 | within |
| **listing, 3G** | **4737** | **5010** | **+273** | **+237** | **over** |

Listing 3G runs: before 7799, 4753, 4303, 4737, 4712, 4241, 4711, 4723, 5096,
5384, 4942; after 5189, 5009, 5010, 4770, 5336, 5124, 5176, 5391, 4751, 4946,
4737. "After" was slower in 7 of the 11 paired rounds. Product 4G runs both had
3 runs above 8 s (network), and the medians sit together.

**F-1** (long tasks, listing, 3G + 4× CPU, first 12 s, 5 rounds): before median
527 ms, after 545 ms. The turning spinners add no clear main-thread cost.

**NFR-2**: `measure rework` with no throttle: home 0, listing 0, product 0 tiny
requests. With media answered from memory (`stages-nfr2.cjs`, `FAST=1`): 0 in
15 of 15 loads. With the real connection, tiny requests happen only when the real
photo is still downloading after 500 ms (`implement.md > Rework`).

**NFR-3** (script bytes on the wire against before): listing +593 B, product
+626 B. Home: −14.8 KB in that run, from a different set of late chunks, not from
this change. The blur script is in 0 client chunks (before: 2).

### Cause of the 3G listing miss (measured)

`stages-3g-diag.cjs` and `stages-which.cjs` on the listing, 3G:

- Before: 4 tiny requests before the first photo arrives; 10 elements with
  `data-tiny`, 4 on screen.
- After: 9 tiny requests; 20 elements with `data-tiny`, 9 on screen.
- The 5 extra on-screen elements are the **store-categories row** at the top of
  the listing (`demo-listing-categories`): 10 photos of 100 × 140 px, 5 on
  screen, loaded at once (no `loading="lazy"`). FR-1 puts store categories in
  scope, and at 140 px high they are "large", so they get the blur.
- Their 5 tiny requests start 500 ms after the page shows them, which is while
  the first product photo is still downloading on a 400 kbps link. The slider is
  not involved: it draws only its first photo until the shopper touches it.

## Commands run

- `node stages-signed-in.cjs` with `CHECKOUT=1` (owner OK, 2026-12-01: "Add
  one, then remove it") — exit 0:
  ```
  bag before: 0 item(s) in the bag
  added one item: true
  checkout held: on-screen staged 1 (large 1, small 0); showing spinner 1
  checkout 3G: on-screen staged 1; most blurs shown at once 0; tiny requests 6; not arrived 0; spinner left on arrived 0; blur left on loaded 0
  removed again: bag now has 0 item(s)
  ```
  (The 6 tiny requests on 3G come from the bag page loaded first on the way to
  checkout.)
- `git stash push -- utils/lateBlur.ts public/styles/globals.css components/DemoApp1/screens/`
  → `git diff 7c8a1e436 --stat` empty → `pnpm build` (exit 0, log
  `build-stages-before2.log`) → kept as `.next-before` → `git stash pop`
  (`16 files changed, 232 insertions(+), 45 deletions(-)`).
- `node stages-ab.cjs 5` — exit 0, `stages-ab.txt`, `stages-ab.log`.
- `node stages-3g-diag.cjs 2` — exit 0 (see "Cause").
- `ONLY="3G listing,4G product" node stages-ab.cjs 11` — exit 0, `stages-ab.txt`,
  `stages-ab11.log`.
- `node stages-which.cjs` — exit 0 (the list of `data-tiny` elements).

State after this run: `.next` = the after (rework) build. The before build is
kept outside the repo, in `C:\Users\DELL\xd-parity\builds\.next-before`, so a
publish step cannot add it. No server is running. Nothing committed or pushed.

## What `implement` had to do (rework 2) — resolved: owner chose way 2

The owner chose way 2 ("Accept the 273 ms"). `implement` recorded the
decision and changed no code.

The fix decides how the store-categories row behaves on a slow connection.
Three ways, and the first two change the spec, so the owner chooses:

1. **Categories get the spinner only, no blur.** The same as small images. The
   spec's FR-1 / Definitions would say that category photos are an exception to
   "large". Expected: 4 tiny requests, as before.
2. **Accept the cost.** Raise NFR-1's limit for this row, or accept +273 ms on 3G
   for the category blur. That is a spec change, and `implement` changes no code.
3. **Keep the blur, but ask for it later on a busy page.** For example, the script
   asks for no tiny copy while the page's high-priority photo
   (`fetchpriority="high"`) is still loading. This stays inside the spec, but it
   is new behaviour in `utils/lateBlur.ts` and must be measured again in turns.

Then `verify` runs the in-turns measurement again (11 rounds for listing 3G;
5 rounds for the rest).

**CI** (`ui-change` profile + unit suite on the pushed branch, against the
baseline of 79 failing tests in 22 files): still not run.

## Findings — confirmed bugs, out of scope

none. (`implement.md` has no `BUG-n`. The NFR-1 miss lives inside
`plan.md > Files to change`, so it is this ticket's failure.)

## Integration surface

- `utils/imageFallback.ts`: held (B-8).
- Root layout inline script: held. The script is in the HTML and runs (44 of 44
  loaded elements marked arrived), and it is no longer in the client JavaScript.
- MediaServing `?target=tiny` on both servers: held (AC-12).
- Staging cart (test shopper): one item added and removed again for the
  checkout check; the bag is back to 0 items.

## Observability & runtime impact review

- Were any `observability/` runtime configs changed by this ticket? no.
- Protected paths: not changed.

## Comprehension gate

- Runs 1 and 2: not administered, because `failed` is exempt (lifecycle protocol §I).
- Run 3: administered. `comprehension.md`: `stage: verify`, `attempt: 1` (no
  retired verify attempt exists), `result: passed`, `score: 5/5`, threshold 1.0,
  `evaluator.actor: owner`. Two-hop share 4 of 5; integration question: row 2.
  Degraded: the falsifier was a self-check, because this account allows no
  subagents (see `degraded:`).

## Sign-off

- Outcome: verified (`passed` → status `completed`; the stage stays `verify`)
- Final ticket state: completed
- Sign-off: developer (owner)
- Commit: none created at verify (VF-10 / ADR-008). Delivery is `/wf:publish-pr`
  (PR against `ui-migrations`).
- Open after completion (not ACs):
  - CI (`ui-change` profile + unit suite) runs on the pushed branch, compared
    with the baseline of 79 failing tests in 22 files;
  - `cf-worker/infra/main.tf` still lacks `new-mediav3.ramaaz.dev` in
    `media_hostnames` (dashboard-only change, outside this ticket);
  - the before build is parked at `C:\Users\DELL\xd-parity\builds\.next-before`
    and can be deleted.
- Notes: Everything a shopper sees is correct on every FR-1 place, checkout
  included. The only cost above the spec's limit is +273 ms on the 3G listing,
  from the blur on the category photos, and the owner accepted it.
