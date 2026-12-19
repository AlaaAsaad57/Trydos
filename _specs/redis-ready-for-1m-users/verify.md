---
ticket: redis-ready-for-1m-users
stage: verify
mode: standard
status: complete
owner: developer
updated: 2026-12-19
links:
  clickup:
  github:
---

# Verify — redis-ready-for-1m-users

> Final validation and impact review before the ticket is closed.

> **In short**
> - What changes: nothing new. This doc checks all 18 ACs against the code on branch `ticket/redis-ready-for-1m-users`.
> - Why: a check that ran, with its exit code, is the proof; a claim is not.
> - What you will see: 18 of 18 ACs met. The 7 declared test files: 248 tests, exit 0. AC-7 on staging: 10 of 10 texts give the same top-20.
> - Main risk: the full suite has 9 red tests and lint has 3 errors, all outside this ticket's files and all red on the base code too.
> - Next: done — quiz 4/4, ticket completed. Publishing the PR (`/wf:publish-pr`) is a separate step that makes the five commits.

## Checks performed

Every AC from `spec.md`, with the command that proved it. Example: AC-1 is the
test that was red on the old code at implement.

- Validation profile: `logic-change` (`.claude/project-config.yaml`): lint,
  typecheck, unit-tests.

Commands (resolved):

- **T-A** `pnpm exec vitest run --project unit tests/serverRequests/radis/index.test.ts` — exit 0, 50 passed.
- **T-P** `pnpm exec vitest run --project unit tests/serverRequests/product.test.ts` — exit 0, 52 passed.
- **T-G** `pnpm exec vitest run --project unit tests/app/products/page.test.tsx` — exit 0, 11 passed.
- **T-S** `pnpm exec vitest run --project unit tests/services/elastic/semanticTextSearch.test.ts` — exit 0, 30 passed.
- **T-E** `pnpm exec vitest run --project unit tests/services/elastic/elasticSearch.test.ts` — exit 0, 60 passed.
- **T-I** `pnpm exec vitest run --project unit tests/app/api/image-search/similar/route.test.ts` — exit 0, 22 passed.
- **T-C** `pnpm exec vitest run --project unit tests/cache/noRuntimeReadsInCachedTree.test.ts` — exit 0, 23 passed.

| AC ID | Check / test case | Command (resolved) | Exit | Output summary | Result |
|-------|-------------------|--------------------|------|----------------|--------|
| AC-1 | "a counter with no expiry gets one on its next call, even when the call is refused" | T-A | 0 | passed; red on the old code at implement | pass |
| AC-2 | "starts the window on the first call…", "a later call inside the window does not restart it", "call 31 of 30 is refused" | T-A | 0 | passed | pass |
| AC-3 | "a working limiter never answers time left 0", "…when setting the expiry fails", "…when the store fails" | T-A | 0 | passed; NFR-4: 3 calls on a first call, 2 after | pass |
| AC-4 | "a vector is stored as 3,072 bytes and reads back as the same 4-byte numbers"; text cases on `v2`; overlay case on `v2` | T-A, T-S, T-E | 0 | passed | pass |
| AC-5 | "keeps a new vector for 10 minutes, under a hash of the photo, in the byte form" | T-I | 0 | passed; key `photo-search:vector:v2:<sha256>`, 600 s | pass |
| AC-6 | "a value of the wrong size or empty reads as null, without an error"; "a failed read is null and reported…"; photo "asks Gemini when the stored value is not a vector" | T-A, T-I | 0 | passed | pass |
| AC-7 | staging top-20, original vector vs 4-byte copy | `ac7-top20.mjs` (outside the repo, read-only) | 0 | **10/10 same ids, same order, same scores** | pass |
| AC-8 | "above the line, cache writes are skipped without an error" | T-A | 0 | passed | pass |
| AC-9 | "above the line, limits, the OTP guard and deletes still run" | T-A | 0 | passed | pass |
| AC-10 | "below the line, with no memory limit, or with a failed memory read, cache writes happen" | T-A | 0 | passed | pass |
| AC-11 | "the line is 70% by default, moves with the env value, ignores a bad value…"; "vectors pause 10 points under the line…" | T-A | 0 | passed | pass |
| AC-12 | "many writes in 5 s cause one memory read; a write does not wait for a slow memory read" | T-A | 0 | passed (100 writes during one hanging read → 1 read) | pass |
| AC-13 | "one report going above, none while above, one going back under the resume point; numbers only" | T-A | 0 | passed | pass |
| AC-14 | "country SY, sy, ' sy ' and an encoded or plain name use one cache entry; the backend request keeps the raw values"; price and metadata cases | T-P | 0 | passed; red on the old code at implement | pass |
| AC-15 | "returns the product metadata and writes no left-over copy" | T-G | 0 | passed; red on the old code at implement | pass |
| AC-16 | read `docs/cache-capacity-runbook.md` | read | — | size table: every row has a Source column ("measured per key" or "assumed"); every derived number shows its sum; the runbook has the post-deploy checks (section 4) and the "not enough" rule (section 5) | pass |
| AC-17 | scan every added line of the diff and the new doc for a password, token, phone number, e-mail or Bearer value | `git diff` + doc, grep | 0 | one match: the runbook line "Never paste the password…" (an instruction, no value). Test texts are fixed product words. Guard reports: numbers only (AC-13 test) | pass |
| AC-18 | limits, lifetimes and the OTP logic unchanged; their tests pass | T-A, T-S, T-I, T-P; `git diff` | 0 | OTP script and `otpRateLimit`: no code line changed (2 diff lines name OTP, both comments). Lifetimes: 24 h, 600 s, 120 s as before. Limiter callers unchanged | pass |

