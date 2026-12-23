---
ticket: e2e-search-from-home
stage: plan
mode: standard
status: complete
owner: developer
updated: 2026-12-23
links:
  clickup:
  github:
---

# Plan — e2e-search-from-home

> Decide the approach before changing code. Plan only — no implementation here.

> **In short**
> - What changes: the search box uses the listing page's own "words OR meaning" query, two routes say what the meaning step did, test searches get a mark, and 16 browser tests watch it all.
> - Why: one shared query means the number on the "Search" button and the listing page count the same way.
> - What you will see: close-in-meaning products first in the box, no test checkbox, and red nights that name the broken part.
> - Main risk: every new text typed in the box now asks the free AI model, so staging can see more "too many requests" (429) answers.
> - Changed after four reviews: all 46 findings are handled. The table "What changed after the reviews" says where.
> - Next: `review`, the gate where the owner reads this plan and approves it, or sends it back.

## Approach

**The box borrows the listing's search; it does not get a third one.** Today the
box has two separate searches: words, or meaning. It shows one or the other
(`serverRequests/Search.tsx:152-193`). The listing page already joins both in
one query: "matches the words OR is in the meaning list"
(`services/elastic/helpers.ts:1483-1490`).

```
you type "red dress" in the box
   │
   ├─ text analyser (colour, size) ─┐   both start together
   └─ vector ► meaning list (≤ 19)  ┤
                                    ▼
              ONE query: words OR meaning list
              sort: meaning rank ► words score ► id
                                    │
              refused? ─► same query, words only (FND-12)
              slow or busy? ─► an error, as today (FND-36)
                                    │
        cards, total and chips all come from this one answer
```

Why this way:

- **The total is exact (FR-4, "count words and meaning together").** Elasticsearch
  (ES, the search index) counts each product once. We add no numbers by hand.
- **The rejected way: run both searches and join them in code.** Each search
  returns 20 cards, so the joined total and the chips would be guesses.

Three rules complete the picture:

- **The list is short.** The search asks for 200 products, then keeps those at
  least 0.05 closer than the 20th one. So the list has 19 products at most (or
  every product found, when fewer than 20 come back). The first 20 cards always
  have room for a word match (FND-9).
- **The colour and size narrow the words part only**, as on the listing page
  (`textMatch`). Example: "red dress" keeps a product that is close in meaning
  but has no stored colour. Colours the shopper picked as chips still filter
  everything (FND-1).
- **A refused query never empties the box.** If the index refuses the joined query
  (status 400 or 500), the box runs once more with words only: no list, no sort
  script. It reports `failed-search` and shows the red note (FND-12).
- **A slow or busy index gets no second try.** That means a timeout, a lost
  connection, or status 429, 502, 503 or 504. The first query can wait 8 seconds,
  and the index client already sends a 502, 503 or 504 three times by itself. A
  second try would double the wait and the load. So the box shows its error, as a
  failed word search does today (FND-36).

**The three open questions from the spec** (OQ-n = open question n):

| Question | Answer |
|---|---|
| OQ-10: which lane, which file? | One new file, `tests/e2e/search.live.spec.ts`, in the solo lane (the lane for throwaway guests, 2 workers). All cases sit in one file, so they run one after another. |
| OQ-12: how does the test app mark its searches? | Two signs, and both must be there. (1) A server-only variable, `SEARCH_LOG_TEST_MARK`. Its value is the address of the test app, `127.0.0.1:3100`. Only `childEnv()` in `tests/e2e/harness/server.ts` sets it. That function builds the environment of the app the suite starts. (2) The request itself came to that same address (its `Host` header). `logSearchTerm`, the one function that writes every search to the log, then adds `is_test: true`. So if the variable gets onto a deployed server by mistake, it marks nothing there, and the server writes one error line about it (FND-13). |
| OQ-13: how does the box merge, count, and get measured? | One query, as in the picture. A sort script puts the meaning list first, in its own order. The script text never changes. The list goes beside it, as `params` (id → place in the list). So the index compiles the script once, not once per search (FND-5, FND-22). The ids become text in `params`, so the script turns the product id into text before it looks it up (FND-35). Backup without a script: one fixed high score per id, then sort by score, as today (FND-37). Speed: see "Validation strategy". |

**Where the header value comes from.** The search function gets an optional
callback, `onMeaning(value)`. The two routes pass it and set the header. The
answer body does not change on a good answer, and a failed search can still send
a header.

## Steps

T-n = step n of the plan.

1. **T-1 — Check the search index first (read only).** This machine could not
   reach the staging index on 2026-12-23 (`ConnectionError`), so these points are
   not proved yet. Use the usual tunnel. Check:
   - (a) the search log accepts a new field `is_test` **and can search on it**.
     Accepting is not enough: some mappings store a field and never index it
     (FND-14). There is a good sign: `is_deleted` was added to the same log the
     same way, and today's history already filters on it;
   - (b) how `user_agent` is mapped (see "Findings");
   - (c) the sort script on `id` runs on the catalogue index, in its final form:
     fixed text, list in `params`. Run it with 20 different lists and one word
     that matches many products. Check the **order** too: the first products must
     be the list, in the order of the list. A wrong lookup gives no error, only a
     wrong order (FND-35);
   - (d) the backup without a script (OQ-13) gives the same order.
   If (c) fails and (d) works, use the backup and write it in `implement.md`. If
   (a) fails, or (c) and (d) both fail, stop and return to `plan`.
