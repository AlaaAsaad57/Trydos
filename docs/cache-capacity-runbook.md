# Cache capacity — size table for 1M daily users, and the launch runbook

> **In short**
> - What changes: the app's cache now fits a 1.5 GB Redis better (vectors 4.5× smaller), and it stops writing cache before Redis is full.
> - Why: Redis refuses every write when it is full, and it also holds the OTP guards and the backend OTP service's keys.
> - What you will see: on a normal day, nothing. On a very busy day, some searches are slower (no cached vector), but sign-in and OTP keep working.
> - Main risk: at 1M daily users the guard will be on most of the day (section 3). That costs Gemini calls, not errors.
> - Next: run the post-deploy checks (section 4), then the daily counts after launch (section 5).

Ticket: `_specs/redis-ready-for-1m-users/`. Server facts: `docs/redis-capacity-plan.md`
(read-only check, 2026-12-19).

---

## 1. What the app does now

Redis is the app's short-term memory. It holds **1.5 GB** (1,610,612,736
bytes), and when it is full it refuses every new write (`noeviction`). The
same Redis holds the backend OTP service's keys.

| Part | Before | After |
|---|---|---|
| **A** rate-limit counter | a counter that lost its expiry blocked its address for ever | its next call gives it the expiry again |
| **B** search and photo vectors | JSON text, ~16.1 KB per vector | 768 × 4 bytes = **3,072 bytes** (~3.7 KB in Redis) |
| **C** memory guard | Redis filled up, then sign-in and OTP broke | cache writes stop before Redis is full; limits and OTP always write |
| **D** product cache names | `SY` / `sy` and `é` / `%C3%A9` made two copies | one copy per product, language and country |

### The memory guard lines (default)

```
memory used:   0% ──── 55% ── 60% ──── 65% ── 70% ──── 100%
vectors:          write  │ resume│ PAUSE
other caches:                    write  │ resume│ PAUSE
```

| Line | % of 1.5 GB | Bytes (about) |
|---|---|---|
| Vectors pause | 60% | 966 MB |
| Vectors start again | under 55% | 886 MB |
| Other caches pause | 70% | 1,127 MB |
| Other caches start again | under 65% | 1,047 MB |

- `CACHE_PAUSE_AT_MEMORY_PERCENT` moves the 70% line (1–100; empty or
  invalid = 70). Vectors always pause 10 points under it.
- The guard reads `INFO memory` at most once per 5 s per server. A write
  never waits for that read.
- Never paused: rate-limit counters, the OTP guard, deletes.
- "Other caches": product data, page metadata, currency, countries, search
  analysis answers, and the seller permission copies.
- Checked 2026-12-19 on staging: the app's Redis user may run `INFO memory`,
  and `maxmemory` reads 1,610,612,736 (so the guard is active, not off).

---

## 2. Size table at 1M daily users

Every row is **assumed**, from the capacity plan's guesses. Nobody has measured
them yet. Section 5 says how to measure them after launch.

**Assumed:** 1M daily users × 3 searches = 3M searches per day; 20–40% of them
are new texts (600,000–1,200,000 new texts per day); 10 product views per user
per day.

| What | Lives | Per key | Before (JSON) | Now (bytes) | Source |
|---|---|---|---|---|---|
| Search vectors | 24 h | 16.1 KB → 3.7 KB | 9.7–19.4 GB | **2.2–4.4 GB** | measured per key; count assumed |
| Analyser answers | 24 h | ~0.3 KB (estimate) | 0.2–0.4 GB | 0.2–0.4 GB | assumed |
| Product page data | 2 min | ~5 KB per view | 70–200 MB | 70–200 MB | assumed |
| Listing metadata | 5 min | 1.7 KB | 20–100 MB | 20–100 MB | measured per key; count assumed |
| Rate limits + OTP guards | 1 min–1 h | 0.1–0.2 KB | 10–30 MB | 10–30 MB | assumed |
| **Total** | | | **~10–21 GB** | **~2.5–5.5 GB** | |

**What the table says:** even with byte vectors, 1M daily users need about
2.5–5.5 GB. Redis holds 1.5 GB. So at that size **the guard is the normal
state**, not a rare one.

### How many vectors fit

```
vectors pause at              966 MB
other keys at 1M users      – 300–730 MB   (analyser + product + listing + limits, assumed)
room for vectors            = 236–666 MB
÷ 3.7 KB per vector         ≈ 64,000–180,000 texts per 24 h
```

Against 600,000–1,200,000 new texts per day (assumed), that keeps about
**5–30%** of the day's new texts. The rest are not cached.

---

## 3. What "guard on" costs

When the vectors are paused, a search text with no cached vector calls Gemini
**every time**, not once per day.

