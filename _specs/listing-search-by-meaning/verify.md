---
ticket: listing-search-by-meaning
stage: verify
mode: standard
status: complete
owner: developer
updated: 2026-12-13
links:
  clickup:
  github:
---

# Verify — listing-search-by-meaning

> Final check of every AC in `spec.md` against the code on branch
> `ticket/listing-search-by-meaning` (uncommitted, base `development` at
> `c19a1edf9`). Nothing was edited here except this file and the gate record.

## Checks performed

- Validation profile: `full` (`.claude/project-config.yaml`: lint, typecheck,
  unit-tests, build).

### Declared tests (`plan.md > Tests`)

Command for every unit row below (one run, all declared files plus the guard
test added at BLK-001):

`npx vitest run tests/services/elastic/elasticSearch.test.ts tests/services/elastic/semanticTextSearch.test.ts tests/services/elastic/helpers.test.ts tests/utils/server/paidRouteGuard.test.ts tests/components/Server/ProductListConainer.test.tsx tests/components/ListingPage/ProductInfiniteScroll.test.tsx tests/app/api/products/searchInCatalog/route.test.ts tests/app/api/products/featured/route.test.ts tests/cache/noRuntimeReadsInCachedTree.test.ts`
→ **exit 0**, 9 files, 315 tests passed. A second run with `--reporter=verbose`
listed each case below by name as `✓`.

| AC ID | Check / test case | Command (resolved) | Exit | Output summary | Result |
|-------|-------------------|--------------------|------|----------------|--------|
| AC-1 | elasticSearch.test.ts › "AC-1 a search text sends one meaning kNN of 200 products before the listing query" | vitest (above) | 0 | ✓ | pass |
| AC-2 | elasticSearch.test.ts › "AC-2 a listing with no search text, or one character, sends no kNN, calls no model and reads no headers" | vitest (above) | 0 | ✓ | pass |
| AC-3 | elasticSearch.test.ts › "AC-3 the listing reads the overlay's cached vector for the shopper's raw text, and calls the model only when it is missing" | vitest (above) | 0 | ✓ | pass |
| AC-4 | semanticTextSearch.test.ts › "asks for 200 products from 1000 candidates with the visibility rules only, QA shops hidden" | vitest (above) | 0 | ✓ | pass |
| AC-5 | semanticTextSearch.test.ts › "keeps exactly the ids at or above the 20th cosine plus the margin, and all ids under 20 hits" | vitest (above) | 0 | ✓ | pass |
| AC-6 | helpers.test.ts › "with a meaning list, the words clause becomes words OR id list, and every other condition stays outside it" | vitest (above) | 0 | ✓ | pass |
| AC-7 | elasticSearch.test.ts › "AC-11 the analyser's colour joins the words part only…"; helpers.test.ts › "analyser colours and sizes are ANDed with the words, not added as chips"; elasticSearch.test.ts › "the analyser's sizes … join the words part and stay out of `applied`" | vitest (above) | 0 | ✓ ×3 | pass |
| AC-8 | helpers.test.ts › "the scoring query gives the words branch today's clauses and the id clause a fixed score of 0, and keeps the id tie order"; staging probe (a): 13/13 words scores unchanged, meaning-only = 0, id order | vitest (above); probe in implement.md | 0 | ✓ | pass |
| AC-9 | elasticSearch.test.ts › "AC-9 a price sort with a meaning list sends today's sort clause and the plain OR condition, not the scoring form"; helpers.test.ts › "isRelevanceSort is true exactly when buildSortClause gives the relevance order" | vitest (above) | 0 | ✓ ×2 | pass |
| AC-10 | elasticSearch.test.ts › "AC-10 the facets and the related scope use the same OR condition as the grid"; "the price histogram uses the same OR condition, and the photo pick is sent before it" | vitest (above) | 0 | ✓ ×2 | pass |
| AC-11 | ProductListConainer.test.tsx › "later pages keep the shopper's own search text, not the analysed name, and the first page goes to the grid"; ProductInfiniteScroll.test.tsx › "later pages keep the shopper's own search text, not the analysed name"; elasticSearch.test.ts › "AC-10 a multi-word search reaches the analyser once; the words part uses its name and `applied` keeps the shopper's text" | vitest (above) | 0 | ✓ ×3 | pass |
| AC-12 | semanticTextSearch.test.ts › "moves the matched colour group and photo to the front, and leaves unmatched products alone"; elasticSearch.test.ts › "AC-12 with no colour chip the listing runs the photo pick on this page's products and shows the matched photo first" | vitest (above) | 0 | ✓ ×2 | pass |
| AC-13 | elasticSearch.test.ts › "AC-13 with a colour chip picked, the listing sends no photo pick and keeps the chip colour first" | vitest (above) | 0 | ✓ | pass |
| AC-14 | elasticSearch.test.ts › "page 1 opens the snapshot before the analyser answers, then runs the kNN in it, then the listing in it"; "a facets-only request runs the kNN on the index, with no snapshot"; staging probe (b): kNN in a snapshot, 99 hits | vitest (above) | 0 | ✓ ×2 | pass |
| AC-15 | elasticSearch.test.ts › "a kNN 'snapshot missing' error reopens once…"; "an expired snapshot on the listing query reopens once and runs the kNN again…"; "after one reopen, a second failure is not retried"; staging probe (c): 404 `search_context_missing_exception` | vitest (above) | 0 | ✓ ×3 | pass |
| AC-16 | elasticSearch.test.ts › "AC-16 a model error, a cache error, a kNN error, a limit hit or an empty list gives today's words query and result, and no log holds the words"; "a kNN error that is not 'snapshot missing' does not reopen…"; "AC-16 a failed photo pick keeps the same products"; semanticTextSearch.test.ts › the 5 vector-step cases (limit, cached text not counted, shared call, 60 s memory, save not awaited) | vitest (above) | 0 | ✓ ×8 | pass |
| AC-17 | semanticTextSearch.test.ts › "the vector step gives up after 1.5 s in total, a slow cache included"; "a vector that arrives after the deadline is still saved for the next request" | vitest (above) | 0 | ✓ ×2 | pass |
| AC-18 | elasticSearch.test.ts › "AC-18 `applied` holds the shopper's own colours and sizes, never the analyser's" | vitest (above) | 0 | ✓ | pass |
| AC-19 | semanticTextSearch.test.ts › the 7 `semanticTextSearch` overlay cases, unchanged | vitest (above) | 0 | ✓ ×7 (e.g. "keeps the text order and shows the photo that matched the words", "reuses a kept vector with no model call") | pass |
| AC-20 | `tests/app/api/products/searchInCatalog/route.test.ts`, `tests/app/api/products/featured/route.test.ts`, existing cases; the route files are not changed | vitest (above) | 0 | both files passed | pass |
| AC-21 | Manual staging measurement (declared `none — manual`). Numbers in `implement.md > Speed check`: page 1 +411 ms p50 (over +300), first new text +797 ms (over +650), page 2 +100 ms (OK). Reported to the owner, who accepted both over-target numbers "for now" (2026-12-13). | — | — | written down + reported | pass |
| (extra, FR-12) | paidRouteGuard.test.ts › "ipFromHeaders reads the same headers in the same order as clientIp" | vitest (above) | 0 | ✓ | pass |
| (BLK-001) | noRuntimeReadsInCachedTree.test.ts (23 cases) | vitest (above) | 0 | ✓ 23 | pass |