2. **T-2 — Write the speed script and pick its 12 texts**, outside the
   repository. Nothing is measured yet: both builds are measured on the same day,
   at T-11 (FND-21).
3. **T-3 — Test searches out of "Popular searches".** Write the tests, see them
   red, then:
   - `logSearchTerm` writes `is_test: true` when both signs of OQ-12 are there;
   - when the variable is set and the address is another one, it marks nothing
     and logs one error line per server start;
   - `getPopularSearchTerms` skips `is_test: true`;
   - `getTopSearchTerms` skips them too. It builds the public search sitemap (the
     page list for search engines) from the top 100 words of the same log
     (FND-11);
   - the "already logged?" lookup of an unmarked search ignores test rows, so a
     test row can never hide a real search;
   - `listSearchHistory` does not change, so the guest still sees the word.
4. **T-4 — One value per outcome.**
   - New file `services/elastic/meaningOutcome.ts`: the header name, the 15
     values from FR-6 (the header table in the spec), which ones mean "busy",
     and `isMeaningUnavailable(value)`. It has no server import, so the box and
     the browser tests can use it too.
   - `TextVectorSkipped` (the error for "we did not ask the model") gets two new
     reasons: `limiter-down` and `recent-quota`. The 60-second failure memory
     now remembers if the failure was a 429.
   - `embedSearchText` tries two AI keys. If only one of them was "busy", it
     throws the **other** error. Today "key 1 refused, key 2 busy" reports busy
     and hides the real break.
   - `meaningOutcomeOfError(error)` in `semanticTextSearch.ts` turns an error
     into a value. Only the 15 fixed values can reach the header, never an error
     text (FND-17).
   - `searchTextVector` turns the text into small letters, for the saved vector
     and for the model. "Dress" and "dress" then make one AI call (FND-26, owner
     2026-12-23). The listing page uses the same function, so it changes too.
   - A model that hangs gives `skipped-deadline`, and the browser test skips with
     that reason. The owner chose this on 2026-12-23 (FND-3). `failed-timeout`
     stays in the table for the rare case where the AI call ends first.
   - `services/elastic/errorSummary.ts` also gets `publicAnalysis`: what
     `isAnalyzed` (a debug field in the search answers) may tell the client. It
     keeps the found name, colour and size. It drops the AI model name. An error
     becomes one sentence: "The text could not be analysed." The full error stays in
     the server log. Both callers of the analyser use it (FND-33, owner
     2026-12-23).
5. **T-5 — The two routes send the header.** `getProductsAndFiltersFromElastic`
   takes `onMeaning`.
   - `used` needs proof. When `onMeaning` is given, the query also counts the
     products of the meaning list that are in the answer (one small
     aggregation, `meaning_matches`). More than 0 → `used`. 0 →
     `used-none-close`. A product that the words found too also counts as "added
     by meaning". The AI mark follows the same rule (FND-10).
   - Only the two routes give `onMeaning`, and they always ask for counts. The
     web grid's later pages (`noFilters`) give none, so they get no extra work
     (FND-25).
   - After a snapshot reopen, the value comes from the rerun.
   - The 500 answers of both routes get one neutral sentence in `error`:
     "Search is not available now." No technology name, no raw error, no filters
     inside the text. `appliedFilters` stays (FND-18, owner 2026-12-23). The full
     error still goes to the server log.
   - Before the search starts, the route holds `skipped-no-text` (no usable
     text) or `failed-search` (text, but no answer yet). So an error answer
     never says `used`.
6. **T-6 — The box.** In `GetSearchData` (the server function behind the box):
   - remove the `semantic` input;
   - start the analyser and the meaning list together;
   - give the analyser's colour and size to `textMatch`, in the main and in the
     related-category conditions (FND-1). `applied` then holds only what the
     shopper chose;
   - send the one query with the rank sort. With no meaning list, send no script;
   - when the index **refuses the query** (status 400 or 500) and there is a meaning
     list, run once more with words only and report `failed-search` (FND-12). No
     second try after 429, 502, 503, 504, a timeout or a lost connection (FND-36);
   - give the meaning list search and the photo search 1.5 s and **one try** each
     (`requestTimeout: 1500`, `maxRetries: 0`). Without the second setting, the
     client tries 2 more times after a lost connection, and the box could wait 3 to 6
     seconds (FND-41). No list → words only and `failed-search`. No photos → the
     first photo;
   - when no try works, throw one fixed sentence, "Search failed", without the
     index's own message. `GetSearchSuggestion` (the grey completion text) logs in
     the short form too, without the typed words (FND-16);
   - put `found_by_meaning` only on products in the meaning list;
   - ask for the sub-category chips inside the same query, not in a second one.
     The listing already does this. The second query would not know the meaning
     list, so its chips would be wrong;
   - pick each card's photo by meaning, as the listing does. Without a meaning
     list, the analyser's colour picks the photo, as today;
   - return `colorSearched`: true when meaning or a colour picked the photos. The
     product link then opens on the colour of the card's photo (FND-2);
   - when `noProducts` is true ("Load More" and the first open), ask for 0
     products, no sort and no photos. Total and chips stay the same (FND-23);
   - log errors in the listing's short form (`errorSummary`): never the shopper's
     words, never the raw error. Do not log an expected skip (FND-16). One
     exception: when the text analyser fails, log its own error text, as the listing
     page does. The short form of a plain text would be empty (FND-39). Our code puts
     no shopper words into that text. For a refusal that is not a 429, it holds up to
     200 characters from the AI service, which we do not control. Only the server log
     gets them, the same as today (FND-43);
   - return `meaning: <value>`.
   In QA mode (the test-only view that shows the QA shop), the meaning list must
   see QA products too, so `buildMeaningListQuery` gets `qaView`. It is `false` by
   default, and its value comes only from `qaMode()` (FND-19).
