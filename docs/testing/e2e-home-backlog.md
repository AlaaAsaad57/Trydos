# E2E backlog — missing cases, starting from the home page

Date: 2026-12-21. Branch: `development`.

This file lists the browser (e2e) cases that **no test proves yet**, starting
from the home page. They are split into 6 groups. We add **one group at a
time**, as one `_specs/` ticket each. When a group is done, mark its rows ✅ here
and add the new ids to `docs/testing/E2E_SCENARIOS.md`.

## How to use this file

1. Pick the next group (the order below is by risk).
2. Start one ticket for it. Only one ticket is open at a time.
3. Before you write a test, read `docs/claude/testing-rules.md`. For a red test,
   also read `docs/claude/e2e-known-causes.md`.
4. Re-check each case against the app code first. This list was made from the
   code on 2026-12-21. The app may have changed since.
5. When the group is done, set the status of its rows here.

## Rules every group follows

- **The search index is the source of truth for what the screen shows.** Home
  rows, listings and search read from Elasticsearch, not from the backend that
  took the write. Ask the index (or the app's own `/api/...` route) first, then
  check the screen against that answer.
- **The index lags a few seconds after a write.** A read straight after a write
  can show the old state. That is not a lost write.
- **No assertion on a count.** Check the thing by name or id: "the boutique
  `<slug>` is on the page", not "there are 20 boutiques".
- **Every assertion has a plain message.** Name the backend when a step calls
  one (core, gateway, search, chat, stories, comments, media).
- **Thin staging data skips, it does not fail.** Skip only when the index
  answers **200 with nothing in it**. Any other answer is a failure. GUEST-49
  shows the pattern.
- **Test accounts: Shopper A and Shopper B only.** Do not ask for new ones.
- **A red test is not yet a bug.** Confirm the bug in the app code first.
- **Open the app as `/sy-en/...`**, never `/gb-en/...`.

## Status marks

| Mark | Meaning |
|---|---|
| ⬜ | Not written yet. |
| 🟡 | In progress (ticket open). |
| ✅ | Written, and seen green on staging. |
| ⏭️ | Dropped. The Notes column says why. |

## Proposed test ids

The ids below are a proposal. Change them in the ticket if needed, but keep
them unique.

| Prefix | Group |
|---|---|
| `SRCH-01` … | Group 1 — Search from home |
| `CARD-01` … | Group 2 — Buy from a home card |
| `HOME-01` … | Group 3 — Home rows with real content |
| `HOME-20` … | Group 4 — Messages, dead links, error pages |
| `GUEST-44` … `GUEST-46`, then `LIST-01` … | Group 5 — From home into a listing (GUEST-44 to 46 are already reserved for filter, sort and paging) |
| `RTL-01` … | Group 6 — Home in Arabic |

The "Matrix row" column points to where the case was first found. These are
not test ids:
- ids with an `x` or a page letter (`SRCH-x22`, `VIEW-H7`) are rows in
  `docs/testing/e2e-coverage-matrix.md`;
- `W-n` ids are "Working cases" rows in
  `docs/production-readiness/01-home-and-discovery.md`.

## Order and size

| # | Group | Cases | Why this place in the order |
|---|---|---|---|
| 1 | Search from home (with search by meaning) | 17 | Search has 52 cases and only 5 are proved. Most shoppers start here. |
| 2 | Buy from a home card | 7 | Every add in the suite starts on the product page. Real shoppers add from cards. Money is involved. |
| 3 | Home rows with real content | 10 | Today the suite checks only "something is visible". |
| 4 | Messages, dead links, error pages | 7 | Guest-only, cheap and fast. |
| 5 | From home into a listing | 9 | Filter and sort had **0** proved cases. |
| 6 | Home in Arabic | 6 | Nothing past one page title is tested in ar / tr / ku. |

---

## Group 1 — Search from home

**Written** in `tests/e2e/search.live.spec.ts` (work item
`e2e-search-from-home`, 2026-12-23). The text below is the plan from before the
work. What changed since: the header has 15 values, not 6
(`services/elastic/meaningOutcome.ts`), and SRCH-17 is a check on every call to
a search route, not a case. The cases as they run today are in
`docs/testing/E2E_SCENARIOS.md`.

**What a shopper does:** taps the search icon on `/sy-en`, types a word, and
either taps a result or presses Enter.

**Today:** GUEST-03 only checks that at least one result link shows. QA-01 and
QA-02 search for the QA product. No test submits a search, taps a result, or
uses the history.

**Useful facts:**
- The icon is `searchIcon_mainPage`; the box is `#search-element`
  (`tests/e2e/selectors.ts`, `search`).
- Enter sends the shopper to `/filters?search=<word>` (the key is `search`,
  not `query`).
- **Search history is stored on the server** (`/api/search/history`, kept in
  Elasticsearch, soft delete with `is_deleted`). The coverage matrix still says
  localStorage. That is out of date. History loads only after the guest has a
  user id, so wait for the guest to exist.
- The server stores a history word trimmed and in lower case.
- A word typed with more than one word goes through the AI analyzer (Gemini).
  It can fail or be slow. The search must then still run on the raw text.

**Data to use — never a fixed word.** Staging stock changes every day. A fixed
word ("dress") makes the test a statement about today's stock, not about the
search. So each test takes its word **from the index, at run time**:

1. Ask the index for products that a guest in `sy` can see, with no word:
   `/api/products/searchInCatalog?limit=20` (or the featured answer).
2. Pick one product. Take one word from its name: a word of 4 or more letters,
   with no digits. That product is the **anchor**.
3. Search for that word in the app.
4. Check that the **anchor product** is in the results, by id or by name.
   Do not check that the results are equal to some list.

If step 1 answers 200 with no products, the test skips (staging is empty). Any
other answer is a failure that names the search backend.

```
index (no word) ──► product "Linen Summer Shirt" (id 4812)
                       │
                       └─ word = "linen"
app search "linen" ──► is product 4812 in the results?  ✅ / ❌
```

**Why "the anchor is in the results", and not "the results equal the index":**
the overlay does not call `/api/products/searchInCatalog`. It calls the Server
Action `GetSearchData` (`serverRequests/Search.ts`). That reader can rank or
trim differently, so a full-list match would fail for the wrong reason.

**For a word with no results (SRCH-09):** build a random word (for example
`zqxj` + the run time), and ask the index first. It must answer 200 with no
products. Only then check the empty state on screen.

**Checked on staging (2026-12-21, `new-trydosv3.ramaaz.dev`):**
- `/api/products/searchInCatalog?limit=20` with no word answers 200 with 20
  products. So step 1 works.
- The anchor method found its anchor **6 of 6** times (for example product 61
  "Vintage Paisley Sweater" → word "Vintage" → 7 results, 61 among them).

**Search by meaning is on for every shopper.** So a search can return products
that do not hold the word. "The anchor is in the results" still holds; "every
result holds the word" does not. Search by meaning has its own cases below
(SRCH-13 to SRCH-17).

| Id | Case | What to check | Matrix row | Status |
|---|---|---|---|---|
| SRCH-01 | Enter submits the search | The address becomes `/sy-en/filters?search=<word>`. The listing box holds the word. The anchor product is on the grid. | SRCH-x22, SRCH-x43 | ✅ |
| SRCH-02 | The "Search" button with the total opens the results | The overlay closes. The address and the grid are the same as in SRCH-01. | SRCH-x23 | ✅ |
| SRCH-03 | Tapping a product result opens that product | The product page shows the same name as the result row. The overlay is closed. | SRCH-x4 | ✅ |
| SRCH-04 | A tapped search is saved in the history | Re-open the search. The word is at the top of "Recent searches", in lower case. The server list (`/api/search/history`) holds it once. | SRCH-x5, SRCH-x14 | ✅ |
| SRCH-05 | Tapping a history word runs that search again | The box holds the word, and results show. | SRCH-x15 | ✅ |
| SRCH-06 | Removing one history word | The word leaves the row at once. After a reload it is still gone, and the server list no longer holds it. | SRCH-x16 | ✅ |
| SRCH-07 | "Clear All" in the full history list | The row is empty. After a reload it is still empty, for this guest. | SRCH-x17 | ✅ |
| SRCH-08 | Popular searches row | The row shows the words `/api/products/popular-search` returns. Tapping one fills the box. | SRCH-x18, SRCH-x19 | ✅ |
| SRCH-09 | A word with no results | Use a random word the index answers with no products. The "Search" button is hidden, and "Reset" shows. | SRCH-x28 | ✅ |
| SRCH-10 | Reset and the X clear the box | "Reset" empties the word and the chips. The first X empties the word; the second X closes the overlay. | SRCH-x25, SRCH-x26 | ✅ |
| SRCH-11 | A brand / category / boutique chip narrows the search | Take the chip from the anchor product (its brand, category or boutique). After the chip tap, the anchor is still in the results, and the Enter address holds the chip. | SRCH-x7, SRCH-x8 | ✅ |
| SRCH-12 | A two-word search answers whatever the text analyzer did | The analyzer (it reads colour and size out of the text) uses the same free model, so it can also get a 429. It runs on the server, so a browser route stub cannot force it. So: search two words from the anchor's name, and check that the anchor is in the results. That must hold when the analyzer works, and when it is busy. | SRCH-x32, SRCH-x33 | ✅ |

### Search by meaning (SRCH-13 to SRCH-17)

**What it is:** the app turns the search text into a vector (a list of numbers
that stands for its meaning) with a free AI model. Then it finds the products
whose vectors are close. A product found this way has `found_by_meaning: true`
in the answer, and its card shows the AI mark (`data-pw="found-by-meaning"`).
See `docs/search-by-meaning-decisions.md`.

**The problem: the model is free, so it can answer 429 (too many requests).**
The app then runs the word search alone (decision 7). That is correct
behaviour, and **it must not fail the test**.

**But today the test cannot see why meaning found nothing.** Real case from
staging, 2026-12-21:

| Search text | Results | Found by meaning |
|---|---|---|
| `Vintage Paisley Sweater` | 9 | 61 (the sweater itself) |
| `warm knitted top` | 41 | 5, 61, 133, 245 (none hold the words) |
| `something to tell the time` | 50 | **none** |

The last row can mean three things: the model answered 429, the 1.5 s
deadline passed, or meaning ran and found nothing close enough. The answer has
no field and no header that tells them apart.

**Needed first (one small app change, in this group's ticket — approved by
the owner on 2026-12-21):** the search answer says what happened to the
meaning step, in a response header:

```
x-search-meaning: used
x-search-meaning: skipped-quota        ← the model answered 429
x-search-meaning: skipped-deadline     ← over 1.5 s
x-search-meaning: skipped-limit        ← over 20 new texts a minute for this caller
x-search-meaning: skipped-recent-failure
x-search-meaning: failed               ← no key, refused, or a bad vector
```

The header names no technology (no model or vendor name), so it follows the
stack-agnostic rule. The values come from `TextVectorSkipped.reason` and
`EmbeddingError.kind` (`services/elastic/semanticTextSearch.ts`,
`utils/server/imageEmbedding.ts`). The header goes on
`/api/products/searchInCatalog` and `/api/products/featured`.

**How each test reads the header:**

```
x-search-meaning: used              → check the meaning result      ✅ / ❌
x-search-meaning: skipped-quota     ┐
               … skipped-deadline   ├→ the word results must still be
               … skipped-limit      │  there (check them) → then skip the
               … skipped-recent-failure ┘  meaning part, with the reason
x-search-meaning: failed            → fail: the model refused for a reason
                                      that is not "busy" (no key, bad answer)
no header                           → fail: the signal is gone
```

So a 429 night gives a **skip with the reason "the model was busy (429)"**,
never a red test. A real break (no key, the meaning step removed) stays red.

**Why not "skip when no product is found by meaning"?** Then a broken meaning
step would skip every night, and nobody would see it.

**Why the vector cache helps the overlay test:** the app keeps a text's vector
in Redis for 24 hours. So the test first asks the API for a text. If the
header says `used`, the vector is now in Redis. The search overlay then reads
it from Redis and does not call the model, so it cannot get a 429. The overlay
uses a Server Action, which has no header the test can read, so this order
matters.

**The anchor for meaning:** search the anchor's **full name**. Its own vector
is the closest, so the anchor comes back with `found_by_meaning: true`
(product 61 and 213 did on staging). About 1 in 4 products has no vector yet
(96 of 131 on 2026-12-12). So try up to 5 anchors, and fail only if none of
them is marked while the header says `used`.

| Id | Case | What to check | Matrix row | Status |
|---|---|---|---|---|
| SRCH-13 | The search answer says what the meaning step did | `x-search-meaning` is present, and its value is one of the list above. Needs the app change. | — | ✅ |
| SRCH-14 | A full product name finds that product by meaning | With `used`: the anchor has `found_by_meaning: true`. With a `skipped-*` value: the anchor is still found by words, then skip with the reason. | — | ✅ |
| SRCH-15 | The AI mark shows on the listing card | Open `/sy-en/filters?search=<full name>` after SRCH-14 said `used`. The anchor's card has `found-by-meaning`. A product the API did not mark has no mark. | — | ✅ |
| SRCH-16 | The AI mark shows in the search overlay | Type the same text in the overlay (the vector is now in Redis). The anchor's row has the mark. | — | ✅ |
| SRCH-17 | A 429 never breaks the search | Whenever the header is `skipped-quota`, the answer is still 200 and holds the word results. This check runs in every search test, not in its own test. | — | ✅ |

**Out of this group:** voice search and image search (they need a microphone or
a file picker; plan them later on their own). Arabic search is in Group 6.

---

## Group 2 — Buy from a home card

**What a shopper does:** sees a product card on the home page and taps its
"Buy" corner, without opening the product page.

**Today:** no test presses a card's Buy corner. Every add in BUY-01 to BUY-07
starts on the product page.

**Useful facts:**
- The card's Buy corner is `data-pw="buy-button"`
  (`components/ServerWrapper/ProductWrapper/ProductButtonWrapper.tsx`). It
  calls `preventDefault`, so the tap must **not** open the product page.
- The add itself happens in the sheet; its button is `data-pw="add-to-bag"`.
- Pick a product that is in stock for `sy`. Reuse the stock rules in
  `tests/e2e/actions/cart.ts`.
- Leave the bag empty at the end of each test.

| Id | Case | What to check | Matrix row | Status |
|---|---|---|---|---|
| CARD-01 | Buy corner on a featured card opens the sheet for that product | The sheet shows the same product name as the card. The address stays on home. | ATC-x9, ATC-x18 | ⬜ |
| CARD-02 | Adding from that sheet puts the product in the bag | The cart backend's bag holds the product id. The bag drawer shows its name. | ATC-x9 | ⬜ |
| CARD-03 | Buy corner on a flash-deal card | Same checks as CARD-01 and CARD-02. Skip only when the index answers 200 with no flash deal. | ATC-x10 | ⬜ |
| CARD-04 | Buy corner on a recommended card | Same checks as CARD-01 and CARD-02. | ATC-x11 | ⬜ |
| CARD-05 | Buy corner on a category page card (`/categories/<slug>`) | Same checks. | ATC-x12 | ⬜ |
| CARD-06 | Adding from a card keeps the home scroll place | The page is at the same scroll position after the sheet closes. | ATC-x19 | ⬜ |
| CARD-07 | A signed-in Shopper A adds from a card | The core backend's bag holds the product, not only the gateway's. | ATC-x9 | ⬜ |

---

## Group 3 — Home rows with real content

**What a shopper does:** opens `/sy-en` and scrolls down the page.

**Today:** "the home page renders" and GUEST-04 check only that the first card
is visible. GUEST-42 checks the first boutique and a scroll. Nothing checks the
flash-deal row or the recommended row on the home page.

**Useful facts:**
- Rows are cached for up to 60 seconds (`HOMEPAGE_CACHE_SECONDS`). Compare the
  screen with the app's own routes (`/api/products/featured`,
  `/api/products/recomended`), which read the same cache.
