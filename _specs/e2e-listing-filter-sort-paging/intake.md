---
ticket: e2e-listing-filter-sort-paging
stage: intake
mode: standard
status: complete
owner: developer
updated: 2026-12-26
links:
  clickup:
  github:
---

# Intake — e2e-listing-filter-sort-paging

> First stage. Qualify the request only. **No technical planning allowed.**

> **In short**
> - What changes: browser tests for filter, sort and paging on listing pages (9 cases: GUEST-44 to 46, LIST-01 to 06). No app change is asked for.
> - Why: filter has 0 proved cases out of 53, and sort has 0 out of 42. A broken filter or sort would pass every nightly run today.
> - What you will see: a nightly run that goes red when a filter shows wrong products, a sort shows the wrong order, or page 2 repeats or loses products.
> - Main risk: price sort orders by the root `offered_price`, but the card shows the country price. A test that reads the card price goes red for the wrong reason.
> - Next: `research` (read-only) checks each case against today's code and staging data.

## Ticket Reference

- Slug: `e2e-listing-filter-sort-paging`
- No ClickUp ticket was given.
- Source: the owner's "yes" in chat on 2026-12-26, to the proposal "open filter +
  sort + paging as the next `wf` ticket".
- Main input: `docs/testing/e2e-home-backlog.md` > "Group 5 — From home into a
  listing (filter, sort, paging)" (written 2026-12-21, tracked in git).

## Ticket Summary

A shopper opens a listing (featured, a category or a search). Then the shopper
picks a brand, sorts by price and scrolls down. Today no browser test does any
of these three things:

| Area | ✅ proved | ⚠️ partly | ❌ not tested | Rows |
|---|---|---|---|---|
| Filter | 0 | 3 | 50 | 53 |
| Sort | 0 | 1 | 41 | 42 |

Source: `docs/testing/e2e-coverage-matrix.md` > Summary (code read on
2026-10-19). The ids GUEST-44 to GUEST-46 have been set aside for "filter, sort
and paging" since then, and were never written (`docs/testing/E2E_SCENARIOS.md`
line 90).

This ticket adds the 9 cases of backlog Group 5. Each one only reads data. No
order, no account change, and no test data to clean up.

**Why Group 5 now, and not Group 2.** The backlog orders the groups by risk, and
Group 2 ("Buy from a home card") comes first. On 2026-12-26 the owner chose
Group 5 instead. The reasons given in chat: it reuses the results page that
Group 1 (search, SRCH-01 to SRCH-16) already tests, and it writes no data on
staging. Groups 2, 3, 4 and 6 stay ⬜ in the backlog.

## Ticket Metadata

- id / slug: `e2e-listing-filter-sort-paging`
- title: Browser (e2e) tests for filter, sort and paging on listing pages (backlog Group 5 - GUEST-44 to 46, LIST-01 to 06)
- owner: developer
- created: 2026-12-26
- links: none yet

## The request (first look, not a plan)

The 9 cases, copied from the backlog. `research` checks each one in the code.

| Id | Case | What to check (from the backlog) |
|---|---|---|
| GUEST-44 | A filter narrows the grid | After a brand (or colour) filter, each product on the grid matches it in the index. The address holds the filter in its path (for example `/filters/brands/<slug>`). |
| GUEST-45 | Sort by price, low to high | The grid order is the index's order for that sort. |
| GUEST-46 | Scrolling loads page 2 | A product id that was not on page 1 appears. No product shows twice. |
| LIST-01 | Sort by price, high to low | Same as GUEST-45, reversed. |
| LIST-02 | A price band filter | Each product's price is inside the band. Include a band that starts at 0. |
| LIST-03 | Removing a filter brings the full grid back | A product that the filter hid is back on the grid. |
| LIST-04 | Filter + sort + page together | Page 2 still holds only products that match the filter, in sort order. |
| LIST-05 | A search listing keeps the word on page 2 | Page 2 products still match the word. |
| LIST-06 | A listing with no products | The empty state shows, not a blank grid or a spinner that never stops. |

"The index" here is Elasticsearch (ES), the search copy that every listing reads
from.

**Three known traps** (from the backlog and the code):

1. **Price sort reads one price, the card shows another.** The sort uses the
   root `offered_price`. This is a confirmed, locked decision
   (`services/elastic/helpers.ts` lines 130–132). The card shows the country's
   price, or a live flash-deal price. So the test must compare the grid order
   with the index's sort field, never with the card text.

   ```
   index sorts by:  offered_price      9  12  15  20   ← really in order
   card shows:      country price      9  14  15  18   ← looks out of order
   ```

   The numbers in this picture only show the idea. They are not staging data.
   `research` measures how many staging products have a different country price.

