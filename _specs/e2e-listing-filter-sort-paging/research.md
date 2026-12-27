---
ticket: e2e-listing-filter-sort-paging
stage: research
mode: standard
status: complete
owner: ai_agent
updated: 2026-12-26
links:
  clickup:
  github:
---

# Research — e2e-listing-filter-sort-paging

> Read-only phase. **No implementation is allowed in this command.**

> **In short**
> - What changes: nothing yet. This doc maps what the 9 cases touch, and lists 9 open questions.
> - Why: some "obvious" tests here would pass while the app is broken. Example: page 2 loads with no scroll at all (F-1).
> - What you will see: after `spec`, 9 checks that match how the listing really works.
> - Main risk: the test asks the same code that the page uses. If the sort breaks in that code, both agree and the test stays green (F-3).
> - Next: `spec` answers OQ-1 to OQ-9 (OQ = open question) and writes the AC-n checks (AC = a numbered proof that the work is done).

## Goal

Find what the 9 browser tests (GUEST-44 to 46, LIST-01 to 06) will touch, and
which facts in the backlog and in `intake.md` no longer hold.

**How this was checked.** I read the code on `development` at `1d57a2d87`. I also
sent `GET` calls to the staging storefront on 2026-12-26, for country `sy` and
language `en`. No call had a search text, so nothing went into the search log.
No browser was used. Facts about scrolling and tapping come from the code only.

### Findings

The ids F-1 … F-12 are findings. Later docs point to them as `research.md > F-n`.

**F-1 — Page 2 loads by itself. Only page 3 needs a scroll.** ⚠️
- The server draws the first 10 products. Then the grid asks for the next 10 as
  soon as it starts (`components/ListingPage/ProductInfiniteScroll.tsx:325`).
- After that, a marker near the bottom loads more when it comes into view
  (`:374-379`).
- So "scroll, then see a product that was not on page 1" can pass with broken
  scrolling.

```
page opens ──► products 1–10    drawn by the server
           ──► products 11–20   loaded at once, no scroll
you scroll ──► products 21–30   this is the real scroll test
```

- One exception: when the total is 10 or less, the grid does not ask again (`:95`).
- After a sort in the browser, the grid starts again from product 1
  (`components/Server/SortableGrid.tsx:99-116`). Then page 1 is the automatic
  load, and page 2 comes from the marker.

**F-2 — "No product shows twice" can hide a real fault.**
- The grid drops any product id it has already shown (`ProductInfiniteScroll.tsx:213`).
- So a repeated product never reaches the screen. But a **lost** product leaves
  no trace either.
- The useful check has two parts: no repeat, and no product missing from the
  index's own list.

**F-3 — The page and the API route share one query. That helps, and it also hides faults.** ⚠️
- A test can ask `/api/products/searchInCatalog`. It takes `brand_slugs`,
  `colors`, `price=min-max`, `category_slugs`, `sort`, `limit` and `offset`
  (`app/api/products/searchInCatalog/route.ts:33-88`). It needs no sign-in.
- The page and the route both call `getProductsAndFiltersFromElastic`, so their
  order is the same. On staging, 13 pages of 10 gave the same list as one call
  with `limit=200`, for the default order and for both price sorts.
- But if `buildSortClause` breaks, both break in the same way. "The grid equals
  the route" would stay green.
- A second, independent proof exists for each case:

| Case | Independent proof in the route's answer |
|---|---|
| Brand filter | each product has `brand.slug` |
| Colour filter | each product has `colors[].color` |
| Price band | each product has `offer_price`, the price for that country |
| Price sort | `offset[0]` is the sort price of the last product in the answer (F-4) |

**F-4 — The card price cannot prove the price sort.**
- The sort uses the root `offered_price`. This is a locked decision
  (`services/elastic/helpers.ts:130`, `:216`).
- 12 of 126 products on staging have another price for `sy`. Real example:
  `Vintage-Paisley-Sweater-61` sorts as 8 and shows 28.