Profile checks:

| Check | Command | Exit | Output summary |
|---|---|---|---|
| typecheck | `node_modules/.bin/tsc --noEmit --pretty false` (after `next typegen`) | 0 | no errors |
| lint (this ticket's 13 code and test files) | `npx eslint <the 13 files>` | 0 | no errors |
| lint (whole repo) | `pnpm lint` | 1 | 3 errors, all in files this ticket did not touch (Findings) |
| unit-tests (whole suite) | `pnpm test:run` | 1 | 9,086 tests: 9 failed, 9,076 passed, 1 expected fail. All 9 fail on the base code too (Findings) |

## Commands run

The staging checks, all read-only. Example: AC-7 sent each vector to the same
search the app uses, twice.

- **AC-7** — `node %TEMP%/redis-research/ac7-top20.mjs .env.server <repo> gemini-embedding-2`
  over an SSH tunnel to staging Elasticsearch and Redis. Query: the app's text
  search (`text_vectors.vector`, `k` 20, `num_candidates` 1,000, `size` 20) on
  `products_catalog_develop`, once with the original numbers, once with
  `Float32Array.from(vector)`.
  ```
  run 1: 1 cached vector on staging (v1 JSON) → same ids+order true, same scores true
  run 2: the cached vector had expired; 10 fixed test texts, embedded like the app
         ("red dress", "running shoes", … "gold necklace")
  RESULT: 10/10 same top-20 ids in the same order; 10 also same scores
  ```
  The spec asked for 10 real search texts; staging held only 1 (they live 24 h
  and staging has little traffic). The plan's declared fallback — fixed test
  texts — was used. Same scores show the search engine already turns the
  query into 4-byte numbers, as `research.md > F-8` said.
- **T-2** (from implement, repeated here as evidence for AC-14's backend side):
  both backends answer `sy`, `SY`, `Sy`, `" sy "`, plain and encoded name the
  same; control `iq` differs.

## Findings — confirmed bugs, out of scope

Nine unit tests and three lint errors are red, all outside `plan.md > Files to
change`. Example: the Search.test.ts case was red on the base code too, with this
ticket's changes stashed.

Not studied here (VF-7): whether the test or the app is wrong. Each row is
red on the base code (seen 2026-12-19, changes stashed, the 7 files run alone).

| BUG  | Scenario that is wrong | Confirming test (file::case + marker) | Where the bug lives | Expected vs actual | Ticket |
|------|------------------------|---------------------------------------|---------------------|--------------------|--------|
| BUG-1 | search by meaning switch on: the cards carry one field more than the test expects | `tests/serverRequests/Search.test.ts::answers from the search by meaning when the switch is on…` (no marker; red on base) | test or `serverRequests/Search` | 3 fields expected, 4 returned | _(to open)_ |
| BUG-2 | the colour circle's accessible name | `tests/components/ListingPage/FilterItem.test.tsx::says the colour in the language the shopper is reading` | test or `components/ListingPage` | translated name expected, not found | _(to open)_ |
| BUG-3 | notification row picture (2 cases) | `tests/components/Notifications/NotificationItem.test.tsx::opens the boutique…`, `::opens the cart…` | test or `components/Notifications` | row picture `src` differs | _(to open)_ |
| BUG-4 | shop info banner after save | `tests/components/SellerDashboard/ShopInfo.test.tsx::uploads a new logo and banner…` | test or the seller shop info form | stored address expected, upload address shown | _(to open)_ |
| BUG-5 | chat list search (3 cases) | `tests/components/Chat/components/ChatListSearch.test.tsx::filters the list…`; `tests/components/Chat/pages/ChatLists.test.tsx::shows the existing chat…`, `::still offers a new chat…` | test or `components/Chat` | — | _(to open)_ |
| BUG-6 | descriptor choice set / clear | `tests/components/SellerDashboard/productEdit/sections.test.tsx::sets a choice, clears it…` | test or the product edit form | — | _(to open)_ |
| BUG-7 | lint: missing ar/tr/ku keys "Search a tag", "New tag"; a reassigned variable | `pnpm lint` | `components/Chat/components/TaggedMessages.tsx:142`, `…/messages/MessageTagPicker.tsx:88`, `tests/components/DemoApp1/walletLive.test.tsx:92` | 0 errors expected, 3 found | _(to open)_ |

`implement.md` had no `BUG-n`; none is dropped.

## Observability & runtime impact review

The guard adds three Sentry report types and nothing else. Example: "cache writes
paused: Redis memory reached the line", with `cacheKind` and five numbers.

- Were any `observability/` runtime configs changed by this ticket? **No.** No
  protected runtime path (`proxy.ts`, `next.config.ts`, `instrumentation*.ts`,
  `sentry.*.config.ts`, `.github/workflows/**`) is in the diff.
- New runtime behaviour: one `INFO memory` call per 5 s per server, only while
  cache writes happen; three report types through the existing
  `LogServerError` (paused, resumed, memory read failed). The reports hold
  numbers and the cache kind only.

**Did the plan's Integration surface hold?**

| Plan said | Seen |
|---|---|
| The 7 limiters use the shared module | signature of `fixedWindowRateLimit` unchanged; callers untouched |
| Product page, modal and both mobile routes reach the 3 readers | yes; the readers clean the names; routes untouched |
| All test stand-ins get the byte helpers in the same change as B | yes: `tests/mocks/serverRequests.ts`, `semanticTextSearch.test.ts`, `elasticSearch.test.ts`, the photo route test |
| The env value is optional | yes: empty → 70 |
| Guard skips a limit or OTP write → AC-9 red | AC-9 passes |
| Guard waits on the read → AC-12 red | AC-12 passes |
| **Not in the plan:** the cached currency path reaches the guard's clock | caught by P-2; one reviewed entry added (owner approved) |

## Sign-off

- Outcome: verified — 18 of 18 ACs pass; the verify quiz passed 4/4 (`comprehension.md`).
- Final ticket state: closed (`status: completed`)
- Sign-off: developer (self sign-off), 2026-12-19
- Commit: none created at verify (VF-10 / ADR-008 — committing is the delivery
  boundary's job, owned by `/publish-pr`)
- Notes: the five commits (A, D, B, C, E) are made at publish, one per part.
