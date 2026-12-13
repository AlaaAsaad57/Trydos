---
ticket: listing-search-by-meaning
stage: implement
mode: standard
status: complete
owner: developer
updated: 2026-12-13
links:
  clickup:
  github:
---

# Implement — listing-search-by-meaning

> Record of what was actually built, following `plan.md` (revision 2, approved
> 2026-12-13). The stage was blocked once (BLK-001, see the end); the owner
> chose the fix and the stage resumed. Everything the plan declares is written,
> its tests pass, and `pnpm build` passes.

## Branch and base

- Branch `ticket/listing-search-by-meaning`, created from `development` at
  `c19a1edf9` (same as `origin/development`).
- The base was not clean. With the owner's go-ahead ("clean it all by your
  self"), the unrelated work was parked in one stash, not deleted:
  `stash@{0}` "wf: unrelated work parked before ticket/listing-search-by-meaning
  (2026-12-13)", 18 files (6 tracked edits, 12 untracked items). Restore on
  `development` with `git stash pop` (check the name first).
- The `.gitignore` edit is in that stash. Its 14 lines (docs that hold S3 keys
  and local notes) were copied into `.git/info/exclude` first, so those files
  stay ignored while it is parked. Remove the copied block from
  `.git/info/exclude` after the stash is restored.
- Two paths stayed in the tree: `_specs/listing-search-by-meaning/` and
  `docs/search-by-meaning-decisions.md` (listed under Files to change).

## Step 1 — probe on staging (read-only, 2026-12-13)

Run inside `trydos-storefront` on the staging server, script
`%TEMP%\text-search-probe\probe-listing.cjs`. Text "فستان احمر".

- **(a) OQ-9 shape:** accepted. 13 words hits keep exactly the score of the
  plain words query (13 of 13). 20 meaning-only hits all score 0. Every words
  hit comes before every meaning-only hit, and the meaning-only hits are in id
  order. Lowest words score 2.17.
- **(b) kNN with `pit`, no `index`** (k 200, `num_candidates` 1000,
  `text_vectors.vector`, `_source: false`): accepted, 99 hits (all active
  products with a text vector).
- **(c) kNN on a closed snapshot:** `404`, type
  `search_phase_execution_exception`, root cause
  `search_context_missing_exception`. The listing query on a closed snapshot
  gives the same answer. A malformed snapshot id gives `400`
  `illegal_argument_exception` (caused by `e_o_f_exception`), which is **not**
  "snapshot missing".
- **(d) `_id` equals the product `id`:** 99 of 99 hits (review Major 2).

## Changes prepared (uncommitted)

> No commit (IM-9). All files below are under `plan.md > Files to change`.

- `utils/server/imageEmbedding.ts` — `TEXT_TIMEOUT_MS` 3000 → 1500; comment.
- `utils/server/paidRouteGuard.ts` — `ipFromHeaders(headers)`; `clientIp`
  calls it (same headers, same order).
- `services/elastic/semanticTextSearch.ts` — the vector step
  (`searchTextVector`): Redis read, one shared Gemini call per text, a 60 s
  memory of a failed call, a non-awaited `RedisSet`, one 1.5 s
  `Promise.race` deadline (a late vector is still saved). Map clean-up: an
  entry is deleted when its call settles with a vector or when it is read
  after its 60 s; the map holds at most 10 000 texts. `TextVectorSkipped`
  (`recent-failure` | `limit` | `deadline`). `listingTextVector(text,
  address)`: the per-caller limit (20 new texts per address per 60 s, key
  `search:text-embed:rl:<hashKey(normalizeIp(address))>`, `ttl: 0` = skip),
  passed as the `allowNewCall` gate inside the step. `MEANING_K`,
  `buildMeaningListQuery`, `keptMeaningIds`, `putMatchedPhotoFirst`,
  `forgetTextVectorCalls` (tests only). The overlay keeps calling
  `searchTextVector` with no gate.
- `services/elastic/helpers.ts` — `buildBaseConditions` 4th argument
  `textMatch { colors, sizes, meaningIds }`: the analyser's colour/size are
  ANDed with the words clause; with ids the words entry becomes "words OR
  `terms id`" (same position in `must`). New `query` return field (the OQ-9
  scoring form, or `{ must, must_not }`). `isRelevanceSort`, used by
  `buildSortClause`. Comment: twelve call sites.
