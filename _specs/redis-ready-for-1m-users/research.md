---
ticket: redis-ready-for-1m-users
stage: research
mode: standard
status: complete
owner: ai_agent
updated: 2026-12-19
links:
  clickup:
  github:
---

# Research — redis-ready-for-1m-users

> Read-only phase. **No implementation is allowed in this command.**

> **In short**
> - What changes: 4 code parts (A–D) in a small part of the code. Every Redis call in the app goes through one file, `serverRequests/radis/index.ts`. Part E (the measurement) cannot give a real number today.
> - Why: one stuck counter can block an address forever. A stuck *global* counter could turn search analysis off for every shopper. And 16.1 KB per search text fills 1.5 GB at about 95,000 texts.
> - What you will see: no change for shoppers; sign-in and search keep working when Redis is nearly full.
> - Main risk: an existing test locks in the stuck-counter bug (F-3), and staging has only 145 search log rows from 10 users — no real repeat rate (F-9).
> - Next: spec — it turns A–D into checks and decides what part E delivers (OQ-1).

## Goal

The server Redis holds 1.5 GB and drops nothing when full (`noeviction`). One
search text costs 16.1 KB. So about 95,000 texts fill it, and then every write
fails: our caches, the rate limits, the OTP (SMS code) guard, and the backend
OTP service that shares this Redis. Full case: `intake.md > Ticket Summary`.

Research found where each part touches the code, and one surprise for part E:
there is no real traffic to measure yet.

**This ticket must:** keep Redis small and safe enough for 1M daily users with
no ops change, in parts A–D, and decide what part E can honestly deliver.

### Findings

Each finding has an id (`F-n`) so later docs can point to it.

**F-1 — one door to Redis.** Only one file imports the Redis client (`ioredis`):
`serverRequests/radis/index.ts:1`. The client object is not exported. So every
Redis write in the app goes through one of these functions:

| Function | What it writes | Kind |
|---|---|---|
| `RedisSet` (line 80) | any cache value, as JSON, with an expiry (default 120 s) | cache |
| `StoreCurrency` (line 58) | `currency-<country>`, as JSON | cache |
| `fixedWindowRateLimit` (line 124) | a counter (`INCR` + `EXPIRE`) | state |
| `otpRateLimit` (line 205) | 3 OTP keys, in one Lua script | state |
| `removeRedis` (line 89), `flushOtpLimitsAction` (line 275) | deletes only | frees memory |

"Cache" = data the app can build again. "State" = a count or a guard that the
app cannot build again. So the memory guard (part C) has a clear place to stand.

**F-2 — the counter uses three commands, not one.** `fixedWindowRateLimit`
(`serverRequests/radis/index.ts:132-141`):

```
INCR key                 → count
if count == 1: EXPIRE key window
TTL key                  → if -1, the answer says "window" (line 141)
```

If the `EXPIRE` is lost, the key never expires. The `TTL` step sees `-1` but
only hides it in the answer; it does not repair the key. Each command can wait
up to 3 s (`COMMAND_TIMEOUT_MS`, line 16).

**F-3 — ⚠️ a test locks in the bug.** `tests/serverRequests/radis/index.test.ts:534`
("refuses past the limit and falls back to the window when no time is left")
feeds `TTL -1` and asserts that `EXPIRE` is **not** called. Its message says
"the window was restarted mid-way". Part A must change this test; it is the
natural red test for the fix.

**F-4 — seven limiters, and one is global.** Seven callers use
`fixedWindowRateLimit` (full list: `intake.md > The request`). One key is the
same for every shopper:

```
search:analyze:rl:global   limit 300 per 60 s   (services/elastic/analyzeSearchText.ts:57-60)
```

If that key ever loses its expiry, the count grows past 300 and stays there.
Then `!budget.allowed` (`analyzeSearchText.ts:144`) skips search analysis for
**every** shopper, forever. Not seen on the server; only the
`register-device:rl:<hash>` key was seen stuck (holding 11 of 30).

Two callers read `ttl === 0` as "the limiter is not available"
(`semanticTextSearch.ts:212`, `analyzeSearchText.ts:136`). So the fix must keep
the answer's shape: `ttl` is 0 only on a failure.

**F-5 — where the cache writes come from.** Every `RedisSet` and `StoreCurrency`
caller on 2026-12-19:

