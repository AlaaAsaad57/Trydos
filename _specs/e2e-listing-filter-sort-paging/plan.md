---
ticket: e2e-listing-filter-sort-paging
stage: plan
mode: standard
status: complete
owner: developer
updated: 2026-12-26
links:
  clickup:
  github:
---

# Plan — e2e-listing-filter-sort-paging

> Decide the approach before changing code. Plan only — no implementation here.

> **In short**
> - What changes: 9 new cases go into the listing test file that exists already. The app's final code does not change.
> - Why: a broken app can fool a simple check. Tap the price card that holds 125 of 126 products: with the filter switched off, the page still looks right.
> - What you will see: 13 deliberate faults, and each one turns its own case red. Then all 9 cases run on clean code.
> - Main risk: for that proof, 4 app files are changed for a short time. They must be clean again at the end.
> - Next: `review`, where you approve the plan, ask for changes, or stop the work.

## Approach

**Ask the index first, then act like a shopper, then compare by product name.**

```
ask the index ──► pick a brand / card / word that fits the case
      │
      ▼
guest opens /sy-en/filters ──► taps, sorts, scrolls
      │
      ▼
visible cards  ◄── compared by slug ──►  the index's list
      │
      └─ and a second proof from the products' own data
```

"The index" is the search copy that every listing reads from. The test asks it
through the app's own route, `/api/products/searchInCatalog`.

**Why a second proof.** The page and the route share one query. If that query
breaks, both are wrong in the same way (`research.md > F-3`). So each case also
reads a fact that the query cannot change: the product's own brand, colour,
country price or base price. The base price is the number that the app sorts by.

**Measured in a real browser** on staging, 2026-12-26, as a guest in `sy`:

| Step | Result |
|---|---|
| `/filters`, no scroll, window 1280×720 | products 1–20 show; 21–30 stay away for 17 seconds |
| the same after a scroll | 21–30 show, no repeat |
| window 390×844 (phone size) | the same |
| tap `new-brand-4` | only its products are visible; 14 of the 20 earlier ones are gone |
| "Clear filters" | back on `/sy-en/filters`, a hidden product is visible again |
| low to high, high to low | the first 10 follow the index's order |
| colour `#000000`, low to high, scroll | 20 cards, all in the index's order |
| band 0–10 by its address | 20 cards, none outside the band |
| a brand that does not exist | "No products found", no card, no loading sign |

**The choices, measured the same day** with the 126 products of `sy`. "Outside" means:
of the first 10 products of the full listing, how many do not match the choice.

| Choice | Holds | Outside | Good choice? |
|---|---|---|---|
| brand `new-brand-4` | 14 | 6 | yes |
| the other 9 brands of the chip row | 4 to 9 | 8 to 10 | yes |
| price card 0.03 – 275,000,000.03 | 125 | **0** | **no** — an ignored filter would look right |
| price card 54,725,000,000 – 55,000,000,000 | 1 | 10 | yes |
| band 0 – 25 | 65 | 7 | yes |

**One surprise: after a sort, page 2 needs a scroll.** The sorted grid starts again
with 10 products, and the next 10 come only after a scroll. So the sort cases
scroll before they read the second page.

**Not measured: LIST-05.** A search from my own script would go into the shared
search log with no test mark. The suite's own app adds the mark, so `implement`
measures this case first.

### Answers to the open questions

OQ-n = the n-th open question. The spec left these three to the plan.

- **OQ-9, which file:** the existing `tests/e2e/listings.live.spec.ts`. It tests the
  same pages (GUEST-47 to 49), and a second file for them would be a copy. The
  file is in the guest lane already. A lane is a group of files that run together.
- **OQ-10, how to make each case fail:** one temporary build that holds all the
  faults, and one switch (`E2E_FAULT`) that picks a fault when the server starts.
  With no switch, that build works like the normal app, except for one button. So 13 faults
  need one extra build, not 13. See "The deliberate faults".
- **OQ-11, the window size:** the suite's default, 1280×720. The table above shows
  that page 3 stays away. The test checks it in every run: when page 2 is on
  screen, it waits 10 seconds and page 3 must still be missing.

### How the cases stay honest

