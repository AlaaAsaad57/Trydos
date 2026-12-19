---
ticket: redis-ready-for-1m-users
stage: intake
mode: standard
status: complete
owner: developer
updated: 2026-12-19
links:
  clickup:
  github:
---

# Intake — redis-ready-for-1m-users

> First stage. Qualify the request only. **No technical planning allowed.**

> **In short**
> - What changes: 5 parts — fix a rate-limit counter that can lose its expiry, store search vectors as bytes, skip cache writes when Redis is nearly full, one cache key per product page, and measure the real search repeat rate. No ops change.
> - Why: the server Redis holds 1.5 GB and never drops keys. At 1M daily users the app needs about 10–21 GB. When Redis is full, the OTP (SMS code) guard and the backend OTP service break too.
> - What you will see: nothing changes for shoppers on a normal day. On a busy day, sign-in and search keep working.
> - Main risk: part C (the memory guard) must never skip an OTP guard or a rate limit write.
> - Next: research — it measures the repeat rate and closes the open questions below.

## Ticket Reference

- Slug: `redis-ready-for-1m-users`
- No ClickUp ticket was given.
- Source: the owner's command on 2026-12-19:
  `/wf:start development redis-ready-for-1m-users "Redis ready for 1M daily users"`.
- Main input: `docs/redis-capacity-plan.md`. Its facts come from a read-only
  check of the server Redis on 2026-12-19 (`INFO`, `SCAN`, `MEMORY USAGE`,
  `TTL`, run from inside the `trydos-storefront` container).

## Ticket Summary

One search text costs **16.1 KB** in Redis. The server Redis holds **1.5 GB**.

```
1.5 GB ÷ 16.1 KB ≈ 95,000 search texts per 24 h ≈ 100k daily users
```

After that, Redis refuses every write, because its policy is `noeviction`
(a full Redis drops nothing, so every new write fails). The same Redis also
holds the backend OTP service's keys (`otp_dev:*`). So a busy search day can
stop sign-in for everybody.

The owner wants Redis to stay safe at 1M daily users **with no ops change**:
same Redis, same 1.5 GB, same `noeviction`. The app must do the work, in
5 parts (A–E). Source: `docs/redis-capacity-plan.md` > sections 1 and 2.

## Ticket Metadata

- id / slug: `redis-ready-for-1m-users`
- title: Redis ready for 1M daily users
- owner: developer
- created: 2026-12-19
- links: none yet

## The request (first look, not a plan)

The server Redis on 2026-12-19:

| Setting | Value |
|---|---|
| Version | Redis 7.4.12, standalone |
| `maxmemory` | 1.5 GB |
| `maxmemory-policy` | `noeviction` (full → every write fails) |
| Used | 3.84 MB, 242 keys in db0, 2 in db1 |
| Machine RAM | 31.34 GB, shared with Elasticsearch (both on `10.70.10.20`) |
| Other users | backend OTP service (`otp_dev:*`), a queue worker's metrics (`PROMETHEUS_*`), db1 |

The 5 parts, as the owner wrote them in `docs/redis-capacity-plan.md` > section 3:

| Part | What the owner asks | Real case or reason |
|---|---|---|
| **A** | Every rate-limit counter always gets its expiry. A key that already has none is repaired on its next use. | On the server, `register-device:rl:<hash>` held **11** with **no expiry** (`TTL -1`). The limit is 30 calls per 600 s. At 31, guests from that address can never start a session again. |
| **B** | Store the search vector cache (`search:text-vector:v1:<sha1>`, 24 h) as float32 bytes, not JSON. | 16.1 KB → about 3.7 KB per text. |
| **C** | A memory guard: above a line of Redis memory (start value 70% of `maxmemory`, env-tunable), the app skips cache writes. OTP guards and rate limits always write. | A full cache must never block sign-in. |
| **D** | One product cache key per product, language and country. | Today `SY` / `sy` and `é` / `%C3%A9` make two keys for the same page. |
| **E** | Measure searches per day vs different texts per day from the search history. No code. | Replaces the "20–40% new texts" guess, and shows if 1.5 GB is enough with B and C. |

