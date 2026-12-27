---
ticket: e2e-listing-filter-sort-paging
stage: spec
mode: standard
status: complete
owner: developer
updated: 2026-12-26
links:
  clickup:
  github:
---

# Spec — e2e-listing-filter-sort-paging

> Define *what* must be true when done. **No implementation details, no file
> names, no code.**

> **In short**
> - What changes: 9 new browser tests for filter, sort and paging. The app itself does not change.
> - Why: no test proves any of the three today. Easy-looking tests would even pass on a broken app (scroll, sort and price card).
> - What you will see: a red night that names the broken part: wrong products, wrong order, or a page that loses products.
> - Main risk: staging has few products per filter. If stock shrinks, a case skips and says why.
> - Next: `plan` picks the files, the helpers and the way to prove that each test can fail.

## Feature Name

Browser tests for filter, sort and paging on listing pages (GUEST-44 to 46,
LIST-01 to 06).

## Business Goal

A shopper picks a brand, sorts by price and scrolls. Today, if any of the three
breaks, every nightly run stays green. The coverage list has 0 proved filter cases
out of 53, and 0 proved sort cases out of 42 (`intake.md > Ticket Summary`).

Research found that a quick test would not help much:

| The easy test | Why it proves too little |
|---|---|
| "Scroll, then a new product appears" | products 11–20 load with no scroll (`research.md > F-1`) |
| "The grid equals the search route's order" | both use the same query, so a broken sort breaks both the same way (`F-3`) |
| "Prices on the cards go up" | 12 of 126 staging products show another price than the one they sort by (`F-4`) |
| "The products fit the tapped price card" | one card holds 125 of 126 products; the first one outside it is number 63 in the normal order, so an ignored filter shows only products that fit (staging, 2026-12-26) |

So each case here must have a proof that a broken app cannot pass.

## User Story

> As the owner, I want browser tests that filter, sort and scroll a listing the
> way a shopper does, so that a nightly run tells me exactly which part broke:
> the wrong products, the wrong order, or a page that repeats or loses products.

## Functional Requirements

FR-n = the n-th thing the work must do. "The index" is the search copy that every
listing reads from.

**The 9 cases**

- **FR-1 — Filter (GUEST-44).** A guest taps a brand on the full listing. The
  address holds that brand, and every product on the grid is of that brand.
  Example: tap `new-brand-4` → only its products show.
- **FR-2 — Sort by price, both ways (GUEST-45, LIST-01).** A guest picks "Low to
  High" or "High to Low" and confirms. The grid follows the index's order, and
  products' **sort prices** really go up or down. The sort price is the product's
  base price, before any country price. A sort by another value, or no sort at
  all, fails.
  Example: `Vintage-Paisley-Sweater-61` shows 28 but sorts as 8, so it stands
  among the products of 8. That is right, and the test must accept it.
- **FR-3 — Paging (GUEST-46).** Two separate steps: the second page loads by
  itself, and the third page loads after a scroll. No product shows twice, and
  no product of the index's list is missing.
- **FR-4 — Price band (LIST-02).** Every product on the grid has its country
  price inside the band. Two bands are checked: a price card that the guest taps,
  and a band from 0 that is opened by its address.
  Example: band 0–10 → no product of 12 shows.
- **FR-5 — Removing a filter (LIST-03).** A guest filters, then taps "Clear
  filters" in the bar above the grid. A product that the filter hid is back.
- **FR-6 — Filter, sort and page together (LIST-04).** A guest filters, sorts by
  price and scrolls. The second page still matches the filter and still follows
  the sort.
- **FR-7 — Search and paging (LIST-05).** On a results page for a word, the
  second page still belongs to that word.
- **FR-8 — Empty listing (LIST-06).** A filter with no products shows "No products
  found" and a "Clear filters" button that leads back to products. No loading
  sign stays on screen.

**How the cases work**

- **FR-9 — The data comes from the index at run time.** The brand, colour, price
  card and word are picked from the index's answer, never fixed. A choice is
  good only when both are true:
  - it holds enough products for the case;
  - **it can show the fault**: if the app ignored the choice, the guest would see
    at least one wrong product in the products that the case reads.

  Example (staging, 2026-12-26): the card 0.03 – 275,000,000.03 holds 125 of 126
  products, and the first 20 products of the full listing all fit it. An
  ignored filter would look right, so this card is never tapped. The other card
  holds 1 product, and none of the first 20 fits it. That card is a good choice.
- **FR-10 — Only what the guest sees counts.** After a filter tap, the old list
  can stay in the page, hidden (`research.md > F-8`). Hidden cards are ignored.
  A grid with no visible card is never "right": right after a tap the page shows
  only grey loading boxes, and "every product fits" would be true for zero products.
- **FR-11 — The test lists follow the work.** The backlog marks the Group 5 rows.
  The scenarios list gets the 9 ids. The coverage list marks the rows these
  cases prove, and says that the "band from 0" fault is confirmed in the code.

## Non-Functional Requirements

NFR-n = a rule about quality, safety or speed.