- **Choose from the products, not from the filter.** If the brand filter breaks,
  every brand "holds" all products. A test that asks the filter first would find
  no good brand and skip. So the choice comes from one unfiltered answer of up to
  200 products, by each product's own brand, colour and price. The answer is big
  (532 KB), so the test keeps only slug, brand, colours and price in memory. After a red
  case Playwright starts a new process, and the next case asks once more. If the index holds more
  than 200 products, the answer is used only for choosing. It never says "this
  product does not belong".
- **A choice must be able to show the fault.** At least one of the first 10 products
  of the full listing must be outside the brand, price card, band or word. If the
  app ignores the choice, that product shows and the case goes red. The sort cases have
  the same rule: the first 20 products of the unsorted list must be out of order.
- **A chosen brand or colour must have a chip.** The row shows 10 brands and 10 colours
  at most. So the choice must also be in the brand or colour list of the same answer.
- **LIST-04 needs the same on page 2.** The test takes the full list in price order
  and finds the 10th matching product. At least one of the next 10 products must not match.
  Measured: 5 of 10 for `#000000`, and 6 of 10 for `#0000FF`.
- **The sort needs two checks.** The page and the route share the sort, so the same
  order proves little. The second check reads each product's **base price**, the number
  that the app sorts by, and wants it to go only up, or only down.
- **How the base prices are read: one call.** The test sends the same sorted question for
  a country that does not exist (`zz`), 60 products. No product has a price for `zz`, so
  the app answers with the base price. The test matches the products by slug, because
  `zz` also holds 4 products that `sy` does not show. Measured on staging, 2026-12-26:

  | First 20 products of `sy` | Neighbours in the wrong order |
  |---|---|
  | low to high | 0 |
  | high to low | 0 |
  | no sort, read as low to high | 9 |

  A sort by date or by another price fails here too. If a product is not in the `zz`
  answer, the case fails and names it. LIST-04 does not need this call; it checks the
  index's order.
- **The band from 0 has a top that is chosen at run time:** the middle price of the
  products. On 2026-12-26 that was 25, and 7 of the first 10 products were outside.
- **Visible cards only.** Right after a filter tap, the page held 20 cards and 10 of
  them were visible. New reads count only what the guest sees.
- **The index can change during a test.** Before a case fails, it asks the index
  again. If the index's own list has changed, it compares once more with the new list.
- **LIST-05 has its own words.** The app remembers a failed AI call for 60 seconds. If
  the search tests and LIST-05 used the same word, a slow AI would give the second one
  `skipped-recent-failure`, and a healthy app would look broken. So:
  - LIST-05 leaves out every word and every full name that the search tests can send;
  - it takes the words that stand in the most product names first, and tries 3 at most;
  - it asks for each word once, and a busy answer ends the case with a skip;
  - a word needs more than 10 products **without** the mark "found by meaning". If the
    page's own AI step is too slow, those products still give a second page.

  The app allows 20 new texts a minute. The search tests use up to 15, so 15 + 3 = 18.
- **When LIST-05 may skip.** Only on a busy AI, by the app's own rule
  (`isMeaningBusy`), or when no word is a good choice. Every other AI error is red,
  `skipped-recent-failure` too: no other test sends LIST-05's words, so that value is
  not a side effect of another test.
- **One clock for each case.** A case has 105 seconds of the 120: 90 for its steps, and
  the last 15 only for asking the index again before a failure. Each wait takes the
  smaller of its own limit and the time that is left, and says what it waited for.

  | Wait for | Own limit |
  |---|---|
  | the first answer of the index in a case | 45 seconds |
  | each later answer | 25 seconds |
  | a page to open | 45 seconds |
  | new products after a tap or a scroll | 30 seconds |
  | a tap, or a check of something on screen | 15 seconds |

  Example: "the search backend gave no answer for the brand list in 45 seconds".
  Three rules go with the clock:
  - **Every** tap, check and page read gets its limit from the clock.
  - With no time left, the case fails at once with the named message. It never passes 0
    to Playwright, because Playwright reads 0 as "wait forever".
  - If the last 15 seconds bring no answer, the case reports the first fault and adds
    "the index was not asked again".

  LIST-05 stops choosing a word after 50 seconds and fails with the name of the search
  backend. LIST-02 opens two pages, so its message names the page that was slow.
