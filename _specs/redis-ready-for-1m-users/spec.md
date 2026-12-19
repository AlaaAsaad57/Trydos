---
ticket: redis-ready-for-1m-users
stage: spec
mode: standard
status: complete
owner: developer
updated: 2026-12-19
links:
  clickup:
  github:
---

# Spec — redis-ready-for-1m-users

> Define *what* must be true when done. **No implementation details, no file
> names, no code.**

> **In short**
> - What changes: rate-limit counters always expire (A); search and photo vectors are stored as bytes, 4.5× smaller (B); above a memory line the app stops writing cache, never limits or OTP guards (C); one cache entry per product, and one useless write removed (D); a size table and a launch runbook (E).
> - Why: Redis holds 1.5 GB and drops nothing. A text vector costs 16.1 KB, so about 95,000 texts fill it — then sign-in and the OTP guard break too.
> - What you will see: nothing new on a normal day. On a busy day, sign-in, OTP and search keep working; only some cache writes are skipped.
> - Main risk: the guard must never skip a limit or OTP write (AC-9), and must never slow a request down (AC-12).
> - Next: plan — it picks the approach, the memory read interval (OQ-3) and the test files.

## Feature Name

Redis ready for 1M daily users

## Business Goal

Redis is the app's short-term memory. It is shared with the backend OTP
service, it holds **1.5 GB**, and when it is full it refuses every new write.

```
1.5 GB ÷ 16.1 KB per search text ≈ 95,000 texts per day ≈ 100k daily users
```

At 1M daily users the plan doc estimates **10–21 GB**. When Redis is full:

| Part of the app | What breaks |
|---|---|
| Caches | stop saving; pages get slower |
| Search by meaning | new texts turn off; words search only |
| Paid routes, AI autofill | answer "busy" |
| OTP (SMS code) guard | turns off — every send is allowed |
| Backend OTP service | its own writes fail |

Source: `intake.md > Ticket Summary`, `docs/redis-capacity-plan.md` section 1.

And one bug exists today, with no traffic at all: a rate-limit counter on the
server has no expiry (`research.md > F-2`). The worst case is a counter shared
by every shopper (`research.md > F-4`): if it gets stuck, search analysis turns
off for everybody, forever.

The owner's rule: **no ops change** — same Redis, same 1.5 GB, same policy. So
the app must use less memory and protect the important keys by itself.

Payoff: a busy day can slow the cache down, but it can never stop sign-in.

## User Story

A shopper asks for an SMS code on the busiest day of the year. Redis is nearly
full of cached search vectors. Today, the code's guard can turn off, and the
backend OTP service can fail to save the code.

> As a shopper on a busy day, I want sign-in, search and product pages to keep
> working when many people use the app, so that I can always get my SMS code
> and find products — and as the owner, I want this without a new Redis or a
> Redis setting change.

After this ticket: the cache stops growing at the line, and the SMS code flow
keeps its room.

## Functional Requirements

What the app must do, part by part (A–E). `FR-4` means "the 4th thing the
feature must do". Each row has an example.

**A — rate-limit counters**

- **FR-1** Every rate-limit counter has an expiry after every call. A counter
  that already has none gets one on its next call. Example: the stuck guest
  sign-in counter on the server (11 of 30, no expiry) expires within 600 s
  after its next use.
- **FR-2** The window rules do not change: the first call starts the window,
  later calls inside it do not restart it, and a call past the limit is
  refused. Example: 30 guest sign-ins per 10 minutes stays 30 per 10 minutes.
- **FR-3** The answer a limiter gives keeps its meaning: when Redis fails, the
  call is allowed and the time left is 0; a working limiter never answers 0.
  Example: two searches read "time left 0" as "the limiter is not available"
  (`research.md > F-4`), so this meaning must stay.

**B — vectors as bytes**

- **FR-4** A cached search-text vector is stored as 768 numbers of 4 bytes each
  (3,072 bytes), not as JSON text. Example: 16.1 KB → about 3.7 KB in Redis.
- **FR-5** A cached photo-search vector is stored the same way (owner,
  2026-12-19).
- **FR-6** The byte form uses a new cache name, so an old JSON entry is never
  read as bytes. Old entries expire on their own (text: 24 h, photo: 600 s).
