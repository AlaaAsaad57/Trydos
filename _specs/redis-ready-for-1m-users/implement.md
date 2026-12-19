---
ticket: redis-ready-for-1m-users
stage: implement
mode: standard
status: complete
owner: developer
updated: 2026-12-19
links:
  clickup:
  github:
---

# Implement — redis-ready-for-1m-users

> Record of what was actually built, following `plan.md`.

> **In short**
> - What changes: all five parts are on branch `ticket/redis-ready-for-1m-users`, not committed. The code is in 5 files, plus 2 env examples, 1 new doc and 8 test files.
> - Why: a stuck limit counter, 16.1 KB per search vector, and a 1.5 GB Redis that refuses writes when full.
> - What you will see: nothing on a normal day. Above 60% memory, vectors stop being cached; above 70%, the other caches stop too. Sign-in and OTP always write.
> - Main risk: the guard reads the clock inside the cached currency path; the safety test now has a reviewed entry for it (owner approved, P-2).
> - Next: verify — the AC checks, plus the AC-7 staging top-20 comparison.

## Changes made

Each part changed the smallest set of lines in the planned files. Example: part
A moved one `EXPIRE` call from "count is 1" to "no expiry yet".

- **T-1** — branch `ticket/redis-ready-for-1m-users` from `development`
  (`24a27fecc`, 1 ahead of `origin/development`, 0 behind).
- **T-2** — staging check, read-only (details under Validation).
- **A** — `fixedWindowRateLimit`: `INCR` → `TTL` → `EXPIRE` only when TTL < 0.
- **D** — `productCacheParts` helper; the three product readers use it for
  cache names only; the page's left-over `RedisSet` and its import are gone.
- **B** — `setCachedVector` / `getCachedVector`; text vectors under
  `search:text-vector:v2:`, photo vectors under `photo-search:vector:v2:`.
- **C** — the memory guard in `RedisSet`, `StoreCurrency` and
  `setCachedVector`; vectors pause at line − 10, others at the line; each
  resumes 5 points under its line; one report per change; one report for a
  failed read; `forgetCacheMemoryState` for tests.
- **E** — `docs/cache-capacity-runbook.md`.

## Changes prepared (uncommitted)

Nothing is committed (IM-9). `/wf:publish-pr` makes the commits.

- `serverRequests/radis/index.ts` — A, B, C.
- `serverRequests/product.tsx` — D: `productCacheParts`, used by
  `GetGlobalProduct`, `GetProductPriceQtyDetails`, `GetProductMeta`.
- `app/(client)/[lang]/products/[productId]/page.tsx` — D: the left-over
  `RedisSet(\`${Params.productId}-${lang}\`, …)` and the `RedisSet` import removed.
- `services/elastic/semanticTextSearch.ts` — B: byte helpers, `v2` name,
  `VECTOR_LENGTH = 768`.
- `app/api/image-search/similar/route.ts` — B: byte helpers, `v2` name; the
  local `isVector` check moved into `getCachedVector`.
- `.env.example`, `.env.server.example` — C: `CACHE_PAUSE_AT_MEMORY_PERCENT`.
- `docs/cache-capacity-runbook.md` — E: new.
- `tests/serverRequests/radis/index.test.ts` — A, B, C cases; fake client gets
  `getBuffer` and `info`.
- `tests/serverRequests/product.test.ts` — D cases.
- `tests/app/products/page.test.tsx` — D: no left-over write.
- `tests/services/elastic/semanticTextSearch.test.ts` — B: stand-in → byte
  helpers; `v1` → `v2` (3 places).
- `tests/services/elastic/elasticSearch.test.ts` — B: stand-in gets the byte
  helpers; the overlay key → `v2`.
- `tests/app/api/image-search/similar/route.test.ts` — B: stand-in → byte
  helpers; `v2` name; reads ask for 768 numbers.
- `tests/mocks/serverRequests.ts` — B: suite-wide stand-in gets the two helpers.
- `tests/cache/noRuntimeReadsInCachedTree.test.ts` — C: one reviewed entry
  (**not in the plan**; see Deviations).

**Commit split for publish.** The spec says one commit per part. At publish:
A, D, B, C, E as five commits, in the plan's order, each with its own files
(`radis/index.ts` and its test file are split by hunk).