- **The message names the real fault.** The two kinds of wait are different:
  - **after a scroll** (or for page 2), wait for **any** new card. If the case waited for
    the right 11th product, a wrong product would only give a timeout;
  - **after a tap**, wait until **at least one card is visible and every visible card is
    right**. A broken filter can leave the same cards on screen, so no new card may ever
    come. And right after the tap the page shows 8 grey boxes and no card, so "every
    card is right" alone would pass at that moment.

  When the check fails, the message names the first thing that is wrong, in this order:
  a wrong product, a repeated one, a missing one, the order, the address.
- **LIST-02 checks the band from 0 first, then the card.** With no good card, the whole
  case skips with the numbers. A skipped step alone would stay hidden, because the
  nightly report shows a reason only when the whole test skips.
- **The index calls carry no guest cookies.** They use Playwright's `request` tool, not
  the page. They follow `callRoute` in `actions/search.ts`, not the older `askIndexFor`,
  which shares the page's cookies. Every slug and colour is encoded before it goes into an address. A
  message prints slugs, never a whole answer, because the job log is public.

## Steps

T-n = the n-th step. App files change only from T-4 to T-6. In that time there is no commit and
no branch switch in this folder, because git can carry the faults to another branch. If other
work is urgent, restore the 4 app files first.

1. **T-1 — Selectors.** Add the hooks for the chips, "Clear filters", the sort sheet and
   the empty state to `selectors.ts`. All of them exist in the app already.
2. **T-2 — Listing helpers.** Add to `actions/listing.ts`: ask the index with any
   filter and sort, read the base prices, pick a choice, the clock, read visible
   cards, tap, sort, clear and scroll. Example: `pick` says "brand `new-brand-4`, 14 of 126 products".
3. **T-3 — The search word.** Add one function to `actions/search.ts` that finds LIST-05's
   word, by the rules above. It stops at the first good word. It sends its own calls and
   does not touch the search file's saved answers, because the two files can run at the
   same time. One small part of `nameableProducts` becomes its own function, so both
   find the same product to leave out. What the search tests do stays the same.
4. **T-4 — The 9 cases.** Add the temporary faults and build once. Write the cases in
   `listings.live.spec.ts`, with one `test.step()` for each thing that can break, and run
   them on this build with no switch. Measure LIST-05 first, and the time of each case.
5. **T-5 — See each case red.** Run each fault with its own case. Write down the message
   of each red run. LIST-03 is red in this build all the time (see below).
6. **T-6 — Remove the faults.** Restore the 4 app files with git, not by hand, and run the
   checks of "The faults are gone" (Validation strategy).
7. **T-7 — Run on clean code.** Build again. Run the listing file, then the whole guest lane.
8. **T-8 — Test lists.** Update the backlog, the scenarios list and the coverage list.

### The deliberate faults

Each row is one run. The last column is what the red message must be about. A
case that goes red for another reason does not count.

| Fault | What it breaks | Must go red at |
|---|---|---|
| GUEST-44 | the brand filter is ignored | a product of another brand is on the grid |
| GUEST-45 | "low to high" gives the default order | a base price goes down |
| LIST-01 | "high to low" sorts low to high | a base price goes up |
| GUEST-46 a | page 2 comes back empty | no new card came by itself |
| GUEST-46 b | the paging position never moves on | no new card came after the scroll |
| GUEST-46 c | one product is replaced by its neighbour | a missing product, by name |
| GUEST-46 d | the same, and the copy gets a new id | a repeated product, by name |
| LIST-02 a | the price filter is ignored | a product outside the tapped card |
| LIST-02 b | a band from 0 is ignored | a product above the band |
| LIST-03 | "Clear filters" leads to the same page | the hidden product did not come back |
| LIST-04 | page 2 forgets the filter | a product that does not match |
| LIST-05 | page 2 forgets the word and starts from the first product | a product that is not in the word's answer |
| LIST-06 | the empty state draws nothing | "No products found" is missing |

The LIST-03 fault is in browser code, so the server's switch cannot reach it. It
is always on in the temporary build. No other case taps that button. LIST-03 is seen
green for the first time in T-7, on clean code.

LIST-05 also resets the paging position. A product found only by meaning has the score 0,
and no normal product comes after a score of 0. So without the reset, page 2 could be
empty, and the case would go red for another reason.

The LIST-04 and LIST-05 faults act only when the paging position is not empty. After a sort,
page 1 comes from the same code, with an empty position, and it must stay right.

**Every fault carries the word `E2E_FAULT`** in a comment, LIST-03 too. So one search
finds them all.

## Files to change

What each file is for. Every one of them is a test file or a test document.

