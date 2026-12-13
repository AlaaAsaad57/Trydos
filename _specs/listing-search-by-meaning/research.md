---
ticket: listing-search-by-meaning
stage: research
mode: standard
status: complete
owner: ai_agent
updated: 2026-12-13
links:
  clickup:
  github:
---

# Research — listing-search-by-meaning

> Read-only phase. **No implementation is allowed in this command.**

## Goal

On every listing request that has a search text, show the products that match
the words **or** are close in meaning, with the photo that matches the search.
The rules come from `docs/search-by-meaning-decisions.md` (decisions 1–15).

## Decisions doc check

I read `docs/search-by-meaning-decisions.md` against the code. Result:

- Decisions 1–15 agree with each other and with `intake.md`.
- The doc matches the code on these points: the Redis key prefix
  `search:text-vector:v1:` and 24 hours (`semanticTextSearch.ts:90-91`), the
  noise margin `TEXT_SEARCH_NOISE_MARGIN` with default 0.05 (`:66-76`), the
  floor at the 20th product (`:65`), `openListingPit` and the one-retry rule
  (`elasticSearch.ts:169`, `:192-208`), the PIT keep-alive `2m` (`:152`), and
  the shared `TEXT_TIMEOUT_MS = 3000` (`imageEmbedding.ts:70`).
- The doc leaves some points open, or the code shows a conflict the doc does
  not name. Each one is an `OQ-n` below. The three most important:
  1. **The analyser colour filter** (OQ-2). For a search of 2 or more words,
     the listing asks the Gemini analyser for a colour and a size, and adds
     them as **hard filters**. A hard colour filter removes the products found
     by meaning that miss that colour in `text_colors`. So "فستان احمر" would
     still show 1 product, not 8. The doc's own staging test (the "ids" design)
     put the analyser colour **inside the words part only**. The doc does not
     say this.
  2. **Which pages** (OQ-1). The change sits in one shared function. That
     function also serves the featured page, the flash-deals page and
     `/api/products/featured`, and all three take a search text.
  3. **`num_candidates`** (OQ-4). The doc fixes `k` = 200 only. The overlay
     uses 1000 since 2026-12-13, because of duplicate vector rows on staging.

## Findings

