---
ticket: listing-search-by-meaning
stage: spec
mode: standard
status: complete
owner: developer
updated: 2026-12-13
links:
  clickup:
  github:
---

# Spec — listing-search-by-meaning

> Define *what* must be true when done. **No implementation details, no file
> names, no code.**

## Feature Name

Search by meaning on the listing pages — words OR close in meaning, for every user.

## Business Goal

Shoppers often use words that differ from the product text. Arabic spelling
(أ/ا, ة/ه, "ال") also breaks the words search. On staging, search by meaning
found 58 of 64 right products, and the words search found 43. "مدفأة" gave an
empty page, and "فستان احمر" gave 1 product instead of 8. Search by meaning on
the listing pages lets shoppers find these products. The page must never fail
because of it.

Source of the rules: `docs/search-by-meaning-decisions.md` (decisions 1–15,
decided 2026-12-13), plus the owner answers recorded below (2026-12-13).

## User Story

> As a shopper who searches from a listing page, I want to see the products
> that match my words **and** the products that are close in meaning, with the
> photo that matches my search. Then I find the right products when my words
> differ from the product text. The page still loads when search by meaning is
> not available.

## Functional Requirements

- **FR-1 — Where.** Every listing request that has a search text uses search by
  meaning. This means the main listing page, the featured page, the flash-deals
  page, the mobile search API and the mobile featured API. It covers the first
  page, every later page, every sort change and every filter-panel request. A
  request with no search text works exactly as today.
- **FR-2 — Who.** Every shopper gets it. There is no test switch, no cookie
  and no env switch for the listing.
- **FR-3 — The search vector.** The vector comes from the shopper's own text,
  cleaned the same way as the overlay: trimmed, spaces folded, cut at 200
  characters. A text shorter than 2 characters gets no search by meaning. The
  vector is read from the shared vector cache (24 hours), the same cache as the
  overlay. Gemini is called only when the cache has no vector, and the answer
  is saved.
- **FR-4 — The meaning list.** One nearest-neighbour (kNN) request finds at
  most **200** products (`k` = 200) and looks at **1000** candidates. The
  request uses only the visibility rules of the listing: active product,
  boutique and brand, the shopper's country, approved seller, QA shops hidden.
  It does not use the shopper's filters.
- **FR-5 — The noise floor.** A product stays in the meaning list only if its
  cosine is at least `TEXT_SEARCH_NOISE_MARGIN` (default 0.05) above the cosine
  of the 20th nearest product. With fewer than 20 products, nothing is cut. The
  rule is the same as in the overlay.
- **FR-6 — Which products show.** A product shows when it passes all the
  shopper's filters, the page's own rules (featured, flash deal) and the
  visibility rules, **and** one of these is true:
  - it matches the words, together with the analyser's colour and size when the
    analyser gave them, or
  - it is in the meaning list.
  The shopper's own colour and size chips stay hard filters on every product.
- **FR-7 — Order.** With the default (relevance) order, the words matches come
  first, in today's order. The products found only by meaning share one fixed
  score, so they come after all words matches, ordered by product id
  (ascending). Price, newest, oldest, best-selling and name sorts work as
  today, over all shown products. There is no order by meaning.
- **FR-8 — Filter numbers.** The total count, the filter options and their
  numbers (categories, related categories, brands, boutiques, colours, sizes),
  the price range, the price cards and the price curve all describe the same
  set of products as the grid.
- **FR-9 — Product photo.** For every product on a page, the first photo is the
  photo nearest in meaning to the search. For example, "red dress" shows the
  red photo of the dress. If the shopper picked a colour chip, today's chip rule
  decides the first photo instead. A product with no photo vector keeps today's
  first photo. This applies to the web pages and the mobile APIs.
- **FR-10 — Snapshot (PIT).** When the listing snapshot is on
  (`ELASTIC_LISTING_PIT=true`) and the request uses one, the order is:
  1) take the snapshot the request sent, or open a new one;
  2) run the kNN in that snapshot;
  3) run the listing query in the same snapshot.
  The kNN never runs before the snapshot is known. When the kNN or the listing
  query answers "snapshot expired", the server opens one new snapshot, runs the
  kNN again in it, and then runs the listing query. It retries once only.
  When the snapshot is off, or the request does not use one (the filter panel,
  the mobile API without `use_pit=true`), search by meaning still works on the
  live index.