- `tests/e2e/listings.live.spec.ts` — the 9 new cases, and a new header note. Example:
  the note says that LIST-05 sends a few marked test searches: up to 3 words and the page's own.
- `tests/e2e/actions/listing.ts` — the helpers of T-2.
- `tests/e2e/actions/search.ts` — the word picker of T-3.
- `tests/e2e/selectors.ts` — the hooks of T-1.
- `tests/e2e/laneConfig.ts` — a comment only. It says that the listing file "writes
  nothing", and LIST-05 makes that untrue.
- `docs/testing/e2e-home-backlog.md` — the 9 rows of Group 5 get their mark.
- `docs/testing/E2E_SCENARIOS.md` — 9 new rows; the total goes from 185 to 194; the
  line "not written yet" goes away; the line numbers of GUEST-47 to 49 are corrected.
- `docs/testing/e2e-coverage-matrix.md` — the rows that the cases prove: `VIEW-L4`,
  `VIEW-L6`, `SRCH-x48`, `FLT-x17`, `FLT-x18`, `FLT-x29`, `FLT-x38`, `FLT-x39`,
  `FLT-x40`, `SORT-x9`, `SORT-x10`, `SORT-x18`, `SORT-x29`, and the totals. A row
  that is proved only in part gets ⚠️. Example: `FLT-x18` also names sizes, and no case
  tests a size. `FLT-x12` stays ❌, with a note that the fault is confirmed in the code.
  `SORT-x9` and `SORT-x10` say "card prices really go up / down". They get new words, because
  the cases prove the **sort** prices. Sentences that become untrue change too. Example:
  "no e2e test opens a filter" (line 324).

**Changed for a short time only (T-4 to T-6), and clean again after T-6:**

- `services/elastic/helpers.ts` — brand filter, price filter, price sort.
- `serverRequests/listing/index.tsx` — page 2 and later pages.
- `components/Server/FilterList.tsx` — the "Clear filters" link.
- `components/Server/ProductList.tsx` — the empty state.

These four must not be in the final change. None of them is a protected path.

## Integration surface

What this work shares with other parts, and what could break there.

- **Components / shared config touched:** `selectors.ts`, `actions/listing.ts` and
  `actions/search.ts` get new entries. One existing function in `actions/search.ts` is
  split in two and works as before (T-3). No setting,
  port or lane list changes.
- **Who else depends on them:** `search.live.spec.ts` uses `actions/search.ts`.
  GUEST-47 to 49 use `actions/listing.ts`. Nearly every browser test uses `selectors.ts`.
- **Overlapping flows:** the guest lane runs 2 files at a time, so LIST-05 can run
  beside the search tests. They share the app's 60-second memory of failed AI calls. So
  LIST-05 uses other words, and never writes the search tests' saved file.
- **Ordering / lockstep dependencies:** T-6 before T-7. The build with the faults must
  never serve the final run, so T-7 builds again and never uses `--skip-build` for
  its first run.
- **Deploy:** every push to `development` deploys to staging by itself, and that job runs no tests.
- **What breaks if this is wrong:** a fault that stays in the app would reach
  shoppers. Example: a brand page that shows all brands. The checks run
  before the commit and again on the commit itself.

## Tests

One row for each AC-n, the n-th check that proves the work is done. All cases go
into `tests/e2e/listings.live.spec.ts`. "extend" = the file exists and gets a new case.

Searched: `tests/e2e/`, `tests/components/`, `tests/services/elastic/`, `tests/harness/`.
The unit tests there use made-up answers, so none of them proves a real page.