7. **T-7 — The box on screen.** Remove the checkbox, its saved browser setting
   and its label in ar, tr and ku. Keep the red note. Show it only when
   `isMeaningUnavailable(value)` is true. The link colour reads `colorSearched` from
   the answer, not `searchMethod` (FND-2).
8. **T-8 — Delete what has no caller after T-6:** `semanticTextSearch`,
   `buildTextKnnQuery`, `buildNoiseFloorQuery`, `withPhotoMatches`,
   `getChildrenAndGrandchildren`, and their tests. Search for callers first.
9. **T-9 — Test labels** (`data-pw`, the hook a browser test uses to find an
   element): `search-history-remove`, `search-history-row`,
   `search-history-row-remove`, `category-result`. The category chip also gets
   `data-id="<slug>"`, as the home category bar has.
10. **T-10 — The browser tests** (see "How the browser tests stay honest").
11. **T-11 — Docs, then the speed check** on both builds.

## How the browser tests stay honest

- **One text for the whole file.** The first case that needs one asks
  `/api/products/searchInCatalog` for 20 products and picks an anchor (a product
  that must be found). Its name must be 90 characters or shorter, because the box
  takes no more, and no other product in that answer may have the same name. Then
  the case looks for a **good text** for it.
- **A good text is proved, not guessed** (FND-30). The box shows 20 cards at most, and
  the first 19 can be meaning products. So a text is good only when the route's
  answer shows one of these:
  - 20 products or fewer, the anchor is one of them, and the AI was not busy; or
  - the anchor is the **first** product. Then it is card 20 in the box at the latest,
    also when meaning comes back later.
- **The order of the tries:** first up to 5 single words of the anchor's name. A single
  word never goes to the text analyser. Then up to 5 full names, each of another
  product. That product becomes the anchor when its name is good. The analyser can
  cut "Red Cotton Dress" to "dress" plus red. Such a name is simply not good, and
  the next one is tried.
- **When no text is good, look at why** (FND-42).
  - Did a busy AI stop at least one text? That means: 20 products or fewer, the
    anchor is one of them but not the first, and the header holds a busy value
    (`skipped-quota`, `skipped-deadline`, `skipped-limit` or
    `skipped-recent-quota`). Then the cases that need a good text skip, and the
    reason names that value. NFR-3 asks for this: a busy AI gives a skip, never a red.
  - In every other case the test fails. The message names the search backend and
    lists each text, how many products it found, and the place of the anchor. So the
    reader sees if search is broken or if the test data is too wide.
  - AC-29 allows a skip only when the index has no products. NFR-3 and AC-27 add the
    busy skip, and nothing else does.
- **SRCH-12 needs two words, and picks its own product** (FND-30). A usable word is
  not a colour or a size of **any** product in the first answer. So "red" is left out
  also when "Red Cotton Dress" itself has no stored red.
  - Take products whose name has two usable words or more. Skip over the others.
  - Try 3 pairs at most, each from another product when there are enough. When a pair
    does not find its product, go to the next one.
  - Ask the route for 100 products from the start, so the same text never goes twice.
  - The case passes when a pair finds its product. The box must show that product
    too, when the pair is a good text. When no pair finds its product, the case fails
    and lists the pairs. When no product has two usable words, it fails and says that
    the test data is the reason.
- **Few new texts.** SRCH-14 uses the same 5 full names and reads the saved answers.
  So one run sends 13 new texts at most (5 words, 5 names, 3 pairs). The limit is
  20 a minute for all test guests together (FND-28).
- **The texts survive a red case.** After a red case, Playwright (the browser test
  tool) starts a new process and forgets its variables. So each text, its
  answer (header value, number of products, place of the anchor) and the anchor go into one small file in the run's output folder,
  `tests/e2e/.artifacts`. The next case reads the file and does not ask the
  route again (FND-7). The file holds no token and no personal data.
- **A skip for a slow AI is easy to see.** The report line of a skipped case holds
  the exact value, for example `skipped-deadline`. Many nights in a row with that
  value mean that the model hangs.
- **Each text goes to the route once.** After a busy answer, the app remembers
  the failure for 60 s. Asking again could give `skipped-recent-failure`, which
  is red by the spec. So no case asks again after a busy answer (FND-29). SRCH-15 is
  the one exception: it asks again only after `used`, to prove the vector is saved.
- **Each guest has its own browser name** (`…trydos-qa-<token>` at the end of
  the user agent). The log skips a word when 2 of 3 match: user, address,
  browser. All test guests share one address and one browser. Without this, a
  second guest's word might never reach their history.
- **History is read from inside the page**, with `sendWithRenewal`
  (`tests/e2e/harness/credentialRetry.ts`). Node does not send the `Secure`
  cookie over plain `http`, and the token lives 60 seconds.
- **SRCH-08 compares with the answer the page itself got**, not with a second
  call. The popular list can change between two calls.
- **SRCH-11 picks a chip from the route's category tree** whose branch holds the
  anchor's category.
- **SRCH-13 and SRCH-17 share one helper.** Every route call checks the header.
  SRCH-13 also has its own case; SRCH-17 has none, as the spec says.