## Deviations from plan

Five deviations, all asked and answered by the owner on 2026-12-19. Example: the
plan said "one guard line"; the owner chose two lines and a resume gap.

- **No commits in this stage.** The plan's steps say "Commit: …" per part.
  IM-9 forbids commits at implement, so the five commits move to publish.
  Each part's red and green runs are recorded below instead.
- **P-2 — one test file outside the plan.**
  `tests/cache/noRuntimeReadsInCachedTree.test.ts` got one reviewed entry
  (`serverRequests/radis/index.ts -> Date.now()`). Without it, 4 cases of that
  test fail (seen). Owner: "Yes, add the line".
- **P-4 — resume gap (changes FR-14 / AC-13 wording).** A paused kind starts
  again only 5 points under its line (70% → under 65%). Owner: "Resume 5
  points lower".
- **P-6 — two lines (changes FR-10 / FR-12 wording).** Vectors pause at line −
  10 (60% by default); every other cache at the line (70%). Owner: "Vectors
  pause 10 points earlier".
- **P-1 — every variant writes (as the plan says).** The review follow-up said
  "write the clean entry only when raw = clean". T-2 then showed both backends
  answer every variant the same, so the owner chose the plan's rule: "Every
  variant writes". T-2 is the evidence that closes P-1.
- **P-3 — read marked before `INFO`** (inside the plan). The 5 s mark is set
  before the read is sent.

Advice not taken (minor or info, owner said "advice only"):

- P-8 (`:` in a decoded name): not taken — needs a product name with `%3A`;
  an escape would be extra scope.
- P-13 (one-round-trip pipeline): not taken — the plan chose commands; NFR-4
  holds (2 calls after the first, 3 on the first).
- P-15 (narrower env range): not taken — FR-12 says 1–100. The runbook
  says what `100` does.
- P-16 (`docs/search-by-meaning-decisions.md:17` still says `v1`): not in Files
  to change — left for the owner.

## Tests written

Each row of `plan.md > Tests`, carried out per its disposition. Example: AC-1
changed the case that said a counter with no expiry is *not* repaired.

| AC   | Test file | Test case | Disposition carried out |
|------|-----------|-----------|-------------------------|
| AC-1 | `tests/serverRequests/radis/index.test.ts` | "a counter with no expiry gets one on its next call, even when the call is refused" (replaces "refuses past the limit and falls back…") — **red on old code, green after** | extend |
| AC-2 | `tests/serverRequests/radis/index.test.ts` | "starts the window on the first call…" (now TTL -1 first); "a later call inside the window does not restart it"; "call 31 of 30 is refused" | extend |
| AC-3 | `tests/serverRequests/radis/index.test.ts` | "a working limiter never answers time left 0" (TTL -2); "allows the call, and reports it, when setting the expiry fails"; existing "…when the store fails" kept | extend |
| AC-4 | `tests/serverRequests/radis/index.test.ts`; `tests/services/elastic/semanticTextSearch.test.ts`; `tests/services/elastic/elasticSearch.test.ts` | "a vector is stored as 3,072 bytes and reads back as the same 4-byte numbers"; the saved-for-a-day, no-wait and after-deadline cases now on `v2` and the byte helpers; the overlay case on `v2` | extend |
| AC-5 | `tests/app/api/image-search/similar/route.test.ts` | "keeps a new vector for 10 minutes, under a hash of the photo, in the byte form" | extend |
| AC-6 | `tests/serverRequests/radis/index.test.ts`; `tests/app/api/image-search/similar/route.test.ts` | "a value of the wrong size or empty reads as null, without an error"; "a failed read is null and reported…"; photo "asks Gemini when the stored value is not a vector" (now `null`) | extend |
| AC-7 | none — staging measurement | not run here; at verify | new (no repo file) |
| AC-8 | `tests/serverRequests/radis/index.test.ts` | "above the line, cache writes are skipped without an error" | extend |
| AC-9 | `tests/serverRequests/radis/index.test.ts` | "above the line, limits, the OTP guard and deletes still run" | extend |
| AC-10 | `tests/serverRequests/radis/index.test.ts` | "below the line, with no memory limit, or with a failed memory read, cache writes happen" | extend |
| AC-11 | `tests/serverRequests/radis/index.test.ts` | "the line is 70% by default, moves with the env value, ignores a bad value; on the line counts as above"; "vectors pause 10 points under the line…" | extend |
| AC-12 | `tests/serverRequests/radis/index.test.ts` | "many writes in 5 s cause one memory read; a write does not wait for a slow memory read" (100 writes during one hanging read) | extend |
| AC-13 | `tests/serverRequests/radis/index.test.ts` | "one report going above, none while above, one going back under the resume point; numbers only" | extend |
| AC-14 | `tests/serverRequests/product.test.ts` | "country SY, sy, ' sy ' and an encoded or plain name use one cache entry; the backend request keeps the raw values"; price and metadata cases — **red on old code, green after** | extend |
| AC-15 | `tests/app/products/page.test.tsx` | "returns the product metadata and writes no left-over copy" — **red on old code, green after** | extend |
| AC-16 | — | docs-only, read at verify | none |
| AC-17 | — | read at verify; AC-13 case asserts numbers only | none |
| AC-18 | the OTP, "saved for 24 hours", photo "10 minutes", `product.test.ts` cases | still pass (full suite) | existing |