A float32 is a number stored in 4 bytes. 768 numbers × 4 = 3,072 bytes.

What a first read of the tree shows (research checks each item):

- `fixedWindowRateLimit` runs `INCR`, then `EXPIRE` only when the count is 1,
  as two separate commands (`serverRequests/radis/index.ts:132-135`). If the
  second command is lost, the counter lives forever.
- `RedisSet` saves every value as `JSON.stringify(value)`
  (`serverRequests/radis/index.ts:84`).
- The vector cache key is built at `services/elastic/semanticTextSearch.ts:92-96`
  (prefix `search:text-vector:v1:`, 24 h).
- ⚠️ **Correction to the plan doc:** the doc says five callers use
  `fixedWindowRateLimit`. On 2026-12-19 the code has **seven**:

  | Caller | File |
  |---|---|
  | guest sign-in (register-device) | `app/api/auth/register-device/route.ts:60` |
  | search history | `app/api/search/history/route.ts:73` |
  | AI autofill | `app/api/seller/products/ai-autofill/route.ts:49` |
  | search analyser budget | `services/elastic/analyzeSearchText.ts:135` |
  | search-by-meaning Gemini limit | `services/elastic/semanticTextSearch.ts:207` |
  | paid routes | `utils/server/paidRouteGuard.ts:72` |
  | seller comment replies | `services/elastic/sellerComments.ts:300` |

  Part A fixes the shared function, so all seven get the fix. Research confirms
  that no caller depends on the old behaviour.

## Owner decisions so far

All from `docs/redis-capacity-plan.md`, decided 2026-12-19. `spec` turns them
into `AC-n` (the checks that prove the work is done).

| # | Decision |
|---|---|
| 1 | **No ops change.** No new Redis, no `CONFIG SET`, no change to `maxmemory` or the policy. |
| 2 | No visible change for shoppers: same limits, same lifetimes (vectors 24 h, products 120 s), same search results. |
| 3 | The limiters keep "fail open": Redis down → the call is allowed, `ttl: 0`. |
| 4 | `otpRateLimit` logic does not change (it is already one Lua script), and the guard (C) never skips it. |
| 5 | No change to the Gemini call, the noise floor or the listing query. |
| 6 | Env names follow the role, never a technology. |
| 7 | One commit per part (A, B, C, D), so each part can be reverted alone. |
| 8 | No address, phone, token, Redis password or shopper text in a test message, a log, a doc or the PR. |
| 9 | Out of scope: a shorter vector lifetime than 24 h, Elasticsearch RAM, the backend OTP service's own Redis use, a second Redis or any Redis setting change. |
| 10 | Decide at research: the photo search vector cache (`app/api/image-search/similar/route.ts:125`, same JSON style, lives 10 min). |

Known costs the owner accepted:

- B's new key version starts empty. So on day 1 after the deploy, each new
  search text calls Gemini once again.
- C reads `INFO memory` from the shared Redis a few times a minute per server,
  not on every request.
- E reads the search history once.

## User Story

> As a shopper on a busy day, I want sign-in, search and product pages to keep
> working when many people use the app, so that I can always get my SMS code
> and find products — and as the owner, I want this without a new Redis or a
> Redis setting change.

## Acceptance Criteria Presence Check

- Present? yes, as a "Done means" list, not yet as `AC-n`.
- Notes: the plan doc gives one testable line per part:
  - A. A rate-limit counter can never live without an expiry. A stuck key is
    repaired on its next use.
  - B. A cached search vector is about 3.7 KB in Redis, and the search gives
    the same top-20 as before.
  - C. Above the memory line, cache writes are skipped, and OTP guards and
    rate limits still write. Below it, everything works as today.
  - D. Two URLs for the same product (any case, encoded or not) read the same
    cache key.
  - E. `research.md` holds the real searches per day vs different texts per
    day, and how many repeat searches will call Gemini again.
  - Every bug fix (A, D) has a test the owner saw red first, then green.

  `spec` writes them as `AC-n`, one or more per part, each labelled A–E.

