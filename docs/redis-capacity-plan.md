# Redis ready for 1M users — one work item for the `wf` workflow

> **In short**
> - What changes: one work item with 5 parts: fix a live rate-limit bug, store search vectors as binary, stop cache writes before Redis is full, one cache key per product page, and measure the real search repeat rate. No ops change: same Redis, same settings.
> - Why: the server Redis has a 1.5 GB cap and never drops keys. At 1M daily users the app needs about 10–21 GB.
> - What you will see: search, sign-in and product pages keep working on a busy day.
> - Main risk: today a full Redis can stop the OTP codes (SMS) for the whole platform.
> - Next: start the work item with the command in section 3.

Facts below come from a read-only check of the server Redis on **2026-12-19**
(from inside the `trydos-storefront` container: `INFO`, `SCAN`, `MEMORY USAGE`,
`TTL`), and from the code at that date.

---

## 1. Why this work item exists

A search vector costs **16.1 KB** in Redis. The server Redis holds **1.5 GB**.

```
1.5 GB ÷ 16.1 KB ≈ 95,000 search texts per 24 h ≈ 100k daily users
```

After that, Redis refuses every write (`maxmemory-policy noeviction`). The
same Redis also holds the backend OTP service's keys (`otp_dev:*`). So a busy
search day can stop sign-in for everybody.

### The server Redis (2026-12-19)

| Setting | Value |
|---|---|
| Version | Redis 7.4.12, standalone |
| `maxmemory` | **1.5 GB** |
| `maxmemory-policy` | **`noeviction`** (full → every write fails) |
| Persistence | AOF on + RDB snapshots |
| Used | 3.84 MB, 242 keys in db0, 2 in db1 |
| Machine RAM | 31.34 GB, **shared with Elasticsearch** (both on `10.70.10.20`) |
| Other users | backend OTP service (`otp_dev:*`), a queue worker's metrics (`PROMETHEUS_*`), db1 |

### Size estimate at 1M daily users

Assumptions (not measured yet; part E measures them): 3 searches per user per
day, 20–40% new texts, 10 product views per user per day.

| What | Lives | Per key (measured) | Today (JSON) | With binary vectors |
|---|---|---|---|---|
| Search vectors | 24 h | 16.1 KB | **9.7–19.4 GB** | 2.2–4.4 GB |
| Analyser answers | 24 h | ~0.3 KB (estimate) | 0.2–0.4 GB | same |
| Product page data | 2 min | ~5 KB per view | 70–200 MB | same |
| Listing metadata | 5 min | 1.7 KB | 20–100 MB | same |
| Rate limits + OTP guards | 1 min–1 h | 0.1–0.2 KB | 10–30 MB | same |
| **Total** | | | **~10–21 GB** | **~2.5–5.5 GB** |

### What breaks when Redis is full

| Part | What happens | Source |
|---|---|---|
| Our caches | Stop saving; pages slower | `serverRequests/radis/index.ts` `RedisSet` |
| Search by meaning | New texts turn off; words search only | `services/elastic/semanticTextSearch.ts` `searchTextVector` |
| Paid routes, AI autofill | Answer 503 "busy" | `utils/server/paidRouteGuard.ts:77`, `app/api/seller/products/ai-autofill/route.ts:54` |
| OTP abuse guard | Turns off (allows every send) | `serverRequests/radis/index.ts` `otpRateLimit` catch |
| Backend OTP service | Its writes fail too | shares this Redis (`otp_dev:*` keys) |

---

## 2. The five parts

| Part | What | Why | Size |
|---|---|---|---|
| **A** | Rate-limit counter always gets its expiry | Live bug: a counter can block an address forever | small |
| **B** | Search vectors stored as float32 bytes | 16.1 KB → ~3.7 KB per text (4.5× less) | medium |
| **C** | The app stops writing cache keys before Redis is full | A full cache can never break sign-in | small |
| **D** | One cache key per product page | Same page cached twice today | small |
| **E** | Measure the real search repeat rate | Replaces the "20–40%" guess; shows if 1.5 GB is enough | research only, no code |

### A — the counter that never resets

**Real case (server, 2026-12-19):** the key `register-device:rl:<hash>` holds
**11** and has **no expiry** (`TTL -1`). The limit is **30 calls per 10 minutes**
(`app/api/auth/register-device/route.ts:41-42`). At 31, every guest from that
address cannot start a session, forever.

**Why:** `fixedWindowRateLimit` (`serverRequests/radis/index.ts:124-142`) uses
two separate commands:

```
INCR key            ← step 1: add 1
EXPIRE key 600      ← step 2: only when the count is 1
```

If step 2 is lost (3 s command timeout, restart, network drop), the key lives
forever. Five limiters use this function: register-device, search history,
paid routes, AI autofill, and the search-by-meaning Gemini limit.

### B — binary vectors

`RedisSet` saves values as `JSON.stringify(value)` (`serverRequests/radis/index.ts:84`).
A vector of 768 numbers becomes about 16,200 characters. As float32 bytes it
is 768 × 4 = 3,072 bytes (about 3.7 KB in Redis). Elasticsearch stores the
product vectors as `int8_hnsw`, which is much less precise than float32.