2. **A new filter must show new products, not only a new address.**
   `next.config.ts` line 265 sets `staleTimes.dynamic: 30`. So the router can
   show an old page for up to 30 seconds after a `?query=` change. A test that
   checks only the address can pass while the grid is still the old one.

3. **A price band that starts at 0.** The coverage matrix (row FLT-x12,
   2026-10-19) saw `prices[0] &&` in the filter button. That check treats 0 as
   "no value", so a band from 0 could be dropped. On 2026-12-26 a search of
   `components/` and `utils/` finds no `prices[0] &&` any more. `research`
   checks how a 0 band works today.

**Rules from the backlog for every test** (also in `CLAUDE.md` > Testing):

- Check a product by id or name. Never assert on a count.
- Every assertion has a plain message, and names the backend it calls (here:
  search).
- Skip only when the index answers **200 with nothing in it**. Any other answer
  is a failure. GUEST-49 shows the pattern.
- Pick the brand, colour or price band from the index at run time. Never a
  fixed value, because staging stock changes every day.
- Open the app as `/sy-en/...`.

## User Story

> As the owner, I want browser tests that filter, sort and scroll a listing the
> way a shopper does, so that a nightly run tells me exactly which part broke:
> the wrong products, the wrong order, or a page that repeats or loses products.

## Acceptance Criteria Presence Check

- Present? yes, as rows, not yet as `AC-n` (AC-n = a numbered check that proves
  the work is done).
- Notes: each of the 9 cases has a "What to check" column. Example: GUEST-46 —
  after a scroll, a product id that was not on page 1 appears, and no id shows
  twice. `spec` turns these rows into `AC-n`.

## Test Cases Presence Check

- Present? yes.
- Notes: the 9 cases ARE the test cases. `plan` declares the files and the test
  ids. The backlog says the ids are a proposal; `spec` may rename them, but they
  must stay unique.

## Workflow Type Check

- Is the goal to *understand* something that already exists? no — the goal is
  new tests.
- Is the goal to *choose between options*? no — the backlog already lists the
  cases and what each one checks.
- Does a command reproduce behaviour contradicting a *sourced* expectation? no —
  nothing is known to be broken. This is new test coverage.
- Is the change to make already known, leaving only building it? yes.

**How the type was resolved** (CU-7):

| | |
|---|---|
| Resolved type | `development` |
| Source | `argument` |
| ClickUp field said | — |
| Argument said | `development` |

## Missing Information

For `research` (none of these block intake). The backlog says: "re-check each
case against the app code first".

- Where the filter panel, the chip rows, the sort sheet and the infinite scroll
  live today, and which `data-pw` selectors already exist
  (`tests/e2e/selectors.ts`). Which new selectors a test needs.
- How a filter becomes the address (`/filters/brands/<slug>`, and the colour,
  size and price forms), and how the listing reads it back into the ES query.
- Which route a test can ask for the index's own answer for a filter, a sort and
  page 2 (for example `/api/products/searchInCatalog`), and how the page-2 cursor
  works.
- How many staging products in `sy` have a country price that differs from
  `offered_price`, or a live flash deal. Does staging have enough brands,
  colours and products to fill page 2?
- How a price band from 0 is handled today (trap 3).
- What the results page helpers from Group 1 (`tests/e2e/search.live.spec.ts`,
  `tests/e2e/actions/`) already give, so the new tests reuse them.
- Which lane each new test runs in (`tests/e2e/cli.ts`, `tests/e2e/laneConfig.ts`).
  All 9 cases look guest-only.
- Which listing to use for LIST-06 (no products) that stays empty on staging.

For the owner (does not block intake):

- One other ticket is still open: `chat-reminders-tags-archive-unread-edit`,
  at `verify`, last changed 2026-09-27. 11 tickets were opened and completed
  after it (2026-10-04 to 2026-12-24), so this ticket does not wait for it. It may need closing or
  cancelling.
- When this ticket starts its work, the backlog rows for Group 5 should move
  from ⬜ to 🟡, and to ✅ when green on staging (backlog > "Status marks").

## Readiness Status

`READY`

- Justification: the owner gave the goal and the scope (backlog Group 5, 9
  cases) on 2026-12-26. The backlog gives each case its check, and the repo
  rules give the data method and the skip rule. The open items above are
  discovery work for `research`, not missing requirements.