- **NFR-1 — A failure names the broken part.** Each check has a plain message.
  It names the search backend when the step asked it, and the product at fault.
- **NFR-2 — No check on a count.** A test names the product that is wrong, missing
  or repeated. It never says "expected 20 cards".
- **NFR-3 — Thin data skips, a fault fails.** A case skips only when the index
  answers 200 and holds no good choice for that case (FR-9). The skip gives the
  numbers. LIST-05 also skips on a busy AI. Any other answer is a failure. The
  nightly report must show each skip, so a case never skips only a part in silence.
- **NFR-4 — No real change.** No sign-in, no order, no change to an account or to
  the catalogue. Small traces stay, as in every guest test: a page load registers
  a guest and can save short cache entries. LIST-05 also leaves a few searches:
  the words it tries (3 at most) and the page's own search. Each one is marked as
  a test search and does not count in "Popular searches".
- **NFR-5 — Every case can go red.** Each of the 9 is seen to fail once against
  a deliberate fault before it counts as done.
- **NFR-6 — Time.** Each case finishes inside the suite's own limit of 120
  seconds per test. A case that waits too long says what it was waiting for,
  before that limit. A bare "timeout" is not enough. When there is no time left to
  ask the index again, the case reports the first fault that it saw.
- **NFR-7 — Light on the index.** A case asks the index only what it needs. Example:
  one call for the whole list, not one call for each product.
- **NFR-8 — No case disturbs another.** The app remembers a failed AI call for 60
  seconds. A second search for the same word then looks like a broken AI. So LIST-05
  never searches a word that the search tests use, and never asks again after a
  busy answer.

## Constraints

- No app change in the final work. Research found that the needed test labels exist
  already (`research.md > F-12`). For the proof of NFR-5, app files may change for a
  short time. `plan` names them.
- Open the app as `/sy-en/...`, as a new guest in `sy`.
- The app's sort price stays as it is. That is a locked decision
  (`research.md > F-4`).
- LIST-05 uses one word, not two. Two words also call the text analyser, whose
  key allows only 20 calls a day.
- No protected runtime path changes.

## Edge Cases

- **Two products with the same price.** The index decides their order, always the
  same way. The test follows the index's order.
- **The index changes during a test.** The test asks the index again before it
  fails. If the index's own list has changed, it compares once more with the new list.
- **The address changes before the products do.** The test waits for the new
  products, not only for the new address.
- **10 products or fewer.** The grid does not ask for a second page. Such a
  filter is not a choice for LIST-04.
- **A price card with no products, or one that nearly every product fits.** Not a
  choice for LIST-02. The band from 0 is checked first. If no card is good, the whole
  case then skips with the numbers and says that the band from 0 passed. A band
  that is wrong is still a failure.
- **A product in a flash deal.** Its card can show the deal price. The test
  reads the price from the index, never from the card.
- **The AI model is busy (LIST-05).** The index's answer then has word matches
  only, while the page may show products found by meaning too. The case skips
  and gives the reason. "Busy" means the same here as in the search tests. An AI
  step that is broken, not busy, is a failure.
- **Only the page's own AI step is too slow (LIST-05).** The page then shows word
  matches only. So the word must have more than 10 **word** matches, or there is no
  second page to test. Every product shown is still in the index's answer.

## Research Questions Resolved

OQ-n = the n-th open question from `research.md`.

| OQ   | Answer | Lands in |
|------|--------|----------|
| OQ-1 | Both, as two steps: page 2 by itself, page 3 after a scroll. | FR-3, AC-4, AC-5 |
| OQ-2 | Yes. The grid hides repeats, so the test also looks for missing products. | FR-3, AC-6 |
| OQ-3 | Two checks: the grid follows the index's order, and the products' base prices go up or down. | FR-2, AC-2, AC-3 |
| OQ-4 | GUEST-44 uses a brand. LIST-04 uses the brand or colour with the most products, picked at run time. | FR-1, FR-6, FR-9, AC-1, AC-10 |
| OQ-5 | The band from 0 goes through the address. The filter panel is not tested here, because its button has a known fault (see Out of Scope). | FR-4, AC-8 |
| OQ-6 | Empty price cards: the owner asked on 2026-12-26 to fix them at once, outside this ticket. The dropped 0 band: a separate ticket. The owner has not answered that part yet, so it is the suggested answer. | Out of Scope |
| OQ-7 | Not needed for this ticket. LIST-03 uses the full listing, where both clear buttons lead to the same place. The question stays open for the owner. | FR-5, AC-9, Out of Scope |
| OQ-8 | One word from a product name, picked at run time. It must have more than 10 word matches, and at least one of the first 10 products of the full listing must not belong to it. The search tests must not use the same word. A busy AI model gives a skip. | FR-7, FR-9, AC-11 |
| OQ-9 | Deferred: it is a choice of files. | Open Questions |

## Open Questions

- **OQ-9** — do the cases go into the existing listing test file or a new one?
  `plan` decides.
- **OQ-10 (new)** — which deliberate fault proves each case (NFR-5), and how to
  do that without a full build for every case? `plan` decides.