- `services/elastic/elasticSearch.ts` — the analyser's answer kept in
  `analysed` (no longer written into `filters`); the line-280 log no longer
  sends `filters`. The snapshot open (page 1), the vector step and the
  analyser start together; the kNN starts when the snapshot and the vector are
  ready, beside the analyser (review Major 3). `runMeaningList`: kNN in the
  snapshot, reopen only on "snapshot missing", one reopen per request shared
  with the listing. `runListingSearch` gets `{ allowReopen }`. The listing
  query uses `conditions.query` for the relevance order and the plain form
  for other sorts. The photo pick starts after the listing answer, before the
  price histogram, and is awaited before the colour sort; skipped with a
  colour chip. `applied` = the shopper's filters. `logSearchTerm` logs
  `analysed.name ?? raw`. Logs carry `errorSummary` (name, kind, status,
  type), never the error object or the words. `unstable_rethrow` passes
  Next.js signals on.
- `components/Server/ProductListConainer.tsx` — later-page `search_text` =
  `serverSearch || parsedFilters.search_text[0]`.
- `components/ListingPage/ProductInfiniteScroll.tsx` — the "lock the analysed
  name" block removed; comment updated.
- `docs/search-by-meaning-decisions.md` — status "built"; two known limits
  (the meaning list can turn on or off between pages; unsalted text hash);
  decisions 16–24.
- `docs/mobile-pit-pagination-guide.md` — the OQ-16 section.
- Test files: see **Tests written**.

## Deviations from plan

- **Review Major 1 (limit on the overlay) — not built.** The owner decided on
  2026-12-13: "safe for now, production will use generous paid plan". This
  matches the approved `plan.md > Out of scope`, so nothing blocks on it.
- **Review Major 2 — `_source: false` + `_id`** in `buildMeaningListQuery`
  instead of step 3's `_source: ["id"]`. The owner said it counts as inside
  the plan. The probe checked `_id` = product id (99/99).
- **Review Major 3 — the kNN runs beside the analyser,** as the plan's
  Approach says; step 6 "Order of calls" said the analyser was awaited first.
- **Order of steps:** steps 8–10 (client files, docs) were written before step
  7 (the speed check). The speed check ran on the finished branch code.
- **Senior minors taken in code:** the limiter as a gate argument inside the
  vector step; map clean-up; no log for a skip (limit, recent failure,
  deadline); the wider known-limit text.
- **The listing reads `qaView` as before (`false`):** the kNN uses
  `buildBaseConditions({}, country)`, like the listing.
- **One file outside the plan:** `tests/cache/noRuntimeReadsInCachedTree.test.ts`
  — 5 entries added to `REVIEWED`, each with its reason. The owner authorised
  this on 2026-12-13 (BLK-001, option 1). No runtime file was added.

## Tests written

