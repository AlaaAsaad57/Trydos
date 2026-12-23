---
ticket: e2e-search-from-home
stage: research
mode: standard
status: complete
owner: ai_agent
updated: 2026-12-21
links:
  clickup:
  github:
---

# Research — e2e-search-from-home

> Read-only phase. **No implementation is allowed in this command.**

> **In short**
> - What changes: nothing yet. This doc maps what SRCH-01 to SRCH-17 will touch, and lists 11 open questions.
> - Why: the backlog was written from memory of the code. 3 of its facts are wrong today (F-2, F-3, F-6).
> - What you will see: after `spec`, a test plan that matches the real search box, not the one we remembered.
> - Main risk: in the search box, search by meaning is behind a test switch that is **off** by default (F-2). And every test search writes to the shared search log, which feeds "Popular searches" for real shoppers (F-9).
> - Next: `spec` answers OQ-1 to OQ-11 (OQ = open question) and writes the AC-n checks.

## Goal

Find what the 17 search tests (SRCH-01 to SRCH-17) and the `x-search-meaning`
header will touch, and which facts in `docs/testing/e2e-home-backlog.md` no
longer hold.

**How this was checked.** Three read-only code searches, then a re-read of every
key line below. Also one read-only call set to staging on 2026-12-21 (F-13).

### Findings

The ids F-1 … F-13 are findings. Later docs point to them as `research.md > F-n`.

**F-1 — The search box never calls the API routes that would carry the header.**
- The box calls the Server Action `GetSearchData`
  (`components/Home/Search/SearchIcon.tsx:277-284`, from
  `serverRequests/Search.tsx` — `.tsx`, not `.ts` as the backlog says).
- The only web caller of `/api/products/searchInCatalog` is
  `components/global/compare.tsx:134`. Nothing in `components/` calls
  `/api/products/featured`.
- A Server Action cannot set a response header that a test can read.
- So the backlog's plan stands: a test asks the API first, reads the header,
  then uses the box. The box reuses the same Redis vector (F-4).

**F-2 — In the search box, search by meaning is a test switch, and it is OFF by default.** ⚠️
- The switch is a checkbox `data-pw="semanticSearchSwitch"` with the label
  "Search by meaning (test)" (`SearchIcon.tsx:826-841`). The browser keeps it in
  localStorage `search:semantic-test` = `"1"` (`SearchIcon.tsx:44`, `:89-91`).
- `GetSearchData` runs the meaning search only when the switch is on
  (`serverRequests/Search.tsx:152`).
- So "search by meaning is on for every shopper" (backlog) is true for the
  **listing page** only. A real shopper's search box uses the words search.
- With the switch on, **every** product in the answer gets
  `found_by_meaning: true` (`Search.tsx:168-171`). So "the anchor's row has the
  mark" (SRCH-16) only proves that the meaning path answered.
- The box has its own visible signal for a fallback: the note
  `data-pw="semanticSearchFellBack"` (`SearchIcon.tsx:842-850`).
- The box's meaning path never passes a per-caller limit, so it can never give
  `limit` (`services/elastic/semanticTextSearch.ts:440`).

**F-3 — The code has 3 skip reasons, not 4, and it drops them.** ⚠️

`TextVectorSkipped` (`semanticTextSearch.ts:119-124`) has exactly
`"recent-failure" | "limit" | "deadline"`. "Quota" is a different error:
`EmbeddingError.kind === "quota"` (`utils/server/imageEmbedding.ts:30-44`,
`:117-119`).

| Header value (backlog) | Where it comes from in code |
|---|---|
| `used` | Nothing records it. It needs a definition: "a vector was found", or "the id list is not empty" (`services/elastic/elasticSearch.ts:393`). |
| `skipped-quota` | `EmbeddingError` kind `quota` — a thrown error, not a skip |
| `skipped-deadline` | `TextVectorSkipped("deadline")`, `semanticTextSearch.ts:195` |
| `skipped-limit` | `TextVectorSkipped("limit")`, `:157` — **also** when Redis is down (the limiter answers `ttl: 0`, `serverRequests/radis/index.ts:293`, `:308`) |
| `skipped-recent-failure` | `TextVectorSkipped("recent-failure")`, `:147` |
| `failed` | kinds `no-key`, `refused`, `bad-vector` (`imageEmbedding.ts:30-35`); also a fetch `TimeoutError` or a network `TypeError` (not an `EmbeddingError`) |