- **OQ-11 (new)** — AC-5 needs the third page to stay away until the scroll. In
  a tall window the bottom of the list may be in view already, and then page 3
  loads by itself. `plan` picks a window size and says how it is checked.

## Acceptance Criteria Mapping

AC-n = the n-th check that proves the work is done. Each row has an example.

| ID   | Acceptance criterion | Maps to requirement |
|------|----------------------|---------------------|
| AC-1 | GUEST-44: after a tap on a brand, the address holds that brand, the grid shows products, the index says every one of them is of that brand, and a product of another brand that was visible before is gone. Example: tap `new-brand-4` → no `puma` product is left. | FR-1, FR-10 |
| AC-2 | GUEST-45: after "Low to High" and Confirm, the address holds the sort, the first two pages follow the index's order, and the products' sort prices never go down. Example: a product that sorts as 8 never stands after one that sorts as 12. With no sort at all, the price goes down 9 times in the first 20 products (staging, 2026-12-26), and the case fails. | FR-2 |
| AC-3 | LIST-01: the same for "High to Low": the sort prices never go up. Example: the product of 55,000,000,000 is first. | FR-2 |
| AC-4 | GUEST-46, step 1: with no scroll, products of the index's second page appear. Example: the 11th product shows on a page nobody touched. | FR-3 |
| AC-5 | GUEST-46, step 2: products of the index's third page are not there before the scroll, and appear after it. Example: the 21st product shows only after the scroll. | FR-3 |
| AC-6 | GUEST-46, step 3: across the three pages no visible product repeats, and none of the index's products is missing. A failure names the product. Example: "missing: `Aurelia-Skirt-361`". | FR-3, NFR-2 |
| AC-7 | LIST-02, tapped card: the guest taps a price card that holds products and leaves at least one of the first 10 products of the full listing outside. The grid shows products, and each one has its country price inside the band. Example: the card with 125 of 126 products is never tapped, because an ignored filter would look right there. With no good card, the whole case skips after AC-8 passed. | FR-4, FR-9 |
| AC-8 | LIST-02, band from 0: opened by its address, the grid shows products, and each one's country price is between 0 and the top of the band. Example: 0–10 shows the product of 0.03 and not one of 12. | FR-4 |
| AC-9 | LIST-03: a product visible on the full listing is hidden by the filter. After "Clear filters" it is visible again, and the address has no filter. | FR-5, FR-10 |
| AC-10 | LIST-04: with a filter and a price sort on, the address holds both. After a scroll, products of the second page appear. All visible products match the filter and follow the index's order for that filter and sort. | FR-6 |
| AC-11 | LIST-05: on the results page of a word, products beyond the first page appear, and every visible product is in the index's full answer for that word. The word has more than 10 word matches, is not a word of the search tests, and at least one of the first 10 products of the full listing does not belong to it. A busy AI model gives a skip with its reason; a broken one fails. Example: if page 2 forgot the word, products that do not belong to it would show, and the test names them. | FR-7, NFR-8 |
| AC-12 | LIST-06: a brand that the index answers with 200 and no products shows "No products found" and no card. No loading sign stays. "Clear filters" leads to a listing with products. | FR-8 |
| AC-13 | Brand, colour, price card and word come from the index during the run. Each choice can show the fault, as FR-9 says. A case skips only on a 200 answer with no good choice, and the skip gives the numbers. The one other skip is the busy AI of LIST-05. Any other answer fails and names the search backend. | FR-9, NFR-3, NFR-7 |
| AC-14 | Every check in the 9 cases has a plain message, and none is on a count. | NFR-1, NFR-2 |
| AC-15 | Each of the 9 cases was seen red once against a deliberate fault, for the reason that the fault gives, and no fault is in the final commit. Example: a grid that never loads page 3 turns AC-5 red with "page 3 did not load". | NFR-5 |
| AC-16 | The 9 cases sign in to nothing and leave only the small traces that NFR-4 lists. They pass, or skip as AC-13 allows, in one full run against staging, each inside 120 seconds. | NFR-4, NFR-6 |
| AC-17 | The backlog, the scenarios list and the coverage list show the 9 cases, and the "band from 0" fault is written as confirmed in the code. | FR-11 |

## Out of Scope

**Faults that research found:**

- The filter panel drops a price band that starts at 0 (`research.md > F-5`). It
  needs its own ticket.
- Price cards that hold no products (`research.md > F-6`). Fixed in the code on
  2026-12-26, outside this ticket.
- "Clear filters" on the featured page leads to all products (`research.md > F-7`).
  The owner must first say if that is wrong. Then it needs its own ticket.

**Cases for later:**

- The filter panel itself: chips, price slider, Reset.
- Removing a filter by a second tap on its chip.
- Two filters at once; size and category filters.
- The other sorts: best sellers, newest, oldest, name.
- Filter and sort on the featured, flash-deal and boutique pages.
- The empty state after a search typed on the listing page. It is a different
  piece of the app (`research.md > F-11`).
- Arabic, Turkish and Kurdish pages.
- Groups 2, 3, 4 and 6 of the backlog.