- **FR-11 — Every page builds the list again.** Each request builds the meaning
  list from the cached vector. No list moves between requests. The same text
  on every page gives the same list.
- **FR-12 — Never fail.** Any failure of search by meaning makes the request
  run the words search alone, exactly as today: a Gemini error, a timeout, a
  quota error, a cache error, an Elasticsearch error in the kNN (after the
  FR-10 retry), or an empty meaning list. The failure is logged. A failed photo
  pick keeps today's photos, and the products stay the same.
- **FR-13 — Time limit.** Getting the vector (cache read plus every Gemini try)
  takes at most **1.5 s** in total. After 1.5 s the request runs the words
  search alone. The overlay's search by meaning gets the same 1.5 s total limit.
- **FR-14 — The search text on later requests (web).** The web listing sends
  the shopper's own text on page 2 and later pages, on a sort change and on a
  filter click. It does not send the analyser's cleaned name. The analyser's
  colour and size are not shown as picked chips in the filter panel. They are
  never sent back as the shopper's chips.
- **FR-15 — Mobile.** The mobile APIs get search by meaning with no new request
  fields and no new answer fields.
- **FR-16 — Overlay.** The search overlay keeps its "search by meaning (test)"
  switch, and it works as today. The only change is the FR-13 time limit.

## Non-Functional Requirements

- **NFR-1 — Speed (decision 15).** Measured on staging with the real code: page
  1 and page 2, words search against the new search, at least 10 searches. The
  target is at most **+300 ms p50** on each page, and at most **+650 ms** on the
  first search of a new text (Gemini included). A number over target is
  reported to the owner before the release.
- **NFR-2 — Correctness.** In one search, the pages together show no product
  twice and miss no product, for every sort, while the catalogue does not
  change (or inside one snapshot).
- **NFR-3 — Privacy.** The shopper's words never become a cache key in plain
  text. They never reach a log line or an error sent to the client.
- **NFR-4 — Naming.** Nothing new names a backend technology (project rule).

## Constraints

- No new env switch turns this feature on or off (decision 2).
  `TEXT_SEARCH_NOISE_MARGIN` and `ELASTIC_LISTING_PIT` keep their meaning.
- `k` = 200 and 1000 candidates (owner answers, 2026-12-13).
- No per-minute cap on the text embedding (owner answer: no cap).
- The filter panel requests keep running without a snapshot (owner answer).
- The web client changes only as far as FR-14 needs. This is an owner-approved
  exception to decision 8 ("the web client does not change").
- Only the unit suite and the existing browser suite. No new test kind.
- `docs/search-by-meaning-decisions.md` is delivered with this work item.

## Edge Cases

- **One-word search.** The analyser does not run. Rule: words OR meaning list.
- **Search text of 1 character.** No search by meaning; words search as today.
- **Words that the catalogue does not sell.** The noise floor cuts all kNN
  products, or nearly all. The page shows the words matches only.
- **Fewer than 20 products with a text vector.** No cut; all kNN products stay.
- **A product with no text vector.** It can be found by words only.
- **A product that matches the words and is in the meaning list.** It shows
  once, at its words position.
- **Analyser down or refused.** The words part uses the raw text with no
  analyser colour or size, as today. Search by meaning still runs.
- **Gemini down but the vector is in the cache.** Search by meaning works.
- **Snapshot expired on page 2.** One new snapshot, the kNN again, then the
  listing (FR-10). The new snapshot can differ from the old one; this is the
  existing "resume and continue" rule.
- **Snapshot cannot be opened.** The request runs with no snapshot, as today.
- **Shopper picks a colour chip after a colour search ("فستان احمر" + Red
  chip).** The chip is a hard filter on all products, and the chip rule picks
  the first photo.
- **Featured or flash-deals page with a search text.** The featured or flash
  rule stays a hard rule on all products.
- **QA mode.** The kNN hides QA shops exactly as the listing does.
- **The search log.** The logged product count includes the products found by
  meaning.

