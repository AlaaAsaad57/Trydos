---
ticket: e2e-search-from-home
stage: implement
mode: standard
status: complete
owner: developer
updated: 2026-12-23
links:
  clickup: ""
  github: ""
---

# Implement — e2e-search-from-home

> **In short**
> - 🔍 The search box now always uses search by meaning: products close in meaning first, then word matches.
> - 🏷️ The two product search routes say what the AI step did, in the header `x-search-meaning`.
> - ✅ The two gaps that `verify` found (AC-26, AC-29) are closed.
> - ⚠️ 16 browser cases (SRCH-01 to SRCH-16) run on staging. The final test code has **no fully green run yet**: 13 passed, 3 failed while the index did not answer for 8 seconds.
> - 🐞 An old app bug came up: the results page crashes when Redis is slow (BUG-1). The owner chose a separate ticket.
> - ⚠️ **The speed limit is not proved.** On my machine the box was over the limit. The measuring path adds delay of its own (see "Speed check").
> - 👉 The owner decides about the speed before the PR.

## Changes made

**App**

- `services/elastic/meaningOutcome.ts` — new. The header name, the 15 values, and which ones mean "busy".
- `services/elastic/errorSummary.ts` — new. A short, safe text for logs, and the clean `isAnalyzed`.
- `services/elastic/semanticTextSearch.ts` — one reason per skip; a text in small letters shares one saved vector.
- `services/elastic/elasticSearch.ts` — reports what the meaning step did; `isAnalyzed` names no model.
- `services/elastic/helpers.ts` — marks test searches; "Popular searches" skips them; the "meaning first" sort.
- `services/elastic/sitemap.service.ts` — the search sitemap skips test searches.
- `utils/server/imageEmbedding.ts` — when both keys fail, reports the error that is not "busy".
- `app/api/products/searchInCatalog/route.ts`, `app/api/products/featured/route.ts` — the header on every answer, also on a 500; one neutral error text.
- `serverRequests/Search.tsx` — the box's one query: words OR meaning.
- `components/Home/Search/SearchIcon.tsx` — the test checkbox is gone; the red note shows only when meaning could not run.
- `components/Home/Search/SearchHistory.tsx`, `components/Home/Search/Results/CategoryItem.tsx` — hooks for the tests.
- `public/translations/translations.{ar,tr,ku}.js` — the checkbox text is removed from all three.

**Browser tests**

- `tests/e2e/search.live.spec.ts`, `tests/e2e/actions/search.ts` — new.
- `tests/e2e/actions/nav.ts` — `openSearchBox` is a step of its own, shared by both files.
- `tests/e2e/selectors.ts`, `tests/e2e/laneConfig.ts`, `tests/e2e/harness/server.ts` — hooks, the solo lane entry, the test mark.

**Docs**

- `docs/testing/e2e-home-backlog.md`, `docs/testing/E2E_SCENARIOS.md`
- `docs/search-by-meaning-decisions.md`, `docs/search-by-meaning-tester-guide.md`
- `docs/mobile-searchInCatalog-api-guide.md`

## Changes prepared (uncommitted)

No commit was made. All files above, plus the unit test files in "Tests written",
are changed in the working tree on `ticket/e2e-search-from-home`. Every one is in
`plan.md > Files to change`.

## The checks before the code (T-1)

| Check on staging | Result |
|---|---|
| (a) the log takes the field `is_test`, and we can search by it | passed |
| (b) how the log stores the browser name | as free text, so a full browser name never matches. Two shoppers on one Wi-Fi do **not** count as one because of the browser. The worry in `plan.md > Findings recorded` is not real |
| (c) the sort script, 20 different lists | right order 20 of 20. The script is used |
| (d) the backup without a script | right order 20 of 20. Not needed |

## Deviations from plan

- **Up to 15 new texts per run, not 13.** SRCH-09 may try 2 random words. The limit is 20 a minute.
- **Two cases need less proof for their text.** Only cases that look for a row in the box need the full proof (SRCH-03, SRCH-11, SRCH-16). The others look on the results page, and scroll until the card shows. This also covers the review points FND-47 and FND-48.
- **One more skip in SRCH-14 to SRCH-16.** If every name gives `used-none-close`, the case skips with that reason: no product could carry the mark. If meaning ran but never found the named product, the case is red.
- **Speed:** only the one-word groups were measured. The reason is below.

## Speed check (T-11, NFR-6) — not proved

Both builds ran side by side on one machine on 2026-12-23: 6 one-word texts, 3
rounds each, 18 samples per group and build. Times go from the last key to the
answer.

| Case | Today p50 / p90 | New p50 / p90 | Difference (p50) | Limit | Result |
|---|---|---|---|---|---|
| one word, vector saved | 2098 / 3347 ms | 3506 / 4756 ms | **+1408 ms** | +411 | over, but see below |
| one word, new text | 1738 / 2988 ms | 4150 / 5972 ms | **+2412 ms** | +797 | over, but see below |
| two words, saved | — | — | — | +411 | not measured |
| two words, new | — | — | — | +797 | not measured |
| "red", then "red dress" | — | — | — | +797 | not measured |

