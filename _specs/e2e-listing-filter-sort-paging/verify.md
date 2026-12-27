---
ticket: e2e-listing-filter-sort-paging
stage: verify
mode: standard
status: complete
owner: developer
updated: 2026-12-26
links:
  clickup: ""
  github: ""
---

# Verify — e2e-listing-filter-sort-paging

> Final validation and impact review before the ticket is closed.

> **In short**
> - What changes: 9 browser tests now check filter, sort and scrolling on the listing pages. No app code changes in this ticket.
> - Why: a brand filter that does nothing would have passed every test before.
> - What you will see: all 17 checks (AC-1 to AC-17) are met. All 9 cases were green on staging data.
> - Main risk: through this PC's slow connection, the tests that use the AI step of search are sometimes red or skipped. On the staging server the AI step was fine 9 of 9 times.
> - Next: the pull request against `development`, when the owner asks for it.

## Checks performed

- Validation profile: `ui-change` (lint, translation keys, type check). The browser tests are in no profile, so they ran by hand, as the plan says.
- App under test: a clean build of this branch on `90e97a9ac`, against staging.

"Lane" is one run of all browser tests that need no sign-in. "Alone" is a later run of a few cases on the same build.

| AC ID | Check / test case | Command (resolved) | Exit | Output summary | Result |
|-------|-------------------|--------------------|------|----------------|--------|
| AC-1 | GUEST-44 a brand filter shows only that brand | lane | 1 (see below) | passed, 18.6 s | met |
| AC-2 | GUEST-45 low to high follows the sort prices | lane | 1 | passed, 19.0 s | met |
| AC-3 | LIST-01 high to low follows the sort prices | lane | 1 | passed, 19.1 s | met |
| AC-4 | GUEST-46, step "page 2 loads by itself" | lane | 1 | passed, 21.3 s for the case | met |
| AC-5 | GUEST-46, step "page 3 loads after a scroll" | lane | 1 | passed | met |
| AC-6 | GUEST-46, step "no product repeats and none is missing" | lane | 1 | passed | met |
| AC-7 | LIST-02, step "a tapped price card" | lane | 1 | passed, 14.5 s for the case | met |
| AC-8 | LIST-02, step "a band from 0" | lane | 1 | passed | met |
| AC-9 | LIST-03 "Clear filters" brings a hidden product back | lane | 1 | passed, 13.8 s | met |
| AC-10 | LIST-04 filter, sort and page 2 work together | lane | 1 | passed, 60 s | met |
| AC-11 | LIST-05 page 2 keeps the searched word | alone | 0 | passed, 36.9 s. In the lane it skipped: the AI step was busy (`skipped-deadline`) | met |
| AC-12 | LIST-06 an empty listing says so and leads back | lane | 1 | passed, 30.6 s | met |
| AC-13 | Skips and status checks of all 9 cases | lane; reading the code | — | The one skip gave its reason and the header's value. Every index call checks for status 200 and names the search backend | met |
| AC-14 | Every check has a message, none is on a count | a script over the two test files | 0 | 31 checks, 0 without a message. One check says that no grey loading box is left; that is an absence, not a count of products | met |
| AC-15 | Every case was seen red for its fault, and no fault is left | `implement.md` > The proof; `git grep E2E_FAULT` | 1 = nothing found | 13 of 13 faults caught. The 4 app files are the same as on `development` | met |
| AC-16 | No sign-in, one full run, each case under 120 seconds | lane | 1 | 8 passed and 1 allowed skip. The slowest took 60 s. No sign-in in the 9 cases | met |
| AC-17 | The three lists are up to date | read; counted by a script | 0 | 9 rows marked ✅ in the backlog, 9 in the scenarios (194 cases), the coverage totals match the rows, `FLT-x12` says "confirmed in the code" | met |

**Why the lane ended with exit 1.** Three older search cases were red. None is a case of this ticket:

| Case | Message in the lane | Alone, later |
|---|---|---|
| SRCH-01 | the AI step gave `failed-search` | passed |
| SRCH-13 | the featured route gave no answer in 60 seconds | passed |
| SRCH-14 | the AI step gave `failed-search` | passed |

These cases use `actions/search.ts`, which this ticket changes. So the cause was checked:
the same questions went to the staging server directly, without this PC's tunnel, 3 times each.
All 12 answers were good and came in under 1.5 seconds. The slow tunnel is the cause, not the change.

**Integration surface — held.** The older listing cases GUEST-47, 48 and 49 passed in the lane.
The search cases passed, in the lane or alone, except the two that skipped because the AI was busy
(SRCH-15 and SRCH-16). They skipped for the same slow connection.

### Profile checks (whole repository)

| Check | Command (resolved) | Exit | Output summary | Result |
|-------|--------------------|------|----------------|--------|
| lint | `pnpm lint` | 0 | 0 errors, 88 warnings | pass |
| i18n-parity | `pnpm lint:i18n-parity` | 0 | 3107 keys in all three files | pass |
| typecheck | `pnpm exec tsc --noEmit --pretty false` | 0 | no error | pass |
| unit suite (by hand, outside the profile) | `pnpm exec vitest run --shard=<n>/3 --maxWorkers=3` | 1 | 9,268 passed, 9 failed: the 8 older failures, and one compare test | as the plan expects |
| the compare test alone | `pnpm exec vitest run tests/components/global/compare.test.tsx` | 0 | 17 passed | pass |

## Commands run

- `pnpm e2e:health`
  ```
  staging health check passed (search 332ms, gateway 460ms, core backend 861ms)
  ```
- `pnpm exec tsx tests/e2e/cli.ts build`
  ```
  exit 0
  ```
- `pnpm exec tsx tests/e2e/cli.ts run --skip-build --lane=solo`
  ```
  exit 1 — 107 passed, 3 failed, 4 skipped (13.9m)
  ```
- `pnpm exec tsx tests/e2e/cli.ts run --skip-build "(listings|search)[.]live[.]spec[.]ts" -g "LIST-05|SRCH-01|SRCH-13|SRCH-14"`
  ```
  exit 0 — 4 passed
  ```

An earlier lane run was stopped and does not count. The tunnel to staging closed at 16:05, and every
case after that got `ECONNREFUSED`, which means no connection at all.

## Findings — confirmed bugs, out of scope

none

Known and older, so not from this ticket:

- 8 unit tests fail: chat search, notifications, shop info, the product editor and the Arabic word for "Color".
- The filter panel drops a price band that starts at 0 (`FLT-x12`). It needs its own ticket.

The 3 older lint errors are gone. The owner chose to fix them first. They were fixed on `development`
in the separate commit `90e97a9ac`, before this stage.

## Observability & runtime impact review

- Were any `observability/` runtime configs changed by this ticket? **No.** No protected path was touched.
- Effect at run time: none for shoppers. The nightly browser run gets 9 more cases, and LIST-05 leaves a few marked test searches in the search log.

## Sign-off

- Outcome: **verified** — every AC-1 to AC-17 is met, and the gate passed 3 of 3.
- Final ticket state: completed
- Sign-off: developer (owner), 2026-12-26
- Commit: none created at verify
- Notes: at the publish step, commit by file name only: the 8 files of `plan.md > Files to change` and this ticket's folder. After the commit, search it once more for `E2E_FAULT`, with the form `":(exclude)_specs"`.
