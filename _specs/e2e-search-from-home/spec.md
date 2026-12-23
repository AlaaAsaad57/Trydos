---
ticket: e2e-search-from-home
stage: spec
mode: standard
status: complete
owner: developer
updated: 2026-12-21
links:
  clickup:
  github:
---

# Spec — e2e-search-from-home

> Define *what* must be true when done. **No implementation details, no file
> names, no code.**

> **In short**
> - What changes: 17 browser tests for search from home, plus 4 app changes the owner chose on 2026-12-21: test searches stay out of "Popular searches", the search box always uses search by meaning (meaning first, then words), an exact `x-search-meaning` header, and stable test labels.
> - Why: no test submits a search today. And one probe search on 2026-12-21 wrote "polished checked dress" into the log that feeds "Popular searches" for real shoppers.
> - What you will see: the search box shows close-in-meaning products first, then word matches, with no test switch. The nightly run tells you which part of search broke, and skips with the exact reason when the AI model is only busy.
> - Main risk: the box now asks the AI model for every new text a shopper types, for every shopper (no per-caller limit in the box, accepted on 2026-12-13).
> - Next: `plan` picks the files, the tests and the order of work.

## Feature Name

Search from home: browser tests, search by meaning always on in the search box,
and test searches kept out of "Popular searches".

## Business Goal

A shopper taps the search icon on `/sy-en` and types. Today no test watches
anything after that. GUEST-03 only checks that "at least one result shows"
(`research.md > F-12`).

Two more problems came up in research:

| What we found | Real case |
|---|---|
| Test searches change what real shoppers see | "Popular searches" on staging shows **"trydos qa" ×7**, a QA test word (`research.md > F-9`) |
| Search by meaning is hidden in the search box | it sits behind a "Search by meaning (test)" checkbox, off by default (`research.md > F-2`) |
| A test cannot tell "AI model busy" from "AI step broken" | the code has 3 skip reasons and drops all of them (`research.md > F-3`) |

So this ticket gives the owner three things:
- tests that say exactly which part of search broke;
- a search box that finds products by meaning for every shopper;
- nightly runs that never touch what shoppers see.

## User Story

> As a shopper, I want the search box to show products that are close in
> meaning first, and then the products that match my words, so that I find the
> right product even when my words differ from the product text.
>
> As the owner, I want browser tests that do what a shopper does with search
> from home, and that never change "Popular searches", so that a red night
> names the broken part and a busy AI model gives a skip with its reason.

## Functional Requirements

FR-n = the n-th thing the work must do.

**Search box results**

- **FR-1 — Search by meaning is always on in the search box.** The test checkbox
  is gone. Every shopper gets the same search. Example: today a shopper must
  tick "Search by meaning (test)"; after this work there is no checkbox.
- **FR-2 — The box shows meaning results first, then word results.** For a
  search text of 2 or more characters, the box shows the products close in
  meaning first, closest first. Then it shows the products that match the
  words. A product shows once only. Example: a product that matches the words
  **and** is close in meaning shows in the meaning part, not twice.
- **FR-3 — The AI mark shows only on products found by meaning.** A product
  that only matched the words has no mark. (Today, with the checkbox on, every
  product gets the mark — `research.md > F-2`.)
- **FR-4 — The total and the chips count words and meaning together.** The
  number on the "Search" button counts every product that matches the words or
  is close in meaning, each once. The brand, category and boutique chips come
  from the same products.
- **FR-5 — When meaning cannot run, the box shows the word results and the red
  note.** If the AI step is busy, too slow, over a limit or broken, the box shows
  the word results and keeps the note "Search by meaning is not available now.
  Showing word search results." The note does **not** show when meaning ran and
  simply found nothing close.

**The meaning header**

