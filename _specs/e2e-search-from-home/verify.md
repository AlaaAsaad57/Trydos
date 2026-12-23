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
> - ✅ All 30 checks (AC-1 to AC-30) are met.
> - ✅ On GitHub, all 16 search cases passed in one run. The whole solo lane is green: 104 passed.
> - ⏱️ One-word searches are inside the speed limit: +187 to +209 ms saved, +569 to +579 ms new.
> - ⚠️ Not measured: two-word searches, and "red" then "red dress". The owner decides about them before the PR.
> - 🐞 Open and not from this ticket: BUG-1 (the results page crashes when Redis is slow), 2 red account cases, 8 red unit cases, 3 lint errors.

## Checks performed

- Validation profile: `full` (lint, typecheck, unit tests, build), plus
  `pnpm lint:i18n-parity` and the browser suite, as `plan.md` says.
- Code under test: commit `a7726dc84`. The browser suite ran on GitHub, run 51301807785.

| Check | Command | Exit | Output summary | Result |
|-------|---------|------|----------------|--------|
| typecheck | `node_modules/.bin/tsc --noEmit --pretty false` | 0 | no errors | pass |
| i18n-parity | `pnpm lint:i18n-parity` | 0 | the three files have the same keys | pass |
| unit tests of this ticket | `pnpm exec vitest run <the declared files and their folders>` | 0 | 42 files, 665 passed | pass |
| all unit tests | `pnpm exec vitest run --shard=1/2` and `--shard=2/2` | 1, 1 | 9,167 passed, 8 failed, 1 expected fail. The same 8 fail on `development`. Run before the second round, which changed browser test files only | no failure from this ticket |
| lint | `pnpm lint` | 1 | 3 errors, all in files outside this ticket | no error from this ticket |
| build | the "Build" step of the solo lane | 0 | built in 84 s | pass |
| browser, solo lane | `gh workflow run E2E --ref ticket/e2e-search-from-home -f lanes=both` | success | 104 passed, 0 failed. The 1 skip is the QA seed, which runs in the other lane only. 7.7 minutes, limit 85 | pass |
| browser, account lane | the same run | failure | 107 passed, 2 failed (CMT-09, PROF-07). QA seed and all `qaLock` cases passed | no failure from this ticket |

**`pnpm lint` and the full unit suite do not exit 0.** The plan asks for that.
All these failures are in files outside `plan.md > Files to change`, so they are
findings, not faults of this ticket.

**The 2 red account cases** failed for the same reason in last night's run,
which does not have this work:

| Case | What the test saw |
|---|---|
| CMT-09 | an order never reached the fleet's delivery list within 120 seconds |
| PROF-07 | the address form offered no region |

### Earlier browser attempts

From the owner's PC, no run was fully green. Run 4: 1 failed. Run 5: 2. Run 6: 11,
the connection to the index closed. Run 7: 1, from BUG-1. Run 8: 3, the index
queries got no answer within 8 seconds. The GitHub run had no such timeout.

### Per acceptance criterion

"Unit" is the 665-test run (exit 0). "Browser" is the solo lane on GitHub.

| AC | Evidence | Result |
|----|----------|--------|
| AC-1 | Unit: no checkbox, an old saved setting changes nothing | pass |
| AC-2 | Unit: one query, meaning first in its own order, each product once. Browser SRCH-16: passed | pass |
| AC-3 | Unit: only products in the meaning list carry the mark | pass |
| AC-4 | Unit: the total and every chip come from the one query | pass |
| AC-5 | Unit: word results and the reason on a failed step; the note shows only when meaning could not run | pass |
| AC-6 | Unit: one case per outcome, on a good answer and on a 500 | pass |
| AC-7 | Unit, and Browser SRCH-13: passed | pass |
| AC-8 | Unit: limit, limiter down and the two "recent" values differ | pass |
| AC-9 | Unit: the error that is not a 429 is reported, whichever key gave it | pass |
| AC-10 | Unit. The real log on 2026-12-23: 17 rows from test browsers, all marked | pass |
| AC-11 | Unit. The real log: "polished" counts 17 with the old code, 9 with the new filter | pass |
| AC-12 | Unit, and Browser SRCH-04: passed | pass |
| AC-13 | Unit. The change in both components adds only test labels | pass |
| AC-14 | Unit: no value and no 500 text names a technology | pass |
| AC-15 | Browser SRCH-01 (Enter opens the results with the word and the product): passed | pass |
| AC-16 | Browser SRCH-02 (the Search button): passed | pass |
| AC-17 | Browser SRCH-03 (a tap on a result): passed | pass |
| AC-18 | Browser SRCH-04 (history holds a search once): passed | pass |
| AC-19 | Browser SRCH-05 (a tap on a history word): passed | pass |
| AC-20 | Browser SRCH-06 (a removed word stays removed): passed | pass |
| AC-21 | Browser SRCH-07 (Clear All): passed | pass |
| AC-22 | Browser SRCH-08 (popular words): passed | pass |
| AC-23 | Browser SRCH-09 (a word that finds nothing): passed | pass |
| AC-24 | Browser SRCH-10 (Reset and the X): passed | pass |
| AC-25 | Browser SRCH-11 (a category chip): passed | pass |
| AC-26 | Browser SRCH-12: passed. With the analyser forced to fail, the report had the note about the box's message. In a normal run it had none | pass |
| AC-27 | Browser SRCH-13: passed. The rule for each value is in the shared check of every route call | pass |
| AC-28 | Browser SRCH-14, 15, 16: passed. They go on only when the header says `used` | pass |
| AC-29 | All messages read again: each one that waits for a backend names it. No check on a count. A skip needs a 200 from the index; SRCH-08 now asks for it (seen red with the index cut). Busy AI also skips, as AC-27 says | pass |
| AC-30 | 17 rows marked, SRCH-01 to SRCH-17 in the scenarios list, the backlog file is in git | pass |