- A row with no products is **not drawn at all** (`rowHasProducts` in
  `components/Home/CategoryHomeView.tsx`).
- The recommended row shows only after the **second** boutique. A country with
  fewer than 2 boutiques has no recommended row.
- Each boutique card has `id="boutique-<slug>"`.

| Id | Case | What to check | Matrix row | Status |
|---|---|---|---|---|
| HOME-01 | Featured row shows the index's featured products | Each card's product id is in the featured answer. Each card has a name, a price in the `sy` currency, and a picture that loads. | VIEW-H7 | ⬜ |
| HOME-02 | Featured row header leads to `/featured` | The address becomes `/sy-en/featured...` and the listing shows. | — | ⬜ |
| HOME-03 | Flash-deal row is drawn only when deals exist | If the index has deals: the row shows them, and its header leads to `/flashDeals`. If it answers 200 with none: the row is absent (not an empty box). | VIEW-H8 | ⬜ |
| HOME-04 | A boutique banner opens that boutique | The address holds the boutique slug, and the boutique page shows its name. | VIEW-H5, W-10 | ⬜ |
| HOME-05 | Scrolling loads the next boutiques | A boutique slug that was **not** on the page before the scroll is on it after. | VIEW-H5 | ⬜ |
| HOME-06 | A boutique's category tile opens a listing inside that boutique | The listing address holds the boutique and the category. | W-10 | ⬜ |
| HOME-07 | Recommended row shows after the second boutique | The row is drawn below boutique 2, and each card's id is in the recommended answer. | VIEW-H9 | ⬜ |
| HOME-08 | Recommended "Show More" adds new products | At least one product id appears that was not shown before the tap. No product shows twice. | W-12 | ⬜ |
| HOME-09 | Signed-in home shows the shopper's own recommendations | For Shopper A, the row matches the recommended answer for Shopper A's id, not the guest "cold start" list. | VIEW-H15, W-12 | ⬜ |
| HOME-10 | No QA shop on any home row, for a signed-in shopper too | No card, banner or tile links to a `trydos-qa-` slug. QA-09a checks only the guest. | W-13 | ⬜ |