Outcomes with **no** header value in the backlog:
- no search text, or under 2 characters (`cleanSearchText`, `semanticTextSearch.ts:86-90`) — the step does not run;
- a vector was found, but the kNN request failed (`elasticSearch.ts:289-311`);
- a vector was found, but the noise-floor rule kept 0 products;
- the id list was lost after a PIT reopen (`elasticSearch.ts:540-542`; PIT = a saved Elasticsearch snapshot for paging).

Today `meaningVector` catches every error and returns `null`
(`elasticSearch.ts:253-268`). `SearchResult` has no field for the reason
(`elasticSearch.ts:105-130`). So the reason must travel up from there to the
two routes.

**F-4 — The Redis vector cache works as the backlog says, with two small gaps.**
- Key `search:text-vector:v2:` + sha1 of the cleaned text, kept 24 hours
  (`semanticTextSearch.ts:95-101`). `docs/search-by-meaning-decisions.md:17`
  still says `v1`.
- The box and the API use the same key, the same cleaning and the same 1.5 s
  deadline. So a vector that the API saved is reused by the box.
- Gap 1: the cache write is not awaited (`void setCachedVector`, `:164`). A box
  search right after `used` may still miss the cache once.
- Gap 2: a failure is kept **in this server process** for 60 s
  (`FAILURE_MEMORY_MS`, `:108`, `:167-170`). So after a 429, the same text gives
  `recent-failure` for 60 s, not `quota`.
- Also: if the search key fails, the code tries a second, shared key
  (`imageEmbedding.ts:80-93`). The error you see is the second call's. Example:
  429 on the first key, then 500 on the second → `refused` (→ `failed`), not
  `quota`.

**F-5 — The two routes are safe for a header.**
- `app/api/products/searchInCatalog/route.ts` and
  `app/api/products/featured/route.ts` both answer through `NextResponse.json`
  with one shared `headers` object (`searchInCatalog:7-12`, `:110-115`;
  `featured:6-11`, `:73-76`). Both send `Cache-Control: no-store`. Neither uses
  a cache, so a header per request is correct.
- `featured` does take a search word (`search_text`, `featured/route.ts:47-49`).
- Neither sends `Access-Control-Expose-Headers`. A browser script on another
  site could not read a new header. The suite's Node calls and the mobile app
  can.
- The route unit tests (`tests/app/api/products/searchInCatalog/route.test.ts`,
  `tests/app/api/products/featured/route.test.ts`) check the exact call and the
  exact body with `toEqual`. No test checks a header. A new header breaks
  nothing; a new body field would.
- The house style for such a header is `x-market-backend: gateway|core`
  (`app/api/proxy/route.ts:405-416`): lower case, role words only.

**F-6 — The page shows no product id. Tests must match by slug.** ⚠️
- Search-box rows: `data-pw="product-result-link"`, href
  `/${lang}/products/${slug}` plus `?color=` when a colour was searched
  (`components/Home/Search/Results/ProductItem.tsx:29-33`, `:69-74`). The words
  answer has no `product_id` at all (`Search.tsx:415-426`).
- Listing cards: `id="product_${slug}"` (`components/products/ProductCard/index.tsx:135`),
  link `data-pw="product_link"` (`:196`), name `data-pw="product-name"` (`:386`).
- The API answer holds `id`, `product_id`, `slug` and `name` (F-13). So the
  anchor can be matched by slug.
- `selectors.ts:95` `listing.card` = `getByTestId("product-card")` matches
  nothing: no component has that `data-pw`. `listing.cardLink`
  (`selectors.ts:103-104`) works.