| ID | Finding | Evidence |
|---|---|---|
| F-1 | One function serves every listing: `getProductsAndFiltersFromElastic`. | `services/elastic/elasticSearch.ts:213` |
| F-2 | Callers that can carry a search text: the `/filters` page, the featured page, the flash-deals page, the server actions `GetProducts` (page 2+), `GetFilters` and `GetNextPageFilters` (filter panel), the mobile API `/api/products/searchInCatalog`, and `/api/products/featured`. The home strips (`serverRequests/home.tsx:136`, `:163`) send no search text. | `components/Listing/FiltersPageContent.tsx:192-210`; `app/(client)/[lang]/featured/[[...filters]]/page.tsx:107-115`; `app/(client)/[lang]/flashDeals/[[...filters]]/page.tsx:113-121`; `serverRequests/listing/index.tsx:15`, `:81`, `:143`; `app/api/products/searchInCatalog/route.ts:49-50`, `:99`; `app/api/products/featured/route.ts:47-48`, `:71` |
| F-3 | `getRelatedProducts` takes a product id, not a search text. It is out of scope. | `elasticSearch.ts:1009-1030` (no `search_text`) |
| F-4 | The words search is **one item** in the `must` list. `buildBaseConditions` pushes `buildSearchTextConditions(...)` when `filters.search_text` is set. So "words OR id list" can replace that one item. | `services/elastic/helpers.ts:1450-1459`, `:1462` |
| F-5 | The same `must` list feeds the products, the facets (`buildAggregations`), the sub-category facets, the price stats and the price histogram. A second `buildBaseConditions` call builds the "related categories" scope (`global_related_scope`). So the id list must reach **both** condition sets, or the filter numbers will not match the products. | `elasticSearch.ts:293-300`, `:317-341`, `:357-361`, `:431-448`; `helpers.ts:2271` |
| F-6 | The analyser runs for a search of 2+ words. It can replace `search_text` with a cleaned name, and **adds** its colour and size into `filters.colors` / `filters.sizes`. Those become hard `must` filters (`text_colors`, `available_size`). After the merge the code cannot tell the shopper's own colour chip from the analyser's colour. `applied: filters` sends the merged filters back to the client. | `elasticSearch.ts:240-278`, `:728`; `helpers.ts:1416-1435` |
| F-7 | The analyser is cached in Redis (`search:analyze:v2:`, 24 h), has a 6 s budget, and a shared cap of 300 calls a minute. The text embedding has a Redis cache but **no per-minute cap**. | `services/elastic/analyzeSearchText.ts:41-60`, `:100-123`, `:129-132`; `semanticTextSearch.ts:99-106` |
| F-8 | Default sort is `_score` desc, then `id` asc. Price, newest, oldest, best-selling and name sorts do not read `_score`. So decision 3 ("meaning-only products after the words matches, by `id`") needs only a fixed, lower score for those products; the `id` tie order already exists. | `helpers.ts:150-153`, `:155-215` |
| F-9 | Every `must` clause adds to `_score` today (status term, nested boutique/brand status, seller rule). Words matches add a positive words score on top. A meaning-only product gets the base part only, if its extra clause scores 0. | `elasticSearch.ts:310-315`; `helpers.ts:1345-1349`, `:1462-1481` |
| F-10 | PIT: the main search reuses the sent `pit_id` or opens one (`usePit && ELASTIC_LISTING_PIT`). `runListingSearch` retries once with a fresh PIT on **any** error while a PIT is in use. The price histogram runs with no PIT (`runListingSearch(..., null)` and an `index`). | `elasticSearch.ts:151-152`, `:192-208`, `:373-392`, `:431-448` |
| F-11 | `GetFilters` and `GetNextPageFilters` (filter panel, `noProducts: true`) do **not** pass `usePit`. So the kNN for those requests would run on the live index, not on a snapshot. | `serverRequests/listing/index.tsx:15-22`, `:143-150` |
| F-12 | The mobile route sets `usePit` only when the app sends `use_pit=true`, and asks for the full `_source` (`fullSource: true`). | `app/api/products/searchInCatalog/route.ts:83-93` |
| F-13 | The overlay code has three steps, each a separate request: noise floor (k 20), text kNN with the cut in `knn.similarity` (k 20), photo pick (`terms id` + `inner_hits`). All use `num_candidates` 1000. The listing design needs one kNN of k 200 and the cut **in code** from its scores, so `buildNoiseFloorQuery` and `buildTextKnnQuery` do not fit as they are. `noiseCut`, `cleanSearchText`, `searchTextVector`, `buildPhotoPickQuery` can be shared. `searchTextVector` is not exported today. | `services/elastic/semanticTextSearch.ts:60`, `:84-106`, `:114-146`, `:149-212` |
| F-14 | `noiseCut` reads the 20th hit's `_score` and turns it into a cosine (`2 × score − 1`). Fewer than 20 hits → `null` → no cut. The k-200 answer holds the 20th score, so the same function works on it. | `semanticTextSearch.ts:142-146` |
| F-15 | The overlay uses `qaView` from `qaMode()`. The listing never passes `qaView`, so it uses the default `false` (QA shops hidden). The listing kNN must use the same rules as the listing, so also `false`. | `serverRequests/Search.tsx:154-161`; `elasticSearch.ts:293`; `helpers.ts:1320-1331` |
| F-16 | The overlay photo pick: `toSimilarProducts` reads `inner_hits.color_image_vectors...image` and finds its colour with `colorOfImage`. The listing card shows `sync_color_images[0]` (the first colour group). Today the listing moves a colour group to the front only when `filters.colors` is set (`sortSyncColorImagesByFilteredColor`). So the listing photo pick must put the matched colour group (and the matched photo) first. | `services/elastic/similarProducts.ts:274-278`, `:296-333`; `utils/listing/normalizeListingProduct.ts:5-16`; `elasticSearch.ts:502-508`; `helpers.ts:2861-2908` |
| F-17 | `embedSearchText` uses `TEXT_TIMEOUT_MS` for **each** call. After a fast error (not a timeout) it tries the shared key once more. So the worst wait is about 2 × the timeout. | `utils/server/imageEmbedding.ts:70`, `:78-91` |
| F-18 | Redis has a 3 s command timeout. `RedisGet` returns `null` on error, so a dead Redis means a 3 s wait, then a Gemini call. `searchTextVector` also **awaits** `RedisSet` before it returns. | `serverRequests/radis/index.ts:16`, `:32`, `:71-87`; `semanticTextSearch.ts:99-106` |
| F-19 | The overlay switch is a browser `localStorage` key `search:semantic-test`, sent as `GetSearchData({ semantic })`. | `components/Home/Search/SearchIcon.tsx:44`; `serverRequests/Search.tsx:138-185` |
| F-20 | `logSearchTerm` logs `total_size` as the product count. With the id list, that count includes products found by meaning. | `elasticSearch.ts:681-694` |
| F-21 | `.env.example` already documents `ELASTIC_LISTING_PIT`, `ELASTIC_LISTING_PIT_KEEPALIVE`, `GEMINI_EMBEDDING_API_KEY` and `TEXT_SEARCH_NOISE_MARGIN`. The uncommitted changes in `.env.example` and `.env.server.example` add only `COMMENT_PRODUCTS_BACKEND_URL`. They are not part of this ticket. | `.env.example:71-72`, `:149`, `:152`; `git diff .env.example .env.server.example` |
| F-22 | `docs/search-by-meaning-decisions.md` is untracked in git on 2026-12-13. | `git status` |