| AC   | Test file | Test case | Disposition carried out |
|------|-----------|-----------|-------------------------|
| AC-1 | `tests/services/elastic/elasticSearch.test.ts` | "AC-1 a search text sends one meaning kNN of 200 products before the listing query" | extend |
| AC-2 | `tests/services/elastic/elasticSearch.test.ts` | "AC-2 a listing with no search text, or one character, sends no kNN, calls no model and reads no headers" | extend |
| AC-3 | `tests/services/elastic/elasticSearch.test.ts` | "AC-3 the listing reads the overlay's cached vector for the shopper's raw text, and calls the model only when it is missing" | extend |
| AC-4 | `tests/services/elastic/semanticTextSearch.test.ts` | "asks for 200 products from 1000 candidates with the visibility rules only, QA shops hidden" | extend |
| AC-5 | `tests/services/elastic/semanticTextSearch.test.ts` | "keeps exactly the ids at or above the 20th cosine plus the margin, and all ids under 20 hits" | extend |
| AC-6 | `tests/services/elastic/helpers.test.ts` | "with a meaning list, the words clause becomes words OR id list, and every other condition stays outside it" | extend |
| AC-7 | `tests/services/elastic/elasticSearch.test.ts`, `tests/services/elastic/helpers.test.ts` | "AC-11 the analyser's colour joins the words part only: a meaning product without that colour is still asked for" (replaces the old AC-11); "analyser colours and sizes are ANDed with the words, not added as chips"; the old "merges the analyser's sizes" case updated to "the analyser's sizes … join the words part and stay out of `applied`" | extend |
| AC-8 | `tests/services/elastic/helpers.test.ts` | "the scoring query gives the words branch today's clauses and the id clause a fixed score of 0, and keeps the id tie order" | extend |
| AC-9 | `tests/services/elastic/elasticSearch.test.ts`, `tests/services/elastic/helpers.test.ts` | "AC-9 a price sort with a meaning list sends today's sort clause and the plain OR condition, not the scoring form"; "isRelevanceSort is true exactly when buildSortClause gives the relevance order" | extend |
| AC-10 | `tests/services/elastic/elasticSearch.test.ts` | "AC-10 the facets and the related scope use the same OR condition as the grid"; in the switched-on block "the price histogram uses the same OR condition, and the photo pick is sent before it" | extend |
| AC-11 | `tests/components/Server/ProductListConainer.test.tsx`, `tests/components/ListingPage/ProductInfiniteScroll.test.tsx`, `tests/services/elastic/elasticSearch.test.ts` | "later pages keep the shopper's own search text, not the analysed name…" (both client files, updated); "AC-10 a multi-word search reaches the analyser once; the words part uses its name and `applied` keeps the shopper's text" (renamed, updated) | extend |
| AC-12 | `tests/services/elastic/semanticTextSearch.test.ts`, `tests/services/elastic/elasticSearch.test.ts` | "moves the matched colour group and photo to the front, and leaves unmatched products alone"; "AC-12 with no colour chip the listing runs the photo pick on this page's products and shows the matched photo first"; the photo-before-histogram order is in the AC-10 switched-on case | extend |
| AC-13 | `tests/services/elastic/elasticSearch.test.ts` | "AC-13 with a colour chip picked, the listing sends no photo pick and keeps the chip colour first" | extend |
| AC-14 | `tests/services/elastic/elasticSearch.test.ts` | "page 1 opens the snapshot before the analyser answers, then runs the kNN in it, then the listing in it"; "a facets-only request runs the kNN on the index, with no snapshot" | extend |
| AC-15 | `tests/services/elastic/elasticSearch.test.ts` | "a kNN 'snapshot missing' error reopens once, the kNN runs again in the new snapshot, then the listing"; "an expired snapshot on the listing query reopens once and runs the kNN again in the new snapshot"; "after one reopen, a second failure is not retried" | extend |
| AC-16 | `tests/services/elastic/elasticSearch.test.ts`, `tests/services/elastic/semanticTextSearch.test.ts` | listing: "AC-16 a model error, a cache error, a kNN error, a limit hit or an empty list gives today's words query and result, and no log holds the words"; "a kNN error that is not 'snapshot missing' does not reopen, and the words search runs"; "AC-16 a failed photo pick keeps the same products". Vector step: "a new text over 20 Gemini calls per caller per minute, or with Redis missing, skips the model"; "a cached text is never counted against the limit"; "two calls for one new text share one model call"; "after a model failure the same text skips the model for 60 s"; "the vector is saved without waiting for the Redis write" | extend |
| AC-17 | `tests/services/elastic/semanticTextSearch.test.ts` | "the vector step gives up after 1.5 s in total, a slow cache included"; "a vector that arrives after the deadline is still saved for the next request" | extend |
| AC-18 | `tests/services/elastic/elasticSearch.test.ts` | "AC-18 `applied` holds the shopper's own colours and sizes, never the analyser's" | extend |
| AC-19 | `tests/services/elastic/semanticTextSearch.test.ts` | the 7 `semanticTextSearch` cases: still present, unchanged, passing | existing |
| AC-20 | `tests/app/api/products/searchInCatalog/route.test.ts`, `tests/app/api/products/featured/route.test.ts` | the existing cases: still present, unchanged, passing in the full run | existing |
| AC-21 | — | manual staging measurement (below) | none — measurement |
| (FR-12 extra) | `tests/utils/server/paidRouteGuard.test.ts` | "ipFromHeaders reads the same headers in the same order as clientIp" | extend |

