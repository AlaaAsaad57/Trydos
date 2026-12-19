---
ticket: redis-ready-for-1m-users
stage: plan
mode: standard
status: complete
owner: developer
updated: 2026-12-19
links:
  clickup:
  github:
---

# Plan — redis-ready-for-1m-users

> Decide the approach before changing code. Plan only — no implementation here.

> **In short**
> - What changes: 5 commits (A → D → B → C → E). Most of the code lives in the one Redis file (`serverRequests/radis/index.ts`), plus 4 callers, 2 env examples, 1 new doc and 7 test files.
> - Why: a stuck counter today, and 16.1 KB per search text against a 1.5 GB Redis that drops nothing (`spec.md > Business Goal`).
> - What you will see: no change for shoppers. Sentry gets one report when the cache pauses and one when it resumes.
> - Main risk: part D shares one cache entry between `SY` (mobile) and `sy` (web). If the backend answers those two differently, one answer serves both — T-2 checks this on staging before any code.
> - Next: the review gate — you approve, ask for changes, or reject this plan.

## Approach

Every Redis call in the app passes through one file (`research.md > F-1`). So
the plan changes that file for A, B and C, and touches each caller only where
its cache name changes.

```
                    serverRequests/radis/index.ts
                 ┌──────────────────────────────────────┐
 limits  ───────►│ fixedWindowRateLimit  (A: repairs)   │──► always writes
 OTP     ───────►│ otpRateLimit          (unchanged)    │──► always writes
 caches  ───────►│ RedisSet / StoreCurrency             │──┐
 vectors ───────►│ getCachedVector / setCachedVector (B)│──┤
                 │                                      │  ▼
                 │ memory guard (C) ── above 70%? ──────┼─► skip the write
                 └──────────────────────────────────────┘
```

**A — the counter repairs itself.** Today: `INCR`, then `EXPIRE` only when the
count is 1, then `TTL`. New order: `INCR`, then `TTL`, then `EXPIRE` **only
when the counter has no expiry** (TTL below 0). A new counter has no expiry, so
it gets one. A stuck counter also has none, so it gets one too, on any call.
Calls per limiter call: 3 on a first call (same as today), 2 after that (one
fewer than today). It is not one atomic step, and it does not need to be: if
an `EXPIRE` is ever lost again, the next call repairs it (OQ-7).

**B — vectors as bytes.** Two new helpers in the Redis file:
`setCachedVector(key, numbers, seconds)` writes 768 numbers × 4 bytes
(little-endian, one by one, so no memory-alignment trap — `research.md > Risks`),
and `getCachedVector(key, length)` reads the raw bytes and answers `null` unless
the value is exactly `length × 4` bytes. The text cache moves to
`search:text-vector:v2:`, the photo cache to `photo-search:vector:v2:`. The
names say the role, not the technology (CLAUDE.md "Stack-agnostic naming").

**C — the memory guard.** The Redis file keeps one small record per server:
"above the line or not", and when it last checked. On a cache write:

```
cache write ──► record older than 5 s? ──yes──► start a memory read (not awaited)
     │                                            │
     ▼                                            ▼
 record says "above"? ──yes──► skip the write   INFO memory → used / max
     │                                          max 0 or read failed → "not above"
     no ──► write as today                      used ≥ line × max → "above"
                                                state changed → one report
```

The write never waits for the read (NFR-2). With 1,000 writes in 5 s, there is
one read (NFR-1). Only `RedisSet`, `StoreCurrency` and `setCachedVector` ask the
guard. The limiter, the OTP script and deletes never ask it (AC-9).

Why 5 s (OQ-3): in 5 s a busy server writes a few MB at most. The line leaves
30% of 1.5 GB (about 450 MB) of room. So a burst cannot pass the limit
between two reads, and Redis gets one extra call per 5 s per server.

**D — one cache name per product.** One small helper in `serverRequests/product.tsx`
builds the name parts: country trimmed and lower case, product name decoded
(and kept as is if it cannot be decoded). The three product readers
(`GetGlobalProduct`, `GetProductPriceQtyDetails`, `GetProductMeta`) use it for
their cache names only. The backend URL and headers keep the raw values
(FR-17). Every entry — web page, modal, mobile routes — reaches these three
functions, so the fix covers all of them without finding which one sends the
encoded name (OQ-9). The left-over write in the product page goes away (FR-18).

**E — a doc**, `docs/cache-capacity-runbook.md`: the size table and the launch
runbook (FR-19, FR-20).

Why this over the alternatives:
- A Lua script for A would be atomic, but the stand-in client in the tests
  cannot run Lua, so the repair could not be tested. The command order above
  repairs on every call anyway.