- **FR-6 — Every answer of the two product search routes says what the meaning
  step did**, in the response header `x-search-meaning`. The two routes are the
  product search route and the featured products route that the mobile app
  uses. The header is there on every answer, including an answer with no search
  text and an error answer. Each outcome has its own value:

  | Value | What happened |
  |---|---|
  | `used` | meaning ran and added at least 1 product |
  | `used-none-close` | meaning ran, but no product was close enough |
  | `skipped-no-text` | no search text, or under 2 characters |
  | `skipped-quota` | the AI model said "too many requests" (429) on every key it tried |
  | `skipped-deadline` | the step took longer than 1.5 s |
  | `skipped-limit` | this caller asked for more than 20 new texts in a minute |
  | `skipped-limiter-down` | the store that counts the per-caller limit did not answer |
  | `skipped-recent-quota` | the same text got a 429 less than 60 s ago, so the model was not asked again |
  | `skipped-recent-failure` | the same text failed less than 60 s ago for a reason that is not a 429 |
  | `failed-no-key` | no AI key is set on this server |
  | `failed-refused` | the AI model refused for a reason that is not a 429 |
  | `failed-bad-vector` | the AI model answered, but not with a usable vector |
  | `failed-timeout` | the AI call itself timed out |
  | `failed-network` | the AI model could not be reached |
  | `failed-search` | the vector was fine, but the meaning search in the index failed |

  When one key was busy (429) and the next key failed for another reason, the
  value names the other reason. Example: key 1 says 429, key 2 refuses →
  `failed-refused`. A real break must stay visible.
- **FR-7 — The header names no technology.** No model, vendor or database name.
  Example: `skipped-limiter-down`, never a word that names the store behind it.

**Popular searches**

- **FR-8 — A search made by the test app is marked as a test search** when it is
  logged. This covers every way a search is logged: typed in the box, opened on
  the listing page, or asked through a product search route.
- **FR-9 — "Popular searches" never counts a test search.** Example: the
  nightly run searches "polished" 10 times → the "polished" count in "Popular
  searches" does not change.
- **FR-10 — Search history still shows a test search** to the guest who made
  it, so the history tests work.
- **FR-11 — The deployed app marks nothing as a test search.** Only the app that
  the test suite builds and starts for itself does.

**Test labels**

- **FR-12 — Stable test labels** on the parts that have none today
  (`research.md > F-8`, `F-10`): the X on a history word, each row of the full
  history list and its X, and each category chip in the search box. No visible
  change.

**Browser tests**

- **FR-13 — Tests SRCH-01 to SRCH-17** check search from home, as in
  `docs/testing/e2e-home-backlog.md` > Group 1, with the changes in this spec.
- **FR-14 — Each test takes its search word from the index at run time** (the
  "anchor" method). It never uses a fixed word for "a product that exists".
  The anchor is matched by its slug (`research.md > F-6`).
- **FR-15 — The docs follow the work.** The backlog marks the Group 1 rows, and
  the scenarios list gets the new ids.

## Non-Functional Requirements

- **NFR-1 — The search box never breaks because of meaning.** If the AI step
  fails in any way, the box still shows the word results. (Same rule as the
  listing page, decision 7 of `docs/search-by-meaning-decisions.md`.)
- **NFR-2 — Every test assertion has a plain message** that names the backend
  it called: search, core, or the AI step. Never a count assertion
  (`docs/claude/testing-rules.md`).
- **NFR-3 — A busy AI model gives a skip with its reason, never a red test.**
  A real break gives a red test.
- **NFR-4 — Thin staging data skips, it does not fail**, only when the index
  answers 200 with nothing in it.
- **NFR-5 — No test ever logs an unmarked search** to the shared search log
  (follows from FR-8).
- **NFR-6 — The search box speed.** The box now runs the word search and the
  meaning step for each text. The owner accepted +411 ms on a listing page 1
  and +797 ms for a new text on 2026-12-13. The box must stay inside those
  numbers. `plan` says how it is measured.

## Constraints

- Test accounts: Shopper A and Shopper B only. Group 1 needs neither: each test
  uses a new guest (OQ-10).
- Open the app as `/sy-en/...`, country `sy` (OQ-9).
- Every new visible string must exist in ar, tr and ku. The fallback note's
  string already exists; the checkbox label is removed.
- The search box keeps no per-caller limit on the AI model. The owner accepted
  this on 2026-12-13 because production will use a paid AI plan. This ticket
  does not change it.
- The listing page keeps its own order: no meaning order there (decision 1 of
  `docs/search-by-meaning-decisions.md`). FR-2 applies to the search box only.
- Old rows in the search log stay as they are. The owner chose this on
  2026-12-21 (Out of Scope).
- `docs/testing/e2e-home-backlog.md` is untracked today. This ticket commits it,
  because the ticket cites it and marks its rows.

## Edge Cases

- **A word that finds nothing** (SRCH-09): a random word the index answers with
  0 products. The "Search" button hides and "Reset" shows. The test waits for
  the first answer first: "Reset" also shows for a moment after the box opens
  (`research.md > F-7`).
