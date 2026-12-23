---
ticket: e2e-search-from-home
stage: intake
mode: standard
status: complete
owner: developer
updated: 2026-12-21
links:
  clickup:
  github:
---

# Intake — e2e-search-from-home

> First stage. Qualify the request only. **No technical planning allowed.**

> **In short**
> - What changes: browser tests for search from the home page (SRCH-01 to SRCH-17), and one small app change: a response header that says what the search-by-meaning step did.
> - Why: search has 52 known cases and only 5 are proved. No test submits a search, taps a result or uses the history.
> - What you will see: a nightly run that goes red when search from home breaks, and **skips with a reason** (not red) when the free AI model is busy (429).
> - Main risk: staging stock changes every day, and the AI model can answer 429. Each test picks its search word from the index at run time to stay stable.
> - Next: `research` checks every case against today's app code and finds the exact places to test.

## Ticket Reference

- Slug: `e2e-search-from-home`
- No ClickUp ticket was given.
- Source: the owner's request on 2026-12-21: "we need to start ticket for making
  e2e tests for group 1 in `docs/testing/e2e-home-backlog.md`".
- Main input: `docs/testing/e2e-home-backlog.md` > "Group 1 — Search from home"
  (written 2026-12-21). On 2026-12-21 this file is **untracked** in git.

## Ticket Summary

A shopper opens `/sy-en`, taps the search icon, types a word, and taps a result
or presses Enter. Today the browser suite (`tests/e2e/`, Playwright, run against
staging) checks almost none of that:

| What exists today | What it proves |
|---|---|
| GUEST-03 | at least one result link shows |
| QA-01, QA-02 | the QA product can be found |
| anything else | nothing — no test submits a search, taps a result, or uses the history |

This ticket adds 17 cases, SRCH-01 to SRCH-17. They cover Enter, the "Search"
button, tapping a result, search history, popular searches, an empty result,
Reset and X, chips, a two-word search, and search by meaning (SRCH-13 to
SRCH-17).

It also adds one small app change, approved by the owner on 2026-12-21 (backlog
> "Needed first"): the search answer gets an `x-search-meaning` header. The
header says if the meaning step was used or skipped, and why. Without it, a test
cannot tell "the AI model was busy" from "search by meaning is broken".

## Ticket Metadata

- id / slug: `e2e-search-from-home`
- title: Browser tests for search from the home page (SRCH-01 to SRCH-17), plus the x-search-meaning header
- owner: developer
- created: 2026-12-21
- links: none yet

## The request (first look, not a plan)

All from the backlog doc, Group 1. `research` checks each point in the code.

**How each test picks its word — never a fixed word.** Staging stock changes
every day. So each test asks the index at run time:

```
index, no word ──► product "Vintage Paisley Sweater" (id 61)
                       │
                       └─ word = "Vintage"
app search "Vintage" ──► is product 61 in the results?  ✅ / ❌
```

The backlog tried this on staging on 2026-12-21: the anchor was found 6 of 6
times (product 61 → 7 results, 61 among them).

**The meaning header and what a test does with it:**

| Header value | Test does |
|---|---|
| `used` | checks the meaning result |
| `skipped-quota`, `skipped-deadline`, `skipped-limit`, `skipped-recent-failure` | checks the word results, then skips the meaning part with the reason |
| `failed` | fails — the model refused for a reason that is not "busy" |
| no header | fails — the signal is gone |

So a busy-model night (429 = "too many requests") gives a skip with a reason,
never a red test. A real break stays red.

**Rules the backlog sets for every test** (also in `CLAUDE.md` > Testing):

- Check a product by id or name. Never assert on a count.
- Every assertion has a plain message, and names the backend it calls.
- Skip only when the index answers **200 with nothing in it**. Any other answer
  is a failure.
- Test accounts: Shopper A and Shopper B only. No new accounts.
- Open the app as `/sy-en/...`.

## User Story

> As the owner, I want browser tests that do what a shopper does with search
> from the home page (type, press Enter, tap a result, use the history, use
> search by meaning), so that a nightly run tells me exactly which part of
> search broke — and a busy AI model gives a skip with a reason, not a false
> red test.

## Acceptance Criteria Presence Check

- Present? yes, as rows, not yet as `AC-n` (AC-n = a numbered check that proves
  the work is done).
- Notes: the backlog gives each case SRCH-01 to SRCH-17 a "What to check"
  column. Example: SRCH-01 — the address becomes `/sy-en/filters?search=<word>`,
  the listing box holds the word, and the anchor product is on the grid. `spec`
  turns these rows into `AC-n`, and adds the ones for the header.

## Test Cases Presence Check

- Present? yes.
- Notes: the 17 cases ARE the test cases. The backlog also gives the data
  method (the anchor product) and the skip rule. `plan` declares the files and
  the test ids. SRCH-17 is not its own test: its check runs inside every search
  test (backlog, SRCH-17 row).

## Workflow Type Check

- Is the goal to *understand* something that already exists? no — the goal is
  new tests and one new header.
- Is the goal to *choose between options*? no — the backlog already lists the
  cases, the data method and the header values. The owner approved the header
  on 2026-12-21.
- Does a command reproduce behaviour contradicting a *sourced* expectation? no —
  nothing is broken that we know of. This is new test coverage.
- Is the change to make already known, leaving only building it? yes.

**How the type was resolved** (CU-7):

| | |
|---|---|
| Resolved type | `development` |
| Source | `argument` |
| ClickUp field said | — |
| Argument said | `development` |

## Missing Information

For `research` (none of these block intake). The backlog itself says: "re-check
each case against the app code first".

- Where the search overlay, the history row, popular searches, chips, Reset and
  X live today, and which `data-pw` selectors already exist
  (`tests/e2e/selectors.ts`). Which new selectors a test needs.
- How the overlay gets its results (`GetSearchData`, a Server Action in
  `serverRequests/Search.ts`) and how `/api/products/searchInCatalog` gets its
  own. The backlog warns the two can rank differently.
- Where the meaning step can report its result: `TextVectorSkipped.reason`
  (`services/elastic/semanticTextSearch.ts`) and `EmbeddingError.kind`
  (`utils/server/imageEmbedding.ts`). How the reason reaches
  `/api/products/searchInCatalog` and `/api/products/featured`, so the header can
  be set. Whether the header values in the backlog match the real reasons in
  code.
- How search history waits for the guest id, and what the server stores
  (trimmed, lower case, soft delete with `is_deleted`).
- What the existing tests already share: GUEST-03 and GUEST-49 (the "200 with
  nothing → skip" pattern), QA-01 and QA-02, and helpers in `tests/e2e/actions/`.
- Which lane each new test runs in (guest-only tests vs Shopper A / B), per
  `tests/e2e/cli.ts`.
- Whether `/api/products/popular-search` exists and what it returns on staging.

For the owner (does not block intake):

- `docs/testing/e2e-home-backlog.md` is untracked on 2026-12-21. `spec` and
  `plan` cite it, and the ticket marks its rows when done. It should be
  committed.
- Several old tickets still say `status: active` (for example
  `e2e-guest-token-lifecycle` and `next-16-3-upgrade`, last touched in August
  2026). This ticket is the one open work item; the old ones may need closing.

## Readiness Status

`READY`

- Justification: the owner gave the goal and the scope (Group 1 of the backlog,
  17 cases). The backlog gives each case its checks, the data method, the skip
  rule and the header values, and the owner approved the app change on
  2026-12-21. The open items above are discovery work for `research`, not
  missing requirements.