- Reading memory on every write would be exact, but it doubles the Redis calls
  for every cache write. 5 s is enough (see above).
- `CONFIG SET` or a second Redis would be simpler, but they are ops changes
  (owner rule).

## Steps

The order of work. `T-2` means "the 2nd step of the plan". Each commit is one
part, so each part can be reverted alone (see Rollback for the one exception).

1. **T-1 Branch.** `ticket/redis-ready-for-1m-users` from a clean, up-to-date
   `development`.
2. **T-2 Staging check before part D (read-only).** Ask the staging gateway
   for one product's `globalDetails` and `qtyPriceDetails` with header
   `country: SY` and with `country: sy`. Same answer → go on. Different
   answer → stop and ask the owner (`BLK-1`): one shared entry would serve the
   wrong answer to one side. Result goes in `implement.md`.
3. **T-3 Part A — red, then green.** Change the existing test that says a
   counter with no expiry is *not* repaired (`research.md > F-3`) so that it
   expects the repair. See it fail. Change `fixedWindowRateLimit`. See it pass.
   Add the other A cases. Commit: `fix(cache): a rate-limit counter with no expiry gets one on its next call`.
4. **T-4 Part D — red, then green.** Add the `SY` / `sy` / ` sy ` and
   `%C3%A9` / `é` cases and change the product-page test to expect **no**
   left-over write. See both fail. Add the name helper, use it in the three
   readers, remove the left-over write. See them pass. Commit:
   `fix(cache): one cache entry per product, whatever the country case or name form`.
5. **T-5 Part B.** Add `getCachedVector` / `setCachedVector` and their tests.
   Move the text and photo vector caches to them and to the `v2` names.
   Add the two helpers to the suite-wide cache stand-in. Commit:
   `perf(cache): store search and photo vectors as 4-byte numbers`.
6. **T-6 Part C.** Add the guard, its test-only reset, the env line in both env
   examples, and the guard tests. Commit:
   `feat(cache): stop cache writes above a memory line; limits and OTP always write`.
7. **T-7 Part E.** Write `docs/cache-capacity-runbook.md`. Commit:
   `docs(cache): size table for 1M daily users and the launch runbook`.
8. **T-8 Run the profile** (`logic-change`: lint, typecheck, unit tests).

## Files to change

Every file the implement stage may touch. Anything else is out of scope.

**Code**

- `serverRequests/radis/index.ts` — A: new command order in
  `fixedWindowRateLimit`. B: `getCachedVector`, `setCachedVector`. C: the
  memory guard in `RedisSet`, `StoreCurrency`, `setCachedVector`, plus a
  test-only reset (`forgetCacheMemoryState`).
- `services/elastic/semanticTextSearch.ts` — B: the vector cache uses the new
  helpers and the `search:text-vector:v2:` name.
- `app/api/image-search/similar/route.ts` — B: the photo cache uses the new
  helpers and the `photo-search:vector:v2:` name.
- `serverRequests/product.tsx` — D: the cache-name helper, used by the three
  product readers.
- `app/(client)/[lang]/products/[productId]/page.tsx` — D: remove the
  left-over `RedisSet` and its now-unused import.

**Config and docs**

- `.env.example` — C: one line, `CACHE_PAUSE_AT_MEMORY_PERCENT=` with a short
  comment (empty = 70).
- `.env.server.example` — C: the same line, commented out.
- `docs/cache-capacity-runbook.md` — E: new doc. The file name says the role,
  not the technology.

**Tests** (each one is in the Tests table below)

- `tests/serverRequests/radis/index.test.ts` — A, B, C cases; the fake client
  gets `info` and `getBuffer`.
- `tests/services/elastic/semanticTextSearch.test.ts` — B: the vector step
  uses the new helpers and the `v2` name.
- `tests/app/api/image-search/similar/route.test.ts` — B: the photo cache.
- `tests/services/elastic/elasticSearch.test.ts` — B: its own Redis stand-in
  (line 92) gets the two vector helpers, and the overlay case that builds a
  `search:text-vector:v1:` name by hand (line 1324) moves to `v2`. This file
  runs the real vector code, so without this change it breaks.
- `tests/serverRequests/product.test.ts` — D: the shared cache names.
- `tests/app/products/page.test.tsx` — D: no left-over write.
- `tests/mocks/serverRequests.ts` — B: the suite-wide stand-in gets
  `getCachedVector` and `setCachedVector`. Without them, every test whose code
  loads the vector cache would get `undefined` for the new helpers.

## Integration surface

What else this change touches beyond its own files. Example: the Redis file is
shared by 7 limiters and about 12 cache callers (`research.md > F-4`, `F-5`).