## Research Questions Resolved

| OQ | Answer | Lands in |
|------|--------|----------|
| OQ-1 | All five listings that take a search text: the main listing page, the featured page, the flash-deals page, the mobile search API and the mobile featured API (owner, 2026-12-13). | FR-1, AC-1, AC-2 |
| OQ-2 | The analyser's colour and size join the **words part only**: (words AND analyser colour/size) OR in the meaning list. The shopper's own chips stay hard filters (owner, 2026-12-13). | FR-6, FR-14, AC-6, AC-7, AC-18 |
| OQ-3 | The shopper's raw text, cleaned as in the overlay, with the same cache (owner, 2026-12-13). | FR-3, AC-3 |
| OQ-4 | 1000 candidates (owner, 2026-12-13). | FR-4, AC-4 |
| OQ-5 | Accept the live index for the filter-panel requests. No snapshot change there (owner, 2026-12-13). | FR-10, Constraints, AC-14 |
| OQ-6 | Yes. Decision 7 says "the page never fails because of search by meaning". So any failure (Gemini, cache, kNN after the retry, an empty list) means words search alone; a failed photo pick keeps today's photos. | FR-12, AC-15, AC-16 |
| OQ-7 | One total limit of 1.5 s for the vector: cache read plus every Gemini try. The overlay gets the same limit (owner, 2026-12-13). | FR-13, FR-16, AC-17 |
| OQ-8 | No cap on the text embedding (owner, 2026-12-13). | Constraints, Out of Scope |
| OQ-9 | Deferred to `/plan`: how the meaning-only products get one fixed score below every words match. The rule itself is FR-7 / AC-8. | Open Questions |
| OQ-10 | The shopper's colour chip wins, as today. With no colour chip, the photo nearest to the search goes first (owner, 2026-12-13). The analyser's colour is not a chip (OQ-2), so it does not take this rule. | FR-9, AC-12, AC-13 |
| OQ-11 | Yes, the mobile APIs get the same photo rule. It needs no new field: only the order of the existing photos changes (owner, 2026-12-13). | FR-9, FR-15, AC-12 |
| OQ-12 | The overlay switch stays as it is. The overlay changes only by the 1.5 s total limit (FR-13) and by sharing code that does not change its results. | FR-16, AC-19 |
| OQ-13 | Accepted: the logged count includes the products found by meaning. | Edge Cases |
| OQ-14 | Yes. The decisions doc is delivered with this work item. | Constraints |
| OQ-15 | *New in spec.* Page 2+ on the web sends the analyser's cleaned name, not the shopper's text. The filter panel shows the analyser's colour and size as picked chips, and they can go back to the server as hard filters. Answer: a small web client change. Later requests send the shopper's own text. The analyser's colour and size are not shown or sent as chips. This is an exception to decision 8 (owner, 2026-12-13). | FR-14, Constraints, AC-11, AC-18 |

## Open Questions

- **OQ-9** (deferred to `/plan`): the method that gives the meaning-only products
  one fixed score below every words match, while today's words order and the
  `id` tie order stay. Example methods are a clause that adds no score, or
  visibility rules in filter context.
- **OQ-16** (new, deferred to `/plan`): what the mobile app sends as the search
  text on page 2+ is not in this repository. The plan writes a short note for
  the mobile team. The note asks them to send the shopper's own text on every
  page, and `use_pit=true` (decision 12). The server-side rule (AC-10) does not
  depend on the answer.

## Acceptance Criteria Mapping