**F-7 — Enter, "Search", "Reset" and the X buttons behave as the backlog says, with one timing trap.**
- Enter (`SearchIcon.tsx:515-531`): goes to
  `/${lang}/filters[/<chips>]?search=<trimmed word>`. The key is `search`.
  Enter does **not** close the box, and it cancels the box's history log.
- "Search" button: `data-pw="apply-filters-search"`, same address as Enter
  (`:786-798`, `:1172`), and it closes the box. While loading, the same
  `data-pw` sits on a plain `<div>`, not a link (`:1141`). The total is in
  `data-pw="countAfterFilter"`.
- It shows when there is a word or a chip **and** `total_size > 0`
  (`:774-784`).
- "Reset": `data-pw="reset-filters-search"` (`:1196`). It shows when the
  "Search" button would show, or when `total_size === 0` (`:1193`). It empties
  the word and the chips, and keeps the box open.
- ⚠️ Trap for SRCH-09: `total_size` starts at 0 (`:120`). So "Reset" also shows
  for a moment after the box opens, before the first answer.
- X in the box: `data-pw="SearchInputCloseIcon"` (`:590-601`). First tap empties
  the word, next tap closes. Close X: `data-pw="closeIcon_searchPage"`
  (`:620-624`). Closing does **not** clear the chips (`:484-500`).
- Wait after the last key: 400 ms (`SEARCH_WAIT_MS`, `:39`).

**F-8 — Search history: server-side, as the backlog says.**
- Loads only after the store has a user id
  (`components/Home/Search/useSearchHistory.ts:16`, `:26-28`). Route
  `app/api/search/history/route.ts`: GET `:96`, POST `{term, products_count}`
  `:103`, DELETE `{term}` or `{all: true}` `:116`.
- Limits per user per minute: read 60, log 30, write 20 (`route.ts:34-38`).
- When a word is logged (`components/Home/Search/useSearchLog.ts`):
  - 1.5 s after its results, if the box still holds it and it has 3+ characters (`:11`, `:14`, `:46-52`);
  - at once when the box closes or a result is tapped (`:59`);
  - **not** from the box on Enter. The listing page logs it on the server
    instead, with the analyser's cleaned name when there is one
    (`elasticSearch.ts:879-892`).
- The box puts the word at the top, trimmed and in lower case
  (`useSearchHistory.ts:41-44`). The search log lowers the word too
  (`services/elastic/helpers.ts:3046`).
- Remove-one and "Clear All" update the screen first, then call DELETE. If the
  server refuses, the app shows "Something went wrong" and reloads the list
  (`useSearchHistory.ts:30-34`, `:46-54`).
- Selectors: short-row chips `data-pw="search-history-option"`, full-list icon
  `SearchHistoryIcon`, "Clear All" `clearAll`
  (`components/Home/Search/SearchHistory.tsx:54-100`). The X on a chip and the
  full-list rows have **no** `data-pw` (`:82-87`, `:109-130`).
- Tapping a history word fills the box; the normal search runs. No new page.

**F-9 — Popular searches count every search ever logged, with no filter.** ⚠️
- Route `app/api/products/popular-search/route.ts` exists. The box calls it
  when it opens (`SearchIcon.tsx:166-178`). Chips:
  `data-pw="search-trending-option"` (`components/Home/Search/SearchTrending.tsx:33`, `:59`).
- The data is a terms count over the whole search log
  (`services/elastic/helpers.ts:3135-3160`). It has no time window, no country,
  no QA filter and no `is_deleted` filter.
- Staging on 2026-12-21 (F-13): `dress` 30, `فستان` 11, `polished` 8,
  **`trydos qa` 7**, `ادوية` 7, …
- The listing search logs every search text on the server
  (`elasticSearch.ts:879-892`, `logSearchTerm`). So an **API call** with
  `search_text` is logged too, not only a word typed in the box.
- So every word a test searches feeds the "Popular searches" row that real
  shoppers see. The QA tests already put "trydos qa" there. A removed history
  word still counts, because removal is soft.