---

## Group 4 — Messages, dead links, error pages

**What a shopper does:** opens an old or broken link.

**Today:** no browser test opens the 404 page, the error page, or a home
message link.

**Useful facts:**
- `components/Home/index.tsx` reads `?message=`. It knows `product_not_found`
  and `boutique_not_found`, shows a toast, and removes `message` from the
  address. An unknown value is removed with no toast.
- Old `?mainCategory=` links are **not** redirected. They show the plain home
  page on purpose (D-14).
- A category slug with a bad shape (symbols, more than 64 characters) gives a
  404. A slug with a good shape that does not exist gives an almost empty page,
  on purpose.

| Id | Case | What to check | Matrix row | Status |
|---|---|---|---|---|
| HOME-20 | `?message=product_not_found` | The "Product not found" toast shows, and the address no longer holds `message`. | W-17 | ⬜ |
| HOME-21 | `?message=boutique_not_found` | The "Boutique not found" toast shows, and `message` leaves the address. | W-18 | ⬜ |
| HOME-22 | An unknown `?message=` value | No toast. `message` leaves the address. | W-18 | ⬜ |
| HOME-23 | A dead product link | `/sy-en/products/<id that does not exist>` lands on home with the "Product not found" toast. | VIEW-P16 | ⬜ |
| HOME-24 | An old `?mainCategory=` link | The plain home page shows, with no error. | VIEW-H17 | ⬜ |
| HOME-25 | A category slug with a bad shape | The 404 page shows, with a way back to home. | VIEW-C4 | ⬜ |
| HOME-26 | A category page opened directly (cold load) | `/sy-en/categories/<real slug>` shows that category marked open, and its products belong to it in the index. | VIEW-C2, VIEW-C5 | ⬜ |