| AC   | Existing coverage found | Disposition | Test file | Test case / name |
|------|-------------------------|-------------|-----------|------------------|
| AC-1 | none in a browser — unit only: `FilterItem.test.tsx` | extend | `listings.live.spec.ts` | GUEST-44 a brand filter shows only that brand |
| AC-2 | none in a browser — unit only: `helpers.test.ts` | extend | `listings.live.spec.ts` | GUEST-45 low to high follows the sort prices |
| AC-3 | none in a browser — unit only: `helpers.test.ts` | extend | `listings.live.spec.ts` | LIST-01 high to low follows the sort prices |
| AC-4 | none in a browser — unit only: `ProductInfiniteScroll.test.tsx` | extend | `listings.live.spec.ts` | GUEST-46, step "page 2 loads by itself" |
| AC-5 | none in a browser — unit only: `ProductInfiniteScroll.test.tsx` | extend | `listings.live.spec.ts` | GUEST-46, step "page 3 loads after a scroll" |
| AC-6 | none in a browser — unit only: `ProductInfiniteScroll.test.tsx` | extend | `listings.live.spec.ts` | GUEST-46, step "no product repeats and none is missing" |
| AC-7 | none in a browser — unit only: `helpers.test.ts` | extend | `listings.live.spec.ts` | LIST-02, step "a tapped price card" |
| AC-8 | none in a browser — unit only: `helpers.test.ts` | extend | `listings.live.spec.ts` | LIST-02, step "a band from 0" |
| AC-9 | none in a browser — unit only: `FilterList.test.tsx` | extend | `listings.live.spec.ts` | LIST-03 "Clear filters" brings a hidden product back |
| AC-10 | none in a browser — unit only: `SortableGrid.test.tsx` | extend | `listings.live.spec.ts` | LIST-04 filter, sort and page 2 together |
| AC-11 | none for page 2 — SRCH-01 reads page 1 only | extend | `listings.live.spec.ts` | LIST-05 page 2 keeps the searched word |
| AC-12 | none in a browser — unit only: `ProductList.test.tsx` | extend | `listings.live.spec.ts` | LIST-06 an empty listing says so and leads back |
| AC-13 | the pattern exists in GUEST-48 | extend | `listings.live.spec.ts` | the skip and status checks of all 9 cases |

**No test of their own:**

- **AC-14** (every check has a message, none is on a count) — read in the final change.
- **AC-15** (each case was seen red) — the 13 runs of T-5, listed in `implement.md`.
- **AC-16** (green on staging, each case under 120 seconds) — the runs of T-7.
- **AC-17** (the lists are up to date) — read in the three documents of T-8.

## Validation strategy

- **Validation profile:** `ui-change` (lint, translation keys, type check).
- **Profile source:** `pre-existing`. This ticket does not touch `.claude/project-config.yaml`.
- **Why not `logic-change`:** it needs the whole unit suite to pass, and **8 older unit
  tests fail on `development` today** (full run of 2026-12-26). They cover chat search,
  notifications, shop info, the product editor and the Arabic word for "Color".
  This ticket changes no app code, so it can neither cause nor fix them.
- **Lint fails on `development` today too, so `verify` cannot pass yet.** It has 3 older
  errors, measured on 2026-12-26. None of them is in a file of this ticket:
  - "Search a tag" has no translation (`components/Chat/components/TaggedMessages.tsx:142`);
  - "New tag" has no translation (`components/Chat/components/messages/MessageTagPicker.tsx:88`);
  - a variable rule in `tests/components/DemoApp1/walletLive.test.tsx:92`.

  They need a small fix outside this ticket, before `verify`. The type check and the
  translation-key check pass today.
- **So the unit suite runs by hand.** `pnpm test:run` may show those 8. Any
  other red test runs again alone, because the suite sometimes has one random failure.
  Red again stops the work.
- **The browser tests are in no profile.** `verify` runs them by hand:

  ```
  pnpm e2e:health
  pnpm exec tsx tests/e2e/cli.ts run "listings[.]live[.]spec[.]ts"
  pnpm exec tsx tests/e2e/cli.ts run --skip-build --lane=solo
  ```

  The first line asks if staging answers. The second builds the app and runs the
  listing file. The third runs the whole guest lane on that same build.

- **One fault run (T-5) looks like this,** in Git Bash (PowerShell does not know this form):

  ```
  E2E_FAULT=GUEST-44 pnpm exec tsx tests/e2e/cli.ts run --skip-build \
    "listings[.]live[.]spec[.]ts" -g "GUEST-44"
  ```