AC-14 "no country": the mobile routes turn a missing header into `sy` before
they call the readers (`details/[slug]/route.ts:226`, `qty/[slug]/route.ts:34`);
the readers see `sy`, which the AC-14 case covers (P-11).

**The guard tests were checked against broken code.** Six deliberate breaks
of `radis/index.ts` (guard skipped in `RedisSet`, read not marked before
`INFO`, no resume gap, one line for vectors, a bad env value accepted, the
read failure reported every time) — each made at least one guard case fail.
The file was restored after each.

## Findings — confirmed bugs, out of scope

None. One doc gap, not a bug: `docs/redis-cache-keys-backend-guide.md` does
not say that product keys now always use the lower-case country. Its delete
patterns still match. The runbook (section 4) says it; the guide is not in
Files to change.

## Validation run during implementation

Example: the AC-1 test was red on the old code at T-3, then green.

- **T-2 staging, read-only (2026-12-19).** Product 76
  (`Domaine-de-la-Romanée-Conti-293`), `globalDetails` and `qtyPriceDetails`,
  both backends: `sy`, `SY`, `Sy`, `" sy "`, plain and encoded name → the
  same answer (same hash). Control `iq` → a different `qtyPriceDetails`
  (`is_country_restricted`), so the header matters. Script outside the repo.
- **T-2 `INFO memory`** as the app's Redis user: allowed; `maxmemory`
  1,610,612,736; `noeviction`; used 3.8 MB (0.2%).
- **A red → green:** `vitest run tests/serverRequests/radis/index.test.ts`
  — 1 failed (the AC-1 case) on the old code; 40/40 after.
- **D red → green:** `vitest run tests/serverRequests/product.test.ts
  tests/app/products/page.test.tsx` — 4 failed (`SY` and the encoded name read
  another entry; the page wrote the left-over copy); 63/63 after.
- **B:** the four B files — 155/155.
- **C:** `radis/index.test.ts` — 50/50; tripwire test 23/23, and 4 failures
  with the new entry switched off.
- `node_modules/.bin/tsc --noEmit --pretty false` (after `next typegen`) —
  exit 0.
- `pnpm lint` — exit 1, **3 errors, none in this ticket's files**: missing
  ar/tr/ku keys "Search a tag" (`components/Chat/components/TaggedMessages.tsx:142`)
  and "New tag" (`…/messages/MessageTagPicker.tsx:88`), and a reassigned
  variable in `tests/components/DemoApp1/walletLive.test.tsx:92`. Present on
  `development` before this ticket.
- `pnpm test:run` — 732 files, 9,086 tests: **9 failed, 9,076 passed, 1
  expected fail. None of the 9 is from this ticket.** The same 9 fail on the
  base code with this ticket's changes stashed (seen, 2026-12-19): one in
  `tests/serverRequests/Search.test.ts` (the cards by meaning carry one field
  more than the test expects), and 8 in chat search, notification rows, the
  listing colour circle and two seller-dashboard forms. Every file this ticket
  changed passes.