## Relevant directories

- `services/elastic/` — the listing search, the overlay search by meaning, the
  condition builders and the photo shaping.
- `serverRequests/listing/` — the server actions for page 2+ and the filter panel.
- `components/Listing/` — the `/filters` page that starts the first search.
- `app/(client)/[lang]/featured/`, `app/(client)/[lang]/flashDeals/` — two more
  listing pages that take a search text (OQ-1).
- `app/api/products/searchInCatalog/`, `app/api/products/featured/` — the mobile
  routes.
- `utils/server/` — the Gemini text embedding.
- `tests/services/elastic/`, `tests/app/api/products/`, `tests/serverRequests/listing/`,
  `tests/components/Listing/` — the unit tests that touch these files.

## Relevant config files

- `.env.example`, `.env.server.example` — `ELASTIC_LISTING_PIT`,
  `ELASTIC_LISTING_PIT_KEEPALIVE`, `GEMINI_EMBEDDING_API_KEY`, `GEMINI_API_KEY`,
  `TEXT_SEARCH_NOISE_MARGIN`, `SEARCH_ANALYZE_TIMEOUT_MS`. No new env value is
  needed by the decisions (decision 2: no switch).
- `vitest.config.mts` — the unit suite (`--project unit`).
- No protected runtime path is touched (`proxy.ts`, `next.config.ts`,
  `instrumentation*.ts`, `sentry.*.config.ts`, `.github/workflows/**`).

## Possibly affected services

- **Elasticsearch** (`catalog_index`) — one more kNN request per listing
  request with a search text, plus one photo kNN per page with products.
- **Gemini** (text embedding) — one call per new search text per day (Redis
  cache). No per-minute cap today (F-7).
- **Redis** — one read per request; one write per new text.
- **Mobile app** — same route and fields; more products in the answer.
- Core and gateway backends — not touched.

## Test layout and naming

- Runner: Vitest, unit project. Command `pnpm test:run`.
- Place: `tests/` mirrors the source path. Examples:
  `services/elastic/elasticSearch.ts` → `tests/services/elastic/elasticSearch.test.ts`;
  `services/elastic/semanticTextSearch.ts` → `tests/services/elastic/semanticTextSearch.test.ts`;
  `app/api/products/searchInCatalog/route.ts` → `tests/app/api/products/searchInCatalog/route.test.ts`.
- Name: `<source file name>.test.ts` (`.test.tsx` for components).
- File header: `// @vitest-environment node`, then a comment on what is real
  and what is replaced. I/O is replaced with `vi.hoisted` + `vi.mock` for
  `services/elastic/elasticsearch.config`, `utils/server/imageEmbedding`,
  `serverRequests/radis`, `utils/serverErrorReporter`, `next/headers`
  (`tests/services/elastic/semanticTextSearch.test.ts:9-26`).
- Expected-failure marker: none is used in `tests/services/`. A known bug is
  named in the test title with a `BUG-<id>:` prefix
  (`tests/services/sellerDashboard/updateShopInfoBody.test.ts:329`).
- Rules: `docs/claude/testing-rules.md` (one message per assertion, name the
  backend, no count assertions).

## Test / validation commands available

Not run in this stage.

- `pnpm test:run` — unit suite.
- `pnpm test:run tests/services/elastic` — the search unit tests only.
- `pnpm lint` — ESLint, also checks i18n keys.
- `pnpm lint:i18n-parity` — ar/tr/ku keys (only if user text changes; none is
  expected).
- `pnpm next typegen && pnpm tsc --noEmit` — typecheck (see memory: `tsc`
  needs `next typegen` first).