**F-10 — Chips.**
- Brand chips `data-pw="brand-result"`, boutique chips `boutique-result`
  (`components/Home/Search/Results/BrandItem.tsx:7`, `BoutiqueItem.tsx:8`).
  Category chips have **no** `data-pw` (`CategoryItem.tsx:27-32`).
- A chip tap re-runs the search with the chip (`SearchIcon.tsx:727-773`).
- In the Enter / "Search" address, chips become path parts in a fixed order:
  boutiques, tags_names, categories, brands (`utils/tinyUtils.tsx:406-441`).
  Example: `/sy-en/filters/brands/<slug>?search=<word>`.

**F-11 — The text analyser (Gemini) on a two-word search.**
- `services/elastic/analyzeSearchText.ts`: 6 s deadline (`:38`), Redis cache
  `search:analyze:v2:` 24 h (`:58-59`), 300 calls a minute (`:60`). It never
  throws; it returns `{error}`.
- It runs only for 2+ words, on the words path.
- Search box: on `{error}` the search runs on the raw words, and the shopper
  sees the toast "We could not read the color and size from your search.
  Showing results for your words." (`serverRequests/Search.tsx:194-243`,
  `SearchIcon.tsx:290-296`).
- Listing page: an error is only logged (`elasticSearch.ts:366-389`).
- A browser route stub cannot reach it (it runs on the server). The backlog
  already says this.

**F-12 — The suite's own rules and tools.**
- Config `playwright.config.ts`: `retries: 0` (`:48`), `testIdAttribute: "data-pw"`
  (`:111`), project `live` = `*.live.spec.ts` (`:147-163`).
- Lanes are in `tests/e2e/laneConfig.ts`, not `cli.ts`. `SOLO_LANE` (`:92-113`)
  holds specs with a throwaway guest and no shared account. A new spec file must
  be added to one lane, or `laneSpecs()` throws (`:143-190`).
- Helpers to reuse: `searchFor` (`tests/e2e/actions/nav.ts:401-460`, clicks the
  icon until the box is enabled), `findQaProductInSearch`
  (`tests/e2e/actions/qaProduct.ts:96-167`), `askIndexFor`
  (`tests/e2e/actions/listing.ts:64-94`, typed to featured and flash deals only),
  `whoAmIWhenReady` (`tests/e2e/actions/auth.ts:234-249`, waits for the guest id).
- The "200 with nothing → skip" pattern: `tests/e2e/listings.live.spec.ts:72-84`
  (GUEST-48, GUEST-49).
- No helper drops QA products when it picks data. The QA prefix is
  `trydos-qa-`, compared in lower case (`qaProduct.ts:28`, `:162-164`).
- The suite's default country is `iq` (`nav.ts:276`). The backlog says `sy`.
- Test titles start with the id: `"GUEST-47 a category in the bar opens…"`
  (`listings.live.spec.ts:26`). GUEST-03 has no id in its title
  (`tests/e2e/guest.live.spec.ts:60`).
- `docs/testing/E2E_SCENARIOS.md` rows use `| ID | Case | Spec | What it proves |`.
  Some of its line numbers are old (GUEST-03 says `:50`, it is `:60`).
- No `SRCH-` id exists in `tests/` yet.

**F-13 — Staging today (2026-12-21, read-only calls, country `sy`).**

| Call | Answer |
|---|---|
| `searchInCatalog?limit=20`, no word | 200, 20 products. Fields include `id`, `product_id`, `slug`, `name`, `brand`, `category`, `boutique_id` |
| `x-search-meaning` header | absent (expected: not built yet) |
| Anchor picked | product 57 "Polished Checked Dress" |
| `searchInCatalog?search_text=Polished Checked Dress` | 200, 19 products. The anchor is in. Marked `found_by_meaning`: the anchor and 4 other dresses (394, 390, 181, 261) |
| `popular-search` | 200, see F-9 |

So the anchor method works today, and the meaning step was working at that
moment.

## Relevant directories