- **The faults are gone: the order of the checks.** Run all commands from the main folder
  of the repository.
  1. **T-6, restore.** Before T-4 the 4 app files have no change of their own, so git can
     put them back:

     ```
     git restore --source=HEAD --staged --worktree -- services/elastic/helpers.ts \
       serverRequests/listing/index.tsx components/Server/FilterList.tsx \
       components/Server/ProductList.tsx
     ```
  2. **Before the T-7 build.** `git status --short -uall` lists only the 8 files of "Files to
     change" and this ticket's folder. `git grep -n --untracked E2E_FAULT -- . ":!_specs"`
     prints nothing.
  3. **After `verify`, one commit by file name,** when you say yes to it. The `implement` and
     `verify` stages make no commit. The publish helper runs `git add -A`, commit and push
     in one go, so without this step nobody can check the commit first.
  4. **On that commit, before the push:**

     ```
     git fetch origin development
     git diff --name-only origin/development...HEAD
     git grep -n E2E_FAULT HEAD -- . ":!_specs"
     git status --short -uall
     ```

     The first list holds only the same 8 files and this ticket's folder. The other two
     print nothing. (With nothing committed, that list is empty and proves nothing.)
  5. **Publish, then read the file list of the pull request once more** before the merge. The
     merge is what deploys.

- **How to read the result.** Each of the 9 cases needs its own line. `passed` is the
  proof. A `skipped` case counts as "not proved in this run", with its reason.
- **Memory on this computer.** It has 7.6 GB, and 0.9 GB was free during a test run on
  2026-12-26. So builds and test runs go one after another, with other heavy programs
  closed. If memory still runs out, the guest lane runs with `--workers=1`.
- **The proof runs leave small traces too.** The 13 fault runs and the trial runs register
  guests on staging, and the LIST-05 runs add marked searches. They run one after another.
- **Three full builds in all:** one with the faults (T-4), one clean (T-7), one at `verify`.

## Risks

| Risk | What we do |
|---|---|
| The 3 older lint errors are still there at `verify` | `verify` stops; fix them first, outside this ticket |
| A fault stays in the app, and the push deploys it | no commit and no branch switch while a fault is in; git restores the files; the checks before and after the commit |
| No price card is a good choice one day | the band from 0 is checked first; then the case skips, and the report shows the numbers |
| A product has only an extra price for a country | the filter does not read that extra, so LIST-02 could go red. It would be a real app fault. None was seen in band 0–10 |
| The index answers slowly | the clock names the search backend before the 120 seconds end |
| No word is a good choice (LIST-05) | not measured yet. In names, "women" stands in 10 products and "shirt" in 9, and the search reads more than names. T-4 measures it first. If a skip is the normal night, `implement` stops and asks you |
| Only one brand has a page 2 today | LIST-04 takes the brand or colour with the most products; `#000000` has 23 |
| The AI model is busy | LIST-05 skips and gives the reason |

## Rollback

The work adds tests and changes documents. To undo it, revert the pull request.
Shoppers see no difference. The merge and the revert each start one normal deploy to
staging, because every push to `development` does.

One red case on a normal night is not a reason to undo. First check the app, as
the testing rules ask.

## Out of scope

- Everything in `spec.md > Out of Scope`: the filter panel, two filters at once,
  other sorts, featured and boutique pages, Arabic, Turkish and Kurdish.
- **The dropped band from 0 in the filter panel** (`research.md > F-5`): its own ticket.
- **"Clear filters" on the featured page** (`research.md > F-7`): you have not said yet if
  it should stay on featured. No case here depends on it.
- **The 8 older red unit tests and the 3 older lint errors:** not part of this ticket.
- **A second try after a slow AI answer** (LIST-05). It could save a few skips, but it is one
  more thing that can break. First see how often the case skips.

## Traceability

FR-n = the n-th thing the work must do. NFR-n = a rule about quality, safety or speed.

| Requirement | Steps | Checks |
|---|---|---|
| FR-1 | T-1, T-2, T-4 | AC-1 |
| FR-2 | T-2, T-4 | AC-2, AC-3 |
| FR-3 | T-4 | AC-4, AC-5, AC-6 |
| FR-4 | T-2, T-4 | AC-7, AC-8 |
| FR-5 | T-1, T-4 | AC-9 |
| FR-6 | T-4 | AC-10 |
| FR-7 | T-3, T-4 | AC-11 |
| FR-8 | T-1, T-4 | AC-12 |
| FR-9 | T-2, T-3 | AC-7, AC-13 |
| FR-10 | T-2 | AC-1, AC-9 |
| FR-11 | T-8 | AC-17 |
| NFR-1, NFR-2 | T-4 | AC-6, AC-14 |
| NFR-3 | T-2, T-3 | AC-13 |
| NFR-4, NFR-6 | T-7 | AC-16 |
| NFR-5 | T-5, T-6 | AC-15 |
| NFR-7 | T-2, T-3 | AC-13 |
| NFR-8 | T-3 | AC-11 |