- `pnpm build` — production build.
- `pnpm e2e:health`, `pnpm test:e2e:live` — browser suite against staging.
- Decision 15 speed check — on the staging server after deploy (every push to
  `development` deploys). Probe scripts from the earlier tests live in
  `%TEMP%\text-search-probe\` (not in the repo).

## Risks and unknowns

- **Analyser colour hides meaning products** (F-6) — high impact, certain for
  2+ word colour searches unless OQ-2 says otherwise.
- **Gemini cost on a public route** (F-7) — any text on
  `/api/products/searchInCatalog` can start a paid embed call, with no cap.
  Medium impact; likely if someone sends many different texts.
- **Worst-case wait** (F-17, F-18) — Redis down (3 s) plus two Gemini tries
  (2 × 1.5 s) gives about 6 s before the words search runs. Low likelihood,
  high impact on that page.
- **Duplicate vector rows on staging** — with `num_candidates` 200 the kNN
  missed the right products in 8 of 12 searches (memory, 2026-12-13). A low
  `num_candidates` gives a wrong id list. Backend fix is still open.
- **Score base differs between products** (F-9) — if the base score is not the
  same for every product, a weak words match could sort near a meaning-only
  product. The 264-case local test saw the right order, but it ran on one
  shard. Low likelihood.
- **Filter panel without PIT** (F-11) — the panel's id list can differ from
  the grid's if a product changes between the two requests. Low impact.
- **Speed** — estimate +250 ms per page, not measured end to end. Decision 15
  sets the target and the check.
- **Unit tests that may change** — `tests/services/elastic/elasticSearch.test.ts`
  checks the request sent to Elasticsearch in many cases; one more kNN request
  changes the call order its mocks expect.

## Open questions

> `spec.md` must record an answer for every one (SP-9).

| ID | Question | Why it matters |
|------|----------|----------------|
| OQ-1 | Which listings get search by meaning? Only `/filters` + `/api/products/searchInCatalog`, or also the featured page, the flash-deals page and `/api/products/featured` (F-2)? | All of them call the same function. Excluding some needs a flag from the caller. Decision 1 says "every listing page"; decision 12 names only the mobile search route. |
| OQ-2 | For a 2+ word search, the analyser's colour and size become hard filters (F-6). Should they stay hard (meaning products without that colour are dropped), or join the **words part only** ("words AND analyser colour" OR "in the id list"), as in the staging "ids" test? The shopper's own colour and size chips stay hard filters either way. | Decides whether "فستان احمر" shows 1 product or 8 — the main example in the decisions doc. Needs the code to keep the analyser's values apart from the shopper's chips. |
| OQ-3 | Which text becomes the vector: the shopper's raw text (as the overlay does, so the same Redis key), or the analyser's cleaned name? | Changes the results and the cache key. The raw text needs no wait for the analyser, so both Gemini calls can run side by side. |
| OQ-4 | `num_candidates` for the k-200 kNN: 1000 (the overlay stopgap and the local load test) or 2000 (10 × k, the vendor guide)? | Too low gives a wrong id list while duplicate vector rows exist. Higher costs speed. |
| OQ-5 | The filter panel requests (`GetFilters`, `GetNextPageFilters`) run without a PIT (F-11). Is a kNN on the live index there OK, or should they get the PIT too? | Decision 9 says "inside the page's PIT". Those requests have no PIT today. |
| OQ-6 | Decision 7 names Gemini failures. Does an Elasticsearch error or timeout in the kNN (other than "PIT expired", decision 11) or in the photo pick also mean "words search alone / first photo", never a failed page? | Sets the fallback rule and its tests. |
| OQ-7 | Is 1.5 s the limit **per Gemini call**, or the total wait for the vector? Today a fast error starts a second try with the shared key (F-17), and Redis can take 3 s (F-18). | Worst case is about 6 s today. A total budget needs one timer around the whole vector step. |
| OQ-8 | Should the text embedding get a per-minute cap, like the analyser's 300 a minute (F-7)? Over the cap: words search alone. | The route is public, and every new text is a paid call. Not in the decisions doc, so it would be new scope. |
| OQ-9 | How to give meaning-only products "one fixed score" below every words match (F-8, F-9): an id clause that adds 0 to the score, with today's `must` scoring kept; or the visibility clauses moved to filter context? | Both keep the price/newest sorts. The second changes today's `_score` values but not today's words order. `spec` may leave the method to `plan` and keep the rule as the AC. |
| OQ-10 | When the shopper picked a colour chip, which photo goes first: the chip colour (today's rule, F-16), or the photo that matches the search? | Both rules write the same field (`sync_color_images` order). |
| OQ-11 | The photo pick moves the matched colour group to the front of `sync_color_images` (F-16). Is that change OK for the mobile app, which reads the same field from `/api/products/searchInCatalog`? | Decision 12 says "no change required" for mobile. A different first photo is a visible change there too. |
| OQ-12 | Does the overlay's "search by meaning (test)" switch stay as it is (F-19)? Decision 2 removes switches for the listing only. | Sets the scope. Sharing code with the overlay must not change the overlay's behaviour, except the 1.5 s timeout (decision 14) and the shared helpers. |
| OQ-13 | The search log counts `total_size` (F-20). Is it OK that the count now includes products found by meaning? | Changes the meaning of the search-term numbers in the log. |
| OQ-14 | Commit `docs/search-by-meaning-decisions.md` with this work item (F-22)? | `spec` and `plan` cite it as the source of the decisions. |

## Notes

- No code was changed during research.
- No observability runtime configs were modified.
- No validation command was run in this stage.