- **A 1-character text**: no meaning step (`skipped-no-text`), words only, no
  red note.
- **Meaning ran, nothing close**: words only, no red note, header
  `used-none-close`.
- **A product with no vector yet** (about 1 in 4 on 2026-12-12): it can still
  show, in the word part. SRCH-14 tries up to 5 anchors.
- **The vector is not cached yet** when the box searches right after the route
  said `used`: the box may ask the AI model once more (`research.md > F-4`).
  The test must still pass when that call is busy: the red note shows and the
  word results hold the anchor.
- **A 429 followed by another error on the next key**: the header names the
  other error (FR-6).
- **The same test word typed in the box and logged again** by the listing page:
  history holds it once (SRCH-04).
- **Index lag**: a history change can take seconds to show after a reload.
  Tests use bounded retries, not one read.

## Research Questions Resolved

OQ-n = the n-th open question from `research.md`.

| OQ   | Answer | Lands in |
|------|--------|----------|
| OQ-1 | Owner, 2026-12-21: remove the test switch. Meaning is always on in the box, words and meaning together, meaning first. Keep the red fallback note. | FR-1 … FR-5, NFR-1, AC-1 … AC-5, AC-28 |
| OQ-2 | Owner chose "make it exact". `used` = meaning ran and added at least 1 product. Each other outcome (nothing close, index search failed) has its own value. After a PIT reopen, the header reports the outcome of the rerun. | FR-6, AC-6 |
| OQ-3 | The header is always present. No text gives `skipped-no-text`. | FR-6, AC-7 |
| OQ-4 | Owner, 2026-12-21: make it exact. "Limiter down", "recent 429" and "429 then another error" each have their own value. | FR-6, AC-8, AC-9 |
| OQ-5 | Both routes, as approved in the backlog on 2026-12-21. The mobile app reads the featured route with a search word too. | FR-6, AC-6 |
| OQ-6 | Match by slug. No app change for ids. | FR-14, AC-15 … AC-29 |
| OQ-7 | Owner, 2026-12-21: add stable test labels. | FR-12, AC-13 |
| OQ-8 | Owner, 2026-12-21: fix it in this ticket. Test searches are marked when logged, and "Popular searches" skips them. Old rows stay. | FR-8 … FR-11, NFR-5, AC-10 … AC-12 |
| OQ-9 | Country `sy`, address `/sy-en`, as the backlog and `CLAUDE.md` say. | Constraints |
| OQ-10 | A new guest per test, no shared account. The lane choice and the file layout are `plan`'s. | Constraints; Open Questions |
| OQ-11 | SRCH-12 checks only "the anchor is in the results". If the analyser toast shows, the test notes it in the report and does not fail. | AC-26 |

## Open Questions

- **OQ-10 (part)** — which lane and which spec file. `plan` decides, inside the
  constraint above.
- **OQ-12 (new)** — how the test app marks its searches as test searches (FR-8,
  FR-11), so the deployed app can never do it by mistake. `plan` picks the way.
- **OQ-13 (new)** — how the box merges the two result lists and counts the total
  (FR-2, FR-4), and how NFR-6 is measured. `plan` picks the way.

## Acceptance Criteria Mapping

AC-n = the n-th check that proves the work is done. Each row has an example.