| Key | Lives | Written in |
|---|---|---|
| `search:text-vector:v1:<sha1>` | 24 h | `services/elastic/semanticTextSearch.ts:159` |
| `search:analyze:v2:<sha1>` | 24 h | `services/elastic/analyzeSearchText.ts:245` |
| `photo-search:vector:<sha256>` | 600 s | `app/api/image-search/similar/route.ts:125` |
| `product-slug:…`, `product-id-…-global`, `…-qtyPrices` | 120 s | `serverRequests/product.tsx:189-193`, `255-259` |
| `product-meta-v2-…` | 120 s | `serverRequests/product.tsx:373` |
| `<slug>-<country>-<lang>` | 120 s | `app/(client)/[lang]/products/[productId]/page.tsx:44` |
| `countries-<country>-<lang>` | 120 s | `serverRequests/product.tsx:142` |
| listing meta | 300 s | `serverRequests/meta/listing.tsx:303` |
| home meta | 120 s | `serverRequests/meta/home.ts:123` |
| `colors-sizes` | 120 s | `serverRequests/analyticsUtility.ts:46` |
| seller permissions, fresh + stale | own times | `services/elastic/sellerComments.ts:196-197` |
| `currency-<country>` | `PRODUCT_REDIS_TTL_SECONDS` | 4 callers (featured, flash deals, listing, `serverRequests/currency.ts`) |

"120 s" = the `RedisSet` default when no time is given
(`PRODUCT_REDIS_TTL_SECONDS` or 120, line 83).

**F-6 — a key nobody reads.** The product page writes
`RedisSet(`${Params.productId}-${lang}`, JSON.stringify(metaData))`
(`products/[productId]/page.tsx:44`). No `RedisGet` in the app reads that key
shape. It is also JSON inside JSON. So each product view writes one extra key
for nothing. Its size was not measured.

**F-7 — why one product gets two keys.**

| Entry | Country comes from | Case |
|---|---|---|
| web product page and modal | the URL (`sy-en` split, `page.tsx:20` and `:67`) | lower case |
| mobile API `/api/mobile/product/details/[slug]` | the `country` header, `?.trim() \|\| "sy"` (`route.ts:226`) | as sent — no lower-casing |
| mobile API `/api/mobile/product/qty/[slug]` | same (`route.ts:34`) | as sent |

So a mobile call with `SY` writes `product-id-320-SY-ar-global`, and the web
writes `…-sy-…`. The slug goes into the key as given (`product.tsx:155`, `227`,
`286`). The server showed one slug in both forms (`é` and `%C3%A9`); the code
does not show which entry gives the encoded form (OQ-9).

**F-8 — the vector cache, and why float32 is safe.**

```
search text ─► cleanSearchText ─► sha1 ─► RedisGet ─► hit: use it
                                             │
                                             └─ miss: Gemini ─► unit vector (768 numbers)
                                                                 └─► RedisSet (not awaited)
```

- Read and write: `semanticTextSearch.ts:146` and `:159`. Two users: the
  listing (`elasticSearch.ts:256`, with the per-caller limit) and the overlay
  (`semanticTextSearch.ts:435`, no limit).