- **FR-7** A cached value that is not a valid 768-number vector counts as
  "not cached": the app asks the model again. It is never an error the shopper
  sees.
- **FR-8** The search engine gets the same numbers as today. Example: the
  search engine reads vectors as 4-byte numbers already (`research.md > F-8`),
  so the top results do not change.

**C — the memory guard**

- **FR-9** Above a memory line, the app skips cache writes. A skipped write is
  not an error: the next request is a normal cache miss and builds the data
  again. Example: Redis at 75% of 1.5 GB → a product page is fetched from the
  backend and shown, but not saved.
- **FR-10** "Cache" means every value the app can build again: product data,
  page metadata, currency, countries, search vectors, search analysis answers,
  photo vectors, and the seller permission copies (fresh and stale) — owner,
  2026-12-19.
- **FR-11** Rate-limit counters and the OTP guard always write, at any memory
  level. Deletes always run.
- **FR-12** The line starts at **70%** of Redis's memory limit and can be
  changed by an env value without a code change. An empty or invalid value
  means 70%.
- **FR-13** When Redis reports no memory limit (limit 0), or the memory read
  fails, the app writes cache as it does today. Example: a laptop Redis with no
  limit still caches.
- **FR-14** When memory goes back under the line, cache writes start again by
  themselves. Example: vectors expire after 24 h and products after 2 min, so
  memory goes down without anyone acting.
- **FR-15** The app reports once when it starts skipping and once when it
  stops — not once per skipped write. The report holds the memory numbers
  only.

**D — one cache entry per product**

- **FR-16** A product has one cache entry per product, language and country,
  whatever the case of the country and whatever the form of the name in the
  link. Example: a mobile call with country `SY` and a web visit with `sy`
  share one entry; `Romanée` and `Roman%C3%A9e` share one entry.
- **FR-17** The request to the backend does not change; only the cache name
  changes.
- **FR-18** The product page no longer writes the left-over metadata copy that
  nothing has read since 2026-01-03 (`research.md > F-6`; owner, 2026-12-19).

**E — size table and launch runbook**

- **FR-19** A doc in the repo holds a size table for 1M daily users with the
  byte vectors and the guard, built from the plan doc's assumptions (3 searches
  per user per day, 20–40% new texts, 10 product views per user per day), each
  marked "assumed".
- **FR-20** The same doc holds a runbook for after launch: the read-only counts
  to run, what each number means, and what number says "1.5 GB is not enough".
  It also holds the checks to run after this ticket's deploy (the stuck counter
  now expires; a new text vector is about 3.7 KB; memory stays under the line).

## Non-Functional Requirements

Rules about speed, safety and size. `NFR-2` means "the 2nd such rule".

- **NFR-1 Speed.** The guard adds no Redis call to a normal cache write. The
  memory is read at most once per interval per server (interval: OQ-3, plan).
  Example: 1,000 product views in one second cause at most one memory read on
  that server.
- **NFR-2 No new waiting.** A cache write never waits for the memory read.
  Example: if Redis hangs, a write is no slower than today (each command already
  gives up after 3 s).
- **NFR-3 Size.** A text or photo vector value is exactly 3,072 bytes.
- **NFR-4 Same calls for limits.** A limiter call uses no more Redis round trips
  than today's three.
- **NFR-5 Privacy.** No shopper text, address, phone, token or Redis password
  appears in a test message, a log, a report or a doc.

## Constraints

The owner's hard limits (`intake.md > Owner decisions so far`). Example: no
`CONFIG SET`, even though our Redis user might be allowed to run it.

- **No ops change.** No new Redis, no Redis setting change, no change to the
  1.5 GB limit or to `noeviction`.
- **No visible change for shoppers.** Same limits, same lifetimes (text vectors
  24 h, photo vectors 600 s, products 120 s), same search results.
- **Fail open stays.** Redis down → limiters allow the call.
- **The OTP guard's logic does not change**, and the guard (C) never skips it.
- **No change** to the Gemini call, the noise floor or the listing query.
- **Names say the role, never the technology** — for any new env value
  (CLAUDE.md "Stack-agnostic naming").
- **One commit per part** (A, B, C, D), so each part can be reverted alone.
  E is a doc.