- `components/Home/Search/` — the search box: `SearchIcon.tsx`, `SearchHistory.tsx`, `SearchTrending.tsx`, `useSearchLog.ts`, `useSearchHistory.ts`, `Results/` (rows and chips).
- `components/products/` — `ProductCard/index.tsx` (listing card), `MeaningBadge.tsx` (the AI mark `data-pw="found-by-meaning"`, `:24`).
- `components/filterPage/SearchBoutiquePage.tsx` — the listing page's search box: `data-pw="inputFiled"` (typo in code), `id="filter-search"` (`:266-267`).
- `serverRequests/Search.tsx` — `GetSearchData`, the search box's Server Action.
- `services/elastic/` — `semanticTextSearch.ts` (vector step, skip reasons), `elasticSearch.ts` (listing search, `meaningVector`), `helpers.ts` (search log, popular terms), `analyzeSearchText.ts`.
- `utils/server/imageEmbedding.ts` — `EmbeddingError` kinds.
- `app/api/products/searchInCatalog/`, `app/api/products/featured/`, `app/api/products/popular-search/`, `app/api/search/history/` — the routes the tests read.
- `tests/e2e/` — the browser suite: `selectors.ts`, `actions/`, `laneConfig.ts`, `fixtures.ts`.
- `tests/app/api/products/`, `tests/services/elastic/`, `tests/utils/server/` — unit tests next to the header change.

## Relevant config files

- `playwright.config.ts` — browser suite projects, timeouts, `data-pw` as the test id.
- `tests/e2e/laneConfig.ts` — which spec runs in which lane; a new spec must be listed.
- `tests/e2e/harness/env.ts` — `LIVE_ORIGIN` (`http://127.0.0.1:3100`, `:26-28`) and the `hasShopperA` / `hasShopperB` gates.
- `.github/workflows/test-e2e.yml`, `e2e-lane.yml` — nightly run (protected path; this ticket should not need to touch them).

## Possibly affected services

- **search (Elasticsearch)** — every case reads it. Test searches **write** rows into the search log (F-8, F-9).
- **Gemini (text vectors and the analyser)** — SRCH-12 to SRCH-17 call it. Free plan, so 429 is possible. Each new test text costs one call; a cached text costs none (F-4).
- **Redis** — vector cache, per-caller limit, analyser cache. Redis down looks like `limit` (F-3).
- **core backend** — only through the guest id that search history needs (`/api/search/history` reads the market token).
- **mobile app** — reads `/api/products/searchInCatalog` and `/featured`. A new response header does not change the body it reads (F-5).

## Test / validation commands available

- `pnpm test:run` — unit suite (Vitest). Holds the route and search unit tests listed in F-5.
- `pnpm test:e2e:live` — browser suite against staging (builds and starts the app first).
- `pnpm test:e2e:live -- --skip-build tests/e2e/<file>.live.spec.ts -g "SRCH-01"` — one spec / one case (an inference from `cli.ts:6-11`; the README has no single-file example).
- `pnpm e2e:health` — is staging answering? Run before blaming a test.
- `pnpm lint`, `pnpm lint:i18n-parity` — lint and translation keys (only if a new visible string is added).
- `pnpm exec tsc --noEmit` after `next typegen` — type check.

## Risks and unknowns

- **The meaning cases test a switch that real shoppers do not use** (F-2) — high impact on SRCH-16; certain.
- **Test words pollute "Popular searches" for real shoppers** (F-9) — medium impact; certain with nightly runs. Anchor words (for example "polished", already count 8) can climb into the top 10.
- **`trydos qa` already shows in "Popular searches"** for guests on staging (F-9). This leaks QA data to the screen. Outside this ticket's scope; it needs its own record (the QA lock work, W-13).
- **The header can say the wrong reason** (F-3, F-4): Redis down reads as `limit`, a 429 on the first key plus an error on the second reads as `failed`, and a 429 seen once reads as `recent-failure` for 60 s. Medium; likely on a bad night.
- **Cache write race** (F-4): a box search right after `used` may call the model once more. Low.
- **SRCH-09 timing** (F-7): "Reset" shows before the first answer. Low if the test waits for the answer.
- **Selectors missing** for the history X, full-list rows and category chips (F-8, F-10). Using classes or text makes the tests weaker. Medium.
- **History route limits** (F-8): 30 logs and 20 writes per user per minute. One guest per case stays under them. Low.
- **Staging stock changes every day.** The anchor method handles it (F-13). Low.