**Why these numbers do not settle it.** My machine reaches the search index
through an ssh tunnel. One small round trip takes about 130 ms there, and about
2 ms on the server. The new search makes more trips, so the tunnel hits it harder.
The accepted limits (+411 and +797) were measured inside the staging server.

**`failed-search` came 8 times in 36 samples.** The plan says: stop and find the
cause. I put a relay between the app and the index and wrote down each query:

| Query | The index's own time | Full trip through the tunnel |
|---|---|---|
| the meaning list | 98–161 ms | 448–1421 ms |

In that extra round, all 5 failures were the app giving up at its own limit of
1.5 s. So the tunnel caused them, not the code. The browser runs saw no
`failed-search`.

**An estimate, not a proof.** Counting only the index's own time, the new search
costs about +140 to +475 ms per word when the vector is saved, about +230 ms in
the middle (5 words, one sample each). Four words are under +411. "dress" is over
it, at +475.

**Why two words were not measured.** Two-word texts use the text analyser. Its
free key allows **20 calls a day** (the model's own answer: 429,
`GenerateRequestsPerDayPerProjectPerModel-FreeTier`, 20). The plan needs at least
48 good ones. The key comes from `.env.server`, the staging settings, so staging
shoppers share these 20 calls. This check used them up on 2026-12-23.

**To prove it:** measure inside the staging server, as on 2026-12-13, and with a
paid analyser key for the two-word groups.

## Tests written

Unit tests were seen red first, then green (T-3 to T-9).

| AC | Test file | Test case | Disposition carried out |
|----|-----------|-----------|-------------------------|
| AC-1 | `tests/components/Home/Search/SearchIcon.test.tsx` | "has no search-by-meaning checkbox, and an old saved setting changes nothing" | extend |
| AC-2 | `tests/serverRequests/Search.test.ts`; `tests/e2e/search.live.spec.ts` | "one query sorts the meaning list first…"; "the script text is the same for two lists"; "the analyser's colour and size narrow the words part only"; SRCH-16 "marked rows come before unmarked rows" | extend |
| AC-3 | `tests/serverRequests/Search.test.ts` | "only products in the meaning list carry the mark" | extend |
| AC-4 | `tests/serverRequests/Search.test.ts` | "the total and every chip, sub-categories too…"; "Load More asks for no products"; "a normal request never sees QA shops…" | extend |
| AC-5 | `tests/serverRequests/Search.test.ts`; `SearchIcon.test.tsx` | "a failed meaning step gives the word results and its reason"; "a refused joined query runs again with words only…"; "a timeout and a busy index (503) get no second try"; "the meaning list and the photos get one try of 1.5 s"; "a slow meaning list gives words only"; "a failed analyser is logged with its reason"; "the logs never hold the shopper's words…"; "a failed search throws one fixed sentence"; "shows the red note only when meaning could not run"; "opens the product on the photo's colour" | extend |
| AC-6 | `tests/services/elastic/elasticSearch.test.ts`; both route tests | "reports what the meaning step did"; "sends x-search-meaning on a good answer and on a 500"; "a request with no onMeaning gets no extra count" | extend |
| AC-7 | the same three files | "no text, or 1 character, gives skipped-no-text" | extend |
| AC-8 | `tests/services/elastic/semanticTextSearch.test.ts` | "over the limit and a limiter that is down give different reasons…"; "a repeat within 60 s says if the first failure was a 429"; "the same words in capitals make one AI call" | extend |
| AC-9 | `tests/utils/server/imageEmbedding.test.ts` | "reports the error that is not a 429, whichever key gave it" | extend |
| AC-10 | `tests/services/elastic/helpers.test.ts`; `tests/harness/server.test.ts` | "marks the row as a test search when the app is the test app"; "marks its searches, with the address it runs on" | extend + new |
| AC-11 | `helpers.test.ts`; `tests/services/elastic/sitemapService.test.ts`; `tests/harness/server.test.ts` | "leaves test searches out of the popular list"; "a test row never hides a real search"; "with the mark set on another address…"; "keeps test searches out of the search sitemap"; "no deploy file sets the test mark" | extend + new |
| AC-12 | `tests/services/elastic/searchHistory.test.ts`; `search.live.spec.ts` | "still lists a test search"; SRCH-04 | extend |
| AC-13 | `SearchHistory.test.tsx`; `CategoryItem.test.tsx` | "the remove icon and each full-list row have a test label"; "each category chip has a test label and its slug" | extend |
| AC-14 | `tests/services/elastic/meaningOutcome.test.ts`; both route tests; `elasticSearch.test.ts`; `Search.test.ts` | "no value names a model, vendor or database"; "every busy value and every failure is on the right list"; "a 500 answer names no technology"; "isAnalyzed names no model and holds no raw error" | new + extend |
| AC-15 to AC-26 | `tests/e2e/search.live.spec.ts` | SRCH-01 to SRCH-12, in order | new |
| AC-27 | `tests/e2e/search.live.spec.ts` | SRCH-13, and the header check on every route call (SRCH-17) | new |
| AC-28 | `tests/e2e/search.live.spec.ts` | SRCH-14, SRCH-15, SRCH-16 | new |
| AC-29 | `tests/e2e/search.live.spec.ts` | a rule for every case: `/verify` reads the file | new |
| AC-30 | — | docs only | none |

