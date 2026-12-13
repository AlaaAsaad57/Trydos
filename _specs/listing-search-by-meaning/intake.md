---
ticket: listing-search-by-meaning
stage: intake
mode: standard
status: complete
owner: developer
updated: 2026-12-13
links:
  clickup:
  github:
---

# Intake — listing-search-by-meaning

> First stage. Qualify the request only. **No technical planning allowed.**

## Ticket Reference

- Slug: `listing-search-by-meaning`
- No ClickUp ticket was given.
- Source: the owner's request in the conversation of 2026-12-13: "we was
  exploring and testing the new search (words and semantic), we want to start
  ticket, the initial info we get it is in `docs/search-by-meaning-decisions.md`".
- Main input: `docs/search-by-meaning-decisions.md` (status "decided on
  2026-12-13. Not built yet."). On 2026-12-13 this file is **untracked** in git.

## Ticket Summary

Today the listing page finds products by words only. Search by meaning exists
only in the search overlay, behind a test switch
(`services/elastic/semanticTextSearch.ts`). The owner wants search by meaning on
every listing page that has a search text, for every user. The page shows
products that match the words **or** products that are close in meaning. Pages,
filters, chips, sorts and visibility rules stay as they are today.

## Ticket Metadata

- id / slug: `listing-search-by-meaning`
- title: Search by meaning on the listing page - words OR close in meaning, for every user
- owner: developer
- created: 2026-12-13
- links: none yet

## The request (first look, not a plan)

What the decisions doc asks for, on **every** listing request that has a search
text (page 1, page 2, a filter change):

1. Read the vector of the search text from Redis
   (`search:text-vector:v1:<sha1>`, 24 hours). Ask Gemini only when it is
   missing, then save it.
2. Run one kNN request (at most 200 products) inside the page's PIT. It uses
   only the visibility rules (active, country), not the filters.
3. Cut the far products with the noise-floor rule, in code, from the kNN scores.
4. Add the kept ids to the listing query: "matches the words OR is in this id
   list".
5. Run one small kNN on the photo vectors of the products on this page, to pick
   the photo that matches the search.
6. Leave everything else as it is today.

What a first read of the tree shows. `research` checks each item and finds the
full list.

- `services/elastic/semanticTextSearch.ts` already holds the overlay code: the
  Redis key prefix `search:text-vector:v1:` (line 86) and the noise margin from
  `TEXT_SEARCH_NOISE_MARGIN` (line 67).
- `services/elastic/elasticSearch.ts` holds `openListingPit` (line 169) and
  `runListingSearch` (line 192). Two places open a listing PIT (lines 375 and
  1131). The doc names two callers: the web listing and the mobile API
  `/api/products/searchInCatalog`.
- `utils/server/imageEmbedding.ts` has `TEXT_TIMEOUT_MS = 3000` (line 70). The
  doc asks for 1.5 s.
- Unit tests exist for both files: `tests/services/elastic/semanticTextSearch.test.ts`
  and `tests/services/elastic/elasticSearch.test.ts`.

## Owner decisions so far

All from `docs/search-by-meaning-decisions.md`, decided 2026-12-13. `spec` turns
them into `AC-n`. Short form:

| # | Decision |
|---|---|
| 1 | Every listing page with a search text. A page with no search text does not change. |
| 2 | Every user. No test switch, no cookie, no env switch. |
| 3 | No order by meaning. Default order stays `_score` (words). Meaning-only products share one fixed score, come after the words matches, ordered by `id`. Price, newest and best-selling sorts do not change. |
| 4 | Noise-floor rule, same as the overlay: keep a product only if its cosine is at least `TEXT_SEARCH_NOISE_MARGIN` (default 0.05) above the 20th closest. Fewer than 20 products: no cut. |
| 5 | `k` = 200. |
| 6 | Product picture = the photo that matches the search, as in the overlay. |
| 7 | Gemini error, timeout or quota: the page runs the words search alone. The page never fails because of search by meaning. |
| 8 | Every page builds the list again from the Redis vector. Nothing moves between pages. Web client and mobile API do not change. |
| 9 | Use PIT (`ELASTIC_LISTING_PIT=true`). The kNN runs inside the same PIT as the listing query. |
| 10 | Order on page 1: get the PIT (sent or new), run the kNN in it, run the listing query in it. The kNN never runs before the PIT is known. |
| 11 | PIT expired: open one new PIT, run the kNN again, then the listing query. Retry once only, as `runListingSearch` does today. |
| 12 | Mobile app: no change required. `/api/products/searchInCatalog` gets search by meaning with no new fields. |
| 13 | PIT is already on, on staging. Without `ELASTIC_LISTING_PIT=true`, search by meaning still works, without the snapshot. |
| 14 | Gemini timeout 1.5 s (was 3 s). `TEXT_TIMEOUT_MS` is shared, so the overlay gets 1.5 s too. |
| 15 | Speed check after the build, on staging with the real code: page 1 and page 2, words vs new search, at least 10 searches. Target: at most +300 ms p50 per page, and at most +650 ms on the first search of a new text. Over target: report before the release. |

Other owner choice:

- 2026-12-13: run this as a `_specs/` work item (`/wf:start development`).

## User Story

> As a shopper who searches from the listing page, I want to see the products
> that match my words **and** the products that are close in meaning (for
> example "فستان احمر" or "مدفأة"), with the photo that matches my search, so
> that I find the right products even when my words differ from the product
> text, and the page still loads when search by meaning is not available.

## Acceptance Criteria Presence Check

- Present? no, not as `AC-n`.
- Notes: the decisions doc gives clear, testable rules (decisions 1–15), with
  numbers (`k` = 200, margin 0.05, timeout 1.5 s, speed targets). `spec` writes
  the `AC-n` from them.

## Test Cases Presence Check

- Present? partly.
- Notes: the doc reports staging tests already done (26 labelled searches, 264
  cases on 10,080 products, kNN stable over 30 runs). Those were exploration
  tests, not tests in `tests/`. Decision 15 defines a speed check after the
  build. The unit suite already covers `semanticTextSearch.ts` and the listing
  search in `elasticSearch.ts`. `plan` declares the new tests.

## Workflow Type Check

- Is the goal to *understand* something that already exists? no — the owner
  wants a new behaviour on the listing page.
- Is the goal to *choose between options*? no — the owner already chose, and
  wrote every choice down in the decisions doc (decisions 1–15).
- Does a command reproduce behaviour contradicting a *sourced* expectation? no —
  this is a new feature, not an incident.
- Is the change to make already known, leaving only building it? yes — the doc
  defines the steps; `research` finds the exact code edges.

**How the type was resolved** (CU-7):

| | |
|---|---|
| Resolved type | `development` |
| Source | `argument` |
| ClickUp field said | — |
| Argument said | `development` |

## Missing Information

For `research` (none of these block intake):

- The full list of listing entry points that take a search text: the web
  listing page, `/api/products/searchInCatalog`, and any other caller of the
  two PIT paths in `elasticSearch.ts` (lines 375 and 1131).
- How the listing query builds the words match today, and where "OR in this id
  list" with one fixed score for meaning-only products fits. How the default
  `_score` sort and the `id` tie order behave with that fixed score.
- How the filter numbers (brands, categories, prices) and the chips are built,
  so the id list reaches them the same way (doc: "Known limits", wrong products
  also count in the filter numbers).
- How the overlay picks the matching photo today, and how the listing card
  chooses its picture, so the photo pick can reuse it.
- Whether the overlay code in `semanticTextSearch.ts` can be shared with the
  listing as it is, or must be split (Redis read, Gemini call, noise-floor cut).
- What the overlay's test switch is, and whether it stays for the overlay
  (decision 2 removes switches only for the listing page).
- The PIT-expired path in `runListingSearch`, so the kNN retry follows the same
  one-retry rule (decision 11).

For the owner (does not block intake):

- `docs/search-by-meaning-decisions.md` is untracked. `spec` and `plan` cite it,
  so it should be committed. `.env.example` and `.env.server.example` also have
  uncommitted changes that may touch `TEXT_SEARCH_NOISE_MARGIN`.

## Readiness Status

`READY`

- Justification: the owner gave the goal and wrote every product decision down
  in `docs/search-by-meaning-decisions.md` (decisions 1–15, with numbers and
  the failure rule). The open items above are discovery work for `research`,
  not missing requirements.