### Profile checks

| Check | Command | Exit | Output summary | Result |
|-------|---------|------|----------------|--------|
| typecheck | `next typegen` then `node_modules/.bin/tsc --noEmit --pretty false` | 0 | no errors | pass |
| lint | `pnpm lint` | 1 | 3 errors, 87 warnings. The 3 errors are in `components/Chat/components/TaggedMessages.tsx:142` and `components/Chat/components/messages/MessageTagPicker.tsx:88` (i18n keys "Search a tag", "New tag" missing from ar/tr/ku) and `tests/components/DemoApp1/walletLive.test.tsx:92`. All three files and `public/translations` are unchanged against `HEAD` (`git diff --quiet HEAD` passed). | fail — not this ticket (finding F-1) |
| lint (changed files) | `npx eslint` on the 14 changed source and test files | 0 | no errors | pass |
| unit-tests | `pnpm test:run` | 1 | 9 failed, 8972 passed, 1 expected fail. 8 are the known failures in 6 files that also fail on unchanged code (implement.md). The 9th, `tests/components/global/compare.test.tsx` › "loads both products named in the address…", passed 3 of 3 when run alone (17/17 each time); its code and test are unchanged against `HEAD` and import no changed module. | fail — not this ticket (findings F-2, F-3) |
| build | `pnpm build` with `.env.server`, Elasticsearch and Redis through an SSH tunnel to `10.70.10.20` (the CI build's method; the local `.env` names stopped hosts) | 0 | compiled 9.0 s, TypeScript 14.8 s, 340/340 static pages, `/sy-en` included | pass |

## Commands run

- `npx vitest run <the 9 declared files>` → exit 0, `Test Files 9 passed (9)`, `Tests 315 passed (315)`
- `node_modules/.bin/tsc --noEmit --pretty false` → exit 0
- `pnpm lint` → exit 1, `✖ 90 problems (3 errors, 87 warnings)`
- `npx eslint <14 changed files>` → exit 0
- `pnpm test:run` → exit 1, `Test Files 7 failed | 718 passed (725)`, `Tests 9 failed | 8972 passed | 1 expected fail (8982)`
- `npx vitest run tests/components/global/compare.test.tsx` ×3 → `Tests 17 passed (17)` each time
- `pnpm build` (env above) → exit 0, `✓ Generating static pages using 7 workers (340/340)`

## Integration surface — did it hold?

- `buildBaseConditions` 4th argument: the keyword overlay and the other call
  sites pass 3 arguments, and their tests pass unchanged.
- Vector step shared with the overlay: the 7 overlay cases pass unchanged
  (AC-19). The overlay gets no per-caller limit, as planned.
- `clientIp` behaviour unchanged (`ipFromHeaders` case; the paid-route tests pass).
- `serverRequests/cached/home.ts`: the plan said it never reaches the header
  read at runtime. That held at runtime (AC-2 case; the build prerendered
  `/sy-en`). But the plan missed that the **static** import walk of
  `tests/cache/noRuntimeReadsInCachedTree.test.ts` reaches 5 new reads. This
  was BLK-001; the owner chose to add the 5 reasons to `REVIEWED`.
- Ordering: the server change and the web client change are in the same tree
  and must be committed and deployed together (plan Rollback).
- Not done yet (needs a deploy): the plan's manual browser walk on staging
  (`/sy-en/filters?search=فستان احمر`, pages 1–2, photo, no analyser chip,
  search box shows the shopper's text). The unit cases for AC-11, AC-12 and
  AC-18 cover the same rules. Do the walk after the push to `development`.
- Mobile known gap: the OQ-16 note is in `docs/mobile-pit-pagination-guide.md`;
  the mobile team must get it before the deploy.

## Findings — confirmed bugs, out of scope

`implement.md` recorded no `BUG-n`. This run found these, all outside
`plan.md > Files to change`:

| BUG  | Scenario that is wrong | Confirming test (file::case + marker) | Where the bug lives | Expected vs actual | Ticket |
|------|------------------------|---------------------------------------|---------------------|--------------------|--------|
| F-1 | `pnpm lint` fails on `development` | `pnpm lint` | `components/Chat/components/TaggedMessages.tsx`, `components/Chat/components/messages/MessageTagPicker.tsx` (missing ar/tr/ku keys), `tests/components/DemoApp1/walletLive.test.tsx` | expected exit 0; actual 3 errors | _(to open)_ |
| F-2 | 8 unit tests fail on unchanged code | `FilterItem`, `NotificationItem` ×2, `ShopInfo`, `ChatListSearch`, `ChatLists` ×2, `productEdit/sections` | those 6 test files / their components | expected pass; actual fail, also with this branch's edits stashed | _(to open)_ |
| F-3 | `compare.test.tsx` fails in some full runs only | `tests/components/global/compare.test.tsx` › "loads both products named in the address and puts them side by side" | test timing under full-suite load | expected pass; actual `expected '' to be 'Shirt'` once, then 3/3 pass alone | _(to open, flaky)_ |

## Observability & runtime impact review

- Were any `observability/` runtime configs changed by this ticket? **no**
  (`git status` shows no `observability/**` path; the unrelated Grafana edits
  are parked in `stash@{0}`).

## Sign-off

- Outcome: verified
- Final ticket state: completed
- Sign-off: developer (owner) — gate attempt 2 passed 3/3, degraded (see
  `comprehension.md`)
- Commit: none created at verify (VF-10 / ADR-008). Delivery is `/wf:publish-pr`.
- Notes:
  - Speed over target on page 1 and on the first new text, accepted by the
    owner for now.
  - Before delivery: commit the listed files one by one (never `git add -A`;
    the publish helper does it, see memory), send the OQ-16 note to the
    mobile team, then do the staging browser walk after the deploy.
  - After delivery: restore `stash@{0}` on `development`, then remove the
    copied block from `.git/info/exclude`.