**Not proved:** SRCH-15 loads the page again when no card has a mark. No run
needed that reload for sure, so nobody has seen it work.

## Speed (NFR-6)

Measured on 2026-12-23 inside the staging container. Both versions of the box's
search ran in turns: 6 one-word texts, 3 rounds, 18 samples per version. Two
passes. The numbers are the middle value (p50).

| Case | Today | New | Added, pass 1 / pass 2 | Limit | Result |
|---|---|---|---|---|---|
| one word, answer saved | 292 ms | 479 ms | +187 / +209 ms | +411 | inside |
| one word, new | 331 ms | 910 ms | +579 / +569 ms | +797 | inside |
| two words, saved and new | — | — | — | +411 / +797 | **not measured** |
| "red", then "red dress" | — | — | — | +797 | **not measured** |

- **What differs from the plan:** the time is the server's search only, not from the last key in a browser. The browser part is the same for both versions.
- Meaning ran in all 36 new samples of each pass. No errors.
- "dress" alone is over the limit: about +500 to +560 ms saved, +900 to +960 ms new. The limit is for the middle value.
- The slow end (p90): about 1.2 s saved and 1.6 s new. Today about 0.7 s for both.
- The browser suite used staging at the same time.
- **Why two are missing:** they need the text analyser, and its free key allows 20 calls a day.

No acceptance check covers the speed, so the missing part does not decide this outcome.

## Did the integration surface hold?

| Named in the plan | Result |
|---|---|
| GUEST-03 uses the shared "open the box" step | held: the solo lane is green |
| "Popular searches" and history read the shared log | held, checked on the real log |
| the QA seed and `qaLock` search in the box | held: all passed on GitHub |
| the mobile app reads both routes | the guide is updated. **Tell the team before the merge** |

## Findings — confirmed bugs, out of scope

| ID | Expected | Actual | Where | Ticket |
|---|---|---|---|---|
| BUG-1 | the results page shows products when Redis is slow | "Something Went Wrong", 3 of 3 with Redis off | `components/Listing/FiltersPageContent.tsx:100`, `components/ListingPage/FilterItem.tsx:587` | fixed after this stage, with no ticket (owner, 2026-12-23): commit `42f09e0e0` |

Seen on the way:

| What | Where | Ticket |
|---|---|---|
| CMT-09 and PROF-07 are red on staging | the hand-over to the fleet; the regions of the address form | _(owner)_ |
| 8 unit cases fail, the same on `development` | tests for `FilterItem`, `NotificationItem` (2), `ShopInfo`, `ChatListSearch`, `ChatLists` (2), `productEdit/sections` | _(to open)_ |
| 3 lint errors | `TaggedMessages.tsx:142`, `MessageTagPicker.tsx:88` (text with no translation), `walletLive.test.tsx:92` | _(to open)_ |
| The error reporter sends login tokens to the gateway's error log. Found by reading, no test | `LogServerError` | _(to open)_ |
| The text analyser's free key allows 20 calls a day on staging | the key in the staging settings | _(owner)_ |

## Observability & runtime impact review

- Were any `observability/` runtime configs changed by this ticket? **no**

## Sign-off

- Outcome: **passed**. All 30 checks are met, and the owner's quiz passed 4 of 4 (`comprehension.md`).
- Final state: `completed`
- Commit: none created at verify
