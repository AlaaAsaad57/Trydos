---
ticket: e2e-search-from-home
stage: review
mode: standard
status: complete
owner: reviewer
updated: 2026-12-23
links:
  clickup:
  github:
---

# Review — e2e-search-from-home

> Review gate, run by the ticket owner. Three AI reviewers read the plan first.
> They only advise. The owner decides.

> **In short**
> - What the plan does: the search box gets one query (words OR meaning), two routes say what the meaning step did, test searches get a mark, and 16 browser tests watch it.
> - Round 1: 28 points. The owner decided `CHANGES_REQUESTED`, and the plan was rewritten.
> - Round 2: 11 points were open. The owner decided `CHANGES_REQUESTED` again.
> - Round 3: 35 of the 37 earlier points are fixed. FND-30 and FND-36 are fixed in part. 4 new points: 2 minor, 2 info. No major point is open.
> - Decision in round 3: `CHANGES_REQUESTED`. The owner wanted 6 points fixed.
> - Round 4: 40 of the 41 earlier points are fixed. FND-30 is fixed in part. 5 new points: 3 minor, 2 info. No major point is open.
> - Decision in round 4: `CHANGES_REQUESTED`. The owner wanted 6 points fixed.
> - Round 5 (this one): all 46 earlier points are fixed. 4 new points: 3 minor, 1 info. No major point is open.
> - Decision in round 5: `APPROVED`. The owner deferred the 4 new points to later work.
> - Next: `implement`, where the code is written.

## Review Scope

- Read: `spec.md` and `plan.md`, compared with the code they name.
- Reviewers: senior (does it fit the app), security (can it leak or be misused), performance (does it get slower).
- Not checked by anyone: the real staging search index. Step T-1 of the plan does that.
- The code behind the 5 major findings was read a second time before this file was written. Nothing was run.

## Plan Summary

- Today the search box shows results by words, or by meaning. It never joins them.
- After this work it sends one query: "matches the words OR is close in meaning". Close-in-meaning products come first.
- The product search route and the featured products route say what the meaning step did, in the header `x-search-meaning`.
- The app that the test suite starts marks its searches. "Popular searches" skips them.

## Risks

- A browser test can skip for no reason on a busy night (FND-47), or go red when the product is below the first 10 cards (FND-48).
- The PR could open while the speed limit is not proved (FND-50).

## Assumptions

- The search log accepts the new field `is_test` and can search on it. Not proved yet (T-1, FND-14).
- The index runs the new sort script. Not proved yet (T-1).
- Production will use a paid AI plan (owner, 2026-12-13).

## Open Questions

- None left open by the plan. OQ-10, OQ-12 and OQ-13 are answered in `plan.md > Approach`.

## Panel Findings (advisory)

> FND-n = finding number n. `major` = can break a goal of this ticket.
> `minor` = worth fixing. `info` = good to know.
> Some points came from more than one reviewer. The Notes column links them.

