---
ticket: redis-ready-for-1m-users
stage: review
mode: standard
status: complete
owner: developer
updated: 2026-12-19
links:
  clickup:
  github:
---

# Review — redis-ready-for-1m-users

> Review gate — run by the ticket owner themselves (self-review). A comprehension
> check at the gate is the integrity control. Evaluates the spec and plan before
> any implementation.

> **In short**
> - What changes: nothing yet. This doc reviews the plan for parts A–E before any code.
> - Why: the gate is the last cheap point. After it, the branch and the code start.
> - What you will see: 6 major advisory findings. 2 of them are checked in the code (a cache-poisoning path in D, a test that C turns red).
> - Main risk: part D lets one mobile caller choose the product answer that every web shopper then sees for 120 s.
> - Next: APPROVED by the owner (quiz 3/3). Implement starts with `/wf:next`; it will stop at P-2, P-4 and P-6 to ask, because they need text the plan does not hold.

## Review Scope

Three reviewers read the plan, each looking for a different kind of problem.

Real case: the security reviewer opened the mobile product route and found
that it accepts any caller (`Access-Control-Allow-Origin: *`).

- Read: `spec.md` (FR-1…FR-20, NFR-1…NFR-5, AC-1…AC-18) and `plan.md`
  (Approach, Steps T-1…T-8, Files to change, Integration surface, Tests,
  Rollback).
- Context the reviewers opened to check claims: `serverRequests/radis/index.ts`,
  `serverRequests/product.tsx`, `serverRequests/currency.ts`,
  `serverRequests/cached/currency.ts`,
  `app/api/mobile/product/details/[slug]/route.ts`,
  `services/elastic/sellerComments.ts`,
  `tests/cache/noRuntimeReadsInCachedTree.test.ts`.
- The gate checked the plan's shape first: every AC has a Tests row, no `OQ-n`
  is left open, and the Integration surface is written. The check passed.

Payoff: each finding below points at a plan section or a file line, so you can
check it yourself.

## Plan Summary

The plan is 5 commits, and most of the code lives in the one Redis file.

Real case: today the guest sign-in counter on the server is stuck at 11 of 30
with no expiry. After part A, its next call gives it one.

- **A** — `INCR` → `TTL` → `EXPIRE` only when the counter has no expiry. Every
  call repairs a stuck counter.
- **D** — one cache name per product: the country is trimmed and lower case,
  and the name is decoded. The backend still gets the raw values. The left-over
  product-page write goes away.
- **B** — text and photo vectors are stored as 3,072 bytes under `v2` names.
- **C** — a memory guard per server reads `INFO memory` at most once per 5 s.
  At or above 70%, it skips cache writes. It never skips limits, the OTP guard
  or deletes.
- **E** — a new doc with the size table and the launch runbook.

Payoff: no ops change, and each part can be reverted alone. Reverting B alone
needs one extra manual edit.

## Risks

The plan names its own risks. The panel adds the rows marked "panel".

- **D, shared entry (plan).** If the backend answers `SY` and `sy` differently,
  one side gets the other's data for 120 s. T-2 checks this before code.
- **D, chosen variant (panel, security).** A caller picks a raw `country` or
  name form, and its answer fills the clean entry for everybody. Example: a
  mobile call with `country: Sy` and `?no_cache=true` rewrites the `sy` entry.
- **C, guard always on at 1M users (panel, performance).** With byte vectors,
  memory still reaches the 70% line at about 300k daily users. After that, new
  texts call Gemini every time.
- **C, a hidden red test (panel, senior).** The guard's clock read reaches a
  `use cache` scope through `StoreCurrency`, and
  `tests/cache/noRuntimeReadsInCachedTree.test.ts` forbids that.
- **C, guard silently off (panel, all three).** If the app's Redis user cannot
  run `INFO`, every memory read fails and the guard never pauses.

## Assumptions

The plan rests on these. Each one has an example of what would break it.

- The backend treats `SY` and `sy` as the same country (T-2 checks one
  product).
- The search engine reads vectors as 4-byte numbers, so the top results do not
  change (AC-7 checks at verify).
- The app's Redis user may run `INFO memory`, and `maxmemory` reads 1.5 GB, not
  0. Nobody has checked this yet.
- In 5 s, a burst of writes cannot pass from below 70% to full. 30% of 1.5 GB
  is about 450 MB.

## Open Questions

These are for you to decide at the gate. Nothing here blocks the questions.

- Should part D read and write only the clean entry when the raw value already
  equals the clean value? The security lens suggests this.
- Should C pause at one line and resume at a lower one, so the state does not
  change every 5 s near 70%?
- Should long-lived vectors stop at a lower line than the 120 s product cache?
  FR-10 treats all caches the same today.
- Where does the uncommitted change in `docs/redis-capacity-plan.md` go before
  T-1 cuts the branch?

## Panel Findings (advisory)

Three reviewers read `plan.md` and `spec.md`: senior engineer, security and
performance. Real case: the senior reviewer traced the currency reader to a
test that part C turns red.