---

## Group 5 — From home into a listing (filter, sort, paging)

**Written** in `tests/e2e/listings.live.spec.ts` (work item
`e2e-listing-filter-sort-paging`, 2026-12-26). The text below is the plan from
before the work. The cases as they run today are in
`docs/testing/E2E_SCENARIOS.md`.

**What a shopper does:** goes from home to a listing (featured, a category, a
search), then filters, sorts and scrolls.

**Before this group:** no test filtered, sorted or paged.

**Useful facts:**
- **Price sort has a known gap.** The sort uses the root `offered_price`, but
  the card shows the country's price. A strict "each price ≥ the one before"
  check can go red for this reason. Read the price the index sorted by, and
  confirm the cause in the code before you call it an app bug.
- A change of a query value must refetch the grid. `staleTimes.dynamic` can
  reuse an old page for a `?query=` change. A test that changes a filter must
  check the **new** products, not only the new address.

| Id | Case | What to check | Matrix row | Status |
|---|---|---|---|---|
| GUEST-44 | A filter narrows the grid | After a brand (or colour) filter, each product on the grid matches it in the index. The address holds the filter in its path (for example `/filters/brands/<slug>`). | FLT-x17, FLT-x18 | ✅ |
| GUEST-45 | Sort by price, low to high | The grid order is the index's order for that sort. Read the sort field from the index; see the price-sort gap above. | SORT-x9 | ✅ |
| GUEST-46 | Scrolling loads page 2 | A product id that was not on page 1 appears. No product shows twice. | VIEW-L6 | ✅ |
| LIST-01 | Sort by price, high to low | Same as GUEST-45, reversed. | SORT-x10 | ✅ |
| LIST-02 | A price band filter | Each product's price is inside the band. Include a band that starts at 0. | FLT-x12, FLT-x18 | ✅ |
| LIST-03 | Removing a filter brings the full grid back | A product that the filter hid is back on the grid. | FLT-x17 | ✅ |
| LIST-04 | Filter + sort + page together | Page 2 still holds only products that match the filter, in sort order. | SRCH-x48 | ✅ |
| LIST-05 | A search listing keeps the word on page 2 | Page 2 products still match the word (`search_text` kept). | SRCH-x48 | ✅ |
| LIST-06 | A listing with no products | The empty state shows, not a blank grid or a spinner that never stops. | VIEW-L4 | ✅ |