- **Components / shared config touched:** the shared Redis module (every cache,
  every limiter, the OTP guard); the shared Redis server (also used by the
  backend OTP service); one new optional env value
  `CACHE_PAUSE_AT_MEMORY_PERCENT`; Sentry (3 new report types: paused,
  resumed, memory read failed); the cache names of text vectors, photo
  vectors and product data.
- **Who else depends on them:** guest sign-in, search history, AI autofill,
  search analysis, search by meaning, paid routes, seller comment replies (the
  7 limiters); the product page, modal and both mobile product routes; the
  seller dashboard permission copies; the backend OTP service (shares memory,
  never touched).
- **Overlapping flows:** the mobile app and the web now share product cache
  entries (D). The listing and the overlay share the text vector cache (B).
  All cache writers share one guard state per server (C).
- **Ordering / lockstep dependencies:** T-2 must pass before T-4. The stand-in
  in `tests/mocks/serverRequests.ts` and the own stand-ins in
  `semanticTextSearch.test.ts`, `elasticSearch.test.ts` and the photo route
  test must get the new helpers in the same commit as B, or the suite breaks. The env line is optional: with no value the line
  is 70%, so the deploy needs no env change.
- **What breaks if this is wrong:**
  - Guard skips a limit or OTP write → that guard turns off. Shows as AC-9
    red in the unit suite.
  - Guard waits on the memory read → every cache write slows down when Redis
    is slow. Shows as AC-12 red.
  - Backend answers `SY` and `sy` differently → one side gets the other's
    product data for up to 120 s. T-2 catches it before code.
  - Wrong byte order or length → vectors read as `null`, so every search calls
    Gemini (slower, more quota) but never fails. Shows as AC-4 red.
  - Day 1 after deploy: every text and photo misses once (owner accepted).

## Tests

One row per check (`AC-n`) from the spec. "extend" means the case goes into an
existing test file; no new parallel test files. Example: AC-1 changes the test
that today expects *no* repair.

| AC   | Existing coverage found | Disposition | Test file | Test case / name |
|------|-------------------------|-------------|-----------|------------------|
| AC-1 | `tests/serverRequests/radis/index.test.ts::refuses past the limit and falls back to the window when no time is left` — asserts the bug (no repair) | extend (change this case; red first) | `tests/serverRequests/radis/index.test.ts` | "a counter with no expiry gets one on its next call, even when the call is refused" |
| AC-2 | `…::starts the window on the first call and counts down what is left` (first call only) | extend | `tests/serverRequests/radis/index.test.ts` | "a later call inside the window does not restart it"; "call 31 of 30 is refused" |
| AC-3 | `…::allows the call, and reports it, when the store fails` | extend | `tests/serverRequests/radis/index.test.ts` | "a working limiter never answers time left 0" |
| AC-4 | none — searched `tests/serverRequests/radis/`, `tests/services/elastic/` for byte storage | extend | `tests/serverRequests/radis/index.test.ts`; `tests/services/elastic/semanticTextSearch.test.ts`; `tests/services/elastic/elasticSearch.test.ts` | "a vector is stored as 3,072 bytes and reads back as the same 4-byte numbers"; "the vector is saved without waiting…" and "a vector that arrives after the deadline…" move to `v2` and the new helper; the overlay case at `elasticSearch.test.ts:1324` moves to `v2` |
| AC-5 | `tests/app/api/image-search/similar/route.test.ts::keeps a new vector for 10 minutes, under a hash of the photo` | extend | `tests/app/api/image-search/similar/route.test.ts` | the same case, now with the byte helper and `photo-search:vector:v2:` |
| AC-6 | `…/similar/route.test.ts::asks Gemini when the stored value is not a vector` | extend | `tests/serverRequests/radis/index.test.ts`; `tests/app/api/image-search/similar/route.test.ts` | "a value of the wrong size or empty reads as null, without an error"; the photo case keeps passing with `null` |
| AC-7 | none — a unit test cannot reach the search engine | new (staging measurement, no repo file) | none — measured at verify | 10 vectors already cached on staging (by hash, no shopper text) or 10 fixed test texts: top-20 ids with the original numbers vs the 4-byte copy; script kept outside the repo; result in `verify.md > AC-7` |
| AC-8 | none — searched `tests/serverRequests/radis/` | extend | `tests/serverRequests/radis/index.test.ts` | "above the line, cache writes are skipped without an error" (`RedisSet`, `StoreCurrency`, `setCachedVector`) |
| AC-9 | none | extend | `tests/serverRequests/radis/index.test.ts` | "above the line, limits, the OTP guard and deletes still run" |
| AC-10 | none | extend | `tests/serverRequests/radis/index.test.ts` | "below the line, with no memory limit, or with a failed memory read, cache writes happen" |
| AC-11 | none | extend | `tests/serverRequests/radis/index.test.ts` | "the line is 70% by default, moves with the env value, ignores a bad value; on the line counts as above" |
| AC-12 | none | extend | `tests/serverRequests/radis/index.test.ts` | "many writes in 5 s cause one memory read"; "a write does not wait for a slow memory read" |
| AC-13 | none | extend | `tests/serverRequests/radis/index.test.ts` | "one report going above, none while above, one going back under; numbers only" |
| AC-14 | `tests/serverRequests/product.test.ts::AC-6 writes both the slug key and the record key after a fresh read` (lower case only) | extend (red first) | `tests/serverRequests/product.test.ts` | "country SY, sy, ' sy ' and an encoded or plain name use one cache entry; the backend request keeps the raw values" |
| AC-15 | `tests/app/products/page.test.tsx::returns the product metadata and caches it` — asserts the left-over write | extend (change this case; red first) | `tests/app/products/page.test.tsx` | "returns the product metadata and writes no left-over copy" |
| AC-16 | none — docs-only | none — docs-only | — | read at verify: every number has a source or an "assumed" mark |
| AC-17 | none — a property of the whole diff | none — checked at verify | — | read the diff and the new doc; the AC-13 test also asserts the report holds numbers only |
| AC-18 | the OTP tests (`…::the limits it applies`, `…::what the store's answer is turned into`), `semanticTextSearch.test.ts::…saved for 24 hours`, the photo "10 minutes" case, `product.test.ts` | existing | the files above | the whole unit suite passes |