> Findings from the advisory review panel (senior / security / performance) —
> read-only lenses over `plan.md` + `spec.md` (ADR-010 / RP-1).
>
> **This section is written before the comprehension gate runs (RP-4).** The gate
> examines the owner on these findings, so they have to be readable first; the
> **Decision** and **Approvals** sections below are filled in afterwards. That is
> also why a failed gate leaves this table populated and the decision empty — it
> is what the owner re-reads before the re-run (CG-7).
>
> **Advisory only:** these inform the owner; they never block the decision (RP-2).

`P-n` below means "panel finding n", so the decision can point at it.

| # | Lens | Severity | Finding | Ref (AC-n / step / file) | Owner's disposition |
|---|------|----------|---------|--------------------------|---------------------|
| P-1 | security | major | **D can poison the shared product cache.** The cache name uses the clean country and name, but the backend gets the raw values (FR-17). The mobile route is public (`Access-Control-Allow-Origin: *`), reads `country` from a header, and `?no_cache=true` forces a fresh write. So any caller can pick a raw variant, and the backend's answer for it, prices included, is then served to every shopper of the clean entry for 120 s. T-2 compares only `SY` with `sy` on one product. Checked in the code. | Approach D, T-2, AC-14; `app/api/mobile/product/details/[slug]/route.ts:226-247`; `serverRequests/product.tsx:155-192` | accept — implement reads and writes the clean entry only when the raw value already equals it; T-2 also compares `Sy` and an encoded name. AC-14 gets the case "a raw variant never writes the clean entry". |
| P-2 | senior | major | **C turns an existing test red, and the plan does not list it.** The guard reads the clock (`Date.now()`) to see if its 5 s record is old. `serverRequests/cached/currency.ts` (a `use cache` scope) → `getGatewayCurrency` → `StoreCurrency` reaches that code, and `tests/cache/noRuntimeReadsInCachedTree.test.ts` forbids `Date.now()` in that tree. The fix needs a reviewed exception entry there, like the one for `semanticTextSearch.ts` at line 260. The Integration surface does not name this path. Checked in the code. | T-6, Files to change, Integration surface; `tests/cache/noRuntimeReadsInCachedTree.test.ts:60-68, 260` | accept — at T-6 the implement stage stops and asks the owner to allow a reviewed exception entry in `tests/cache/noRuntimeReadsInCachedTree.test.ts` (not in Files to change). |
| P-3 | performance | major | **The guard does not say when a read counts as started.** If "last checked" changes only after `INFO` answers, every cache write in that gap starts its own read. With a slow Redis (up to 3 s), 1,000 writes could send about 1,000 `INFO` calls, at the moment Redis is already under stress. Suggested: set the time, or keep one read in progress, before sending `INFO`; add an AC-12 case with a 3 s read. | Approach C (diagram); AC-12 | accept — the guard marks a read as started before it sends `INFO`; AC-12 gets a case with a 3 s read. Inside the planned file and test. |
| P-4 | performance | major | **One line, no gap between pause and resume.** Near 70%, small writes and expiries can change the state every 5 s, and each change sends a Sentry report (FR-15). That is up to about 17,000 report pairs per server per day. Suggested: resume only below the line minus 5 points, or limit reports per N minutes; add the rule to AC-13. | Approach C; FR-14, FR-15, AC-13 | accept — a resume gap or a report limit changes FR-15 / AC-13, so implement stops and asks the owner for the exact rule. |
| P-5 | performance | major | **At 1M users the guard is the normal state, not a rare one.** By the spec's own ratio (16.1 KB → about 100k users), 3.7 KB fits about 430k users at full memory and about 300k at the 70% line. Above it, new texts skip the cache and call Gemini each time (+797 ms each, plus quota). Suggested: the E size table states the Gemini call rate and cost with the guard on. | Business Goal; FR-4, FR-19; Approach B/C; AC-16 | accept — the E size table states the Gemini call rate and cost while the guard is on at 1M users. |
| P-6 | performance | major | **One shared line treats every cache the same.** The 24 h vectors fill memory, but the small 120 s product cache with many hits is skipped too. Then every product view goes to the backend on the busiest day. Suggested: stop vectors at a lower line than short caches (for example 65% / 75%). Needs an owner decision, because FR-10 lists all caches as equal. | Approach C; FR-10 | accept — split lines per cache type change FR-10 / FR-12, so implement stops and asks the owner before building them. |
| P-7 | all three | minor | **Nobody has checked that the app's Redis user may run `INFO`.** If it cannot, every read fails, FR-13 says "write as today", and the guard is off forever with one report. Unit tests pass anyway (fake client). Suggested: add a read-only `INFO memory` call with the app's staging user to T-2, and check `maxmemory` is not 0. | Approach C; T-2; FR-13, AC-10; `serverRequests/radis/index.ts:22-34` | |
| P-8 | security | minor | **A cache-name collision becomes possible.** Part D decodes the name, so it can now hold `:`, and the mobile `language` header is not checked. Example: name `a:b` + language `en` and name `a` + language `b:en` give the same cache name. Suggested: escape each part after cleaning, and accept only the 4 known languages. | Approach D; `serverRequests/product.tsx:155, 227, 286` | |
| P-9 | security | minor | **The stale seller permission copy stops refreshing above the line.** Today each good call to core rewrites it. With the guard on, it keeps old permissions for up to 1 h, so a removed member can still reply if core goes down in that hour. Suggested: leave the stale copy out of the guard, or delete it when its write is skipped. | FR-10, OQ-4, AC-8; `services/elastic/sellerComments.ts:186-205` | |
| P-10 | security | minor | **The guard turns "Redis is full" into more load and cost.** Many unique texts or photos, or the backend's own keys, can push Redis to 70%. Then caching stops for all shoppers for up to 24 h. Suggested: name this mode and its cost in the E runbook, and add an alert when "paused" lasts more than N minutes. | Approach C; Edge Cases | |
| P-11 | senior | minor | **AC-14's "no country" case has no clear home.** The mobile routes turn a missing country into `sy`, not the readers. A reader test with no country would need a second `sy` default in the helper. Suggested: keep the default in the routes and say where that case is proven. | Approach D; Tests AC-14 | |
| P-12 | senior | minor | **Two capacity docs, and one blocks the branch.** `docs/redis-capacity-plan.md` holds the same estimates as the new E doc, and it has an uncommitted change on `development` now. T-1 needs a clean `development`. Suggested: decide where that change goes before T-1, and link the two docs. | T-1, T-7; FR-19 | |
| P-13 | performance | minor | **A could be one round trip.** Redis 7.4 supports `EXPIRE key w NX`. A pipeline `INCR` + `EXPIRE … NX` + `TTL` does the same repair in one round trip, and atomically. Optional; only if the fake client can stand in for a pipeline. | Approach A, OQ-7; NFR-4 | |
| P-14 | security | info | **Two A edge cases need tests.** `TTL` can answer -2 if the key expires between `INCR` and `TTL`; the answer must still not be "time left 0" (FR-3). And an `EXPIRE` failure should be tested. | Approach A; AC-3 | |
| P-15 | security | info | **A typo in the env value can stop all caching.** The plan accepts 1–100, so `7` instead of `70` stops every cache write. Suggested: a narrower range (for example 50–100), and one start-up report of the active line. | OQ-11; Rollback C | |
| P-16 | senior | info | `docs/search-by-meaning-decisions.md:17` names `search:text-vector:v1:`. After B, that line is wrong. | Files to change (B) | |
| P-17 | performance | info | Day 1 after deploy, old `v1` and new `v2` vectors sit in Redis together for up to 24 h. Owner accepted; deploy at a quiet hour. | Integration surface; FR-6 | |
| P-18 | security | info | The AC-7 staging script must read credentials from env only and print ids and hashes only. No protected runtime path is in Files to change. | Tests AC-7; Files to change | |
| P-19 | senior | info | No over-engineering found. The plan's claims check out: one file creates the Redis client, the three product readers are the only product cache writers, and the B stand-in list matches the files that mock the Redis module. | whole plan | |

