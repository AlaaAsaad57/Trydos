---
ticket: e2e-listing-filter-sort-paging
stage: review
mode: standard
status: complete
owner: reviewer
updated: 2026-12-26
links:
  clickup:
  github:
---

# Review — e2e-listing-filter-sort-paging

> Review gate — run by the ticket owner. You read the findings, answer a few
> questions about the plan, and then decide.

> **In short**
> - Three reviewers read the spec and the plan: senior, security and performance.
> - 1 serious finding (FND-1): the rule that picks LIST-05's search word is too strict, so that test could skip on most nights.
> - 10 small findings and 9 notes. None of them says that the approach is wrong.
> - Your decision: **APPROVED**, and all 20 findings are kept for later (`DEFER`).

## Review Scope

- `spec.md` and `plan.md`, both of 2026-12-26, after two owner-requested returns to `spec`.
- The reviewers opened app and test files only to check what the plan says. They ran
  nothing and sent nothing to staging.
- Checked by the AI agent after the reports: the code behind FND-1 to FND-6, FND-9, FND-10
  and FND-15, and two calls to staging for FND-5 and FND-6.

## Plan Summary

Nine new browser tests open the listing pages as a guest, tap a filter, sort and
scroll. Each test first asks the index (the search copy that the pages read from)
which brand, price card or word fits. Then it compares the cards on screen with the
index's list, and with a second fact that a broken query cannot change.

To prove that each test can fail, 13 deliberate faults go into 4 app files for a short
time, in one temporary build. After that, git restores the files, and all tests run on
clean code.

## Risks

- **A fault could stay in the app and be deployed.** The plan has checks before and after
  the commit. FND-9 and FND-10 make this safer.
- **LIST-05 could skip often** (FND-1). A skip proves nothing about page 2 of a search.
- **Staging has little stock:** 126 products for `sy`. A choice can disappear, and then a
  test skips with its numbers.
- **`verify` cannot pass today,** because `development` has 3 older lint errors.

## Assumptions

- Page 2 loads by itself, and page 3 waits for a scroll, in a window of 1280×720.
- A country that does not exist (`zz`) gives the base price of every product.
- The test build marks its searches as test searches.

## Open Questions

- None that stops the review. Still open for the owner, and outside this ticket: should
  "Clear filters" on the featured page stay on featured?

## Panel Findings (advisory)

> Advice only: a finding never stops your decision. "Major" = serious. "Minor" = small.
> "Info" = a note. The disposition is your choice for a finding: `FIX_NOW`, `DEFER`
> (later) or `DISMISS` (not needed).

