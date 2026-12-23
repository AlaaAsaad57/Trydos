# Search by meaning on the listing page: decisions

Status: decided on 2026-12-13. Built in work item `listing-search-by-meaning`
(branch `ticket/listing-search-by-meaning`).

## What we are building

Today the listing page finds products by words only. The search overlay
already has a test switch for search by meaning (`services/elastic/semanticTextSearch.ts`).

We will add search by meaning to the listing page. The page will show
products that match the words **or** products that are close in meaning.

How it works, on **every** page request (page 1, page 2, a filter change):

1. Read the vector of the search text from Redis
   (`search:text-vector:v2:<sha1>` of the text in small letters, kept 24 hours). Only when it is not
   there, ask Gemini and save it. So Gemini runs once per search text per
   day, not once per page.
2. One kNN request, inside the page's PIT, finds the products closest to
   that vector (at most 200). It uses only the visibility rules (active,
   country), not the filters.
3. The noise-floor rule removes the far products (see decision 4). The kNN
   answer already has the 200 scores, so the cut runs in code. No second
   request.
4. The kept product ids join the listing query as an extra condition:
   "matches the words OR is in this id list".
5. One small kNN request on the photo vectors, limited to the products of
   this page, picks the photo that matches the search.
6. Everything else stays as it is today: pages, filters, chips, sorts,
   visibility rules.

Every page builds the same list again. Nothing moves between pages: the
browser and the mobile app send exactly what they send today.

## Decisions

| # | Question | Decision |
|---|---|---|
| 1 | Which pages? | Every listing page that has a search text. A page with no search text does not change. |
| 2 | Who gets it? | Every user. No test switch, no cookie, no env switch. |
| 3 | Order of products | No order by meaning. The default order stays the words order (`_score`). Products found only by meaning share one fixed score, so they come after the words matches, ordered by `id`. Price, newest and best-selling sorts do not change. |
| 4 | Which products to keep | The noise-floor rule from the overlay: keep a product only if its cosine is at least `TEXT_SEARCH_NOISE_MARGIN` (default 0.05) above the cosine of the 20th closest product. With fewer than 20 products, no cut. The same rule in the overlay and in the listing page. |
| 5 | How many products by meaning | At most **200** (`k` = 200). This is the value we tested on 10,080 products. Raise it only if we see products missing. |
| 6 | Product picture | The photo that matches the search, as in the overlay. For example, "red dress" shows the red photo of the dress. |
| 7 | When search by meaning fails | Gemini error, timeout or quota: the page runs the words search alone, as today. The page never fails because of search by meaning. |
| 8 | How page 2 gets the same list | Every page builds the list again from the vector in Redis. No list moves between pages, so the web client and the mobile API do not change. Tested on staging 2026-12-13: the same kNN, run 30 times for each of 3 searches, gave the same list every time (102–114 ms median). |
| 9 | PIT | Use PIT (`ELASTIC_LISTING_PIT=true`). The kNN runs inside the same PIT as the listing query, so a product change between two pages cannot change the list. See decisions 10–13. |

## Why

Tests on staging and on a local copy of Elasticsearch 8.19:

- **Better results.** In 26 labelled searches, search by meaning found 58 of
  64 right products. Words search found 43. "مدفأة" gave an empty page with
  words. "فستان احمر" gave 1 product with words and 8 with meaning.
- **Arabic works.** The vectors cover all languages. The Arabic spelling
  problems of words search (أ/ا, ة/ه, "ال") do not affect it.
- **Correct at 10k products.** 264 test cases on 10,080 products: no product
  twice, no product missing, no hidden product shown, the same order on
  every page.
- **Speed.** Load test with the id list ready: first page, 1 user, p50 from
  193 ms to 277 ms; 20 users, p95 about 217 ms slower. Because every page
  builds the list again, every page also pays the kNN (about 110 ms on
  staging) and the photo pick. Estimate: about +250 ms per page. Not yet
  measured end to end.
- **Gemini.** From the staging server, one call took 335 ms median (first
  call 558 ms, slowest 674 ms, 12 calls on 2026-12-13). The same text gave the
  same vector. With the Redis copy, only the first search of a text in a day
  pays this.
- **Why the noise-floor rule.** In 31 searches the unrelated products sat at
  cosine 0.60–0.66, and that band moved with the words. So no fixed value
  works. The rule kept 61 of 64 right products. A fixed 0.68 kept 59 and let
  twice as many wrong products through.

## Known limits

- A product with no text vector cannot be found by meaning. On 2026-12-12,
  96 of 131 active products had one.
- We tuned the noise-floor rule on 96 products. We must measure it again when
  the catalogue grows.
- The 10k test used copies of the 288 real products. It proves the paging
  and the filters are correct. It does not prove the results are useful at
  10k real products.
- The first search of a text in a day makes one Gemini call. That adds about
  330 ms and depends on the Gemini quota.
- Wrong products that pass the noise-floor rule also count in the filter
  numbers (brands, categories, prices).
- Products found only by meaning come at the end of the default order.
- Search by meaning is weaker for exact words: brand names, product codes,
  sizes. The words search still covers those.
- Arabic dialect words and Arabic written in Latin letters ("fustan") are
  not tested.
- The meaning list can turn on or off between the pages of one search. Each
  page builds it again, and a page whose vector step or kNN fails (deadline,
  limit, model error) runs the words search alone. Two cases:
  - A later page falls back: the meaning-only products that were still to come
    are skipped.
  - Page 1 falls back but its vector arrives later and is saved: page 2 finds
    it and adds meaning-only products. Under a price, newest, oldest or name
    sort, some of them sort before the page-1 cursor and are skipped, and the
    page-1 total and filter numbers do not match the later pages.