Payoff: the 6 majors are about parts C and D. A, B and E drew only minor or
info findings.

## Decision

**`APPROVED`** — chosen by the owner on 2026-12-19, after a 3/3 quiz.

- Rationale: the plan meets the spec's checks for all five parts, and the panel
  found no over-engineering (P-19). The owner accepted all 6 major findings.
  P-1, P-3 and P-5 fit inside the planned files. P-2, P-4 and P-6 need text the
  plan does not hold, so implement stops at each and asks (Required Follow-up
  Actions).

## Approvals

> Single self-approval by the ticket owner (no distinct reviewer, no second approver).

- Approver (owner): developer (self-approval), 2026-12-19

## ADR reference

- ADR: none

## Required Follow-up Actions

These come from the owner's accepts. Example: the P-2 exception entry is the
one test-file change the plan does not list.

- **Before T-1:** decide where the uncommitted change in
  `docs/redis-capacity-plan.md` goes, so `development` is clean (P-12).
- **T-2, wider:** also compare `Sy` and an encoded name, and run one read-only
  `INFO memory` as the app's staging Redis user; check `maxmemory` is not 0
  (P-1, P-7).
- **Part D:** write the clean entry only when the raw value already equals it;
  add the AC-14 case (P-1).
- **Part C:** mark the memory read as started before `INFO`; add the AC-12
  slow-read case (P-3).
- **Stop and ask at implement — P-2:** allow a reviewed exception entry in
  `tests/cache/noRuntimeReadsInCachedTree.test.ts`.
- **Stop and ask at implement — P-4:** the resume gap or report limit (changes
  FR-15 / AC-13).
- **Stop and ask at implement — P-6:** split lines per cache type (changes
  FR-10 / FR-12).
- **Part E:** state the Gemini call rate and cost while the guard is on (P-5).
- Minor and info findings (P-7 to P-18) are advice only. Implement may take
  the ones that fit inside the planned files.