Test setup changes inside the listed files: `tests/services/elastic/elasticSearch.test.ts`
got stand-ins for `utils/server/imageEmbedding`, `serverRequests/radis` and a
local `next/navigation` (`unstable_rethrow` that re-throws only errors with a
Next.js `digest`, like the real one; the shared setup's stand-in re-throws
every error), routing markers for the two kNN requests, a call-order list, and
answers that can change per call. `tests/services/elastic/semanticTextSearch.test.ts`
got a `fixedWindowRateLimit` stand-in and `forgetTextVectorCalls()` in
`beforeEach`.

Red before green: the three old-rule listing cases (old AC-10, old AC-11, the
sizes case) and the two client cases failed against the new code before they
were updated (seen 2026-12-13).

## Findings — confirmed bugs, out of scope

none

## Speed check (step 7, AC-21) — staging, 2026-12-13

Real listing code bundled twice (`%TEMP%\text-search-probe\build-speed.cjs`):
"today" = the changed server files as at `HEAD`, "new" = this branch. Run in
`trydos-storefront` against staging Elasticsearch, Redis and Gemini. 12 texts
(9 multi-word, 3 one-word, Arabic and English), 3 rounds each, `sy`, limit 10.
Before each text's first new search the vector cache key was deleted, so that
page 1 made the Gemini call.

| Request | Today p50 / p90 | New p50 / p90 | New − today p50 / p90 | NFR-1 target |
|---|---|---|---|---|
| Page 1 (`usePit`) | 176 / 1326 | 587 / 1445 | **+411** / +120 | +300 p50 — **over** |
| Page 1, multi-word | 168 / 1367 | 574 / 1533 | +406 / +166 | — |
| Page 1, one-word | 450 / 787 | 665 / 889 | +215 / +102 | — |
| Page 2 (real `noFilters` grid path) | 24 / 84 | 124 / 258 | +100 / +173 | +300 p50 — OK |
| Filter click (grid + panel together) | 80 / 1001 | 246 / 1222 | +166 / +221 | — |
| Panel "load more" (`noProducts`) | 67 / 197 | 167 / 302 | +100 / +106 | — |
| First search of a new text, page 1 | — | 973 / 1725 | **+797** vs today's page 1 p50 | +650 — **over** |

- Review Major 4: page 2 through the real `noFilters` path is +100 ms p50,
  under the target, so the work does not stop on it.
- Page 1 (+411 ms) and the first new text (+797 ms) are **over target**. NFR-1
  says to report this to the owner before the release. Page 2 shows that the
  vector read + kNN + photo pick cost about 100 ms; the rest of page 1's extra
  time was not split out (likely candidates: the larger matching set in the
  facets and the related scope, and the scoring form).
- **Owner decision (2026-12-13):** reported to the owner. The owner accepted
  both over-target numbers "for now". NFR-1 is met by that report and the
  acceptance; the speed is not a release blocker. A later speed pass can
  split out page 1's extra time.
- Products found: "فستان احمر" 1 → 7, "عباية سوداء" 0 → 4, "red dress" 1 → 4,
  "كوب وردي" 4 → 7, "مدفأة" 0 → 1; the others the same.
- Open snapshots (`open_contexts`): 1 before, 168 after. Each page-1 and
  grid request opens a snapshot in both versions (2-minute keep-alive), so
  this is the test's own load, not a difference between them.
- No error was logged by either version during the run.

## Validation run during implementation

- `node_modules/.bin/tsc --noEmit --pretty false` (after `next typegen`) — pass.
- `npx eslint` on the 7 changed source files — pass.
- `npx vitest run` on the changed test files — 60 (listing) + 30 (semantic) +
  150 (helpers + address) + 40 (two client files) passed.
- `pnpm test:run` (full) — **9 failed**, 8972 passed, 1 expected fail.
  - 8 failures in 6 files (`FilterItem`, `NotificationItem` ×2, `ShopInfo`,
    `ChatListSearch`, `ChatLists` ×2, `productEdit/sections`) fail the same
    way on unchanged code (edits stashed, files run alone: 8 failed / 130
    passed both ways). Not caused by this branch.
  - **1 failure caused by this branch:**
    `tests/cache/noRuntimeReadsInCachedTree.test.ts > the cached module
    serverRequests/cached/home.ts > reaches no cookie, header or clock read
    that has not been reviewed`. See the blocker.