### C — a memory guard in the app (no ops change)

**Owner rule (2026-12-19): no ops change.** Same Redis, same `maxmemory`, same
`noeviction`. So Redis itself cannot protect the OTP and limit keys. The app
must do it.

**The idea:** the app checks how full Redis is. Above a line, it **stops
writing cache keys**. OTP guards and limits keep writing.

```
Redis 1.5 GB
├── 0 ─────────── 70% ──────────── 100%
│   cache + state   │  state only   │
│   write freely    │  cache writes │
│                   │  are skipped  │
```

- The app reads `used_memory` and `maxmemory` from `INFO memory` (allowed for
  our Redis user; checked 2026-12-19). It keeps the answer for a few seconds,
  so it does not ask on every write.
- A skipped cache write is never an error: the next request is a cache miss
  and builds the data again.
- Keys expire (vectors after 24 h, products after 2 min), so memory goes down
  by itself and cache writes start again.
- The line (70% here) is a starting value, env-tunable. Research decides it.

**What it does not do:** it does not make the cache bigger. With binary vectors
(part B), 70% of 1.5 GB holds about **280k** search texts
(1.05 GB ÷ 3.7 KB). In JSON it would be about 65k. If more texts come in one
day, the extra ones are not cached: a repeat of such a text calls Gemini again
(about 0.3 s, and quota). Part E shows how many texts that will be.

**Why not change the Redis setting from the app?** Our Redis user can run
`CONFIG GET`, and maybe `CONFIG SET`. But the setting is for the whole Redis,
including the backend OTP service. That is an ops change in disguise. Out.

### D — one key per product page

```
product-id-320-SY-ar-global                                  ← country in capitals
product-meta-v2-Domaine-de-la-Romanée-Conti-293-en-sy
product-meta-v2-Domaine-de-la-Roman%C3%A9e-Conti-293-en      ← encoded slug, other key shape
```

### E — the real repeat rate

The search history is saved on the server, in Elasticsearch
(`services/elastic/searchHistory`). One count gives "searches per day" and
"different texts per day". That number shows if 1.5 GB is enough with parts B
and C, or how many repeat searches will call Gemini again.

---

## 3. Run the work item

### Before you start

```bash
git checkout development && git pull      # base branch is development, never main or develop
git status                                # must be clean
```

> `docs/workflow/running-a-ticket.md` still says `develop` in its first block.
> `develop` is dead. Use `development`.

### The commands

```
/wf:start development redis-ready-for-1m-users "Redis ready for 1M daily users"
/wf:next redis-ready-for-1m-users        # research
/wf:next redis-ready-for-1m-users        # spec
/wf:next redis-ready-for-1m-users        # plan   ← stop, read, then go on
/wf:next redis-ready-for-1m-users        # review (GATE)
/wf:next redis-ready-for-1m-users        # implement
/wf:next redis-ready-for-1m-users        # verify (GATE)
/wf:publish-pr redis-ready-for-1m-users  # PR against development
```

`/wf:status redis-ready-for-1m-users` is safe at any time.

### Paste into intake