## Files to change

What each file is for, app first.

**App**

- `services/elastic/meaningOutcome.ts` — **new**. The header name, the values and the two small rules.
- `services/elastic/semanticTextSearch.ts` — new skip reasons, failure memory with the 429 mark, small letters, `meaningOutcomeOfError`, `qaView` on the meaning list, dead code out.
- `utils/server/imageEmbedding.ts` — which of two key errors to report.
- `services/elastic/elasticSearch.ts` — `onMeaning`, the count that proves `used`, and the clean `isAnalyzed`.
- `services/elastic/helpers.ts` — the test mark, the popular filter, the lookup rule, the rank sort; `getChildrenAndGrandchildren` out.
- `services/elastic/sitemap.service.ts` — the sitemap words skip test searches.
- `services/elastic/errorSummary.ts` — **new**. `errorSummary` moves here from `elasticSearch.ts`, so the box can use it. `publicAnalysis` lives here too. Not into `utils/serverErrorReporter.ts`: many unit tests replace that file with a stand-in that has no `errorSummary`.
- `app/api/products/searchInCatalog/route.ts` — the header on every answer; the neutral error text.
- `app/api/products/featured/route.ts` — the header on every answer; the neutral error text.
- `serverRequests/Search.tsx` — the box's one query, its words-only second try, its safe logs (the completion text too), the clean `isAnalyzed`.
- `components/Home/Search/SearchIcon.tsx` — checkbox out, note rule, link colour.
- `components/Home/Search/SearchHistory.tsx` — test labels.
- `components/Home/Search/Results/CategoryItem.tsx` — test label and slug.
- `public/translations/translations.ar.js`, `translations.tr.js`, `translations.ku.js` — remove the key "Search by meaning (test)".

**Unit tests**

- `tests/services/elastic/meaningOutcome.test.ts` — **new**
- `tests/harness/server.test.ts` — **new**
- `tests/services/elastic/semanticTextSearch.test.ts`
- `tests/services/elastic/elasticSearch.test.ts`
- `tests/services/elastic/helpers.test.ts`
- `tests/services/elastic/searchHistory.test.ts`
- `tests/services/elastic/sitemapService.test.ts`
- `tests/utils/server/imageEmbedding.test.ts`
- `tests/app/api/products/searchInCatalog/route.test.ts`
- `tests/app/api/products/featured/route.test.ts`
- `tests/serverRequests/Search.test.ts`
- `tests/components/Home/Search/SearchIcon.test.tsx`
- `tests/components/Home/Search/SearchHistory.test.tsx`
- `tests/components/Home/Search/Results/CategoryItem.test.tsx`

**Browser tests**

- `tests/e2e/search.live.spec.ts` — **new**. SRCH-01 to SRCH-16.
- `tests/e2e/actions/search.ts` — **new**. Ask the route, pick the anchor, read the box, read the history.
- `tests/e2e/actions/nav.ts` — take the "open the search box" part out of `searchFor`, so both files share it.
- `tests/e2e/selectors.ts` — the new hooks.
- `tests/e2e/laneConfig.ts` — add the new file to `SOLO_LANE`.
- `tests/e2e/harness/server.ts` — set `SEARCH_LOG_TEST_MARK`; export `childEnv` for its test.

**Docs**

- `docs/testing/e2e-home-backlog.md` — mark the Group 1 rows. The file is already committed (`3e0cd59df`), so that half of AC-30 is done.
- `docs/testing/E2E_SCENARIOS.md` — the new ids.
- `docs/search-by-meaning-decisions.md` — the box is always on, meaning first; the header; the cache key is `v2`, not `v1`.
- `docs/mobile-searchInCatalog-api-guide.md` — the header, the new error text and the clean `isAnalyzed`, for the mobile team.
- `docs/search-by-meaning-tester-guide.md` — case SBM-16 and two more places describe the checkbox; they get the new behaviour (FND-8).

No protected path (`proxy.ts`, `next.config.ts`, workflows, Sentry files) changes.

## Integration surface

What this change touches outside its own files.

- **Components / shared config touched:**
  - the vector step: the box, the listing page, the featured page, the flash-deals page and two mobile routes all use it;
  - `embedSearchText` and its two AI keys. Photo search uses the first key. The
    text analyser (colour and size) uses the second one;
  - the search log in ES, which staging, the test app and real shoppers share;
  - the new variable `SEARCH_LOG_TEST_MARK`.
- **Who else depends on them:**
  - photo search and the text analyser share the AI quota with the box. Busy typing
    can use it up. Then photo search can fail, and colour and size are not read, on
    the listing page too (FND-6, FND-27);
  - the mobile app reads both routes. It gets one more header, a new error text and a
    clean `isAnalyzed`. The rest of a good answer stays the same;
  - the compare page asks `searchInCatalog` while the shopper types
    (`components/global/compare.tsx:128-148`). It reads only the products, so nothing
    changes for it. Each of its searches gets the small extra count (FND-32);
  - "Popular searches", the search sitemap and search history read the search log;
  - other apps read the search log too (`services/elastic/searchHistory.ts:6-7`). They can ignore `is_test`;
  - the QA seed and `qaLock.live.spec.ts` search in the box in QA mode, so `qaView` must reach the meaning list. They read the first 20 cards, and T-6 changes the order of those cards. `/verify` runs them (FND-31);
  - GUEST-03 uses `searchFor`. Its behaviour must stay the same.
