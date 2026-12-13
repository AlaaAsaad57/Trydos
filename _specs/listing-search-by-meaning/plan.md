---
ticket: listing-search-by-meaning
stage: plan
mode: standard
status: complete
owner: developer
updated: 2026-12-13
links:
  clickup:
  github:
---

# Plan — listing-search-by-meaning

> Decide the approach before changing code. Plan only — no implementation here.
>
> **Revision 2.** The review gate returned `CHANGES_REQUESTED` on 2026-12-13.
> The section "Review follow-ups addressed" maps each follow-up in
> `review.md > Required Follow-up Actions` to the place in this plan that
> carries it (PL-10).

## Approach

All the listing work happens in the one shared listing function, so the five
entry points (spec FR-1) get the feature with no change of their own. The
function keeps the analyser's answer **apart** from the shopper's filters. It
builds the meaning id list (vector from cache or Gemini, one kNN of k 200 in
the request's snapshot, the noise cut in code). Then it replaces the one "words"
clause of the conditions with "words (+ analyser colour/size) OR in the id
list". Because the same condition list feeds the grid, the facets, the related
scope and the price figures, they all stay in step (FR-8).

The steps that do not depend on each other run at the same time:
- The snapshot open, the analyser call and the vector step start together.
  Only the kNN waits for the snapshot and the vector.
- After the listing query, the photo pick and the price-histogram request run
  together. Both need only the listing answer.

The vector step is protected in four ways:
- one 1.5 s total deadline (a `Promise.race`, like `AnalyzeSearchText`);
- one shared Gemini call when two requests ask for the same new text at once;
- a 60 s memory of a failed Gemini call for that text;
- a per-caller limit on Gemini calls: 20 new texts per client address per
  minute. Cached texts are never limited.

Any of these makes the request run the words search alone (FR-12). The page
never fails because of them.

The overlay's helpers are reused and extended, not copied. The web client
changes in two places only, so that later pages send the shopper's own text
(FR-14).

**Why not the alternatives:**
- Running the words search and the kNN as two lists and merging them in code
  breaks paging, the facets and the sorts. This was rejected in the staging study.
- A `knn` clause inside the listing query counts vector rows, not products. In
  the staging test, page 2 came back empty.
- Carrying the id list between pages was rejected by decision 8.
- A global per-minute budget on the embedding (like the analyser's) is the cap
  that spec OQ-8 ruled out. The owner chose a per-caller limit instead
  (2026-12-13, review follow-up 2).

## Answers to the questions deferred by the spec

### OQ-9 — one fixed score for meaning-only products, today's words order kept

Today the score of a words match is `base + words`. Here `base` is the sum of
the other `must` clauses: status, the nested status rules, the seller rule and
the shopper's chips. The `base` part **differs** between products. For example,
an admin product and a seller product match different clauses of the seller
rule, and a colour chip scores by field length.

So "the id clause adds 0" alone is not enough. A meaning-only product would
still get its own `base`, so it would not have one fixed score, and it could
sort above a weak words match.

**Chosen method.** The method applies only when the meaning list is not empty
**and the sort is the relevance order**. The main listing query becomes:

```
bool:
  filter:   <every condition except the words clause>          # matches, scores 0
  must_not: <as today>
  must:
    - bool:
        minimum_should_match: 1
        should:
          - bool: { must: [ <words clause + analyser colour/size>,
                            <every condition except the words clause> ] }   # = today's score
          - constant_score: { filter: { terms: { id: [ids] } }, boost: 0 }  # = 0
```

- **A words match** scores exactly today's `base + words`, so today's words
  order is kept (AC-8).
- **A meaning-only product** scores exactly 0. All of them tie, and the existing
  `id` ascending tie order sorts them (decision 3).
- **Every words match scores above 0,** so it comes first.

**The plain form.** The aggregations, the related scope and the price
histogram need matching only, not scoring. So do the price, newest, oldest,
best-selling and name sorts, which never read the score. They all get the
plain form: `must = [...other conditions, { bool: { should: [words part,
{ terms: { id } }], minimum_should_match: 1 } }]`.

**With no meaning list** (failure, limit, timeout, empty after the cut, no
text), the words part is the words clause AND the analyser's colour/size. The
query is today's query with one exception. When the shopper picked a colour
(or size) chip **and** the analyser returned a different colour (or size),
today merges both into one OR clause (`elasticSearch.ts:253-276`). Now the chip
is a hard filter and the analyser's colour joins the words part, so they are
ANDed (spec OQ-2). With no chip, the matches and the scores are the same as
today, because in Elasticsearch 8 a bool score is a plain sum.

**Check before the code is written:** step 1 runs this query shape on staging
and must show that `constant_score` with `boost: 0` is accepted and scores 0.

### OQ-16 — what the mobile app sends on page 2+

This is not in this repository. The plan adds a short section to the existing
mobile guide, `docs/mobile-pit-pagination-guide.md`. The section says:

1. Send the shopper's own text as `search_text` on every page. Do not send
   `data.isAnalyzed.name`.
2. Send `use_pit=true`, and echo `pit_id` back.
3. `data.applied.search_text`, `colors` and `sizes` now hold the shopper's own
   input. The analyser's guesses are no longer merged into them.
4. The first photo of a card can now be the photo that matches the search.

The server rule (AC-11) holds when the app sends the same text on every page.
Until the app does, its later pages can show a product twice or miss one (see
Integration surface > Ordering).

## Review follow-ups addressed

| Follow-up (review.md) | Where this plan carries it |
|------------------------|----------------------------|
| 1. Probe the kNN in a snapshot; reopen only on "snapshot missing" | Step 1 (b) and (c); step 5 "Snapshot, kNN, listing" and "Reopen rule"; Tests AC-15, AC-16 |
| 2. A limit on the embedding path | Approach; step 3 "Per-caller limit"; step 4; step 6 "Vector"; Integration surface; Tests AC-16. Settled with the owner: per caller, not a global cap, so spec OQ-8 still holds. |
| 3. Fewer serial calls | Approach; step 6 "Order of calls" and "Photo"; Tests AC-12, AC-14; step 7 measures it |
| 4. Remember a failed vector step; do not await the Redis write | Step 3 "Vector step"; Tests AC-16, AC-17 |
| 5. Weigh the minor and info findings | "Minor and info findings" below |

### Minor and info findings

| Finding (lens) | Taken? | Where / why |
|----------------|--------|-------------|
| "Exactly today's" is false with a chip + analyser mix (senior) | taken | OQ-9 "With no meaning list" corrected; the AC-16 test uses no chip |
| Fallback on page N changes the set under the cursor (senior) | taken | Step 10: written in the decisions doc as a known limit |
| Search box and panel read `applied.search_text` (senior) | taken | Integration surface; Validation walk |
| One limit, three mechanisms; late vector never saved (senior) | taken | Step 2 and step 3: `Promise.race` deadline, no caller signal, a late vector is still saved |
| `qaView` the listing does not have (senior) | taken | Step 3: `buildMeaningListQuery` takes no `qaView`; the listing calls it with the default |
| Mobile cannot ship in lockstep (senior) | taken | Integration surface > Ordering |
| Log line `elasticSearch.ts:280` holds the words (security) | taken | Step 6 "Analyser"; Tests AC-16 |
| Whole error objects to Sentry (security) | taken | Step 6 "Logs": new logs send the error name, status and message only |
| No kill switch; retry without the id clause on a 400 (security) | not taken | Decision 2 (no switch). Step 1 and step 7 test the query shape on staging before the release. See Out of scope. |
| Uncommitted `observability/**` edits (security) | taken | Out of scope: commit by explicit paths only |
| Bad `pit_id` opens snapshots (security) | taken | Step 6 "Reopen rule": one reopen per request, shared by the kNN and the listing; step 7 watches the open snapshot count |
| Two requests for one new text both call Gemini (performance) | taken | Step 3 "Vector step": one shared call per text |
| Panel requests pay a kNN (performance) | taken | Step 7 measures filter clicks and facet "load more" |
| Scoring form for sorts that ignore the score (performance) | taken | OQ-9 "The plain form"; step 4; Tests AC-9 |
| Sentry flood in an outage (performance) | not taken | The 60 s memory already sends at most one vector-step log per text per minute per process |
| Skip bots (performance) | not taken | `proxy.ts` does not run on `/api` or server actions; the per-caller limit also covers bots |
| Second-key try gets no time (performance, info) | noted | Accepted with decision 14. A second-key answer that arrives after 1.5 s is still saved for the next request (step 3). |
| 12 call sites, not 8 (senior, info) | taken | Step 5; Integration surface |
| `rebuild` callback has one user (senior, info) | taken | Step 6: the reopen sequence is written inline; `runListingSearch` gets only an `allowReopen` flag |
| `logSearchTerm` stores the text (security, info) | noted | `logSearchTerm` is the one intended place that stores the text (search analytics), as today. No error or diagnostic log holds it. `spec.md` is not edited here. |
| Shared timeout affects the overlay (security, info) | noted | AC-19 test kept |
| Id list origin; staging credentials in scripts (security, info) | taken | Step 3 keeps the `Number.isFinite` filter; steps 1 and 7 keep scripts in `%TEMP%` and write no secret into `verify.md` |
| Request size; AC-21 sample (performance, info) | taken | Step 7: one-word texts, a filter click, p90 |

## Steps

1. **Probe (read-only, before any code).** Run these searches on staging
   Elasticsearch. The script lives in `%TEMP%\text-search-probe\`, not in the
   repo. Write the answers in `implement.md`.
   - (a) The OQ-9 query shape with a `boost: 0` id clause and a small id list.
     It must be accepted; meaning-only hits must score 0; words hits must keep
     their score.
   - (b) A top-level `knn` (k 200, `num_candidates` 1000,
     `text_vectors.vector`) with `pit` and **no** `index`, in a freshly opened
     snapshot. It must be accepted and return hits.
   - (c) The same `knn` with a snapshot id that was closed. Record the exact
     error shape (status, error type, root cause type). Step 6 "Reopen rule"
     matches on it.

   If (a) or (b) fails, stop and return to `/plan`.
2. **`utils/server/imageEmbedding.ts`.** Set `TEXT_TIMEOUT_MS` to 1500
   (decision 14). No other change: no caller signal.
3. **`services/elastic/semanticTextSearch.ts`.**
   - **Vector step** (shared with the overlay, FR-16). One function gets the
     vector of a cleaned text:
     - A module-level map, keyed by the text hash (the cache key), holds the
       Gemini call in flight and the time until which a failed call is
       remembered.
     - It reads Redis first. On a miss, it joins a call already in flight for
       the same text, or starts one.
     - When the text failed in the last **60 s**, it gives up at once.
     - The Gemini call saves its vector with `RedisSet` **without** awaiting
       it (errors are caught and logged without the words).
     - A failed Gemini call records the 60 s memory. The deadline does not
       record it: the call goes on, and a vector that arrives later is still
       saved, so the next request finds it.
     - One **1.5 s** deadline covers the Redis read and the Gemini call. It is
       a `Promise.race`, the same pattern as `AnalyzeSearchText`. On the
       deadline the caller gets a timeout.
   - **Per-caller limit (listing only).** A second, listing-only function
     wraps the vector step. It takes the caller's address. Only when the step
     needs a **new** Gemini call (a Redis miss, no call in flight, no failure
     in memory), it counts one call with the existing `fixedWindowRateLimit`:
     key `search:text-embed:rl:<hashKey(normalizeIp(address))>`, limit
     `MEANING_EMBEDS_PER_CALLER = 20`, window 60 s. Over the limit, or Redis
     missing (`ttl === 0`), it gives up: words search. The overlay does not go
     through this limit (FR-16: the overlay changes only by the time limit).
   - New exported constants and builders:
     - `MEANING_K = 200`.
     - `buildMeaningListQuery({ vector, country })`: `size` 200,
       `_source: ["id"]`, `knn` on `text_vectors.vector`, `k` 200,
       `num_candidates` 1000 (the existing `CANDIDATES`). The filter holds the
       visibility rules only: `buildBaseConditions({}, country)`, so QA shops
       are hidden exactly as the listing hides them. It takes no `qaView`.
     - `keptMeaningIds(hits)`: applies the existing `noiseCut` to the k-200
       hits. It keeps the ids with cosine ≥ cut, and keeps all ids when the
       cut is `null`. It keeps only finite numbers (`Number.isFinite`).
     - `putMatchedPhotoFirst(products, photoHits)`: for each product with a
       matched photo, it moves the colour group that holds the photo to the
       front of `sync_color_images`. It moves the photo to the front of its
       group, and moves that colour to the front of `colors`. It finds the
       colour with the existing `colorOfImage`. Products with no match are
       left as they are.
   - The existing `buildPhotoPickQuery` is reused as it is.
4. **`utils/server/paidRouteGuard.ts`.** Add `ipFromHeaders(headers)` with the
   same order of headers as today (`x-real-ip`, then the first
   `x-forwarded-for` entry, then `cf-connecting-ip`). `clientIp(req)` calls
   it, so its behaviour does not change. The listing reads its headers with
   `next/headers`, because it has no `NextRequest`.
5. **`services/elastic/helpers.ts`.**
   - `buildBaseConditions` gets a 4th, optional argument
     `textMatch?: { colors?: string[]; sizes?: string[]; meaningIds?: number[] }`.
   - The analyser's colours and sizes join the words clause as `AND`, built
     with the same `match_phrase` clauses as the chips.
   - With `meaningIds` not empty, the words clause in `must` becomes the plain
     OR form ("words part OR id list").
   - The return value gains a `query` field: the OQ-9 scoring form when
     `meaningIds` is not empty, otherwise `{ must, must_not }` as today.
   - A small exported `isRelevanceSort(sortKey)`: true when `buildSortClause`
     would return `RELEVANCE_SORT`. `buildSortClause` uses it too.
   - The function has **12 call sites in 5 files**
     (`helpers.ts`, `serverRequests/Search.tsx`, `elasticSearch.ts`,
     `semanticTextSearch.ts`, `similarProducts.ts`). They pass no 4th argument
     and read only `must`/`must_not`, so they do not change.
6. **`services/elastic/elasticSearch.ts` — `getProductsAndFiltersFromElastic`.**
   - **Order of calls.** At the start of the function, before the analyser is
     awaited:
     - start `openListingPit()` when the snapshot is on and no `pit_id` was
       sent (page 1), as a promise;
     - start the listing vector step when `filters.search_text` is set, as a
       promise that never throws (a failure gives `null`).
     Then await the analyser (as today), then the snapshot, then the vector.
     Then run the kNN. Home strips send no search text, so they start no
     vector step.
   - **Analyser.** Keep its answer in a local `analysed` object (`name`,
     `colors`, `sizes`). Stop writing it into `filters`. The words text is
     `analysed.name ?? filters.search_text`. `applied` returns the shopper's
     own filters (FR-14, AC-18). `isAnalyzed` is returned as today. The catch
     block at line 280 no longer logs `filters` (it held the words, NFR-3).
   - **Vector.** The caller's address comes from `ipFromHeaders(await
     headers())`. A failure to read the headers counts as a failed vector step
     (words search).
   - **Snapshot, kNN, listing (FR-10).** Run `buildMeaningListQuery` in the
     snapshot (with `pit`, no `index`), or on the index when there is no
     snapshot. Then build the conditions with
     `textMatch: { colors, sizes, meaningIds }` for both `buildBaseConditions`
     calls (main and related scope). The listing query uses `conditions.query`
     when `isRelevanceSort(sort)`, and the plain `{ bool: { must, must_not } }`
     otherwise.
   - **Reopen rule (FR-10, AC-15).** One reopen per request, shared by the kNN
     and the listing query. Written inline in this function:
     - The kNN fails with the "snapshot missing" error that step 1 (c)
       recorded: reopen once, run the kNN again in the new snapshot. Any other
       kNN error: no reopen, no id list, words search.
     - The kNN used the reopen: the listing query runs with
       `runListingSearch(..., { allowReopen: false })`, so a second failure is
       not retried.
     - The listing query fails first (any error, as today): reopen once, run
       the kNN again in the new snapshot when an id list was in use, rebuild
       the conditions, and run the listing query again.
     - `runListingSearch` gets an optional `{ allowReopen }` (default `true`).
       The histogram request and the other callers keep today's behaviour.
   - **kNN failure (FR-12).** A kNN error after the reopen rule gives no id
     list and one `LogServerError`. The request goes on with the words search
     alone.
   - **Photo.** First run today's colour sort with
     `[...shopper colours, ...analyser colours]`, so the fallback output is
     today's. Then, only when the meaning list is not empty, the page has
     products and the shopper picked **no** colour chip: start
     `buildPhotoPickQuery(vector, pageProductIds)` on the index **before** the
     price-histogram request, and await both together. Apply
     `putMatchedPhotoFirst`. A failed photo pick is logged, and the products
     are kept.
   - **Logs.** Every new log (vector step, kNN, photo pick) sends the error's
     name, status and message only, never the error object and never the
     words.
   - `logSearchTerm` logs the same text as today (`analysed.name ?? raw`).
     `total_size` is the server total (now words OR meaning).
   - No new export from this `"use server"` file. All new helpers live in
     `semanticTextSearch.ts` / `helpers.ts` / `paidRouteGuard.ts`.
7. **Speed check (AC-21), right after steps 2–6** and before the client and
   docs steps, so a number over target comes back early. On the staging server,
   bundle the branch's real listing code (the esbuild method used in the
   2026-12-12 tests). Run it in the storefront container against staging
   Elasticsearch, Redis and Gemini. Measure words search against the new
   search, 10+ searches, p50 and p90:
   - page 1 and page 2;
   - a new text and a cached text;
   - one-word texts (no analyser call runs beside the vector step);
   - one filter click (grid + panel together) and one facet "load more".
   Also read the open snapshot count (`open_contexts`) before and after. Write
   the numbers in `verify.md`, with no key, password or connection string. The
   scripts live in `%TEMP%\text-search-probe\`.
8. **`components/Server/ProductListConainer.tsx`.** The grid's later-page
   `search_text` becomes `serverSearch || parsedFilters.search_text[0]`. The
   analysed name is dropped from this chain. Update the comment above it.
9. **`components/ListingPage/ProductInfiniteScroll.tsx`.** Remove the
   "lock the analysed name" block. Later pages send the same `searchQuery` as
   page 1.
10. **Docs.**
    - `docs/search-by-meaning-decisions.md`: status "built". Add the owner
      answers of 2026-12-13 as decisions 16–24: five listings, the analyser in
      the words part, the raw text for the vector, 1000 candidates, the panel
      without a snapshot, 1.5 s in total, no global cost cap, the per-caller
      limit (20 new texts per address per minute), the chip colour first, and
      the client exception. Add one **known limit**: when a fallback happens
      on page N of one search (analyser timeout, vector deadline, kNN error),
      that page uses the words search alone, so later meaning-only products of
      that search can be skipped.
    - `docs/mobile-pit-pagination-guide.md`: the OQ-16 section.
11. **Tests.** Write the cases in the **Tests** table. Update the existing
    cases that asserted the old behaviour (named in the table).

## Files to change

- `services/elastic/elasticSearch.ts` — analyser kept apart; calls started
  together; vector step with the caller's address; kNN in the snapshot; one
  shared reopen; id list into both condition sets; plain form for other sorts;
  photo pick beside the histogram; `applied` = the shopper's filters; the
  line 280 log without the words.
- `services/elastic/helpers.ts` — `buildBaseConditions` 4th argument, the
  `query` return field (OQ-9 form), `isRelevanceSort`.
- `services/elastic/semanticTextSearch.ts` — the vector step (deadline, shared
  call, 60 s failure memory, non-awaited save), the listing-only per-caller
  limit, `MEANING_K`, `buildMeaningListQuery`, `keptMeaningIds`,
  `putMatchedPhotoFirst`.
- `utils/server/imageEmbedding.ts` — `TEXT_TIMEOUT_MS = 1500`.
- `utils/server/paidRouteGuard.ts` — `ipFromHeaders`; `clientIp` calls it.
- `components/Server/ProductListConainer.tsx` — later pages use the shopper's
  text.
- `components/ListingPage/ProductInfiniteScroll.tsx` — no analysed-name lock.
- `docs/search-by-meaning-decisions.md` — status, decisions 16–24, the known
  limit (committed with this work item, spec OQ-14).
- `docs/mobile-pit-pagination-guide.md` — the mobile note (OQ-16).
- `tests/services/elastic/elasticSearch.test.ts` — extend (see Tests). Add
  stand-ins for `utils/server/imageEmbedding`, `serverRequests/radis` and
  `next/headers`. Default: no cached vector, Gemini refuses, so the existing
  cases stay on the words path. Add routing markers for the two kNN requests,
  checked before the index rule, because a snapshot kNN has no index. Update
  AC-10, AC-11 and "merges the analyser's sizes".
- `tests/services/elastic/semanticTextSearch.test.ts` — extend.
- `tests/services/elastic/helpers.test.ts` — extend.
- `tests/utils/server/paidRouteGuard.test.ts` — extend.
- `tests/components/Server/ProductListConainer.test.tsx` — update one case.
- `tests/components/ListingPage/ProductInfiniteScroll.test.tsx` — update one case.

## Integration surface

- **Components / shared config touched:**
  - `buildBaseConditions` has 12 call sites in 5 files: listing, related
    products, recommendations, the overlay keyword search, the overlay floor
    and text kNN, sitemaps and others.
  - The vector step and `TEXT_TIMEOUT_MS` are shared with the overlay. The
    overlay gets the 1.5 s deadline, the shared call and the 60 s failure
    memory. It does not get the per-caller limit.
  - The Redis key prefix `search:text-vector:v1:` is shared with the overlay.
    The new limiter keys use their own prefix `search:text-embed:rl:` (60 s
    life).
  - `fixedWindowRateLimit` (`serverRequests/radis`) is shared with image
    search, voice search, seller AI autofill and comment replies. It is read,
    not changed.
  - `clientIp` (`paidRouteGuard.ts`) is shared with image search, voice search
    and guest registration. Its behaviour does not change.
  - `GEMINI_EMBEDDING_API_KEY` / `GEMINI_API_KEY` quota is shared with photo
    search and the overlay.
  - `ELASTIC_LISTING_PIT`, `ELASTIC_LISTING_PIT_KEEPALIVE` and
    `TEXT_SEARCH_NOISE_MARGIN` are read, not changed.
  - `runListingSearch` gains an optional `allowReopen` flag (default `true`);
    its other callers keep today's behaviour.
- **Who else depends on them:**
  - The overlay (`GetSearchData`) reads the same vector cache.
  - Photo search (`embedImage`) shares the Gemini key and quota, but not the
    text timeout.
  - The mobile app reads `data.applied`, `data.isAnalyzed` and the photo order
    from `/api/products/searchInCatalog`.
  - The search-term log reads `logSearchTerm`.
  - The filter panel (`FilterListContainer.tsx`) merges `applied.colors/sizes`
    into the picked chips. After this change it no longer picks up the
    analyser's guesses (AC-18). Its lines 38–44 also set
    `parsedFilters.search` from `applied.search_text`, which is now the
    shopper's own text. No code change.
  - The search box (`ListingSearchContainer.tsx:24`) fills from
    `applied.search_text`. It now shows the shopper's own text, not the
    analysed name. No code change; the staging walk checks it.
  - `serverRequests/cached/home.ts` runs inside `"use cache"`, where
    `headers()` cannot be read. It sends no search text, so it never reaches
    the header read.
- **Overlapping flows:**
  - The overlay search by meaning and the listing share the vector step,
    `noiseCut`, `CANDIDATES` and `buildPhotoPickQuery`.
  - The keyword overlay (`GetSearchData`) calls `buildBaseConditions` with 3
    arguments, so it is unchanged.
  - The home strips call the listing function with no search text, so their
    path is unchanged (AC-2).
- **Ordering / lockstep dependencies:**
  - The server change (`applied` = raw text) and the web client change (later
    pages send the raw text) must ship together. With the server change alone,
    page 2 sends the analysed name and builds a different meaning list. With
    the client change alone, page 2 sends the raw text to the old server,
    which only re-runs the cached analysis, and that is harmless.
  - **Mobile — known gap.** The released mobile app cannot ship together with
    the server. If it sends `isAnalyzed.name` on page 2+ today, its later
    pages build a different meaning list until the app ships the OQ-16 note.
    Then a search on mobile can show a product twice or miss one. The team
    sends the OQ-16 note before the deploy.
  - Step 1 must pass before steps 2–6. Step 7 runs before steps 8–10.
- **What breaks if this is wrong:**
  - If the OQ-9 query or the snapshot kNN is refused by Elasticsearch,
    **every** listing search with a text fails with "Search failed". The `id`
    clause sits in the main query, so no fallback catches it. Step 1 and step
    7 on staging guard this.
  - A wrong "snapshot missing" match either reopens on every kNN error (many
    open snapshots) or never reopens (search by meaning off after a pause).
    Step 1 (c) records the real error shape.
  - A wrong `textMatch` on the related-scope call makes the related-category
    chips disagree with the grid.
  - A wrong address read puts every caller in one limit bucket. Then search by
    meaning turns off for everybody after 20 new texts in a minute, with no
    error. Many shoppers behind one mobile carrier address share a bucket too.
    In both cases the page still works with the words search.
  - A Gemini quota used up by listing traffic also turns off photo search and
    the overlay. The per-caller limit makes this harder; there is no global
    cap (spec OQ-8).

## Tests

All cases are in the unit suite (Vitest). The file layout follows `research.md`.
Each assertion carries a message (`docs/claude/testing-rules.md`). The test
names below are the new or changed case titles.

| AC | Existing coverage found | Disposition | Test file | Test case / name |
|------|-------------------------|-------------|-----------|------------------|
| AC-1 | Routes and pages forward `search_text` to the shared function: `tests/app/api/products/searchInCatalog/route.test.ts::reads every filter, the paging switches and the shopper, and returns the suggestion`, `tests/app/api/products/featured/route.test.ts` (search_text forwarded), `tests/app/listingPageHarness.tsx` (featured / flash-deals pages), `tests/components/Listing/FiltersPageContent.test.tsx`. No kNN case: searched `tests/services/elastic/elasticSearch.test.ts` for `knn` — none. | extend | `tests/services/elastic/elasticSearch.test.ts` | "a search text sends one meaning kNN of 200 products before the listing query" |
| AC-2 | `elasticSearch.test.ts::AC-1..AC-8` run with no search text but do not check for a kNN; none checks a 1-character text. | extend | `tests/services/elastic/elasticSearch.test.ts` | "a listing with no search text, or one character, sends no kNN, calls no model and reads no headers" |
| AC-3 | `semanticTextSearch.test.ts::reuses a kept vector with no model call` and `::keeps the text order…` (cache key, 24 h) cover the overlay; none covers the listing. | extend | `tests/services/elastic/elasticSearch.test.ts` | "the listing reads the overlay's cached vector for the shopper's raw text, and calls the model only when it is missing" |
| AC-4 | none — searched `semanticTextSearch.test.ts` for `200` / `buildMeaningListQuery`. | extend | `tests/services/elastic/semanticTextSearch.test.ts` | "the meaning list query asks for 200 products from 1000 candidates with the visibility rules only, QA shops hidden" |
| AC-5 | `semanticTextSearch.test.ts::the noise cut` (3 cases) covers `noiseCut`; none covers keeping ids from a k-200 answer. | extend | `tests/services/elastic/semanticTextSearch.test.ts` | "keeps exactly the ids at or above the 20th cosine plus the margin, and all ids under 20 hits" |
| AC-6 | none — searched `helpers.test.ts` for `search_text` / `meaningIds`. | extend | `tests/services/elastic/helpers.test.ts` | "with a meaning list, the words clause becomes words OR id list, and every other condition stays outside it" |
| AC-7 | `elasticSearch.test.ts::AC-11 analyzer colours merge into the filters with no repeats` asserts the OLD rule — update. | extend | `tests/services/elastic/elasticSearch.test.ts` | replace AC-11 with "the analyser's colour joins the words part only: a meaning product without that colour is still asked for" (+ `helpers.test.ts`: "analyser colours and sizes are ANDed with the words, not added as chips") |
| AC-8 | `helpers.test.ts::putting a listing in order (buildSortClause)` covers the sort clause; none covers the score shape. | extend | `tests/services/elastic/helpers.test.ts` | "the scoring query gives the words branch today's clauses and the id clause a fixed score of 0, and keeps the id tie order" |
| AC-9 | `elasticSearch.test.ts::AC-3 sends the order the shopper chose` (no search text). | extend | `tests/services/elastic/elasticSearch.test.ts`, `tests/services/elastic/helpers.test.ts` | "a price sort with a meaning list sends today's sort clause and the plain OR condition, not the scoring form"; helpers: "isRelevanceSort is true exactly when buildSortClause gives the relevance order" |
| AC-10 | `elasticSearch.test.ts::AC-7b` (child facets ride in the main search), with no text. | extend | `tests/services/elastic/elasticSearch.test.ts` | "the facets, the related scope and the price histogram use the same OR condition as the grid" |
| AC-11 | `ProductListConainer.test.tsx::keeps the analysed search name for later pages…` and `ProductInfiniteScroll.test.tsx::sends the analysed words the backend returned on later pages` assert the OLD rule — update both. `elasticSearch.test.ts::AC-10` asserts `applied.search_text` = the analysed name — update. | extend | `tests/components/Server/ProductListConainer.test.tsx`, `tests/components/ListingPage/ProductInfiniteScroll.test.tsx`, `tests/services/elastic/elasticSearch.test.ts` | "later pages keep the shopper's own search text, not the analysed name" (both client files); AC-10 renamed "a multi-word search reaches the analyser once; the words part uses its name and `applied` keeps the shopper's text" |
| AC-12 | `semanticTextSearch.test.ts::keeps the text order and shows the photo that matched` covers the overlay card shape only. | extend | `tests/services/elastic/semanticTextSearch.test.ts`, `tests/services/elastic/elasticSearch.test.ts` | "putMatchedPhotoFirst moves the matched colour group and photo to the front, and leaves unmatched products alone"; "with no colour chip the listing runs the photo pick on this page's products and shows the matched photo first"; "the photo pick is sent before the price-histogram request answers" |
| AC-13 | `helpers.test.ts::putting the chosen colour first` covers the chip rule. | extend | `tests/services/elastic/elasticSearch.test.ts` | "with a colour chip picked, the listing sends no photo pick and keeps the chip colour first" |
| AC-14 | `elasticSearch.test.ts::opens a snapshot for the first page…` (no text). | extend | `tests/services/elastic/elasticSearch.test.ts` | in the snapshot block: "page 1 opens the snapshot before the analyser answers, then runs the kNN in it, then the listing in it"; "a facets-only request runs the kNN on the index, with no snapshot" |
| AC-15 | `elasticSearch.test.ts::reopens an expired snapshot and retries once from the same cursor` (no kNN). | extend | `tests/services/elastic/elasticSearch.test.ts` | "a kNN 'snapshot missing' error reopens once, the kNN runs again in the new snapshot, then the listing"; "an expired snapshot on the listing query reopens once and runs the kNN again in the new snapshot"; "after one reopen, a second failure is not retried" |
| AC-16 | `elasticSearch.test.ts::AC-12 a failing analyzer still returns a result…` (analyser only). `semanticTextSearch.test.ts::keeps the products… when the photo pick fails` (overlay). | extend | `tests/services/elastic/elasticSearch.test.ts`, `tests/services/elastic/semanticTextSearch.test.ts` | listing: "a model error, a cache error, a kNN error that is not 'snapshot missing', a limit hit or an empty list gives today's words query and result (no chip), with no reopen, and no log argument holds the search text"; "a failed photo pick keeps the same products". Vector step: "a new text over 20 Gemini calls per caller per minute, or with Redis missing, skips the model"; "a cached text is never counted against the limit"; "two calls for one new text share one model call"; "after a model failure the same text skips the model for 60 s"; "the vector is saved without waiting for the Redis write" |
| AC-17 | `imageEmbedding.test.ts::does not try the shared key after a timeout…` (per call only; stays as is). | extend | `tests/services/elastic/semanticTextSearch.test.ts` | "the vector step gives up after 1.5 s in total, a slow cache included" (fake timers); "a vector that arrives after the deadline is still saved for the next request" |
| AC-18 | `FilterListContainer.test.tsx` covers the merge of `applied.colors` (it stays as is); none checks the server's `applied`. | extend | `tests/services/elastic/elasticSearch.test.ts` | "`applied` holds the shopper's own colours and sizes, never the analyser's" |
| AC-19 | `semanticTextSearch.test.ts::semanticTextSearch` (7 cases) prove the overlay results; the switch is not touched. | existing | `tests/services/elastic/semanticTextSearch.test.ts` | the 7 existing cases, results unchanged; the overlay is not counted by the per-caller limit (covered by "a cached text is never counted…" and the overlay cases making no limiter call) |
| AC-20 | `searchInCatalog/route.test.ts` and `featured/route.test.ts` cover the request fields and the answer shape; the route files do not change. | existing | `tests/app/api/products/searchInCatalog/route.test.ts`, `tests/app/api/products/featured/route.test.ts` | the existing cases, unchanged |
| AC-21 | none — this is a measurement, not a unit check. | none — manual staging measurement (step 7), numbers recorded in `verify.md` | — | — |

The per-caller address read has one extra case outside the AC rows above,
because the limit came from review follow-up 2 and serves FR-12:
`tests/utils/server/paidRouteGuard.test.ts` (extend) — "ipFromHeaders reads
the same headers in the same order as clientIp".

## Validation strategy

- Validation profile: `full`
- Profile source: `pre-existing` (`.claude/project-config.yaml`: lint,
  typecheck, unit-tests, build).
- Why `full`: the change touches a `"use server"` module (no new non-async
  export allowed), two client components, and server-only imports
  (`crypto`, Redis, `next/headers`) reached from a server action module. A
  build catches boundary errors that `tsc` misses.
- `pnpm test:run` runs the Tests table (`vitest run`, non-writing).
- Note from memory: `tsc` needs `next typegen` first on a clean tree.
- Manual, recorded in `implement.md` / `verify.md`:
  1. The step 1 probe results (a), (b), (c).
  2. The step 7 speed numbers against NFR-1 (+300 ms p50 per page,
     +650 ms on a new text), with p90 and the open snapshot count.
  3. One browser walk on staging after deploy: `/sy-en/filters?search=فستان احمر`,
     page 1 and page 2, the photo, the filter panel showing no analyser chip,
     and the search box showing the shopper's own text.

## Rollback

- No env switch by decision 2. Rollback = revert the merge commit on
  `development`. The push deploys staging again automatically.
- No data change. The Redis vectors use the overlay's existing prefix. The
  limiter keys (`search:text-embed:rl:*`) end by themselves after 60 s.
- Partial rollback is not safe for the server/client pair (see Ordering). Revert
  both together.

## Out of scope

- Order by meaning, a global cost cap on the embedding, a snapshot for the
  filter panel, any change to the overlay switch, related products, the
  mobile app's own code, the backend data requests, and margin tuning (spec
  Out of Scope).
- A per-caller limit on the overlay (FR-16).
- A fallback that re-runs the listing query **without** the id clause when
  Elasticsearch refuses the query. Step 1 and step 7 replace it. If the probe
  fails, the plan comes back to `/plan`.
- Sampling or deduplicating Sentry logs, and skipping bots by user agent (see
  "Minor and info findings").
- Editing `spec.md` (for example the NFR-3 wording). This stage does not
  change the spec.
- `components/Server/FilterListContainer.tsx` and
  `components/Server/ListingSearchContainer.tsx`. They need no change.
- The unrelated uncommitted changes in the working tree: `.env.example`,
  `.env.server.example`, `.gitignore`, `observability/grafana/*.json`,
  `_specs/remove-old-wallet-service/ticket.md`. The commit names its files one
  by one; any `observability/**` file in the diff is a hard stop.