---

## Group 6 — Home in Arabic

**What a shopper does:** opens `/sy-ar` and uses the home page in Arabic.

**Today:** only one page title is tested in Arabic. Every other test runs in
English.

**Useful facts:**
- `ar` and `ku` are right-to-left. The category bar scrolls the other way.
- The coverage matrix said `dir` was commented out in
  `app/(client)/[lang]/layout.tsx`. Re-check this in the code before you write
  RTL-01.
- Text in Arabic must come from `public/translations/translations.ar.js`.
  Compare with the file, not with a string typed into the test.
- Git Bash `curl` breaks Arabic text. Use Node `fetch` in any helper.

| Id | Case | What to check | Matrix row | Status |
|---|---|---|---|---|
| RTL-01 | The page is right-to-left | `<html>` (or the app root) has `dir="rtl"` and `lang="ar"`. | LOC-x13 | ⬜ |
| RTL-02 | Home rows show Arabic names | Category bar names and row headers match the Arabic translations. | — | ⬜ |
| RTL-03 | The category bar scrolls the right way | The scroll arrow moves the bar in the RTL direction. | W-6 | ⬜ |
| RTL-04 | An Arabic search finds products | Same anchor method as Group 1: take an Arabic word from an anchor product's Arabic name, search it, and find the anchor. Use Node `fetch`, not `curl`. | SRCH-x35 | ⬜ |
| RTL-05 | Search labels are in Arabic | The placeholder and the buttons match the Arabic translations. | SRCH-x37 | ⬜ |
| RTL-06 | A product opened from Arabic home keeps Arabic | The product page is in Arabic and `dir="rtl"`. | VIEW-P19 | ⬜ |

---

## Not in this backlog (on purpose)

- `/demo`, `/loginDemo`, `simulateUser` and `app/api/auth/simulate`: out of
  test scope.
- Voice search and image search: they need their own plan.
- Payments other than cash on delivery, seller orders, and the product editor:
  large gaps, but they do not start from the home page. Plan them in a second
  backlog.