## Second round — after `verify` failed

| Gap | What changed | How it was checked |
|---|---|---|
| AC-29: some messages named no backend | every message that waits for a backend names it. Messages about the screen alone stay as they were | read all of them again with a script |
| AC-26: the box's own "We could not read the color and size…" was not written down | SRCH-12 looks for that message and adds it to the report | a run with the analyser forced to fail: the note is there. A normal run: no note |
| New: SRCH-08 skipped quietly when the index was down, because the popular words route then gives an empty list with a 200 | the case asks the search backend before it skips | the index cut in mid-run: red. The index back: green |
| New: SRCH-15 was red when the page's own AI step was too slow. The page then shows word results with no mark, by design | the case loads the page once more when no card has a mark, and says so in the report. A page that never marks stays red | type check, lint, and green in run 8. The reload itself was not needed in that run, so it is **not proved** |

No app code changed in this round.

## Findings — confirmed bugs, out of scope

### BUG-1 — the results page crashes when Redis does not answer

- **What the shopper sees:** "Something Went Wrong" in place of the products, although the search worked.
- **Expected:** the products and the price filter ("SP 5 - SP 47").
- **Cause:** `components/Listing/FiltersPageContent.tsx:100` gives no currency when the saved copy in Redis cannot be read within 3 seconds. It does not ask the backend. Then `components/ListingPage/FilterItem.tsx:587` reads `currency.symbol` and crashes.
- **Proof:** Redis not reachable: error screen 3 of 3. Redis reachable: price filter 3 of 3. The browser's error: "Cannot read properties of undefined (reading 'symbol')".
- **Age:** the code is from 2026-03-14, not from this ticket.
- **Next step:** a separate ticket, later (the owner decided on 2026-12-23). The fix needs a unit test that is red first.
- **Until then:** a slow Redis can turn a results page case red (SRCH-01, 02, 04, 11, 12, 15).

Seen on the way and not fixed:

| What | Where | Next step |
|---|---|---|
| 8 unit cases fail. They fail the same way on an untouched copy of `development` | `FilterItem`, `NotificationItem` (2), `ShopInfo`, `ChatListSearch`, `ChatLists` (2), `productEdit/sections` tests | the owner opens a ticket |
| 3 lint errors, in files this ticket does not touch | `components/Chat/components/TaggedMessages.tsx:142` and `messages/MessageTagPicker.tsx:88` (text with no translation), `tests/components/DemoApp1/walletLive.test.tsx:92` | the owner opens a ticket |
| The error reporter sends login tokens to the gateway's error log without hiding them. Found by reading the code, no test | `LogServerError` | the owner opens a ticket |
| The text analyser stops after 20 new texts a day on staging | the free key | a paid key |

## Validation run during implementation

**Second round (2026-12-23)**

| Check | Result |
|---|---|
| Typecheck, ESLint on the changed test files | no errors |
| Browser run 6 | 4 passed, 11 failed, 1 skipped: the connection to the index closed in mid-run |
| Browser run 7 | 15 passed, 1 failed (SRCH-15): the error screen of BUG-1 |
| Browser run 8, the final test code | 13 passed, 3 failed (SRCH-09, 10, 11): for about 45 seconds the index queries got no answer within 8 seconds, even the smallest. Not known: the index itself, or the line to it |

**First round**

| Check | Result |
|---|---|
| Browser run 1 (fresh build) | 15 passed, 0 failed. SRCH-13 skipped: `skipped-deadline` on the first word. The QA seed also skips itself in this kind of run |
| Browser run 2 | 16 of 16 passed. The header said `used` |
| Browser run 3, with the guest and compare files that share the changed step | 29 passed, 0 failed (SRCH: 16 of 16) |
| Busy values in run 1 | `skipped-deadline` 2 times in 6 texts; no 429. Run 2: none in 5 |
| Test marks in the real search log | 17 rows from the test browsers, all marked. "polished" counts 17 with the old code and 9 with the new filter |
| `SEARCH_LOG_TEST_MARK` on the server | not in any `.env.server`, not in the running container |
| Type check (`tsc --noEmit`) | clean |
| `pnpm lint:i18n-parity` | OK, 3105 keys in all three files |
| `pnpm lint` | 3 errors, none in our files (see Findings) |
| Full unit suite | 9,162 passed, 13 failed while five heavy jobs ran together. Alone, 5 of the 13 pass and 8 fail. The same 8 fail on `development` |

**Before the merge:** tell the mobile team about the new header, the new error
text ("Search is not available now.") and the clean `isAnalyzed`.