- Read by the shown price, low-to-high has 4 places out of order, and
  high-to-low has 5. Read by the sort price, low-to-high has none in 126
  products. I did not read the sort prices one by one for high-to-low.
- The route does not give `offered_price` by name. But with `limit=1`, `offset[0]`
  is that product's own sort price.

**F-5 — A band from 0 works in the address, but the panel's button still drops it.**
- **`intake.md` is wrong here.** It says the `prices[0] &&` check is gone. The
  check is still there, written as `prices?.[0] &&`
  (`components/ListingPage/filterComponents/FiltersWindow/FiltersButton.tsx:145`).
  JavaScript reads 0 as "no value", so 0–50 is left out of the address.
- The address itself is fine: `prices/0-10` gave 34 products on staging, all
  inside the band. My own count from the full list was also 34.
- Can a shopper hit the fault today? From the code, the slider starts at the
  lowest price in the list (`FiltersWindow/index.tsx:496`). On staging that is
  0.03. So 0 needs a product that costs 0. I did not test the slider by hand.
- The unit test for this button only uses the band 10–50
  (`FiltersButton.test.tsx:98-104`).

**F-6 — 3 of the 5 price cards on staging open an empty page.** ⚠️ New find
- **Fixed in the code on 2026-12-26**, outside this ticket, because the owner asked
  for it directly. A card now starts and ends on a price step that holds products.
  The fix is live on staging since the same day (commit `64a936fe3`). The text below
  describes the code before the fix.
- The chip row offers 5 price cards. A card shows only its price range, no count.
  The app's own data counts 25 products for each one (`products_count`, not on
  screen). The real numbers on `/sy-en/filters`:

| Price card (index price) | Count in the app's data | Really holds |
|---|---|---|
| 0.03 – 55,440,000.03 | 25 | 125 |
| 55,440,000.03 – 110,880,000.03 | 25 | 0 |
| 110,880,000.03 – 166,320,000.03 | 25 | 0 |
| 166,320,000.03 – 221,760,000.03 | 25 | 0 |
| 221,760,000.03 – 55,000,000,000 | 25 | 1 |

- Why: one product, `chocolate-sweet-4872`, costs 55,000,000,000. The app cuts
  the whole price span into 200 equal steps (`helpers.ts:1092-1098`). 125 of the
  126 products fall into the first step. Then `deriveEqualCountCards`
  (`helpers.ts:1277`) guesses that they are spread evenly inside it.
- All 5 pages were loaded on 2026-12-26. Cards 2, 3 and 4 gave 0 products and the
  "No products found" state.
- The test product is bad data. But the app also offers cards that hold nothing.
- For our tests: ask the index what a card holds before the tap. Never trust
  `products_count`.

**F-7 — "Clear filters" on the featured page leaves the featured page.** New find
- The X in the active-filters bar always goes to `/filters`
  (`components/Server/FilterList.tsx:408-419`). On staging, the X on
  `/sy-en/featured/brands/new-brand-4` links to `/sy-en/filters`.
- The other clear button, in the empty state, does keep `/featured`
  (`components/Server/ProductList.tsx:48-54`). So the two buttons disagree.
- I do not know which one is intended (OQ-7).

**F-8 — A filter tap can open the new list on top of the old one.**
- A `/filters` link opened inside the app shows as an overlay. The old page stays
  in the document, hidden (`components/ModalRoute/ModalSlot.tsx`).
- The helper `listedSlugs` reads **all** cards, hidden ones too
  (`tests/e2e/actions/listing.ts`). After a filter tap it could mix both lists.
- `listing.cardOf` already keeps visible cards only (`tests/e2e/selectors.ts:159`).
  New reads must do the same.

**F-9 — A filter keeps the sort, and a sort does not reload the page.**
- A filter chip changes the path and keeps `?sort=` and `?search=`
  (`utils/listing/filterItemState.ts:104-105`).
- "Confirm" in the sort sheet only changes the address in the browser
  (`ListingSortControl.tsx:176`). `SortableGrid` then loads the grid again from
  product 1. So the 30-second old-page risk from `intake.md` (trap 2,
  `next.config.ts:265`) is handled for sort and search in the code.