- **Every bug fix has a test seen red first** (A and D, CLAUDE.md "Testing").

## Edge Cases

The odd cases the checks must cover. Each has a real or simple example.

- **Stuck counter over its limit.** A counter with no expiry at 31 of 30: the
  next call is refused **and** the counter gets an expiry, so the address is
  free again within one window (600 s).
- **Stuck global counter.** The search-analysis counter shared by all shoppers:
  same rule — repaired on its next call.
- **Exactly on the line.** 70.0% counts as "above": skip.
- **No memory limit** (`maxmemory 0`): no guard, write as today.
- **Memory read fails or times out:** write as today, report the failure once.
- **Redis down completely:** behaviour as today (limiters allow, caches miss).
- **Several servers:** each server reads memory on its own; all see the same
  Redis, so all stop at the same line.
- **A broken byte value** (wrong length, empty): treated as "not cached".
- **Country header variants:** `SY`, `sy`, ` sy ` and a missing header (today
  `sy`) all give the same entry.
- **Name in the link:** encoded (`%C3%A9`) and plain (`é`) give the same entry.
- **The backend's own keys fill Redis** (not ours): our cache writes stop at the
  line; the OTP guard still tries to write, and Redis decides. We cannot do more
  without an ops change (out of scope).

## Research Questions Resolved

Every open question from research (`OQ-n`) gets an answer or a hand-over to the
plan. Example: OQ-6 — the owner put the photo cache **in**.

| OQ | Answer | Lands in |
|------|--------|----------|
| OQ-1 | No code for E. E delivers a size table from the plan doc's assumptions, marked "assumed", plus a runbook to measure after launch (owner, 2026-12-19). | FR-19, FR-20, AC-16 |
| OQ-2 | 70% of the memory limit, env-tunable; empty or invalid → 70%. Limit 0 → no guard. | FR-12, FR-13, AC-10, AC-11 |
| OQ-3 | Rules answered here: at most one memory read per interval per server, and a write never waits for it. The interval value needs the approach. | NFR-1, NFR-2, AC-12; **deferred to plan** for the value |
| OQ-4 | Every value the app can build again is cache and may be skipped, including the seller permission copies, fresh and stale (owner, 2026-12-19). Limits and OTP guard: never skipped. | FR-10, FR-11, AC-8, AC-9 |
| OQ-5 | Two proofs: a unit check that the stored bytes read back as the same 4-byte numbers, and a one-time staging check at verify — 10 real search texts, same top-20 in the same order with the old and the byte vector. | FR-8, AC-4, AC-7 |
| OQ-6 | In: photo vectors use the byte form too (owner, 2026-12-19). | FR-5, AC-5 |
| OQ-7 | Behaviour answered: any call that finds a counter with no expiry gives it one; the answer keeps its meaning. One atomic step or not: needs the approach. | FR-1, FR-3, AC-1, AC-3; **deferred to plan** for the mechanism |
| OQ-8 | Yes. The existing check that a counter with no expiry is *not* repaired changes in part A's commit, and is the red test for A. | AC-1 |
| OQ-9 | Behaviour answered: the cache name uses the lower-case country and the decoded name; the backend request stays as today. Which entry sends the encoded name: plan finds it. | FR-16, FR-17, AC-14; **deferred to plan** for the entry |
| OQ-10 | Remove the unread write (owner, 2026-12-19). | FR-18, AC-15 |
| OQ-11 | The name must say the role, not the technology. The exact name needs the approach. | Constraints; **deferred to plan** |
| OQ-12 | Let old entries expire (text 24 h, photo 600 s). No scan of the shared Redis. | FR-6, Out of Scope |
| OQ-13 | Accepted: the cause of the stuck counter is unknown; the fix repairs every stuck counter, whatever the cause. | FR-1 |

## Open Questions

Four questions are handed to the plan, because their answers depend on how the
work is built.

- **OQ-3** — the memory read interval (a few seconds is the starting idea).
- **OQ-7** — whether the counter fix is one atomic step or stays three calls.
- **OQ-9** — which entry sends the encoded product name.
- **OQ-11** — the exact env name for the memory line.

## Acceptance Criteria Mapping

The checks that prove the work is done. `AC-3` means "the 3rd check". Each is
labelled with its part (A–E), and each says how it can fail.

