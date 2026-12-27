---
ticket: e2e-listing-filter-sort-paging
stage: implement
mode: standard
status: complete
owner: developer
updated: 2026-12-26
links:
  clickup: ""
  github: ""
---

# Implement — e2e-listing-filter-sort-paging

> Record of what was actually built, following `plan.md`.

> **In short**
> - What changes: 9 new browser tests check filter, sort and scrolling on the listing pages. No app code changes.
> - Why: before this, a brand filter that does nothing would pass every test we have.
> - What you will see: the nightly run names the product that is wrong. Example: `"Polished-Checked-Dress-57" does not belong to the brand "new-brand-4": its brand is "puma-19"`.
> - Main risk: on this PC, LIST-05 (page 2 of a search) is often red, because the connection to staging is slow. The older search tests have the same problem here, and were green on GitHub last night.
> - Next: `verify`, the last gate. It cannot pass before 3 older lint errors outside this ticket are fixed.

## Changes made

Eight files, all tests or test documents. Each one is in `plan.md > Files to change`.

- `tests/e2e/listings.live.spec.ts` — the 9 new cases, and a new note at the top. Example: the note says that LIST-05 leaves a few marked test searches.
- `tests/e2e/actions/listing.ts` — the helpers: ask the index, choose a brand, colour, price card or band, judge the cards, and one clock for each case.
- `tests/e2e/actions/search.ts` — the word picker of LIST-05. One small part of `nameableProducts` is its own function now. It works as before.
- `tests/e2e/selectors.ts` — how a test finds the chips, "Clear filters", the sort sheet, the empty page and the grey loading boxes.
- `tests/e2e/laneConfig.ts` — a comment only. It said that this file "writes nothing", and LIST-05 makes that untrue.
- `docs/testing/e2e-home-backlog.md` — the 9 rows of Group 5 are marked ✅.
- `docs/testing/E2E_SCENARIOS.md` — 9 new rows, 194 cases in all, and the right line numbers for GUEST-47 to 49.
- `docs/testing/e2e-coverage-matrix.md` — 13 rows and the totals. Filter goes from 0 to 2 fully proved rows, sort from 0 to 3.

## Changes prepared (uncommitted)

No commit was made. The 8 files above are changed in the working tree on the
branch `ticket/e2e-listing-filter-sort-paging`. The only other new files are this
ticket's own documents.

## The proof: every case was seen red

A test that never failed proves little. So 13 deliberate faults went into a
temporary build, one at a time, and each case had to go red **for the right reason**.
These are the runs on the final test code, with real products from staging:

| Fault | What the red message said |
|---|---|
| GUEST-44, the brand filter is ignored | `"Polished-Checked-Dress-57" does not belong to the brand "new-brand-4": its brand is "puma-19"` |
| GUEST-45, "low to high" gives the default order | `the base price goes down: "The-Celestial-Blossom-Pendant-65" has 33.0769, and "Trendy-Animal-Print-Blouse-141" after it has 8` |
| LIST-01, "high to low" sorts low to high | `the base price goes up: … has 0.03, and "eggplant-369" after it has 0.05` |
| GUEST-46 a, page 2 is empty | `page 2, which loads with no scroll, did not come in 30 seconds` |
| GUEST-46 b, the paging position never moves | `page 3, which loads after a scroll, did not come in 30 seconds` |
| GUEST-46 c, a product is replaced by its neighbour | `missing from the page, although the index's list has them: -Mind-Journal-281, Princess-Dress-402` |
| GUEST-46 d, the same with a new id | `"Side-table-277" shows twice` |
| LIST-02 a, the price filter is ignored | `"Polished-Checked-Dress-57" does not belong to the price band 54725000000-55000000000: its price is 5` |
| LIST-02 b, a band from 0 is ignored | `"Vintage-Paisley-Sweater-61" does not belong to the price band 0-25: its price is 28` |
| LIST-03, "Clear filters" leads to the same page | `"Polished-Checked-Dress-57" was on the full listing, the filter hid it, and "Clear filters" did not bring it back` |
| LIST-04, page 2 forgets the filter | `"DUSHINE-Polarized-Sunglasses-169" does not belong to the colour #000000: its colours are #00FFFF, #FAEBD7` |
| LIST-05, page 2 forgets the word | `"Polished-Checked-Dress-57" is on screen, but it is not in the index's answer for "women"` |
| LIST-06, the empty page draws nothing | `the page … opened, but the guest does not see "No products found"` |

**The faults are gone.** Git restored the 4 app files. A search for the word
`E2E_FAULT` finds nothing in the code and nothing in the new build.

## Deviations from plan

The owner approved the first two at the start of this stage (2026-12-26).

1. **Two faults are narrower.** The review found them too wide (FND-2 and FND-3, the 2nd and 3rd findings).
   Fault LIST-02 a acts only on a band that starts above 0, so the check of the band from 0 passes first.
   Fault LIST-04 acts only when a sort is on.
