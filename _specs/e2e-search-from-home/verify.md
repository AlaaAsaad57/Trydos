---
ticket: e2e-search-from-home
stage: verify
mode: standard
status: complete
owner: developer
updated: 2026-12-23
links:
  clickup: ""
  github: ""
---

# Verify — e2e-search-from-home

> **In short**
> - ❌ **Outcome: failed.** 2 of 30 checks are not met: AC-26 and AC-29. Both are small gaps in the new browser test code, not in the app.
> - ✅ Every unit test this ticket declares passes: 665 of 665 in its files.
> - ⚠️ The two browser runs of this stage were red (1 and 2 cases). The internet line of this machine was failing at that time. Each case passed in at least one of the two runs, but no single run was fully green.
> - ⏳ Not run yet: the whole solo lane, the QA shop file, and the build in this stage.
> - 👉 Next: `implement` closes the two gaps. Then `verify` runs again on a steady line.

## What must change (the unmet checks)

| AC | What the spec asks | What the code does | Where |
|----|--------------------|--------------------|-------|
| AC-29 | Every message names the backend it called | Several messages do not. Real case today: "the results page drew no product card at all". It does not say that the **search backend** answers that page, so the cause had to be found by hand | `tests/e2e/actions/search.ts:638`, `:708`, `:751`; `tests/e2e/search.live.spec.ts:142`, `:248`, `:255`, `:287`, `:327`, `:350`, `:384`, `:410`, `:606` |
| AC-26 | If the shopper sees "We could not read the color and size…", the report says so | SRCH-12 writes down only the failure on the **route**. It never looks at the message in the **box**. The box asks the analyser itself, so the two can differ | `tests/e2e/search.live.spec.ts:536-556` |

Messages about the screen alone ("the second X did not close the box") call no
backend. They may stay as they are.

## Checks performed

- Validation profile: `full` (lint, typecheck, unit tests, build), plus
  `pnpm lint:i18n-parity` and the browser file by hand, as `plan.md` says.

| Check | Command | Exit | Output summary | Result |
|-------|---------|------|----------------|--------|
| lint | `pnpm lint` | 1 | 3 errors, all in files outside this ticket (see Findings) | no error from this ticket |
| typecheck | `node_modules/.bin/tsc --noEmit --pretty false` | 0 | no errors | pass |
| i18n-parity | `pnpm lint:i18n-parity` | 0 | the three files have the same keys | pass |
| unit-tests | `pnpm exec vitest run --shard=1/2` and `--shard=2/2` (all of `pnpm test:run`, in two halves) | 1, 1 | 9,167 passed, 8 failed, 1 expected fail. The 8 also fail on `development` without this work | no failure from this ticket |
| unit tests of this ticket | `pnpm exec vitest run <the declared files and their folders>` | 0 | 42 files, 665 passed | pass |
| build | `pnpm build` | — | **not run in this stage.** It passed in `implement`, on the same app code | open |
| browser, attempt 1 | `tsx tests/e2e/cli.ts run --skip-build "search[.]live[.]spec[.]ts"` | 1 | 15 passed, 1 failed (SRCH-15) | red |
| browser, attempt 2 | the same | 1 | 14 passed, 2 failed (SRCH-01, SRCH-07) | red |
| whole solo lane | `tsx tests/e2e/cli.ts run --skip-build --lane=solo` | — | **not run** | open |
| QA shop file | `E2E_LANE=account tsx tests/e2e/cli.ts run --skip-build "qaLock[.]live[.]spec[.]ts"` | — | **not run** | open |

### Why the browser runs were red

| Case | What the test saw | Cause |
|---|---|---|
| SRCH-15 (attempt 1) | the results page showed "Something Went Wrong" | the server log: `Search failed: Request timed out` |
| SRCH-01 (attempt 2) | the same error box | 3 request timeouts in that run |
| SRCH-07 (attempt 2) | the history route answered 503 while the test prepared its words | the route sends 503 when the core backend or the search index does not answer |

The line of this machine was the problem, not staging:

| Measured | Time |
|---|---|
| staging server → search index | 3–6 ms |
| this machine → search index, normal | about 0.3 s |
| this machine → search index, from 11:52 | 2–10 s, then the connection closed |
| this machine → a public site that is not ours | 1.6–2.1 s |

This is a strong reason, not a proof that the cases are right. The next `verify`
needs one run that is green from start to end.

### Per acceptance criterion

"Unit" means the 665-test run above (exit 0). "Browser" gives the result in
attempt 1 / attempt 2.