```markdown
Request: make Redis safe and small enough for 1M daily users, in five parts,
with NO ops change (same Redis, same maxmemory 1.5 GB, same noeviction).
Facts and sources: docs/redis-capacity-plan.md (server check 2026-12-19).

- A. fixedWindowRateLimit (serverRequests/radis/index.ts:124) runs INCR and
  EXPIRE as two commands. On the server, register-device:rl:<hash> held 11
  with TTL -1 (limit 30 per 600 s). Every counter must always get its expiry,
  including a key that already has none.
- B. Store the search vector cache (search:text-vector:v1:<sha1>, 24 h,
  services/elastic/semanticTextSearch.ts `CACHE_PREFIX`) as float32 bytes, not JSON:
  16.1 KB → ~3.7 KB per text.
- C. A memory guard: above a line of Redis memory (start: 70% of maxmemory,
  env-tunable), the app skips cache writes. OTP guards and rate limits always
  write. So a full cache can never block them.
- D. One product cache key per product, language and country (today "SY"/"sy"
  and "é"/"%C3%A9" make two keys).
- E. Measure searches per day vs different texts per day from the search
  history, to see if 1.5 GB is enough with B and C.

## Constraints I already know
- Product direction: no visible change for shoppers. Same limits, same lifetimes (vectors 24 h, products 120 s), same search results.
- Hard boundaries: the "fail open" rule of the limiters stays (Redis down → allowed, `ttl: 0`). otpRateLimit logic does not change (it is already one Lua script), and the guard never skips it. No change to the Gemini call, the noise floor or the listing query. Env names follow the role, never a technology. NO ops change: no new Redis, no CONFIG SET, no change to maxmemory or the policy.
- Must revert as: one commit per part (A, B, C, D), so each part can be reverted alone.
- Shared resources this spends: B's new key version starts empty, so day 1 after the deploy makes one Gemini call per text again. C reads INFO memory from the shared Redis (a few times a minute per server, not per request). E reads the search history once.
- Output safety: no address, phone, token, Redis password or shopper text in a test message, a log, a doc or the PR.

## Verified vs assumed
| Claim | verified / assumed | Evidence |
|---|---|---|
| INCR and EXPIRE are two calls | verified | serverRequests/radis/index.ts:132-135 |
| A limiter key with TTL -1 exists on the server | verified | server check 2026-12-19 |
| A lost EXPIRE is the cause | assumed — check at research | no log proves which call failed |
| Five callers use fixedWindowRateLimit | verified | grep fixedWindowRateLimit( |
| JSON vector = 16.1 KB in Redis | verified | MEMORY USAGE on the server, 2026-12-19 |
| float32 keeps the same top-20 search results | assumed — check at research | compare kNN with both vectors |
| Server Redis: 1.5 GB, noeviction, AOF on | verified | INFO / CONFIG GET, 2026-12-19 |
| The backend OTP service shares this Redis | verified | otp_dev:v1:* keys on the server |
| Our Redis user may run INFO | verified | INFO answered in the server check, 2026-12-19 |
| Every cache write goes through RedisSet or StoreCurrency | assumed — check at research | grep the callers again |
| 20–40% of searches are new texts | assumed — part E measures it | |

## Neighbouring work
| Piece | In or out | Why |
|---|---|---|
| Photo search vector cache (app/api/image-search/similar/route.ts:125) | decide at research | same JSON style, lives only 10 min |
| A shorter vector lifetime than 24 h | out | owner decision |
| Elasticsearch RAM on 10.70.10.20 | out | separate question; research only notes the shared RAM |
| The backend OTP service's own Redis use | out | the backend team owns it |
| A second Redis, or any Redis setting change | out | owner rule: no ops change |

## Done means
- A. A rate-limit counter can never live without an expiry; a stuck key is repaired on its next use.
- B. A cached search vector is ~3.7 KB in Redis, and the search gives the same top-20 as before.
- C. Above the memory line, cache writes are skipped and OTP guards and rate limits still write. Below it, everything works as today.
- D. Two URLs for the same product (any case, encoded or not) read the same cache key.
- E. research.md holds the real searches/day vs different texts/day, and how many repeat searches will call Gemini again.
- Every bug fix (A, D) has a test I saw red first, then green.
```

---

## 4. What to watch at each stage

### Research

It must close these open questions, each with an `OQ-n` id:

| Question | Why it matters |
|---|---|
| Real searches/day vs different texts/day (part E) | Shows if 1.5 GB is enough with B + C |
| Where is the memory line? (70% is a start) | Too high: no room for the backend OTP service. Too low: fewer texts cached |
| How often does the guard read INFO memory? | Too often: extra Redis calls. Too rare: a burst can pass the line |
| Is every cache write covered by the guard? | A missed caller can still fill Redis |
| Does float32 give the same top-20 as JSON? | Part B must not change results |
| Is the photo search cache in or out? | Decide now, not at implement |
| How does the stuck key get repaired? (TTL -1 → set expiry) | Otherwise the server key stays stuck after the deploy |

⚠️ Staging Redis is quiet (242 keys). The repeat rate must come from the
search history, not from the live Redis.

⚠️ The guard does not make Redis bigger. If part E shows many more texts than
fit (about 280k per day with binary vectors at 70%), research must say what
the shopper pays: one more Gemini call for each repeat of an uncached text.

### Spec

- One or more `AC-n` per part. Label each AC with its part (A–E) so the
  mapping stays clear.
- Each AC must say how it can fail. "Works correctly" is not an AC.

### Plan

- **Tests — extend, do not duplicate.** These files already exist:

  | Part | Test file |
  |---|---|
  | A, C | `tests/serverRequests/radis/index.test.ts` (already tests the limiter) |
  | B | `tests/services/elastic/semanticTextSearch.test.ts` |
  | D | the existing tests for `serverRequests/product.tsx` |

- **Profile:** `logic-change` (runs unit tests). `ui-change` runs no tests.
- **Task commits:** one per part, in the order A → D → C → B. The small fixes
  go first. C comes before B, because C protects sign-in even with JSON vectors.
- **The new binary helper (B):** `RedisGet` / `RedisSet` parse JSON. A binary
  value needs a read that returns bytes. Keep it as small as possible.
- **Rollback:** one line per part.

### Review (gate)

- Is the work item still one change you can review in one sitting? If the plan
  grows past the five parts, stop and ask.
- Check that the guard (C) never touches the OTP guard or the rate limits, and
  that a failed INFO read means "write as today", not "skip everything".

### Implement

- A and D are bug fixes: write the test, **see it red**, then fix, see it green.
  Name the test in the commit message.

### Verify

- Every `AC-n` has a test or a measured number.

### After the PR is merged (no ops step)

The normal deploy is enough: a push to `development` deploys the storefront.
No Redis change, no new server.

1. If research chose a memory line other than the default, set it in the
   server env first (back up `.env.server` before).
2. After the deploy, check the stuck `register-device:rl:*` key now has an expiry.
3. Check new search vectors are about 3.7 KB (`MEMORY USAGE` on one `v2` key).
4. Check `INFO memory` once a day for the first week: used memory should stay
   below the line.
