---
ticket: remove-similar-words
stage: verify
mode: standard
status: complete
owner: developer
updated: 2026-12-27
links:
  clickup:
  github:
---

# Verify — remove-similar-words

> Final validation and impact review before the ticket is closed.

> **In short**
> - What changes: the app no longer uses the similar words of a product. All 9 checks (AC-1 to AC-9) are met.
> - Why it can close: every criterion is met, and the owner passed the quiz on the second attempt.
> - What you will see: no "Similar Words" box in the product form. Colour searches work as before.
> - Main risk: the full unit suite is red because of 7 old tests in 5 other files.
> - Next: the pull request, with `/wf:publish-pr`. The owner accepted the 7 old failures for this ticket.

## Checks performed

Each `AC-n` is one numbered check from `spec.md` that proves the work is done.
The exit code is the number a command gives back: 0 means success.

- Validation profile: `logic-change` (lint, type check, unit suite), plus `pnpm lint:i18n-parity`.
- The unit suite ran in 2 parts. Both parts end with exit 1 because of the 7 old tests under Findings. The results below come from the same run, read test by test.

| AC ID | Check / test case | Command (resolved) | Exit | Output summary | Result |
|-------|-------------------|--------------------|------|----------------|--------|
| AC-1 — product words are out of the search | `tests/services/elastic/helpers.test.ts`, "AC-1: …" for 1, 2, 3 and 4 words | `pnpm test:run` | 1 (old tests) | 4 of 4 cases pass; file 158 of 158 | met |
| AC-2 — colour words stay | the same file, "AC-2: …" for 1, 2, 3 and 4 words | `pnpm test:run` | 1 (old tests) | 4 of 4 cases pass | met |
| AC-3 — no box in the form | `sections.test.tsx`, adding; editing and viewing | `pnpm test:run` | 1 (old tests) | file 66 of 66 | met |
| AC-4 — nothing is saved | `productEdit/helpers.test.ts`, update and create | `pnpm test:run` | 1 (old tests) | file 94 of 94 | met |
| AC-5 — not in the list of changes | `productEdit/helpers.test.ts`, "shows no change when only the similar words differ" | `pnpm test:run` | 1 (old tests) | file 94 of 94 | met |
| AC-6 — the AI is not asked | `_autofill.test.ts`, `route.test.ts`, `aiPrefill.test.ts` | `pnpm test:run` | 1 (old tests) | 25 of 25, 14 of 14, 7 of 7 | met |
| AC-7 — page keywords | `tests/serverRequests/product.test.ts` | `pnpm test:run` | 1 (old tests) | file 53 of 53 | met |
| AC-8 — the four texts are gone | translation check, lint, and a text search | `pnpm lint:i18n-parity`; `pnpm lint` | 0; 0 | 3103 keys in all three files; none of the four texts found | met |
| AC-9 — no app code names product words | a text search | `git grep -i -E "similar[_ -]?words?\|toWords"` | 0 | only the 3 `similar_words_colors` lines are left | met |

The other three changed test files also pass: `serverErrors.test.ts` 65 of 65,
`ProductEditor.test.tsx` 85 of 85, `AiAutofillDialog.test.tsx` 17 of 17.

**Integration surface.** It held. The three users of the search builder still get
one shared query, and the colour lines did not change. This was checked with unit
tests, not with a live search. The live check comes after the deploy: search
"blue" (34 products before) and "ازرق" (36 before).

## Commands run

| Command | Exit | Result |
|---|---|---|
| `pnpm lint` | 0 | 0 errors, 89 warnings |
| `node_modules/.bin/tsc --noEmit --pretty false` | 0 | no errors |
| `pnpm lint:i18n-parity` | 0 | 3103 keys in all three files |
| `pnpm test:run`, part 1 of 2 | 1 | 4288 passed, 4 failed, 1 expected failure, 1 error outside a test |
| `pnpm test:run`, part 2 of 2 | 1 | 4992 passed, 3 failed |

The code was the same before and after these commands.

## Findings — confirmed bugs, out of scope

`implement.md` has no `BUG-n` row, so there is none to carry forward. But 7 old
tests fail. They fail the same way on the commit this branch starts from
(`f63dfaeee`). Their files are not on the plan's list. Nobody has checked yet
whether the test or the app is wrong.

| Test file | Failing tests |
|---|---|
| `tests/components/ListingPage/FilterItem.test.tsx` | 1 |
| `tests/components/Notifications/NotificationItem.test.tsx` | 2 |
| `tests/components/SellerDashboard/ShopInfo.test.tsx` | 1 |
| `tests/components/Chat/components/ChatListSearch.test.tsx` | 1 |
| `tests/components/Chat/pages/ChatLists.test.tsx` | 2 |

One error outside a test is also old: `IntersectionObserver is not defined`,
during `NavigationLoaderGate.test.tsx`. It shows on both commits too.

**Owner's decision, 2026-12-27:** accept the 7 old failures for this ticket. They
stay recorded here, and a separate ticket can fix them. No such ticket is open yet.

## Observability & runtime impact review

- Were any `observability/` runtime configs changed by this ticket? No.
- No protected runtime path changed.

## Sign-off

- Outcome: verified. Quiz attempt 1 failed (2 of 3); attempt 2 passed (3 of 3).
- Final ticket state: completed, at `verify`
- Sign-off: owner, 2026-12-27
- Commit: none created at verify
- Notes: `_specs/e2e-listing-filter-sort-paging/ticket.md` is changed too, but it is not part of this ticket.