- **Overlapping flows:** the box and the listing share the saved vector (24 h in
  Redis) and the 60-second failure memory. A text that fails in the box is also
  skipped on the listing for 60 s. The per-caller limit still applies to the
  listing only.
- **Ordering / lockstep dependencies:**
  - T-3 lands before any SRCH test runs. Otherwise the tests write unmarked words.
  - T-4 lands before T-5 and T-6.
  - `GetSearchData` and `SearchIcon.tsx` change together, because the answer's `searchMethod` becomes `meaning`.
- **What breaks if this is wrong:**
  - the test mark on real searches → they stop counting, and "Popular searches" slowly freezes. The address check stops this;
  - the sort script refused by ES → every box search needs a second query, shows words only and the red note;
  - the sort script looks ids up wrongly → no error, only a wrong order. T-1 (c) checks the order;
  - the QA product falls below card 20 in the box → the QA seed stops, and the whole account lane with it;
  - the meaning list without `qaView` → the QA product loses its AI mark in QA mode;
  - a wrong "busy" list → a false red night, or a real break that only skips.

## Tests

One row per check (AC-n = check n from the spec). Every app-code row is written
first and seen red. Unit tests replace the AI model and ES with stand-ins.

| AC | Existing coverage found | Disposition | Test file | Test case / name |
|------|-------------------------|-------------|-----------|------------------|
| AC-1 | `SearchIcon.test.tsx::sends the search-by-meaning switch…` proves the old rule | extend | `tests/components/Home/Search/SearchIcon.test.tsx` | "has no search-by-meaning checkbox, and an old saved setting changes nothing" (replaces the old case) |
| AC-2 | `Search.test.ts` > "the search-by-meaning switch", and `::uses what the text analyser found in a longer search`, prove the old rules | extend | `tests/serverRequests/Search.test.ts`; `tests/e2e/search.live.spec.ts` | "one query sorts the meaning list first, in its order, then the words by score, each product once"; "the script text is the same for two lists"; "the analyser's colour and size narrow the words part only" (replaces the old analyser case); SRCH-16 step "marked rows come before unmarked rows" |
| AC-3 | none — searched `Search.test.ts` (today every product is marked) | extend | `tests/serverRequests/Search.test.ts` | "only products in the meaning list carry the mark" |
| AC-4 | none — searched `Search.test.ts` | extend | `tests/serverRequests/Search.test.ts` | "the total and every chip, sub-categories too, come from the one words-or-meaning query"; "Load More asks for no products"; "a normal request never sees QA shops in the list, the results or the chips" |
| AC-5 | `SearchIcon.test.tsx`, note part of the old switch case | extend | `tests/serverRequests/Search.test.ts`; `tests/components/Home/Search/SearchIcon.test.tsx` | "a failed meaning step gives the word results and its reason"; "a refused joined query runs again with words only and says failed-search"; "a timeout and a busy index (503) get no second try"; "the meaning list and the photos get one try of 1.5 s"; "a slow meaning list gives words only"; "a failed analyser is logged with its reason"; "the logs never hold the shopper's words, for the completion text too"; "a failed search throws one fixed sentence"; "shows the red note only when meaning could not run"; "opens the product on the photo's colour" |
| AC-6 | none — searched both route tests; no test checks a header | extend | `tests/services/elastic/elasticSearch.test.ts`; `searchInCatalog/route.test.ts`; `featured/route.test.ts` | "reports what the meaning step did" (one case per outcome, with chips and after a snapshot reopen); "sends x-search-meaning on a good answer and on a 500"; "a request with no onMeaning gets no extra count" |
| AC-7 | `elasticSearch.test.ts::AC-2 a listing with no search text…` (no value) | extend | the same three files | "no text, or 1 character, gives skipped-no-text" |
| AC-8 | `semanticTextSearch.test.ts::a new text over 20 Gemini calls…` and `::after a model failure…` join the reasons | extend | `tests/services/elastic/semanticTextSearch.test.ts` | "over the limit and a limiter that is down give different reasons"; "a repeat within 60 s says if the first failure was a 429"; "the same words in capitals make one AI call" |
| AC-9 | `imageEmbedding.test.ts::fails, so the word search runs, when both keys fail` (does not check which error) | extend | `tests/utils/server/imageEmbedding.test.ts` | "reports the error that is not a 429, whichever key gave it" |
| AC-10 | `helpers.test.ts` > "writing a search to the search log" (no mark) | extend + new | `tests/services/elastic/helpers.test.ts`; `tests/harness/server.test.ts` (new; searched `tests/harness/`, nothing covers `harness/server.ts`) | "marks the row as a test search when the app is the test app"; "the app the suite starts marks its searches, with the address it runs on" |
| AC-11 | `helpers.test.ts` > "the popular searches list" (no filter); `sitemapService.test.ts` (no filter) | extend + new | `tests/services/elastic/helpers.test.ts`; `tests/services/elastic/sitemapService.test.ts`; `tests/harness/server.test.ts` | "leaves test searches out of the popular list"; "a test row never hides a real search"; "with the mark set on another address, a search stays real and one error is logged"; "keeps test searches out of the search sitemap"; "no deploy file sets the test mark" |
| AC-12 | `searchHistory.test.ts::reads only this shopper's rows…` | extend | `tests/services/elastic/searchHistory.test.ts`; `tests/e2e/search.live.spec.ts` | "still lists a test search"; SRCH-04 |
| AC-13 | `SearchHistory.test.tsx`, `CategoryItem.test.tsx` (no labels) | extend | both files | "the remove icon and each full-list row have a test label"; "each category chip has a test label and its slug" |
| AC-14 | none — searched `tests/services/elastic/`; both route tests hold the old error text | new + extend | `tests/services/elastic/meaningOutcome.test.ts`; `searchInCatalog/route.test.ts`; `featured/route.test.ts`; `tests/services/elastic/elasticSearch.test.ts`; `tests/serverRequests/Search.test.ts` | "no value names a model, vendor or database"; "every busy value and every failure is on the right list"; "a 500 answer names no technology" (replaces the old error text); "isAnalyzed names no model and holds no raw error" (replaces the check for the raw refusal text) |
| AC-15 | none — searched `tests/e2e/*.spec.ts` for `filters?search` | new | `tests/e2e/search.live.spec.ts` | SRCH-01 |
| AC-16 | `SearchIcon.test.tsx::offers the Search button…` (no real page) | new | `tests/e2e/search.live.spec.ts` | SRCH-02 |
| AC-17 | none — GUEST-03 only sees a link | new | `tests/e2e/search.live.spec.ts` | SRCH-03 |
| AC-18 | `useSearchHistory.test.tsx` (no server) | new | `tests/e2e/search.live.spec.ts` | SRCH-04 |
| AC-19 | `SearchIcon.test.tsx::picks a history word` (no server) | new | `tests/e2e/search.live.spec.ts` | SRCH-05 |
| AC-20 | `SearchHistory.test.tsx::BUG-home-3…` (no reload) | new | `tests/e2e/search.live.spec.ts` | SRCH-06 |
| AC-21 | `SearchHistory.test.tsx::BUG-home-4…` (no reload) | new | `tests/e2e/search.live.spec.ts` | SRCH-07 |
| AC-22 | `popular-search/route.test.ts` (route only) | new | `tests/e2e/search.live.spec.ts` | SRCH-08 |
| AC-23 | none — searched `tests/e2e` | new | `tests/e2e/search.live.spec.ts` | SRCH-09 |
| AC-24 | `SearchIcon.test.tsx::clears the word from the X first…` (no real page) | new | `tests/e2e/search.live.spec.ts` | SRCH-10 |
| AC-25 | `SearchIcon.test.tsx::opens the filter page with the chosen filters on Enter` (no server) | new | `tests/e2e/search.live.spec.ts` | SRCH-11 |
| AC-26 | `Search.test.ts::still searches… when the analyser refuses` (no server) | new | `tests/e2e/search.live.spec.ts` | SRCH-12 |
| AC-27 | none — the header is new | new | `tests/e2e/search.live.spec.ts` | SRCH-13, plus the shared header check (SRCH-17) in every case that calls the route |
| AC-28 | none — searched `tests/e2e` for `found-by-meaning` | new | `tests/e2e/search.live.spec.ts` | SRCH-14 (route), SRCH-15 (listing card), SRCH-16 (box row) |
| AC-29 | none | new | `tests/e2e/search.live.spec.ts` | a rule for every case; `/verify` reads the file against it |
| AC-30 | — | none — docs only | — | `/verify` reads both docs |