| AC | Evidence | Result |
|----|----------|--------|
| AC-1 | Unit: no checkbox, an old saved setting changes nothing. No trace of the setting is left in the code | pass |
| AC-2 | Unit: one query, meaning first in its own order, each product once. Browser SRCH-16: pass / pass | pass |
| AC-3 | Unit: only products in the meaning list carry the mark | pass |
| AC-4 | Unit: the total and every chip come from the one query | pass |
| AC-5 | Unit: word results and the reason on a failed step; the note shows only when meaning could not run | pass |
| AC-6 | Unit: one case per outcome, on a good answer and on a 500 | pass |
| AC-7 | Unit, and Browser SRCH-13: pass / pass | pass |
| AC-8 | Unit: limit, limiter down and the two "recent" values differ | pass |
| AC-9 | Unit: the error that is not a 429 is reported, whichever key gave it | pass |
| AC-10 | Unit. The real log on 2026-12-23: 17 rows from test browsers, all marked | pass |
| AC-11 | Unit. The real log: "polished" counts 17 with the old code, 9 with the new filter | pass |
| AC-12 | Unit, and Browser SRCH-04: pass / pass | pass |
| AC-13 | Unit. The change in both components adds only test labels, nothing visible | pass |
| AC-14 | Unit: no value and no 500 text names a technology | pass |
| AC-15 | Browser SRCH-01: pass / **fail** (timeout) | not proved in one clean run |
| AC-16 | Browser SRCH-02: pass / pass | pass |
| AC-17 | Browser SRCH-03: pass / pass | pass |
| AC-18 | Browser SRCH-04: pass / pass | pass |
| AC-19 | Browser SRCH-05: pass / pass | pass |
| AC-20 | Browser SRCH-06: pass / pass | pass |
| AC-21 | Browser SRCH-07: pass / **fail** (503) | not proved in one clean run |
| AC-22 | Browser SRCH-08: pass / pass | pass |
| AC-23 | Browser SRCH-09: pass / pass | pass |
| AC-24 | Browser SRCH-10: pass / pass | pass |
| AC-25 | Browser SRCH-11: pass / pass | pass |
| AC-26 | Browser SRCH-12: pass / pass, but the box's own message is never written down | **fail** |
| AC-27 | Browser SRCH-13: pass / pass, with the value `used` | pass |
| AC-28 | Browser SRCH-14 and SRCH-16: pass / pass. SRCH-15: **fail** (timeout) / pass. The header said `used` | not proved in one clean run |
| AC-29 | Read line by line: 57 checks, all with a message; no check on a count; the skips follow the rules. Several messages name no backend | **fail** |
| AC-30 | 17 rows are marked ✅; SRCH-01 to SRCH-17 are in the scenarios list; the backlog file is tracked in git | pass |

**How often the AI was busy:** `skipped-deadline` once in 5 texts in each
attempt, both times on the random word. No 429. The text analyser did not fail.

## Speed (NFR-6) — still not proved

Nothing new was measured. `implement.md > Speed check` has the numbers and the
reason. No acceptance check covers the speed, so it does not decide this outcome.
**The owner must decide about it before the PR.**

## Did the integration surface hold?

| Named in the plan | Result |
|---|---|
| GUEST-03 uses the shared "open the box" step | held: the guest and compare files passed in `implement` |
| "Popular searches" and history read the shared log | held, checked on the real log |
| the QA seed and `qaLock` search in the box | **open** — their run is still to do |
| the mobile app reads both routes | the guide is updated; the team must be told before the merge |

## Findings — confirmed bugs, out of scope

No `BUG-n` came from `implement.md`. These are outside `plan.md > Files to change`:

| What | Where | Ticket |
|---|---|---|
| 8 unit cases fail, the same on `development` | tests for `FilterItem`, `NotificationItem` (2), `ShopInfo`, `ChatListSearch`, `ChatLists` (2), `productEdit/sections` | _(to open)_ |
| 3 lint errors | `TaggedMessages.tsx:142`, `MessageTagPicker.tsx:88` (text with no translation), `walletLive.test.tsx:92` | _(to open)_ |
| The error reporter sends login tokens to the gateway's error log. Found by reading, no test | `LogServerError` | _(to open)_ |
| The text analyser's free key allows 20 calls a day on staging | the key in the staging settings | _(owner)_ |

## Observability & runtime impact review

- Were any `observability/` runtime configs changed by this ticket? **no**

## Sign-off

- Outcome: needs-rework (`failed`)
- Commit: none created at verify
- Notes: no quiz was held. A failed outcome does not need one.