The suite-wide stand-in `tests/mocks/serverRequests.ts` is not a test case; it
is listed under Files to change because B needs it.

## Validation strategy

How we prove it works. Example: `pnpm test:run` must pass with the AC-1 test
that failed at T-3.

- Validation profile: `logic-change`
- Profile source: `pre-existing` (`.claude/project-config.yaml`: lint,
  typecheck, unit-tests; `pnpm test:run` is `vitest run`, the non-writing mode).
- A and D: each bug-fix test is seen red before the fix and green after. The
  commit message names the test and says it was seen red.
- AC-7: one staging measurement at verify (Tests table).
- AC-16, AC-17: read at verify.
- T-2: one read-only staging request pair before part D.

## Rollback

If a part goes wrong after the deploy, it goes back alone.

| Part | How to undo | What remains |
|---|---|---|
| A | `git revert` of the A commit | counters work as before (no repair) |
| D | `git revert` of the D commit | product entries split by case again; the left-over write comes back |
| B | `git revert` of the B commit, **then** remove the one guard call that C added inside `setCachedVector` | vectors go back to JSON `v1` names; day-1 misses again |
| C | `git revert` of the C commit — clean, because C is the last code commit | no guard. Quick switch without a revert: `CACHE_PAUSE_AT_MEMORY_PERCENT=100` in the server env and a restart — then the guard skips only when Redis is already full, as writes fail then anyway |
| E | `git revert` of the doc commit | — |

No data migration: old cache entries expire by themselves (text 24 h, photo
600 s, products 120 s).

## Out of scope

What this plan does not touch. Example: the OTP script stays word for word.

- The OTP guard script and its limits.
- Any Redis setting, a second Redis, or a scan of the shared Redis.
- The Gemini call, the noise floor, the listing query.
- Cache names for anything except text vectors, photo vectors and product data
  (for example `countries-…` keeps its name).
- Lower-casing the search text before hashing it (changes which texts share a
  vector).
- The language part of product cache names (the spec covers country and name
  form only).

## Plan ↔ requirement traceability

| Step | Covers |
|---|---|
| T-2 | risk check for FR-16 |
| T-3 | FR-1, FR-2, FR-3, NFR-4 → AC-1, AC-2, AC-3 |
| T-4 | FR-16, FR-17, FR-18 → AC-14, AC-15 |
| T-5 | FR-4 – FR-8, NFR-3 → AC-4, AC-5, AC-6, AC-7 |
| T-6 | FR-9 – FR-15, NFR-1, NFR-2 → AC-8 – AC-13 |
| T-7 | FR-19, FR-20 → AC-16 |
| T-8 | AC-17, AC-18, NFR-5 |

## Deferred questions answered

| OQ | Answer |
|---|---|
| OQ-3 | 5 s per server, never awaited by a write (Approach, part C). |
| OQ-7 | Commands, not one atomic step: `INCR` → `TTL` → `EXPIRE` when the counter has no expiry. Each call repairs. |
| OQ-9 | Not needed: all entries reach the three product readers, and the name is cleaned there. |
| OQ-11 | `CACHE_PAUSE_AT_MEMORY_PERCENT` (empty or invalid → 70; valid 1–100). |