| ID   | Acceptance criterion | Maps to requirement |
|------|----------------------|---------------------|
| AC-1 | The search box shows no "Search by meaning (test)" checkbox, and its results do not depend on any saved browser setting. Example: a browser that still holds the old setting gets the same results as a new one. | FR-1 |
| AC-2 | For a text of 2+ characters, products close in meaning come first, closest first, then word matches. Each product shows once. | FR-2 |
| AC-3 | Only products found by meaning carry the AI mark. A word-only product has none. | FR-3 |
| AC-4 | The "Search" total counts each product that matches the words or is close in meaning, once. The chips come from the same products. | FR-4 |
| AC-5 | When the meaning step cannot run (busy, slow, limit, broken), the box shows the word results and the red note. When it ran and found nothing close, or the text is under 2 characters, no note shows. | FR-5, NFR-1 |
| AC-6 | Both product search routes send `x-search-meaning` on every answer, with one value from the FR-6 table, and the value matches what really happened. | FR-6 |
| AC-7 | A route call with no search text answers with `x-search-meaning: skipped-no-text`. | FR-6 |
| AC-8 | "Over the limit" and "the limit store did not answer" give different values (`skipped-limit`, `skipped-limiter-down`). A repeat within 60 s after a 429 gives `skipped-recent-quota`; after another failure, `skipped-recent-failure`. | FR-6 |
| AC-9 | Key 1 busy (429) and key 2 failing for another reason gives that other reason (for example `failed-refused`), not `skipped-quota`. | FR-6 |
| AC-10 | A search through the test app is logged as a test search, whether it was typed in the box, opened on the listing page, or asked through a route. | FR-8, NFR-5 |
| AC-11 | "Popular searches" leaves out test searches. Example: 10 test searches for one word do not change its count. Searches from the deployed app still count. | FR-9, FR-11 |
| AC-12 | A test search still shows in that guest's search history. | FR-10 |
| AC-13 | The history word X, each full-history row and its X, and each category chip have a stable test label. The page looks the same as before. | FR-12 |
| AC-14 | The header value names no model, vendor or database. | FR-7 |
| AC-15 | SRCH-01: Enter goes to `/sy-en/filters?search=<word>`. The listing box holds the word. The anchor is on the grid. | FR-13, FR-14 |
| AC-16 | SRCH-02: the "Search" button closes the box and leads to the same address and grid as SRCH-01. | FR-13 |
| AC-17 | SRCH-03: tapping the anchor's row opens its product page, with the same name, and the box is closed. | FR-13 |
| AC-18 | SRCH-04: after a search, the word is at the top of "Recent searches" in lower case, and the history route holds it once. | FR-13, FR-10 |
| AC-19 | SRCH-05: tapping a history word puts it in the box, and results show. | FR-13 |
| AC-20 | SRCH-06: removing one history word takes it off the row at once. After a reload it is still gone, and the history route no longer holds it. | FR-13 |
| AC-21 | SRCH-07: "Clear All" empties the history. After a reload it is still empty for this guest. | FR-13 |
| AC-22 | SRCH-08: the popular row shows the words the popular route returns. Tapping one fills the box. | FR-13 |
| AC-23 | SRCH-09: a random word the index answers with 0 products hides "Search" and shows "Reset", after the first answer. | FR-13 |
| AC-24 | SRCH-10: "Reset" empties the word and the chips. The first X empties the word; the next X closes the box. | FR-13 |
| AC-25 | SRCH-11: a chip taken from the anchor (its brand, category or boutique) keeps the anchor in the results, and the Enter address holds the chip. | FR-13, FR-14 |
| AC-26 | SRCH-12: two words from the anchor's name find the anchor, whether the text analyser worked or not. If the analyser toast shows, the report says so. | FR-13 |
| AC-27 | SRCH-13 / SRCH-17: every test that calls a product search route checks that `x-search-meaning` is present and known. A busy value (`skipped-quota`, `skipped-deadline`, `skipped-limit`, `skipped-recent-quota`) still has a 200 answer with the word results, then skips the meaning part with that reason. Any `failed-*`, `skipped-limiter-down`, `skipped-recent-failure` or a missing header fails, with the value in the message. | FR-6, FR-13, NFR-3 |
| AC-28 | SRCH-14 / SRCH-15 / SRCH-16: the anchor's full name, with `used`, finds the anchor marked "found by meaning" in the route answer, on the listing card, and in the search box row. A product the route did not mark has no mark. Up to 5 anchors are tried; with `used-none-close` the next anchor is tried; it fails only when none is marked while a value says `used`. | FR-2, FR-3, FR-13 |
| AC-29 | Every test skips only when the index answers 200 with no products. Every assertion has a message that names its backend. No assertion is on a count. | FR-14, NFR-2, NFR-4 |
| AC-30 | The Group 1 rows in the backlog are marked, the new ids are in the scenarios list, and the backlog file is committed. | FR-15 |

## Out of Scope

- **Old test rows in the search log.** The owner chose "leave old rows" on
  2026-12-21. "trydos qa" ×7 stays in "Popular searches" on staging until other
  searches push it out of the top 10.
- **A per-caller limit on the AI model in the search box** (accepted without one
  on 2026-12-13).
- **A meaning order on the listing page** (decision 1 of the search-by-meaning
  decisions).
- **Voice search and image search** (they need their own plan).
- **Search in Arabic** (Group 6, RTL-04 and RTL-05).
- **Groups 2 to 6 of the backlog.**