The new spec files keep `tests/harness/qaHarness.test.ts::leaves no spec file out
of both lanes` honest: it goes red if the file is in no lane.

## Validation strategy

- **Validation profile:** `full` (lint, typecheck, unit tests, build).
- **Profile source:** `pre-existing`. This ticket does not touch
  `.claude/project-config.yaml`.
- **Why `full`:** a browser component imports a file from `services/elastic/`,
  and a `"use server"` file changes. Only a build catches a wrong import there.
- **Also by hand:** `pnpm lint:i18n-parity`, because a translation key goes away.
  `next typegen` runs before the type check on a clean tree.
- **The browser tests are in no profile.** `/verify` runs them by hand:

  ```
  pnpm e2e:health
  pnpm exec tsx tests/e2e/cli.ts run "search[.]live[.]spec[.]ts"
  pnpm exec tsx tests/e2e/cli.ts run --skip-build --lane=solo
  E2E_LANE=account pnpm exec tsx tests/e2e/cli.ts run --skip-build "qaLock[.]live[.]spec[.]ts"
  ```

  The first run is the new file alone. The second is the whole solo lane: it
  proves the other guest cases still pass, and gives the lane time. (`--lane`
  with a file name still runs the whole lane.) The third is the QA seed (it makes the
  hidden test shop) and the file that searches for that shop in the box.
  `E2E_LANE=account` turns the seed on. The seed skips itself when a setting is
  missing. A skipped seed, or a skipped case in that file, counts as "not proved"
  (FND-38). It signs in as Shopper B and writes to
  staging, so it never runs beside the nightly run (FND-31).

  Each SRCH case needs its own line in the report. `passed` is the proof. A
  `skipped` case counts only with a reason the spec allows, and its AC is then
  recorded as "not proved in this run". A case with no line is a failed
  verification.
- **AC-27 and AC-28 need one run where the header says `used`.** If the model is
  busy, run again later. Do not record a busy run as proof.
- **After the first browser run,** ask the real log two things: marked rows exist,
  and the words list with the filter does not hold them. This proves on the real
  index what the unit tests prove with a stand-in (FND-14).
- **On the server,** check that the name `SEARCH_LOG_TEST_MARK` is not in
  `.env.server`. Look for the name only; print no value (FND-13).