## Open questions

> Give each question a stable ID (`OQ-1`, `OQ-2`, …). `spec.md` must record an
> answer for every one of them (SP-9) — an answer given only in chat does not
> count. A question about touching `observability/**` is answered by putting the
> path in scope (then `plan.md > Files to change`) or by putting it Out of Scope.

| ID   | Question | Why it matters |
|------|----------|----------------|
| OQ-1 | The search box's meaning search is a test switch, off by default (F-2). For SRCH-16: (a) the test turns the switch on and checks the test feature, (b) drop SRCH-16, or (c) a separate app change makes meaning the default in the box? | With (a), SRCH-16 checks a path no shopper uses. With (c), the ticket grows past "tests + one header". |
| OQ-2 | What does `used` mean: "a vector was found", or "the id list has at least one product"? And what does the header say when a vector was found but the kNN failed, or the noise floor kept 0 products, or the ids were lost after a PIT reopen (F-3)? | SRCH-14 trusts `used` to mean "the anchor should be marked". A wrong meaning gives a false red. |
| OQ-3 | When there is no search text (or under 2 characters), does the route send no header, or a value like `skipped-no-text` (F-3)? | The backlog says "no header → fail". A route call with no word would then fail for a correct answer. |
| OQ-4 | Accept the known blur in the reasons: Redis down reads as `skipped-limit`, a 429 then a second-key error reads as `failed`, and a 429 within 60 s reads as `skipped-recent-failure` (F-3, F-4)? Or should the code tell them apart? | Decides if a bad night is a skip or a red test, and how big the app change is. |
| OQ-5 | Header on both `/api/products/searchInCatalog` and `/api/products/featured`, or only `searchInCatalog`? The tests need only `searchInCatalog` (F-5). | Smallest change that meets the need. `featured` is for the mobile app. |
| OQ-6 | The page has no product id (F-6). Match the anchor by slug (from the link), or add the id to the page (an app change)? | Slug needs no app change. The backlog says "by id or by name". |
| OQ-7 | The history X buttons, full-list rows and category chips have no `data-pw` (F-8, F-10). Add `data-pw` values (a small app change, outside the approved header change), or find them by class and text? | Class and text break on a redesign or in Arabic; a `data-pw` does not. |
| OQ-8 | Every test search is logged and counts in "Popular searches" for real shoppers, forever (F-9). This includes the test's own API calls. Accept it, use random words where the case allows, or keep test words out of the log some other way? | Nightly runs would slowly fill the row with test words. |
| OQ-9 | Use country `sy` for these tests (backlog) instead of the suite default `iq` (F-12)? | The backlog and `CLAUDE.md` say `/sy-en`. The index route also reads the `country` header. |
| OQ-10 | Put the new tests in one new spec file in `SOLO_LANE` (a throwaway guest per case, F-12)? No case in Group 1 needs Shopper A or B. | Decides the lane and whether the account lane gets slower. |
| OQ-11 | SRCH-12 (two words): when the analyser fails, the box shows a toast (F-11). Should the test only check "the anchor is in the results", or also check that the toast shows when the analyser failed? | A browser test cannot see if the analyser failed, except through that toast. |

## Notes

- No code was changed during research.
- No observability runtime configs were modified.
- The staging calls in F-13 were GET requests that changed no product data.
  They did leave two traces. The full-name search may have saved one vector
  in Redis (24 h) and asked Gemini once. It also wrote one row, "polished
  checked dress", to the staging search log, with no user id
  (`elasticSearch.ts:879-892`). This is the same side effect as in F-9.
- `docs/testing/e2e-home-backlog.md` is still untracked (see `intake.md`).