- The app does no math with a cached vector. It only sends it to Elasticsearch
  as `query_vector` (`buildMeaningListQuery`, `semanticTextSearch.ts:225-233`,
  and the overlay's queries). The noise floor uses the scores Elasticsearch
  sends back.
- Today the vector is JavaScript doubles (`toUnitLength`,
  `utils/server/imageEmbedding.ts:49-52`), so JSON writes about 17 digits per
  number. Elasticsearch reads `query_vector` as 32-bit floats. So a float32
  copy gives Elasticsearch the same numbers it uses today.
  *Source for the last claim: Elasticsearch `dense_vector` docs (float = 4
  bytes per dimension). Not tested in this repo yet — OQ-5.*
- The new key needs a new name (`v2`). The old `v1` keys expire within 24 h.

**F-9 — ⚠️ part E cannot measure real traffic.** Read-only count of the search
log on staging (`search_logs_develop`, 2026-12-19, through an ssh tunnel):

| What | Value |
|---|---|
| Rows | 145 |
| Different texts | 61 |
| Different users | 10 |
| Dates | 2026-12-02 to 2026-12-18 (12 days with rows) |
| Busiest day | 2026-12-14: 39 rows, 25 different texts, 3 users |
| Median different texts per active day | 5 |

Three reasons this is not the "real repeat rate":

1. There is no production yet (owner, 2026-08-25). These are testers.
2. The log keeps one row per text per person, forever
   (`logSearchTerm`, `services/elastic/helpers.ts:3089-3128`: a row is added
   only when no row with the same text and identity exists). So a repeat search
   adds no row. "Searches per day" is not in the log at all.
3. The log holds only texts a shopper stayed on for 1.5 s, or that the listing
   page logged. The vector cache sees every search text.

So part E, as written ("research.md holds the real searches per day"), cannot
be met before launch. Spec decides what E delivers instead (OQ-1).

**F-10 — the guard's input.** The plan doc confirmed our Redis user may run
`INFO`. `INFO memory` gives `used_memory` and `maxmemory`. On a Redis with
`maxmemory 0` (no limit, common on a laptop) there is no line to compare with
(OQ-2).

## Relevant directories

Where the work lives. Every row is a real path from the findings above.

- `serverRequests/radis/` — the one Redis door (F-1). Parts A, B (a byte
  read/write) and C live here.
- `services/elastic/` — the vector cache (`semanticTextSearch.ts`), the
  analyser cache and its global limiter (`analyzeSearchText.ts`), the search
  log (`helpers.ts`, `searchHistory.ts`). Part B, and part E's data.
- `serverRequests/product.tsx` — the product keys. Part D.
- `app/(client)/[lang]/products/[productId]/`, `app/(client)/[lang]/@modal/(.)products/[productId]/`
  — the web product entries (lower-case country). Part D, F-6.
- `app/api/mobile/product/` — the mobile entries (country as sent). Part D.
- `app/api/image-search/similar/` — the photo vector cache (OQ-6).
- `tests/serverRequests/radis/`, `tests/services/elastic/`, `tests/serverRequests/product.test.ts`,
  `tests/app/api/mobile/product/` — the tests to extend.

## Relevant config files

The env values that set lifetimes and limits. Example: `PRODUCT_REDIS_TTL_SECONDS`
empty → a product stays 120 s.

- `.env.example:91-94`, `.env.server.example:112-115` — `REDIS_URL`,
  `REDIS_USERNAME`, `REDIS_PASS`, `PRODUCT_REDIS_TTL_SECONDS`. Part C adds the
  memory line here, with a role name (CLAUDE.md "Stack-agnostic naming": no
  technology in a new name).
- `SEARCH_ANALYZE_CACHE_SECONDS`, `SEARCH_ANALYZE_MAX_PER_MINUTE`
  (`analyzeSearchText.ts:62-65`) — analyser lifetime and the global limit.
- `OTP_COOLDOWN_SECONDS`, `OTP_SESSION_MAX`, `OTP_IP_MAX`, `OTP_WINDOW_SECONDS`
  (`radis/index.ts:215-229`) — the OTP guard. Not changed (owner decision 4).
- No protected runtime path is involved: not `proxy.ts`, not `next.config.ts`,
  not Sentry or `instrumentation*`, not `.github/workflows/**`.

## Possibly affected services

Who feels a change. Example: if part C skipped a limiter write by mistake, guest
sign-in (register-device) would lose its limit.

- **Guest sign-in** (`/api/auth/register-device`) — limiter; part A.
- **Search by meaning** (listing + overlay) — vector cache (B), embed limiter
  (A), guard (C). A skipped vector write means a repeat of that text calls
  Gemini again (about 0.3 s, plan doc).
- **Search analysis** — global limiter (A, F-4), answer cache (C).
- **Paid routes, AI autofill, search history, seller comment replies** —
  limiters (A).
- **Product page, web and mobile** — product keys (D), cache writes (C).
- **Seller dashboard permissions** — `sellerComments.ts` keeps a fresh and a
  stale copy. If C skips them, the live read still works, but the stale
  fallback is gone while Redis is above the line (OQ-4).
- **OTP send** — `otpRateLimit`. Must not change and must never be skipped.
- **Backend OTP service** — shares the Redis. Gains room from B and C; no code
  of ours touches its keys.

## Test / validation commands available

The checks the plan can use. Not run in this stage.

- `pnpm test:run` — the unit suite (Vitest, `tests/`, isolated: no network, no
  Redis; `vitest.config.ts` header). Parts A–D are tested here.
- `pnpm lint` — ESLint.
- `next typegen` then `tsc --noEmit` — the type check (no package script; CI
  runs typegen first).
- `pnpm lint:i18n-parity` — not needed unless a user-visible string is added
  (none expected).
- `pnpm test:e2e:live` — the browser suite on staging. Not a fit: it cannot see
  Redis memory.

**Test layout and naming.** Tests live under `tests/`, in a folder that mirrors
the source path, named `<file>.test.ts` (example:
`serverRequests/radis/index.ts` → `tests/serverRequests/radis/index.test.ts`).
Runner: Vitest, project `unit`. The Redis client is a stand-in object
(`fake.client.incr`, `.expire`, `.ttl` in the limiter tests). Every assertion
carries a plain message (CLAUDE.md "Testing"). Expected-failure marker:
`it.fails` exists in the repo but only in `tests/e2e/actions/`; the unit suite
does not use one.

## Risks and unknowns

The hook: two of the five parts are less certain than the plan doc says.

- **Part E has no real data** (F-9). Impact: high for the 1M sizing claim;
  likelihood: certain. The guard (C) keeps sign-in safe either way; only "how
  many texts fit" stays a guess.
- **The guard can skip a write it should not** (F-1, F-5). Impact: high — a
  skipped limiter or OTP write turns a guard off. Likelihood: low if the guard
  sits only inside the cache functions.
- **The guard reads `INFO` on the request path.** Impact: medium — up to 3 s
  per read if Redis hangs (F-2). Likelihood: low if the read is cached and
  never awaited by a write.
- **A Buffer is not a Float32Array.** A byte value read back from Redis may
  start at an offset that is not a multiple of 4. Impact: wrong numbers or a
  crash on read. Likelihood: medium without a copy. Plan detail.
- **The F-3 test must change.** Impact: low; it is the red test of part A.
- **Day 1 after part B:** every text misses once (owner accepted, intake).
- **The cause of the stuck key is not proven.** A lost `EXPIRE` (timeout,
  restart between commands) fits the code, but no log shows it. Sentry's
  server DSN was empty before 2026-12-10 (memory note), so older errors are
  gone. The fix covers every cause, because the key is repaired on its next
  use.

## Open questions

Each question has a stable id (`OQ-1`, `OQ-2`, …). `spec.md` must answer every
one of them, or defer it on purpose.

| ID | Question | Why it matters |
|------|----------|----------------|
| OQ-1 | Part E: staging has 145 log rows from 10 testers, and the log keeps one row per text per person (F-9). What does E deliver instead: a count to run after launch (a runbook), a size table from the plan doc's assumption, or a cache hit/miss count in the app (new code)? | The intake "done" line for E cannot be met before launch. Spec must change it, not skip it. |
| OQ-2 | The memory line: 70% of `maxmemory`, or another value? What does the guard do when `maxmemory` is 0 (no limit)? | Too high: no room for the backend OTP service. 0 must mean "no guard", or a laptop never caches. |
| OQ-3 | How often does the guard read `INFO memory`, and does a write ever wait for that read? | A write that waits adds up to 3 s when Redis hangs. Too rare a read lets a burst pass the line. |
| OQ-4 | Which writes may the guard skip? Proposal from F-1/F-5: only `RedisSet` and `StoreCurrency`. Do the seller permission copies (fresh + stale) count as cache? | A skipped stale copy removes the seller dashboard's fallback while Redis is above the line. |
| OQ-5 | How is "same top-20 as before" proven for float32? A unit test of the byte round trip, plus a one-time comparison on staging? | F-8 argues it is the same, from the Elasticsearch docs; no test in this repo shows it yet. |
| OQ-6 | Is the photo search vector cache (600 s, JSON) in or out? | Same JSON size problem, but it lives 10 min, not 24 h. |
| OQ-7 | How is a stuck key repaired: on any call that sees `TTL -1`, set the expiry? And does the fix stay "three commands", or become one atomic step? | The server key `register-device:rl:<hash>` stays stuck after the deploy without a repair. The answer's shape must stay (F-4). |
| OQ-8 | The test at `tests/serverRequests/radis/index.test.ts:534` asserts the bug. Is changing it the red test for part A? | A test that locks in a bug must change in the same commit, or the fix looks like a break. |
| OQ-9 | Which entry gives the encoded slug (`%C3%A9`)? Should the key use a lower-case country and a decoded slug, while the backend URL stays as it is today? | Part D must fix the key, not the request to the backend. |
| OQ-10 | The key nobody reads (F-6): remove it as part of D, or leave it? | One extra write per product view, and it is JSON inside JSON. |
| OQ-11 | The env name for the memory line. | CLAUDE.md: a new name must say the role, never the technology. |
| OQ-12 | Old `search:text-vector:v1:*` keys after B: let them expire (24 h), or delete them? | Deleting needs a scan of the shared Redis; letting them expire costs nothing. |
| OQ-13 | The cause of the stuck key is not proven (Risks). Accept "cause unknown; the fix covers every cause"? | Otherwise research would need logs that no longer exist. |

## Notes

The hook: the code is smaller than the problem. One file holds every Redis call,
so a guard has one place to stand.

- Read-only. I read the code and ran one read-only count on the staging search
  log (F-9) through a short ssh tunnel, closed after the count. The count
  script lived outside the repo.
- No code was changed during research.
- No observability runtime configs were modified.
- `docs/redis-capacity-plan.md` still has uncommitted changes (intake note).