- A test must still wait for the **new** products, because the address changes
  first.

**F-10 — Staging has enough data, but only just.** Measured 2026-12-26:

| What | Products |
|---|---|
| All of `/filters` in `sy` | 126 |
| Featured | 124 |
| Flash deals | 2 |
| Biggest brand (`new-brand-4`) | 14 — the only one of the 10 brands offered with more than 10 |
| Biggest colour (`#000000`) | 23 |
| Biggest category (`womens-fashion-4`) | 20 |
| Price band 0–10 | 34 |

- All 10 brand filters and all 10 colour filters gave only matching products.
- A category answer holds products whose own category is a child of it. So
  `category.slug` alone cannot prove a category filter.
- After a filter, page 2 needs more than 10 products. A brand gives that only
  through `new-brand-4` today. A colour or a price band is safer.

**F-11 — An empty listing is easy to reach and stable.**
- `/sy-en/filters/brands/trydos-e2e-no-such-brand` gave status 200, 0 cards, the
  `NoProductsFound` block and the `ClearFiltersCta` button.
- The route answers 200 with a total of 0 for the same brand.
- A search or a sort in the browser has its own empty block, inside `ReachEnd`
  (`ProductInfiniteScroll.tsx:386`). It is a different piece of code.

**F-12 — Most test hooks exist already.**

| Need | Hook | In `selectors.ts` today? |
|---|---|---|
| Brand / colour / price chip | `brand_filter_item`, `color_filter_item`, `price_filter_item` | no |
| Clear all filters | `reset_filter_button` | no |
| Sort button, Confirm | `sort_control`, `sort_confirm` | no |
| "Price: Low to High" choice | role `radio` with that label (`ListingSortControl.tsx:461-463`) | no |
| End of list, empty state | `ReachEnd`, `NoProductsFound`, `ClearFiltersCta` | no |
| Product cards | `product_link` | yes |

- So the app needs no new `data-pw` for these 9 cases.
- The chip row and the sort button show only when there are 2 or more products
  (`FilterList.tsx:64`, `ListingBarActionsClient.tsx`).

## Relevant directories

- `tests/e2e/` — the browser suite. `listings.live.spec.ts` holds GUEST-47 to 49,
  the closest cases to ours.
- `tests/e2e/actions/` — helpers. `listing.ts` asks the index and reads cards.
  `search.ts` picks search words and scrolls a results page (`cardOnListing`).
- `components/ListingPage/`, `components/Listing/`, `components/Server/` — the
  grid, chips, sort sheet and empty state.
- `services/elastic/` — the search query, sort order and price cards.

## Relevant config files

- `tests/e2e/laneConfig.ts` — says which spec file runs in which lane.
  `listings.live.spec.ts` and `search.live.spec.ts` are both in `SOLO_LANE`
  (guest only, 2 workers). A **new** spec file must be added there, or the run stops.
- `playwright.config.ts` — 120 s per test, 15 s per check, no retries (`:48-61`).
- `.env.development` — has `LISTING_PRICE_AGG_ENABLED` and `ELASTIC_LISTING_PIT` on,
  the same as `.env.server`. PIT (point in time) is a frozen copy of the index,
  so paging does not shift while products change.

## Possibly affected services

- **Search (Elasticsearch)** — read only. Every page and every check asks it.
- **Text analyser and AI model** — only LIST-05 uses a search text. A text of 2 or
  more words also calls the analyser. A saved note says its key allows 20 calls
  a day, so LIST-05 should use one word.
- **Core and gateway backends** — no case writes to them. A page load still
  registers a guest, as in every guest test.

## Test / validation commands available

Not run in this stage.

- `pnpm e2e:health` — is staging answering?
- `pnpm test:e2e:live` — builds and starts the app, then runs the browser suite
  against staging.
- `pnpm test:run` — the unit suite (Vitest).
- `pnpm lint` — ESLint.
- `node_modules/.bin/tsc --noEmit --pretty false` — type check.
- `pnpm lint:i18n-parity` — translation keys match. No text changes are expected here.