- **Report how often the AI was busy:** the count of each busy value, and how often
  the text analyser failed (FND-6, FND-27).
- **Speed (NFR-6, the speed limit the owner accepted).** A script outside the
  repository measures the time from the last key to the answer of the box's own
  request. Rules, so that it cannot pass by mistake (FND-21):
  - build `development` and this branch, and measure both at T-11, on the same
    machine and the same day. Take turns: one text on one build, then on the other;
  - use 12 texts: 6 with one word, 6 with two words. Report the two groups apart.
    A two-word text waits for the analyser too, and that hides the meaning step;
  - before each "new text" sample, delete the saved vector and the saved analyser
    answer of that text only. So no build gets help from the other;
  - on this branch, leave out only the **quick** answers without a meaning search:
    `skipped-quota`, `skipped-recent-quota` and `skipped-recent-failure`. They look
    fast and prove nothing. **Keep the slow ones**, `skipped-deadline` and
    `failed-search`: a shopper waits for them too (FND-40). But `failed-search` two
    times or more in one case, or any other `failed-*` value, means that something is
    broken: stop and fix it first (FND-44);
  - on both builds, count a two-word sample only when `isAnalyzed` is not a text. A
    text there means that the analyser failed, and a quick failure looks fast too.
    The rule is the same for both builds;
  - 3 rounds per text, so 18 samples per group and build. On this branch, each group
    needs at least 12 samples where meaning really ran (`used` or
    `used-none-close`). The slow samples count on top of these 12. So the check cannot
    pass when search by meaning never works (FND-44). On `development`, each group
    needs at least 12 samples that count. With fewer, run the missing ones again
    later. If they are still missing, the result is "not proved", never "passed".
    Report how many samples were left out, and why;
  - in the "saved" case, save both answers first: the vector and the analyser's;
  - the third case has 6 pairs of texts like "red" and "red dress", 3 rounds each. Both
    texts of a pair are new. One sample has two answers, and the rules above hold for
    both: leave the sample out when "red" **or** "red dress" got a quick answer. If
    "red" ends at once, "red dress" hardly waits, and that wait is what we measure
    (FND-45). It needs 12 samples too, with meaning in both answers;
  - the script blocks the box's call to `/api/search/history` on both builds, and
    never presses Enter. So its texts never reach the search log (FND-34). The
    measured time does not include that call.

  | Case | Limit for the median (p50), compared with today |
  |---|---|
  | the vector is saved, each group | +411 ms |
  | a new text, each group | +797 ms |
  | type "red", stop until the search starts, then type "red dress": last key to the last answer | +797 ms |

  The third case is there because Next.js sends the box's requests one at a time.
  The box waits 0.4 s after the last key, then searches. So "red dress" can wait
  for "red" to finish (FND-20). If this case is over the limit, the known fix is a
  route that can cancel the old search. That is a bigger change and the owner
  decides on it.

  Also write down the slow end (p90: 9 of 10 searches are faster). It has no limit,
  but the owner sees it (FND-24). Over a p50 limit → stop and tell the owner before
  the PR.

## Risks

| Risk | What we do |
|---|---|
| More 429 answers: each pause in typing is a new text for the free model | The box shows word results and the red note. The owner accepted no limit on 2026-12-13. Photo search and the text analyser share the same quota, so they can get busy too. `/verify` reports how many busy values the run saw. |
| Until the deploy, staging runs the old code. It counts the marked test rows, so a test word can show in "Popular searches" for a short time | Accepted by the owner on 2026-12-23. The words disappear with the deploy (FND-15). |
| An AI model that hangs every night gives skips, not a red night | Accepted by the owner on 2026-12-23. The report names `skipped-deadline` each time (FND-3). |
| Small letters can move the listing's results a little for words typed with capitals | Accepted by the owner on 2026-12-23 (FND-26). |
| The mobile app may read the old error text or the model name in `isAnalyzed` | We found no sign of it in the API guide, which calls `isAnalyzed` "debug/diagnostic only". Tell the mobile team before the merge. |
| A busy answer at anchor time, then meaning comes back and fills the 20 cards | The rule for a good text covers it: after a busy answer, the anchor must be the first product (FND-30). If no text passes only because of the busy AI, the case skips with that value (FND-42). No second call to the route (FND-29). |
| One try only: an old connection that was closed in a quiet time is not repaired by a second try. One search can then show words only and the red note, while the index is healthy | Accepted as the price of FND-41. Not proved on staging, and the shopper still gets results. `/verify` counts `failed-search` and says if a single one came after a quiet time (FND-46). |
| The text analyser fails for the route and works for the box a moment later. A full name can then find other products, and a healthy search gives a red | Rare: single words come first, and they never use the analyser. The report line says if the analyser failed. |
| 14 or more new guests in one run; staging has answered 429 to many device registrations before | Cases that need no page (SRCH-13, SRCH-14) open none. |
| The solo lane gets longer | `/verify` records the lane time against the 85-minute limit. |

## Rollback

- Revert the PR. There is no data migration and no flag.
- Marked rows stay in the search log. **After a revert, "Popular searches" and the
  search sitemap count them again**, because the old code does not know `is_test`. To avoid that,
  keep T-3 (its own commit) and revert only the rest.
- The header goes away with the revert. Before a revert, tell the mobile team if
  they started to read it.

## Findings recorded, not fixed here