| ID | Lens | Severity | Finding | Ref (AC-n / step / file) | Status | Owner's disposition | Notes / Rationale |
|---|---|---|---|---|---|---|---|
| FND-1 | senior | major | The plan does not say how the box uses the colour and size that the text analyser finds. Today the box makes them hard filters on every result. The listing page uses them on the word matches only. If the box keeps its way, "red dress" drops a product that is close in meaning but has no stored colour. The box total then also differs from the listing. | AC-2, AC-4, T-6; `serverRequests/Search.tsx:207-230`, `services/elastic/helpers.ts:1431-1490`, `services/elastic/elasticSearch.ts:404-422` | RESOLVED | FIX_NOW | Suggested: use the listing's way (`textMatch`). The case "uses what the text analyser found in a longer search" in `tests/serverRequests/Search.test.ts` proves today's way and must change. Round 2: fixed in `plan.md` > Approach, T-6, AC-2. |
| FND-2 | senior | minor | The product link opens on the matched colour because of `searchMethod === "semantic"` or the applied colours. The plan removes the first input, and a fix for FND-1 removes the second. The card could show the red photo and open another colour. | T-6, T-7; `components/Home/Search/SearchIcon.tsx:306-308` | RESOLVED | FIX_NOW | Round 2: fixed in `plan.md` > T-6, T-7, AC-5. |
| FND-3 | senior | minor | `failed-timeout` can almost never appear. The 1.5 s limit of the whole step starts before the 1.5 s limit of the AI call, so the value is `skipped-deadline`. A model that hangs every night then gives a skip, not a red test. | AC-6, AC-27, NFR-3, T-4; `services/elastic/semanticTextSearch.ts:190-196` | RESOLVED | FIX_NOW | Round 2: fixed in `plan.md` > owner accepts a skip on 2026-12-23: T-4, Risks. See FND-29. |
| FND-4 | senior | minor | If the joined query fails, the box has no words-only backup. | NFR-1, AC-5, T-6 | RESOLVED | FIX_NOW | Same concern as FND-12. Round 2: fixed in `plan.md` > T-6, AC-5. |
| FND-5 | senior | minor | The plan does not say that the ids go into the sort script as `params` (values sent beside the script). Ids inside the script text make a new script for each search, and the index limits how many it compiles. | T-1 (c), T-6 | RESOLVED | FIX_NOW | Same concern as FND-22. Round 2: fixed in `plan.md` > OQ-13, T-1 (c), AC-2. |
| FND-6 | senior | minor | The Integration surface does not name photo search. It uses the same AI model and the same first key, so typing in the box can use up its quota. | Integration surface, Risks; `utils/server/imageEmbedding.ts` | RESOLVED | FIX_NOW | See also FND-27. Round 2: fixed in `plan.md` > Integration surface, Risks. |
| FND-7 | senior | minor | After a red test, the test tool starts a new process and forgets the saved word. The next case can ask for the same text again within 60 s, get `skipped-recent-failure`, and go red too. | T-10, AC-27 | RESOLVED | FIX_NOW | Round 2: fixed in `plan.md` > How the browser tests stay honest. |
| FND-8 | senior | minor | `docs/search-by-meaning-tester-guide.md` still tells testers to use the checkbox that T-7 removes. The file is not in "Files to change". | T-7, T-11; case SBM-16, line 257 | RESOLVED | FIX_NOW | Round 2: fixed in `plan.md` > Files to change, Docs. |
| FND-9 | senior | info | The meaning list is short: about 19 products at most with the default setting, not up to 200. So a full page of 20 cards also has word matches. | T-6; `services/elastic/semanticTextSearch.ts:249-255` | RESOLVED | FIX_NOW | Round 2: fixed in `plan.md` > Approach. |
| FND-10 | senior | info | The spec says `used` means meaning "added at least 1 product". The plan counts any product in the meaning list, also when the words found it too. Only the spec wording is loose. | FR-6, AC-6, T-5 | RESOLVED | FIX_NOW | Round 2: fixed in `plan.md` > T-5. |
| FND-11 | security | major | Test searches can still reach the public search sitemap (the list of pages for search engines). The plan filters "Popular searches" only. A second function reads the same log and makes pages from the top 100 words, with no filter for test rows. | T-3, Integration surface, Business Goal; `services/elastic/sitemap.service.ts:371-416` | RESOLVED | FIX_NOW | The spec names only "Popular searches" too (FR-9). Suggested: skip `is_test` there as well, with a unit test. Round 2: fixed in `plan.md` > T-3, AC-11. |
| FND-12 | security | major | The box loses its backup when the new query itself fails. Today a failed meaning search falls back to the word search. After T-6 there is one query. If the index refuses it, the box shows nothing, for every shopper. | T-6, NFR-1, FR-5, AC-5; `serverRequests/Search.tsx:152-190` | RESOLVED | FIX_NOW | Suggested: on failure, run once more with words only and report `failed-search`. Round 2: fixed in `plan.md` > Approach, T-6, AC-5. See FND-36. |
| FND-13 | security | minor | The test "no deploy file sets the mark" cannot see the real server settings. They live in `.env.server` and in a GitHub secret. If the mark gets in there, real searches stop counting and nothing reports it. | FR-11, AC-11, T-3 | RESOLVED | FIX_NOW | Suggested: a server log line when the mark is on, and a check at `/verify`. Round 2: fixed in `plan.md` > OQ-12, T-3, AC-11. |
| FND-14 | security | minor | T-1 (a) checks only that the log accepts `is_test`. An index can accept a field and still not search on it. Then the filter finds nothing and test searches still count, with no error. | T-1 (a), FR-9, AC-11 | RESOLVED | FIX_NOW | Round 2: fixed in `plan.md` > T-1 (a), Validation strategy. |
| FND-15 | security | minor | `/verify` runs the browser tests before the merge. The deployed app does not know `is_test` yet, so it counts the marked rows until the deploy. | T-10, FR-9 | RESOLVED | FIX_NOW | Suggested: ship T-3 first, or accept the short window. Round 2: fixed in `plan.md` > owner accepts the window on 2026-12-23: Risks. |
| FND-16 | security | minor | The box logs raw errors and the full filters, with the shopper's words in them. The listing page uses a short safe form. Meaning now runs for every shopper, so these logs grow. | T-6; `services/elastic/elasticSearch.ts:226-236` | RESOLVED | FIX_NOW | Round 2: partly fixed. T-6 covers `GetSearchData` only. `GetSearchSuggestion` (the grey completion text) still logs the typed words and the raw error, and the last "throw as today" still carries the raw index message (`serverRequests/Search.tsx:126-133`, `:444-448`). Round 3: fixed in `plan.md` > T-6, AC-5. |
| FND-17 | security | info | The header tells any caller some server state, for example that the AI key is missing. The spec chose these values on purpose. | FR-6, FR-7, AC-14 | RESOLVED | FIX_NOW | The reviewer asks for no change. Round 2: fixed in `plan.md` > T-4. |
| FND-18 | security | info | The 500 answer of the two routes already names the search technology in its body. This is old. T-5 edits the same answers, and AC-14 checks only the header. | T-5; `app/api/products/searchInCatalog/route.ts:126-133`, `app/api/products/featured/route.ts:87-94` | RESOLVED | FIX_NOW | Round 2: fixed in `plan.md` > T-5, AC-14, for the 500 answers. See FND-33. |
| FND-19 | security | info | `qaView` (show the QA shop) must come only from `qaMode()`. Suggested: a unit test that a normal request never sees QA shops in the list, the results or the chips. | T-6; `utils/server/qaMode.ts` | RESOLVED | FIX_NOW | Round 2: fixed in `plan.md` > T-6, AC-4. |
| FND-20 | performance | major | Box searches wait for each other. Next.js sends Server Actions (the calls the box uses) one at a time per browser. A shopper types "red", stops, then types "red dress": the second search starts only after the first one ends. Each new text can now also wait for the meaning step, up to 1.5 s. The speed check does not measure this case. | T-6, NFR-6; `components/Home/Search/SearchIcon.tsx:277` | RESOLVED | FIX_NOW | Suggested: add a "type, stop, type more" case to the speed check. Round 2: fixed in `plan.md` > Validation strategy, third speed case. Both "red" and "red dress" must be new texts. |
| FND-21 | performance | major | The "new text" speed check can pass by mistake, for 4 reasons. (1) Two-word texts already wait about 2 s for the analyser, which hides the meaning step. (2) Saved answers in Redis (the fast store) can help the second build. (3) A quick 429 looks fast. (4) T-2 measures before the work, but the plan says "same day". | T-2, T-11, NFR-6, Validation strategy | RESOLVED | FIX_NOW | Suggested: report one-word and two-word texts apart, use new texts per build, count only runs where meaning ran, and measure both builds at T-11. Round 2: partly fixed. Reasons 1, 2 and 4 are closed. Reason 3 is closed for the meaning step only: a quick 429 of the text analyser still makes a two-word search look fast. The plan also sets no smallest number of good samples (`services/elastic/analyzeSearchText.ts:199-204`). Round 3: fixed in `plan.md` > Validation strategy, speed rules. See FND-40. |
| FND-22 | performance | minor | The plan does not say how the sort script gets the meaning list. The script runs for every matching product, so ids in the script text, or a long list search, cost time. | T-1 (c), T-6, OQ-13 | RESOLVED | FIX_NOW | Same concern as FND-5. Round 2: fixed in `plan.md` > OQ-13, T-1 (c). See FND-35. |
| FND-23 | performance | minor | "Load More" and the first open still fetch 20 full products and throw them away. `noProducts` is accepted but never used. | T-6; `serverRequests/Search.tsx:143` | RESOLVED | FIX_NOW | Round 2: fixed in `plan.md` > T-6, AC-4. |
| FND-24 | performance | minor | The speed check has only a median (the middle value), so slow searches stay hidden. 10 texts are few. | Validation strategy | RESOLVED | FIX_NOW | Round 2: fixed in `plan.md` > Validation strategy. |
| FND-25 | performance | minor | The `meaning_matches` count can add work to later pages, which ask for no counts today. | T-5; `services/elastic/elasticSearch.ts:430`, `:454` | RESOLVED | FIX_NOW | Round 2: fixed in `plan.md` > T-5, AC-6. |
| FND-26 | performance | info | "Dress" and "dress" make two AI calls, because the saved vector keeps upper and lower case. | T-6; `services/elastic/semanticTextSearch.ts:86-101` | RESOLVED | FIX_NOW | Round 2: fixed in `plan.md` > T-4, AC-8. |
| FND-27 | performance | info | The box can use up the AI quota of the text analyser too. They share the second key. | Risks; `utils/server/imageEmbedding.ts:88-91` | RESOLVED | FIX_NOW | See also FND-6. Round 2: fixed in `plan.md` > Integration surface, Risks. |
| FND-28 | performance | info | All test guests share one limit of 20 new texts per minute. Many word tries in the anchor step can cause `skipped-limit`, and AC-27 / AC-28 stay unproved in that run. | T-10; `services/elastic/semanticTextSearch.ts:203-219` | RESOLVED | FIX_NOW | Round 2: fixed in `plan.md` > How the browser tests stay honest. |
| FND-29 | senior | minor | Two rules of the plan conflict. One says each text goes to the route once. A row in Risks says the test asks once more after a busy answer. With a slow AI, the second call gives `skipped-recent-failure`, and that is red. The owner accepted a skip there. | T-10, Risks, AC-27 | RESOLVED | FIX_NOW | New in round 2. Suggested: keep the first value, or drop the second call. Round 3: fixed in `plan.md` > How the browser tests stay honest, Risks. |
| FND-30 | senior | minor | The plan does not say what happens when all 5 words find the product but also more than 20 others. A red would blame search by mistake. A skip goes past AC-29, which allows a skip only when the index has no products. | T-10, Risks, AC-26, AC-29 | RESOLVED | FIX_NOW | New in round 2. The limit of 20 is needed only for cases that look for a row in the box. Round 3: partly fixed. The full product name does not always bring the product into the first 20 cards. The text analyser removes colour and material words ("Red Cotton Dress" can become "dress" plus red), and then asks for a stored colour (`text_colors`), which some products miss. A healthy search can then give a red night. Suggested: check first that the route answer for the full name holds the product, and take another product if not. Also: the box takes 90 characters at most (`SearchIcon.tsx:572`), and SRCH-12 has the same weak point with colour words. Round 4: the main part is fixed. One weak point stays in SRCH-12. The plan leaves out only the colours stored for that product. If "Red Cotton Dress" has no stored red, the pair "red dress" is still used and can lose the product. The plan also does not say what happens when a name has fewer than two usable words. Suggested: take a product with two usable words, and move to another product when no pair works. Round 5: fixed in `plan.md` > How the browser tests stay honest. |
| FND-31 | senior | minor | `/verify` does not run `qaLock.live.spec.ts`. That file and the QA seed search "Trydos" in the box and read the first 20 cards. T-6 changes the order of those cards. If the seed finds no QA row, the whole account lane stops. | T-6, Integration surface, Validation strategy; `tests/e2e/harness/qaSeed.ts:1390-1478` | RESOLVED | FIX_NOW | New in round 2. No proof that it breaks. Suggested: run that file once at `/verify`. Round 3: fixed in `plan.md` > Validation strategy, third command. See FND-38. |
| FND-32 | senior | info | The compare page also calls the product search route. The plan does not name it. Nothing breaks there. | Integration surface; `components/global/compare.tsx:128-148` | RESOLVED | FIX_NOW | New in round 2. One line is enough. Round 3: fixed in `plan.md` > Integration surface. |
| FND-33 | security | minor | A good answer (200) still names the AI model. For 2 or more words, the `isAnalyzed` field holds the model name, or the raw error text when the analyser fails. The box sends the same field to the browser. | T-5, T-6, AC-14; `services/elastic/analyzeSearchText.ts` | RESOLVED | FIX_NOW | New in round 2. An old leak, next to FND-18. Round 3: fixed in `plan.md` > T-4, AC-14. |
| FND-34 | security | minor | The speed script types 12 texts in the real box. The old build does not know the test mark, so those words count in "Popular searches" and in the sitemap, also after the deploy. | T-2, T-11, NFR-5; `components/Home/Search/useSearchLog.ts` | RESOLVED | FIX_NOW | New in round 2. Suggested: the script blocks the call that logs the search. Round 3: fixed in `plan.md` > Validation strategy, last speed rule. |
| FND-35 | performance | minor | T-1 (c) checks that the sort script runs, not that it sorts right. The ids in the list become text, and the product id is a number. If the script compares them wrongly, nothing fails, but the meaning order is lost. | T-1 (c), OQ-13, AC-2 | RESOLVED | FIX_NOW | New in round 2. Suggested: T-1 (c) also checks the order. Round 3: fixed in `plan.md` > OQ-13, T-1 (c). |
| FND-36 | performance | minor | The second try runs on every error. When the index is slow, the first query can wait 8 s, and the second one 8 s more, while the next search waits in line. | T-6, NFR-1, NFR-6; `services/elastic/elasticsearch.config.ts:20-22` | RESOLVED | FIX_NOW | New in round 2. Suggested: say what happens after a timeout. Round 3: partly fixed. Timeouts are closed. But "too busy" answers (429, 502, 503, 504) are also errors, so the second try runs. The index client already sends a 502, 503 or 504 three times, so one search can send 6 queries. Security and performance both found this. Suggested: a second try only for a real refusal (400, or a script error). Round 4: fixed in `plan.md` > Approach, T-6, AC-5. |
| FND-37 | performance | info | The same order may be possible with fixed scores and no sort script. Not tested. | OQ-13, T-1 (c) | RESOLVED | FIX_NOW | New in round 2. A possible backup if T-1 (c) fails. Round 3: fixed in `plan.md` > OQ-13, T-1 (d). |
| FND-38 | senior | info | The QA seed (it makes the hidden test shop) skips itself when a setting is missing. The rule "a skip is no proof" names only the SRCH cases. | Validation strategy; `tests/e2e/harness/qaSeed.ts:361-389` | RESOLVED | FIX_NOW | New in round 3. Suggested: a skipped seed also counts as "not proved". Round 4: fixed in `plan.md` > Validation strategy, third command. |
| FND-39 | security | info | Two log rules do not fit together. T-4 says the full analyser error stays in the server log. T-6 says the box logs only the short form. The analyser's error is plain text, and the short form of plain text is empty. So the log cannot say why the analyser failed. | T-4, T-6; `services/elastic/elasticSearch.ts:229-236` | RESOLVED | FIX_NOW | New in round 3. Suggested: log the analyser's own text, as the listing does. It holds no shopper words. Round 4: fixed in `plan.md` > T-6, AC-5. |
| FND-40 | performance | minor | The speed check leaves out its slowest searches. It counts only `used` and `used-none-close`. A search that waited the full 1.5 s says `skipped-deadline` and is dropped. Up to 6 of 18 can disappear, and the result looks better than it is. The "red", then "red dress" case has no smallest number of samples. | Validation strategy, T-6, NFR-6 | RESOLVED | FIX_NOW | New in round 3. Suggested: drop only the quick busy answers. Round 4: fixed in `plan.md` > Validation strategy, speed rules. See FND-44. |
| FND-41 | performance | minor | The 1.5 s limit is per try. When the connection is lost, the index client tries 2 more times and waits between tries. The meaning list or the photos can then hold the box for 3 to 6 s. | T-6, NFR-1, NFR-6; `services/elastic/elasticsearch.config.ts:22` | RESOLVED | FIX_NOW | New in round 3. Suggested: no extra tries for these two searches. Round 4: fixed in `plan.md` > T-6, AC-5. |
| FND-42 | senior | minor | A busy AI can still give a red night. After a busy answer, a text is good only when the anchor is the first product. A word that finds 8 products, with the anchor in place 3, is good on a normal night and not good on a busy one. If all texts end like that, the test fails. NFR-3 says that a busy AI gives a skip, never a red test. | How the browser tests stay honest; NFR-3, AC-27 | RESOLVED | FIX_NOW | New in round 4. Suggested: when only the busy value stopped a text, skip with that value. Round 5: fixed in `plan.md` > How the browser tests stay honest, Risks. See FND-47. |
| FND-43 | security | info | T-6 says that the analyser's error text holds no shopper words. This is a little too strong. For a refusal that is not a 429, up to 200 characters come from the AI service, and the app does not control them. Only the server log gets them, the same as today. | T-6; `services/elastic/analyzeSearchText.ts:206-209` | RESOLVED | FIX_NOW | New in round 4. Suggested: one line in the plan, no code. Round 5: fixed in `plan.md` > T-6. See FND-49. |
| FND-44 | performance | minor | The speed check can say "passed" when search by meaning never works. `failed-search` always counts as a slow answer, but a refused query fails at once, and then the box does less work. No rule asks for a smallest number of samples where meaning really ran. | Validation strategy, speed rules; NFR-6 | RESOLVED | FIX_NOW | New in round 4. Suggested: a smallest number of `used` or `used-none-close` samples in each group. Round 5: fixed in `plan.md` > Validation strategy, speed rules. See FND-50. |
| FND-45 | performance | minor | The "red", then "red dress" case has two answers in each sample. The rules speak of one. If "red" gets a quick busy answer, "red dress" hardly waits, and the sample hides the waiting that this case must measure. The senior lens found this too. | Validation strategy, speed rules; NFR-6 | RESOLVED | FIX_NOW | New in round 4. Suggested: leave out the sample when either answer is a quick skip. Round 5: fixed in `plan.md` > Validation strategy, speed rules. |
| FND-46 | performance | info | One try also removes the quick repair of an old, closed connection. After a quiet time, one search could show words only and the red note, while the index is healthy. Not proved on staging. | T-6, FR-5 | RESOLVED | FIX_NOW | New in round 4. It is the price of the FND-41 fix. No plan change suggested. Round 5: fixed in `plan.md` > Risks. |
| FND-47 | senior | minor | The busy skip does not say which cases it covers. A good text matters only for cases that look for the product's row in the box (SRCH-03 and SRCH-11). On the listing, meaning cannot push a word match down. So on a busy night, SRCH-01, 02, 04, 05 and 06 can skip for no reason. | How the browser tests stay honest; AC-15, AC-16, AC-18 to AC-20, AC-27 | OPEN | DEFER | New in round 5. Suggested: name the cases that need a good text. The others use the first text whose answer holds the product. |
| FND-48 | senior | minor | The proof looks at 20 products, but the filters page shows 10 at first. When the product is number 13, the text is "good" and the product is not on the first screen. SRCH-01, SRCH-02 or SRCH-15 can then go red while search is healthy. | How the browser tests stay honest; AC-15, AC-16, AC-28; `components/Listing/FiltersPageContent.tsx:201` | OPEN | DEFER | New in round 5. Suggested: on the listing, the test scrolls until the product shows or the list ends. |
| FND-49 | security | info | "Only the server log gets them" is not exact. `LogServerError` sends errors to Sentry (the error service) and to the gateway's error log. | T-4, T-6; `utils/serverErrorReporter.ts:65-84` | OPEN | DEFER | New in round 5. Suggested: correct the words. No code. The same record holds the user's login tokens on the way to the gateway's log. That problem is older than this ticket and needs its own ticket. |
| FND-50 | performance | minor | The plan does not say what happens when the speed result is "not proved". Only "over the limit" stops the work. So the PR could open without proof of NFR-6. It can really happen: the check makes about 72 vector calls and 72 analyser calls to the free AI. | Validation strategy, speed rules; NFR-6 | OPEN | DEFER | New in round 5. Suggested: "not proved" also stops before the PR and goes to the owner. |

## Decision

`APPROVED`

- Rationale: all 46 earlier findings are resolved and no major finding is open. The owner marked the 4 new findings (FND-47 to FND-50) `DEFER`. The owner gave no extra reason in words.
- Major findings: all 5 (FND-1, FND-11, FND-12, FND-20, FND-21) were `FIX_NOW` and are resolved.
- Round 1, 2026-12-23: `CHANGES_REQUESTED` (28 findings `FIX_NOW`).
- Round 2, 2026-12-23: `CHANGES_REQUESTED` (11 findings `FIX_NOW`).
- Round 3, 2026-12-23: `CHANGES_REQUESTED` (6 findings `FIX_NOW`).
- Round 4, 2026-12-23: `CHANGES_REQUESTED` (6 findings `FIX_NOW`).

## Approvals

- Owner: decided `APPROVED` on 2026-12-23 in round 5, after passing the questions (4/4).

## ADR reference

- ADR: none

## Required Follow-up Actions

- None. No finding is open with `FIX_NOW`.