## Test Cases Presence Check

- Present? partly.
- Notes: the plan doc names the test files to extend, not new ones:

  | Part | Test file |
  |---|---|
  | A, C | `tests/serverRequests/radis/index.test.ts` |
  | B | `tests/services/elastic/semanticTextSearch.test.ts` |
  | D | the existing tests for `serverRequests/product.tsx` |

  `plan` declares the exact tests. A and D are bug fixes, so each needs a test
  seen red first.

## Workflow Type Check

- Is the goal to *understand* something that already exists? no — the owner
  wants the app to change. Part E is a measurement inside research, not a
  separate study.
- Is the goal to *choose between options*? no — the owner already chose: no
  ops change, app-side guard, binary vectors (`docs/redis-capacity-plan.md` >
  part C, "Why not change the Redis setting from the app?").
- Does a command reproduce behaviour contradicting a *sourced* expectation? no
  incident today. Part A is a real bug with a real stuck key, but that key
  holds 11 of 30, so nobody is blocked yet. Redis uses 3.84 MB of 1.5 GB. So
  this is not a `hotfix`.
- Is the change to make already known, leaving only building it? yes — the
  5 parts are defined; research finds the exact code edges and the numbers
  (memory line, repeat rate).

**How the type was resolved** (CU-7):

| | |
|---|---|
| Resolved type | `development` |
| Source | `argument` |
| ClickUp field said | — |
| Argument said | `development` |

## Missing Information

For `research`, as `OQ-n` (open questions). None of these block intake:

| Question | Why it matters |
|---|---|
| Real searches per day vs different texts per day (part E) | Shows if 1.5 GB is enough with B + C. Staging Redis is quiet (242 keys), so the number must come from the search history in Elasticsearch, not from the live Redis. |
| Where is the memory line? (70% is a start) | Too high: no room for the backend OTP service. Too low: fewer texts cached. |
| How often does the guard read `INFO memory`? | Too often: extra Redis calls. Too rare: a burst can pass the line. |
| Does every cache write go through `RedisSet` or `StoreCurrency`? | A missed caller can still fill Redis. |
| Does float32 give the same top-20 results as JSON? | Part B must not change search results. |
| Is the photo search vector cache in or out? | Decide now, not at implement. |
| How is a stuck key repaired (`TTL -1` → set an expiry)? | Otherwise the server key stays stuck after the deploy. |
| Does any of the 7 `fixedWindowRateLimit` callers depend on the old two-command behaviour? | The plan doc counted 5; the fix touches all 7. |
| Is a lost `EXPIRE` really the cause of the stuck key? | Assumed. No log proves which call failed. |
| What does the shopper pay if part E shows more texts than fit? | At 70% of 1.5 GB with binary vectors, about 280k texts fit per day. Each repeat of an uncached text calls Gemini again (about 0.3 s, and quota). |

For the owner (does not block intake):

- `docs/redis-capacity-plan.md` has uncommitted changes on 2026-12-19 (71 lines
  added, 43 removed vs `77d15d8bb`). `spec` and `plan` cite it, so it should be
  committed.
- `docs/workflow/running-a-ticket.md` still says `develop` in its first block.
  `develop` is dead; the base branch is `development`.

## Readiness Status

`READY`

- Justification: the owner gave the goal, the 5 parts, the hard limits (no ops
  change, fail open, OTP guard untouched) and a "done" line per part, all
  written down in `docs/redis-capacity-plan.md` with server facts from
  2026-12-19. The open items above are discovery work for `research`, not
  missing requirements.