- **A shopper's word may be missing from their history.** `logSearchTerm`
  (`services/elastic/helpers.ts:3077-3101`) skips a word when 2 of 3 match:
  user, address, browser. So two shoppers on the same Wi-Fi with the same
  browser could count as one, and the second one's word would not be saved.
  This comes from reading the code. T-1 (b) shows if it can happen on staging:
  it depends on how `user_agent` is mapped. If it is real, it gets its own
  ticket.

## What changed after the reviews

The owner marked every finding `FIX_NOW` on 2026-12-23 (`review.md`): 28 in round
1, then 9 new ones and the open parts of FND-16 and FND-21 in round 2, then 4 new
ones and the open parts of FND-30 and FND-36 in round 3, then 5 new ones and the
open part of FND-30 in round 4.

| Finding | What the plan does now | Where |
|---|---|---|
| FND-1 | colour and size narrow the words part only | Approach, T-6, AC-2 |
| FND-2 | the answer says if the link opens on a colour | T-6, T-7, AC-5 |
| FND-3 | the owner accepts a skip for a hanging model | T-4, Risks |
| FND-4, FND-12 | a words-only second try | Approach, T-6, AC-5 |
| FND-5, FND-22 | fixed script text, list in `params` | OQ-13, T-1 (c), AC-2 |
| FND-6, FND-27 | photo search and the analyser named as users of the quota | Integration surface, Risks |
| FND-7 | the word is kept in a file | How the browser tests stay honest |
| FND-8 | the tester guide is updated | Files to change |
| FND-9 | the list size is corrected to 19 | Approach |
| FND-10 | the exact meaning of `used` | T-5 |
| FND-11 | the sitemap skips test searches | T-3, AC-11 |
| FND-13 | the mark needs the test app's own address | OQ-12, T-3, AC-11 |
| FND-14 | T-1 checks that the log can search on the mark | T-1 (a), Validation strategy |
| FND-15 | the owner accepts the short window | Risks |
| FND-16 | safe logs in the box and in the completion text; one fixed error sentence | T-6, AC-5 |
| FND-17 | only the 15 fixed values reach the header | T-4, AC-14 |
| FND-18 | a neutral error text | T-5, AC-14 |
| FND-19 | a test that hides QA shops from a normal request | T-6, AC-4 |
| FND-20 | a "type, stop, type more" speed case | Validation strategy |
| FND-21 | rules that stop a false pass, also when the analyser is busy | T-2, Validation strategy |
| FND-23 | "Load More" asks for no products | T-6, AC-4 |
| FND-24 | the slow end (p90) is written down | Validation strategy |
| FND-25 | no extra count on the grid's later pages | T-5, AC-6 |
| FND-26 | small letters for the saved vector | T-4, AC-8 |
| FND-28 | 13 new texts at most in one run | How the browser tests stay honest |
| FND-29 | no second call after a busy answer | How the browser tests stay honest, Risks |
| FND-30 | a text is used only when the route's answer proves it | How the browser tests stay honest |
| FND-31 | `/verify` runs the QA seed and `qaLock.live.spec.ts` | Validation strategy |
| FND-32 | the compare page is named | Integration surface |
| FND-33 | `isAnalyzed` names no model and holds no raw error | T-4, AC-14 |
| FND-34 | the speed script never writes to the search log | Validation strategy |
| FND-35 | T-1 checks the order, not only that the script runs | OQ-13, T-1 (c) |
| FND-36 | a second try only after status 400 or 500 | Approach, T-6, AC-5 |
| FND-37 | the order without a script is the backup | OQ-13, T-1 (d) |
| FND-38 | a skipped seed is "not proved" | Validation strategy |
| FND-39 | the log keeps the analyser's own reason | T-6, AC-5 |
| FND-40 | slow searches stay in the speed result | Validation strategy |
| FND-41 | one try for the meaning list and the photos | T-6, AC-5 |
| FND-42 | a busy AI gives a skip, not a red | How the browser tests stay honest, Risks |
| FND-43 | the sentence about the analyser's error text is exact | T-6 |
| FND-44 | 12 samples where meaning really ran | Validation strategy |
| FND-45 | both answers of a "red", "red dress" sample must count | Validation strategy |
| FND-46 | the price of one try is written down | Risks |

## Out of scope

- Everything in the spec's "Out of Scope": old test rows, a limit in the box, a
  meaning order on the listing, voice and image search, Arabic, Groups 2 to 6.
- The dedupe rule above.
- `Access-Control-Expose-Headers`: only a browser script on another site needs
  it, and none reads this header.

## Traceability

FR-n = requirement n of the spec.

| Requirement | Steps | Checks |
|---|---|---|
| FR-1, FR-5 | T-6, T-7 | AC-1, AC-5 |
| FR-2, FR-3, FR-4 | T-6 | AC-2, AC-3, AC-4, AC-28 |
| FR-6, FR-7 | T-4, T-5 | AC-6 to AC-9, AC-14, AC-27 |
| FR-8 to FR-11 | T-1, T-3 | AC-10, AC-11, AC-12 (the sitemap filter goes past FR-9; it serves the Business Goal) |
| FR-12 | T-9 | AC-13 |
| FR-13, FR-14 | T-10 | AC-15 to AC-29 |
| FR-15 | T-11 | AC-30 |
| NFR-1 | T-6 | AC-5 |
| NFR-2 to NFR-5 | T-3, T-10 | AC-10, AC-27, AC-29 |
| NFR-6 | T-2, T-11 | the speed table above |