- The text vector key and the limiter key in Redis are hashes. The text hash
  has no secret, so someone with Redis access can test common words against
  it. The overlay key has always worked this way.

## Requests to the backend

These make search by meaning more accurate. They are not needed to start.

1. A text vector for every product, made again when the name or the
   description changes.
2. A richer text for the vector: name, category, brand, colour, material and
   a short description. Clean text, no marketing words.
3. An Arabic name and description for every product.
4. Common dialect names in the Arabic text (for example "كنزة / بلوزة").
5. Fix the colour data: `colors` and `text_colors` miss colours that have
   photos.
6. A higher Gemini quota.

## Closed points (decided 2026-12-13)

| # | Point | Decision |
|---|---|---|
| 10 | Order of steps on page 1 | 1) Get the PIT: the one the request sent, or open a new one (`openListingPit` in `services/elastic/elasticSearch.ts`). 2) Run the kNN with that PIT. 3) Run the listing query with the same PIT. The kNN never runs before the PIT is known. |
| 11 | PIT expires (keep-alive 2 min) | When the kNN or the listing query answers "PIT expired", open one new PIT. Run the kNN again in the new PIT, then the listing query. Retry once only, as `runListingSearch` does today. The new snapshot can differ from the old one. That is the same "resume and continue" rule the listing already has (ADR-009, OQ-1). |
| 12 | Mobile app | No change is required. The mobile API (`/api/products/searchInCatalog`) gets search by meaning with no new fields. The mobile app gets the snapshot only when it sends `use_pit=true` (see `docs/mobile-pit-pagination-guide.md`). We tell the mobile team to send it. Without it, the mobile app still works: the list comes from the same vector, so it changes only if a product changes between two pages. |
| 13 | PIT on every listing page | PIT is already on, on the staging server (`ELASTIC_LISTING_PIT=true`, keep-alive `2m`, checked 2026-12-13). So this work does not change the PIT behaviour of other pages. Every new server must also set `ELASTIC_LISTING_PIT=true`. Without it, search by meaning still works, without the snapshot. |
| 14 | Gemini timeout | 1.5 s (was 3 s). The slowest call we saw was 674 ms. After 1.5 s the page runs the words search alone. `TEXT_TIMEOUT_MS` in `utils/server/imageEmbedding.ts` is shared, so the overlay gets 1.5 s too. |
| 15 | Speed check after the build | Measure on staging with the real code: page 1 and page 2, the words search vs the new search, at least 10 searches. Target: no more than +300 ms p50 on each page, and no more than +650 ms on the first search of a new text (Gemini included). If a number is over the target, report it before the release. |

## Owner answers during the work (2026-12-13)

| # | Point | Decision |
|---|---|---|
| 16 | Where | All five listings that take a search text: the main listing page, the featured page, the flash-deals page, the mobile search API and the mobile featured API. |
| 17 | The analyser | The analyser's colour and size join the words part only: (words AND analyser colour/size) OR in the meaning list. The shopper's own chips stay hard filters. The analyser's guesses are no longer returned in `applied`. |
| 18 | The search vector | The vector comes from the shopper's own text, cleaned as in the overlay, with the overlay's cache. |
| 19 | Candidates | The meaning kNN looks at 1000 candidates for its 200 products. It reads no stored source; the product id is the hit's `_id`. |
| 20 | The filter panel | The filter-panel requests run without a snapshot. Search by meaning still works there, on the live index. |
| 21 | Time limit | One total limit of 1.5 s for the vector: the Redis read plus every Gemini try. The overlay gets the same limit. A vector that arrives later is still saved for the next request. |
| 22 | Cost | No global cap on the text embedding. A per-caller limit on the listing: 20 new texts per client address per minute (cached texts are free). Over it, the page runs the words search. The overlay has no limit: production will use a generous paid Gemini plan. |
| 23 | The first photo | A colour chip the shopper picked decides the first photo, as before. With no chip, the photo nearest in meaning to the search goes first, on the web and in the mobile answers. |
| 24 | The web client | Later pages, sort changes and filter clicks send the shopper's own text, not the analyser's name. This is an exception to decision 8. |

## The search box (decided 2026-12-21 and 2026-12-23)

Built in work item `e2e-search-from-home`. The box had a test switch, and it
showed the words search **or** search by meaning. Now it joins them, like the
listing page.

| # | Point | Decision |
|---|---|---|
| 25 | Who gets it | Every shopper. The test switch is gone. |
| 26 | One query | The box sends the listing's query: "matches the words OR is in the meaning list". So the cards, the total on the **Search** button and the chips describe the same products. |
| 27 | Order | In the box only: products close in meaning first, closest first, then the word matches. The listing keeps decision 3. |
| 28 | When meaning fails | The box shows the word results and the red note. If the index refuses the joined query (400 or 500), the box sends the words alone, once. After a timeout, or 429, 502, 503 or 504, there is no second query. |
| 29 | Small letters | "Dress" and "dress" share one saved vector and one AI call, on every page. |
| 30 | The answer says what happened | The two product search routes send the header `x-search-meaning`. The values are in `services/elastic/meaningOutcome.ts` and in `docs/mobile-searchInCatalog-api-guide.md`. |
| 31 | Searches of the browser tests | They are saved with `is_test: true`. "Popular searches" and the search sitemap skip them. The guest's own history still shows them. Rows saved before this work have no mark and still count. |