**Test layout.** Browser tests are in `tests/e2e/<name>.live.spec.ts`, run by
Playwright. Raw selectors live only in `selectors.ts`, and steps in `actions/`.
Unit tests are in `tests/`, in folders that follow the source, named `*.test.ts(x)`,
run by Vitest. Pure helpers of the browser suite have unit tests in
`tests/harness/`. Expected failures: the unit suite uses Vitest's `.fails` marker. No browser test
uses one today; Playwright's own marker is `test.fail`.

**Tests that already exist near these cases:**

| Area | Existing test | What it does not prove |
|---|---|---|
| Paging | `ProductInfiniteScroll.test.tsx` (unit) | a real scroll with real data |
| Sort | `helpers.test.ts`, `SortableGrid.test.tsx`, `ListingSortControl.test.tsx` (unit) | the real order on screen |
| Filter | `FilterItem.test.tsx`, `filterItemState.test.ts` (unit) | that the products match |
| Empty state | `ProductList.test.tsx` (unit) | that a shopper reaches it |

## Risks and unknowns

- **A test that agrees with a broken app** (F-3) — impact high, likelihood medium.
  Use the independent proof from the table.
- **Stock changes during a run** — impact medium, likelihood low. The page and
  the test ask at two moments, and products can change between them.
- **Two products with the same price** — impact low. The product id decides the
  order between them (`helpers.ts`, the tie-breaker), so the order is stable.
- **LIST-05 and a busy AI model** — impact medium, likelihood medium. The page and
  the route each run their own AI step, so their lists can differ. Not measured here.
- **Slow first query** — `actions/listing.ts` notes one wait of over 20 seconds.
- **Not seen in a browser yet** — F-1, F-8 and F-9 come from reading the code.

## Open questions

`spec` must answer or defer each one.

| ID | Question | Why it matters |
|------|----------|----------------|
| OQ-1 | GUEST-46: do we test page 2 (automatic), page 3 (scroll), or both? Suggested: both, as two steps. | With page 2 only, broken scrolling passes (F-1). |
| OQ-2 | Do we also check that no product is **missing** from the index's list? Suggested: yes. | The grid hides repeats, so a repeat check alone is weak (F-2). |
| OQ-3 | How do GUEST-45 and LIST-01 prove the order without the shared query? Suggested: compare with the route, and also check that the sort prices (`offset[0]`) really go up or down. | Otherwise a broken sort stays green (F-3, F-4). |
| OQ-4 | Which filter does GUEST-44 use, and which does LIST-04 use? Suggested: a brand for GUEST-44. For LIST-04, the colour or band with the most products, picked at run time. | Only one brand has a page 2 today (F-10). |
| OQ-5 | LIST-02: does the band from 0 go through the address, the panel, or both? | The address works. The panel's button drops 0, but 0 may not be reachable there today (F-5). |
| OQ-6 | Owner: the 0-band fault (F-5) and the empty price cards (F-6). Fix them here, or in separate tickets? Suggested: separate tickets. | This ticket asks for tests only. The rules say a fault outside the plan's files gets its own ticket. |
| OQ-7 | Owner: should "Clear filters" on featured stay on featured (F-7)? | LIST-03 tests removing a filter. The answer decides what is right on featured. |
| OQ-8 | LIST-05: how do we pick a word with enough results for page 2, and what happens when the AI model is busy? Suggested: reuse the word helpers from `actions/search.ts`, with one word, and skip on a busy AI as SRCH-13 does. | Page and route can differ on a busy night. |
| OQ-9 | Do the cases go into `listings.live.spec.ts` or a new file? | A new file also needs a line in `laneConfig.ts`. |

## Notes

- No code was changed during research.
- No protected runtime path was changed.
- `intake.md` keeps its wrong line about `prices[0] &&`. F-5 corrects it.
- `docs/testing/e2e-coverage-matrix.md` row FLT-x12 calls the 0 band a "possible
  bug". F-5 confirms the check is still in the code.