| ID | Acceptance criterion | Maps to requirement |
|------|----------------------|---------------------|
| AC-1 | A listing request with a search text of 2+ characters sends one kNN request with `k` = 200, before the listing query. This holds for the main listing, the featured page, the flash-deals page, the mobile search API and the mobile featured API. | FR-1, FR-2 |
| AC-2 | A listing request with no search text, or a text shorter than 2 characters, sends no kNN request and calls no Gemini. Its listing query is the same as today. | FR-1, FR-3 |
| AC-3 | The vector comes from the shopper's cleaned raw text. With a cached vector, Gemini is not called. With no cached vector, Gemini is called once and the vector is saved for 24 hours. The cache key is the same key the overlay uses for that text. | FR-3, NFR-3 |
| AC-4 | The kNN request asks for `k` = 200 and 1000 candidates. Its filter holds the listing's visibility rules (including the country and the QA rule) and none of the shopper's filters. | FR-4 |
| AC-5 | From the kNN answer, the meaning list keeps exactly the products with cosine ≥ (20th product's cosine + margin). The margin follows `TEXT_SEARCH_NOISE_MARGIN`, default 0.05. With fewer than 20 kNN products, the list keeps all of them. No second kNN request is sent for the floor. | FR-5 |
| AC-6 | The listing query shows a product when it passes all other conditions and matches (words AND analyser colour/size) OR is in the meaning list. Every other condition (the shopper's filters, featured, flash deal, visibility) stays outside this OR. | FR-6 |
| AC-7 | For a 2+ word search where the analyser returns a colour, a product in the meaning list without that colour is shown. A product that matches only the words and lacks that colour is not shown. | FR-6 |
| AC-8 | With the default order, every words match comes before every meaning-only product. Meaning-only products are ordered by product id (ascending). The words matches keep the order they have today. | FR-7 |
| AC-9 | With price, newest, oldest, best-selling or name sort, the sort clause is the same as today, and the shown set includes the meaning-only products. | FR-7 |
| AC-10 | The total count, the facet options and numbers, the related-categories scope, the price stats and the price histogram all use the same "words OR meaning list" condition as the grid. | FR-8, FR-11 |
| AC-11 | On the web listing, the request for page 2+, a sort change and a filter click carries the shopper's own text, not the analyser's cleaned name. Paging one search (same text, same sort, no catalogue change) shows no product twice and misses none. | FR-11, FR-14, NFR-2 |
| AC-12 | With no colour chip picked, each product on the page shows first the photo that the photo kNN (same vector, limited to this page's products) picked, on the web and in the mobile API answers. A product with no photo match keeps today's first photo. | FR-9, FR-15 |
| AC-13 | With a colour chip picked by the shopper, the first photo follows today's chip rule. | FR-9 |
| AC-14 | With the snapshot on, page 1 opens or reuses the snapshot first, then runs the kNN in it, then the listing query in it. On page 2+ the kNN uses the snapshot the request sent. The filter-panel requests and requests without `use_pit` run the kNN with no snapshot and still get search by meaning. | FR-10 |
| AC-15 | When the kNN or the listing query answers "snapshot expired", the server opens one new snapshot, runs the kNN again in it, then the listing query, and returns the new snapshot id. A second failure is not retried. | FR-10 |
| AC-16 | A Gemini error, a quota error, a cache error, a kNN error after the retry, or an empty meaning list makes the request return exactly today's words-search result. The request does not fail, and the failure is logged without the shopper's words. A failed photo pick returns the same products with today's photos. | FR-12, NFR-3 |
| AC-17 | When the cache read and the Gemini tries together pass 1.5 s, the request returns the words-search result. The overlay's search by meaning also stops after 1.5 s in total. | FR-13, FR-16 |
| AC-18 | On the web listing, the analyser's colour and size never show as picked chips in the filter panel, and never come back to the server as the shopper's colour or size filters. | FR-14 |
| AC-19 | The overlay's search by meaning gives the same results as before this work for the same text. Its test switch still turns it on and off. | FR-16 |
| AC-20 | The mobile APIs accept the same request fields as today and return the same answer fields as today. | FR-15 |
| AC-21 | The speed check of NFR-1 is run on staging, and its numbers are written down. Any number over target is reported to the owner before the release. | NFR-1 |

## Out of Scope

- Order by meaning (a cosine or rank-based relevance sort).
- A per-minute cap or a budget on the text embedding (owner: no cap).
- A snapshot for the filter-panel requests.
- Removing or changing the overlay's test switch.
- Related products (they take a product id, not a search text).
- Backend requests in the decisions doc: text vectors for every product, a
  richer vector text, Arabic names, dialect words, the colour data fix, the
  duplicate vector rows, a higher Gemini quota.
- The mobile app's own code (only a note to the mobile team, OQ-16).
- Tuning the noise margin again for a bigger catalogue.