| Cost | Number | Source |
|---|---|---|
| Extra wait for the shopper on an uncached text | +797 ms (first new text, staging p50) | `_specs/listing-search-by-meaning/verify.md` AC-21, 2026-12-13 |
| Gemini calls per day | between the new texts (0.6–1.2M) and all searches (3M) | assumed; the real number needs the repeat rate (section 5) |
| Gemini calls per second (day average) | about 7–35 | the line above ÷ 86,400 s |
| Money | calls × the Gemini embedding price on the current plan | look the price up; not written here |

- The listing allows 20 new texts per caller per minute
  (`MEANING_EMBEDS_PER_CALLER` in `services/elastic/semanticTextSearch.ts`).
  Over that, it shows the words search only. The search overlay has no
  per-caller limit (owner, 2026-12-13).
- When the other caches pause too (70%), every product view goes to the
  backend, and the seller permission copies stop refreshing. The stale
  permission copy then keeps its old value for up to 1 h. If core is down in
  that hour, a removed member could still reply.
- No error is shown to a shopper in either case. The cost is speed, Gemini
  calls and backend load.

---

## 4. After this deploy — checks (read-only)

Open `redis-cli` inside the storefront container with the app's own Redis user.
Never paste the password into a doc, a chat or a ticket.

| # | Check | Command | Good answer |
|---|---|---|---|
| 1 | The stuck guest counter got its expiry | `TTL register-device:rl:<hash>` (the key found on 2026-12-19) | a number from 1 to 600, or `-2` (gone). **Not** `-1` |
| 2 | No other counter is stuck | for each `*:rl:*` key from `SCAN 0 MATCH *:rl:* COUNT 100`: `TTL <key>` | no `-1` |
| 3 | A new text vector is bytes | search a new text, then `SCAN 0 MATCH search:text-vector:v2:* COUNT 100` and `STRLEN <key>` | `3072` |
| 4 | Its memory cost | `MEMORY USAGE <that key>` | about 3,700 |
| 5 | Old JSON vectors leave | `SCAN 0 MATCH search:text-vector:v1:* COUNT 100` after 24 h | none left |
| 6 | Memory is under the line | `INFO memory` → `used_memory` ÷ `maxmemory` | under 60% |
| 7 | The guard can read memory | Sentry: no "redis memory read failed: cache writes go on" | none |

Product keys now always use the **lower-case** country and the **plain**
(decoded) product name, for example `product-slug:Domaine-de-la-Romanée-Conti-293:en:sy`.
The backend team's delete patterns in `docs/redis-cache-keys-backend-guide.md`
still match them. Use `sy`, not `SY`, when you delete one country's keys.

---

## 5. After launch — the daily numbers

Run these once a day for the first two weeks. All are read-only.

| Number | How | What it means |
|---|---|---|
| Memory used | `INFO memory` → `used_memory`, `maxmemory` | how close Redis is to the lines |
| Vectors kept | `SCAN … MATCH search:text-vector:v2:*` and count the keys | texts that got a cached vector in the last 24 h |
| Guard reports | Sentry: "cache writes paused" / "cache writes resumed", by `cacheKind` | when each kind paused, and for how long |
| Searches per day | the search history count in Elasticsearch (`services/elastic/searchHistory`) | the real "3 searches per user" |
| Different texts per day | the same index, distinct texts per day | the real "20–40% new" |

**Set one Sentry alert:** "cache writes paused" with `cacheKind: other caches`
and no "cache writes resumed" within 60 minutes. That means the product cache
is off for an hour, and every product view goes to the backend.

### When is 1.5 GB not enough?

1.5 GB is **not enough** when any of these is true for 3 days in a row:

- `cacheKind: other caches` pauses at all (product pages lose their cache).
- `cacheKind: vectors` pauses before 12:00 server time (most of the day runs
  without new cached vectors).
- The Gemini bill or the "+797 ms" searches become a complaint.

Then the answer is an ops decision (more memory, a second Redis, or an
eviction policy for cache keys). That is outside this ticket's "no ops change"
rule, so it needs the owner.

---

## 6. Switches and rollback

| Need | Do | Effect |
|---|---|---|
| The guard pauses too early | set `CACHE_PAUSE_AT_MEMORY_PERCENT=80` and restart | other caches pause at 80%, vectors at 70% |
| Turn the guard almost off | set `CACHE_PAUSE_AT_MEMORY_PERCENT=100` and restart | other caches pause only when Redis is full (writes fail then anyway); **vectors still pause at 90%** |
| Undo one part | `git revert` that part's commit | A, C, D and this doc go back alone; B also needs its guard line in `setCachedVector` removed |

No data migration: old entries expire on their own (text vectors 24 h, photo
vectors 600 s, products 120 s).