| ID | Lens | Severity | Finding | Ref (AC-n / step / file) | Status | Owner's disposition | Notes / Rationale |
|---|---|---|---|---|---|---|---|
| FND-1 | senior | major | **The word rule of LIST-05 counts the wrong products.** The spec wants more than 10 word matches. The plan wants more than 10 products without the mark "found by meaning". But the app gives that mark to every product that the AI found, also when the words found it too. Example: a shirt that both ways find is not counted for "shirt". So LIST-05 can skip although good words exist. | `plan.md` "LIST-05 has its own words"; AC-11, AC-15; `services/elastic/elasticSearch.ts:777-789` | OPEN | DEFER | Confirmed in the code. It can only cause a skip, never a false green. Suggested fix: after a good answer, ask once more for 11 products. If the score of the 11th is above 0, there are at least 11 word matches. Not measured on staging. |
| FND-2 | senior | minor | **The fault "LIST-02 a" goes red at the wrong step.** It switches the whole price filter off. The band from 0 uses the same filter and is checked first, so the run never reaches the tapped card. | `plan.md` "The deliberate faults"; AC-7, AC-15; `services/elastic/helpers.ts:1443-1451` | OPEN | DEFER | Confirmed. Fix: fault a acts only when the band starts above 0, fault b only when it starts at 0. |
| FND-3 | senior | minor | **The fault "LIST-04" can act before the sort.** After the filter tap, page 2 of the unsorted list loads by itself, and the fault acts on it too. | `plan.md` "The deliberate faults"; AC-10; `components/ListingPage/ProductInfiniteScroll.tsx:325` | OPEN | DEFER | Confirmed. Fix: the fault also needs a sort. |
| FND-4 | senior | minor | **No test surely checks page 2 of a filtered list without a sort.** The check can pass on the first 10 cards, before page 2 arrives. LIST-04 uses another part of the page. | AC-1, AC-8; `components/Server/ProductList.tsx:167`, `components/Server/SortableGrid.tsx:99-116` | OPEN | DEFER | Confirmed. Fix: when the choice holds more than 10 products, GUEST-44 and the band from 0 also wait for a card after the first 10, and look at all cards again. |
| FND-5 | senior | minor | **The plan does not say where one check gets its base prices.** The rule "the unsorted list must be out of order" needs the base prices of the first 20 unsorted products. The planned `zz` call is sorted and holds 60. | `plan.md` "How the base prices are read" | OPEN | DEFER | Confirmed on staging: 10 of those 20 products are missing in the sorted call, and 0 in one unsorted `zz` call with 200. That one call also serves the sort check. |
| FND-6 | senior | minor | **One older test can send a LIST-05 word.** SRCH-08 taps the first popular word, and the box sends it to the AI. The plan says that no other test sends LIST-05's words. | `plan.md` "When LIST-05 may skip"; NFR-8; `tests/e2e/search.live.spec.ts:423` | OPEN | DEFER | Confirmed. Rare. Today the first popular word is "dress", which is left out already. Leave out only that first word: the full popular list also holds "shirt", one of the best words for LIST-05. |
| FND-7 | senior | info | LIST-03 is seen red before it was ever seen green. If its check changes later, the old red run proves nothing. | `plan.md` T-5, T-7; AC-15 | OPEN | DEFER | Fix: one line, "if a check changes after T-5, its red run is done again". FND-9 also solves most of this. |
| FND-8 | senior | info | The clock for each case is the heaviest part of this work. | `plan.md` "One clock for each case"; NFR-6 | OPEN | DEFER | Keep it as one small function in `actions/listing.ts`. |
| FND-9 | security | minor | **The LIST-03 fault is the only one that shoppers would see if it leaked.** The other 12 need a switch on the server. This one is in browser code and is always on. | `plan.md` "The deliberate faults"; AC-15; `components/Server/FilterList.tsx:408-420` | OPEN | DEFER | Confirmed. Fix: a switch that exists only when the test version is built (`NEXT_PUBLIC_E2E_FAULT`). The test build passes such values on already. |
| FND-10 | security | minor | **Only a written rule stops a commit while the faults are in the files.** There is no git check on this computer, and the time from T-4 to T-6 is long. | `plan.md` "Steps", "Risks" | OPEN | DEFER | Confirmed: no active git hook. Fix: a local git check for that time that refuses a commit with `E2E_FAULT`; "no stash" in the rule; a note in `implement.md` that faults are in the files. |
| FND-11 | security | info | The last check before the merge reads file names only, not the content of the pushed branch. | `plan.md` "The faults are gone", points 4 and 5 | OPEN | DEFER | Fix: run the same two commands on the pushed branch. |
| FND-12 | security | info | `git restore` deletes any other edit in the 4 app files. The plan says that there is none, but no command checks it. | `plan.md` "The faults are gone", point 1 | OPEN | DEFER | Fix: check that the 4 files are clean just before T-4. |
| FND-13 | security | info | The example of a leaked fault is wrong. "A brand page that shows all brands" needs the switch on the server. The real one is LIST-03. | `plan.md` "Integration surface" | OPEN | DEFER | A text fix. |
| FND-14 | performance | minor | **The 10-second wait for page 3 can get too short.** It proves that page 3 stays away. On a slow night the clock could cut it to 1 second, and then it proves almost nothing. | `plan.md` OQ-11 and "One clock for each case"; AC-5 | OPEN | DEFER | True in the text of the plan. Fix: this wait is never cut. With too little time left, the case fails with the clock's message. |
| FND-15 | performance | minor | LIST-05 can share a word with SRCH-08, and a healthy app could look red. | `plan.md` "LIST-05 has its own words"; NFR-8 | OPEN | DEFER | The same concern as FND-6, from another lens. One fix closes both. |
| FND-16 | performance | minor | **The plan keeps too little of the big answer.** It keeps slug, brand, colours and price. LIST-05 also needs the product names, so it would fetch 532 KB again. | `plan.md` "Choose from the products"; T-3; NFR-7 | OPEN | DEFER | True in the text of the plan. Fix: keep the name too. |
| FND-17 | performance | info | The total time of the guest lane is not written down. The worst case for the 9 tests is about 16 minutes, and the lane stops at 85. | T-7; AC-16 | OPEN | DEFER | Fix: write the lane's time in `implement.md`. |
| FND-18 | performance | info | On a slow night, two waits can use the whole 90 seconds. The result is a clear red message, not a hang. | "One clock for each case"; NFR-6 | OPEN | DEFER | Fix: write down the slowest normal run of LIST-02, LIST-05 and GUEST-46 in T-4. |
| FND-19 | performance | info | The plan does not say which lists a case asks for again in the last 15 seconds. | "One clock for each case" | OPEN | DEFER | Fix: name the lists, and send the two sort calls at the same time. |
| FND-20 | performance | info | The third full build is not really needed. Only documents change after the second one. | "Validation strategy"; T-7, T-8 | OPEN | DEFER | Optional: `verify` may use the build of T-7 when no app file has changed. |

## Decision

`APPROVED`

- Rationale: the owner approved the plan as it is, on 2026-12-26, after 5 of 5 right answers in
  the comprehension check. The owner gave no further reason.
- FND-1 (major): `DEFER`, the owner's choice. What it means: LIST-05 can skip although good
  words exist. It can never give a false green.
- FND-2 to FND-20: `DEFER`, the owner's choice.

## Approvals

- Approver (owner): owner, self-approval, 2026-12-26

## ADR reference

- ADR: none

## Required Follow-up Actions

- none (no open `FIX_NOW` finding)