| ID   | Acceptance criterion | Maps to requirement |
|------|----------------------|---------------------|
| AC-1 | **(A)** A counter that has no expiry gets one on its next call, at the full window, whether that call is allowed or refused. Example: stuck at 11 of 30 → after one call, it expires within 600 s. Fails if any call leaves a counter with no expiry. Test seen red first. | FR-1, FR-2 |
| AC-2 | **(A)** The window rules hold: the first call starts the window; a later call inside it does not restart it; call 31 of 30 is refused. Fails if a normal call resets a running window. | FR-2 |
| AC-3 | **(A)** When Redis fails, the call is allowed, the time left is 0 and the failure is reported. A working limiter never answers time left 0. Fails if a working call answers 0, or a failure refuses the call. | FR-3, NFR-4 |
| AC-4 | **(B)** A new search-text vector is stored as exactly 3,072 bytes under the new cache name, and reading it back gives the same 768 numbers as the original rounded to 4 bytes. Fails on any other size or any changed number. | FR-4, FR-6, FR-8, NFR-3 |
| AC-5 | **(B)** A photo-search vector is stored and read back the same way. Fails as AC-4. | FR-5, FR-6, NFR-3 |
| AC-6 | **(B)** A cached value of the wrong size, or empty, counts as "not cached": the model is asked and the search works. Fails if it throws or is sent to the search engine. | FR-7 |
| AC-7 | **(B)** On staging, at verify: 10 real search texts, run with today's vector and with the 4-byte copy, give the same top-20 products in the same order. Fails on any difference. | FR-8 |
| AC-8 | **(C)** Above the line, every cache write (FR-10 list) is skipped, without an error and without a thrown exception, and the reader still gets its data from the backend. Fails if a cache write reaches Redis above the line. | FR-9, FR-10 |
| AC-9 | **(C)** Above the line, rate-limit counters and the OTP guard still write, and deletes still run. Fails if any of them is skipped. | FR-11 |
| AC-10 | **(C)** Below the line, with no memory limit (0), or when the memory read fails, cache writes happen as today. Fails if the guard skips in any of these three cases. | FR-13, FR-14 |
| AC-11 | **(C)** With no env value the line is 70%; a valid env value moves it; an invalid one means 70%. Exactly on the line counts as above. Fails on any other line. | FR-12 |
| AC-12 | **(C)** Many cache writes in one interval cause at most one memory read on that server, and no write waits for that read. Fails if writes trigger one read each, or a write waits for a slow read. | NFR-1, NFR-2 |
| AC-13 | **(C)** Going above the line gives one report; staying above gives no more; going back under gives one report. Reports hold memory numbers only. Fails on a report per write, or on any shopper data in it. | FR-15, NFR-5 |
| AC-14 | **(D)** Country `SY`, `sy`, ` sy ` and no country, and the product name encoded or plain, all read and write the same cache entry; the backend request is unchanged. Fails if two of them use two entries. Test seen red first. | FR-16, FR-17 |
| AC-15 | **(D)** Opening a product page writes no left-over metadata copy. Fails if that write still happens. | FR-18 |
| AC-16 | **(E)** A committed doc holds the size table (each assumption marked "assumed") and the launch runbook, including the post-deploy checks. Fails if a number has no source or no "assumed" mark. | FR-19, FR-20 |
| AC-17 | **(all)** No test message, log, report or doc in this change holds a shopper text, address, phone, token or Redis password. Fails on any one. | NFR-5 |
| AC-18 | **(all)** Limits, lifetimes (24 h, 600 s, 120 s) and the OTP guard logic are unchanged; the existing tests for them still pass. Fails if any of them changes. | Constraints |

## Out of Scope

What this ticket does not do. Example: no second Redis, even for a day.

- Any ops change: a new Redis, `CONFIG SET`, a new memory limit or policy.
- A shorter vector lifetime than 24 h.
- Elasticsearch RAM on the shared machine.
- The backend OTP service's own use of Redis.
- The OTP guard's logic.
- A cache hit/miss counter in the app (owner chose the runbook, OQ-1).
- Deleting old JSON vector entries by hand (OQ-12).
- Changing how a search text is turned into a cache name (for example, lower
  case). That would change which texts share a vector.