2. **The base prices come from one unsorted call** for 200 products, not from a sorted call for 60 (FND-5).
   The sorted 60 lacks 10 of the first 20 unsorted products, so one check had no prices for them.
3. **The fault runs were done twice.** The first round opened the shop as Iraq (`iq`), the suite's usual country.
   The spec says Syria (`sy`). The country was corrected, and every fault run was repeated. The table above is the second round.
4. **One command of the plan does not work in Git.** `":!_specs"` gives an error, because Git reads `_` as a special sign.
   The form `":(exclude)_specs"` works. `verify` and the check after the commit need this form.
5. **The sort choices are found without looking at capitals.** The app shows "Low **To** High", the code says "Low to High".

## Tests written

Each row is one check of the plan. "extend" means: the case was added to a file
that already existed.

| AC   | Test file | Test case | Disposition carried out |
|------|-----------|-----------|-------------------------|
| AC-1 | `tests/e2e/listings.live.spec.ts` | GUEST-44 a brand filter shows only that brand | extend |
| AC-2 | `tests/e2e/listings.live.spec.ts` | GUEST-45 low to high follows the sort prices | extend |
| AC-3 | `tests/e2e/listings.live.spec.ts` | LIST-01 high to low follows the sort prices | extend |
| AC-4 | `tests/e2e/listings.live.spec.ts` | GUEST-46, step "page 2 loads by itself" | extend |
| AC-5 | `tests/e2e/listings.live.spec.ts` | GUEST-46, step "page 3 loads after a scroll" | extend |
| AC-6 | `tests/e2e/listings.live.spec.ts` | GUEST-46, step "no product repeats and none is missing" | extend |
| AC-7 | `tests/e2e/listings.live.spec.ts` | LIST-02, step "a tapped price card" | extend |
| AC-8 | `tests/e2e/listings.live.spec.ts` | LIST-02, step "a band from 0" | extend |
| AC-9 | `tests/e2e/listings.live.spec.ts` | LIST-03 "Clear filters" brings a hidden product back | extend |
| AC-10 | `tests/e2e/listings.live.spec.ts` | LIST-04 filter, sort and page 2 work together | extend |
| AC-11 | `tests/e2e/listings.live.spec.ts` | LIST-05 page 2 keeps the searched word | extend |
| AC-12 | `tests/e2e/listings.live.spec.ts` | LIST-06 an empty listing says so and leads back to products | extend |
| AC-13 | `tests/e2e/listings.live.spec.ts` | the skip and status checks of all 9 cases | extend |

## Findings — confirmed bugs, out of scope

none

The dropped 0 in the filter panel (row `FLT-x12`) was known before this stage. No
test here confirms it: LIST-02 opens a band from 0 by its address, and that works.

## LIST-05 on this PC

**On this PC, LIST-05 is red more often than green. The slow connection causes it.**
The app gives one part of its AI step 500 milliseconds. The index answers in 2 to 26.
The tunnel from this PC turns that into 130 to 530, measured today.

| Tries with no fault | Result |
|---|---|
| 7 in all | 2 green, 4 red with `failed-search`, 1 skip |

- `failed-search` means that the AI step broke. The test names it, as the plan asks.
- The reason of the one skip was not saved. That run still used Iraq.
- The older cases SRCH-01 and SRCH-13 had the same red once today, and were green in the next run.
- In last night's run on GitHub this message came 0 times, and all search cases were green.
- On the staging server itself, "women" finds 38 products without the AI mark, and "shirt" 20. The rule needs more than 10. So the feared nightly skip (FND-1) is not the normal case today.

## Validation run during implementation

All browser runs used staging, through the tunnel of this PC.

- `pnpm e2e:health` — passed: search, gateway and core answer.
- The listing file on a clean build — 11 passed, 1 failed (LIST-05, `failed-search`).
- The whole guest lane on the same clean build — 111 passed, 2 failed (SRCH-01 and SRCH-13, `failed-search`). **All 9 new cases passed.** The slowest took 35 seconds; the limit is 120.
- SRCH-01 and SRCH-13 again — 2 passed.
- `pnpm exec tsc --noEmit` — exit 0.
- `pnpm lint` — exit 1. The 3 errors are older and in files this ticket does not touch: `TaggedMessages.tsx:142`, `MessageTagPicker.tsx:88`, `walletLive.test.tsx:92`.
- `pnpm lint:i18n-parity` — OK, 3105 keys.
- Full unit suite, in 3 parts — 9,269 passed, 8 failed. The 8 are in chat, notifications, the seller dashboard and `FilterItem.test.tsx`.
  None of those tests reads a file that this ticket changes, and the app code is the same as on `development`. A full run before this stage also had 8 old failures.