- `pnpm build` — not run (blocked first). See "After the resume" below.

## Blocker — BLK-001

- **What:** the guard test walks the static import graph from
  `serverRequests/cached/home.ts` (a `"use cache"` module that calls
  `getProductsAndFiltersFromElastic`). It now reaches 5 unreviewed reads:
  `services/elastic/elasticSearch.ts -> headers()`,
  `services/elastic/semanticTextSearch.ts -> Date.now()`,
  `utils/cookies/server-cookie-manager.ts -> cookies()`,
  `utils/server/otpIdentity.ts -> cookies()`,
  `utils/server/otpIdentity.ts -> headers()`.
- **At runtime the cached path never calls them:** the home strips send no
  search text, so the vector step (the only caller of these reads) never runs.
  The AC-2 case proves no header is read without a search text. The guard's
  own message says: "if it does not, add it to REVIEWED with the reason".
- **Why blocked:** both fixes touch a file that `plan.md > Files to change`
  does not list (IM-4):
  1. add the 5 reads, with their reasons, to `REVIEWED` in
     `tests/cache/noRuntimeReadsInCachedTree.test.ts`; or
  2. move the caller-address read out of the listing into its callers, so
     the cached tree does not import it (callers are not listed either).
- **Recommended next action:** the owner decides how the scope grows. Option 1
  is the smaller change. The `development` workflow has no transition from
  `implement` back to `plan`, so the way forward is a resume (§J): the owner
  records the decision (the file and the 5 reasons) where it can be pointed
  at, then resumes with blocker id `BLK-001` and that evidence reference.
  Implement then edits the guard file, reruns the suite, and runs
  `pnpm build`.
- **Plan revision required:** yes (one test file added to Files to change).

### Owner decision on BLK-001 (2026-12-13)

- The owner chose **option 1** (answer to the BLK-001 question in this
  session: "Add 5 reasons"). Scope grows by one file:
  `tests/cache/noRuntimeReadsInCachedTree.test.ts`, the `REVIEWED` list only.
  No runtime file is added.
- Option 2 was not taken. It would not have cleared the test by itself: the
  `Date.now()` and `otpIdentity` reads stay reachable through
  `semanticTextSearch.ts`.
- This section is the `evidence_ref` for the resume of BLK-001.

## After the resume (2026-12-13)

- `tests/cache/noRuntimeReadsInCachedTree.test.ts` — 5 entries added to
  `REVIEWED`: `elasticSearch.ts -> headers()` (line 255, `meaningVector`),
  `semanticTextSearch.ts -> Date.now()` (lines 142 and 163, the failure
  memory), `otpIdentity.ts -> cookies()` / `headers()` (OTP helpers; the
  search imports only `hashKey` and `normalizeIp`), and
  `server-cookie-manager.ts -> cookies()` (`getCookieServer`, reached through
  `otpIdentity.ts`). The test was red before the edit and green after it
  (23 passed).
- `pnpm test:run` (full) — 8 failed, 8973 passed, 1 expected fail. The 8 are
  the same old failures listed above (6 files). No failure from this branch.
- `pnpm build` — first try failed for a reason outside this branch: the local
  `.env` still names the old, stopped hosts (Elasticsearch `13.233.30.40`,
  `trydosv2`, `trydos_develop`), so the static render of `/sy-en` timed out.
- `pnpm build` — **passed** on the second try (exit 0; compiled in 12.4 s,
  TypeScript 17.4 s, 340/340 static pages in 26.9 s). Env: the server's
  `.env.server`, with Elasticsearch and Redis through an SSH tunnel to
  `10.70.10.20` (127.0.0.1:9200 and :6379), the same way the CI build does it.
  The `/sy-en` home page, which reaches `getProductsAndFiltersFromElastic`
  through the cached readers, prerendered with no `use cache` error. The
  "fetch() rejects when the prerender is complete" lines in the log are on
  `/[lang]/settings/orders` and `/[lang]/settings/profile/address`; they were
  in the first build too and do not touch the listing search.
