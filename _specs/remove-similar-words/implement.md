---
ticket: remove-similar-words
stage: implement
mode: standard
status: complete
owner: developer
updated: 2026-12-27
links:
  clickup:
  github:
---

# Implement — remove-similar-words

> Record of what was actually built, following `plan.md`.

> **In short**
> - What changes: the app no longer reads, shows, saves or asks for the similar words of a product.
> - Why: the owner asked to remove them. The colour words stay, because "blue" would drop from 34 products to 6 without them (`research.md`).
> - What you will see: the product form has no "Similar Words" box. A few searches lose 1 to 3 products.
> - Main risk: a wrong delete in the search query. Hand-written tests now check every field and every weight.
> - Next: the verify stage, which checks each result and asks you a short quiz.

## Changes made

**Search**

- `services/elastic/helpers.ts` — removed the 12 lines that looked in
  `custom_products.similar_words`. The 3 colour lines (`similar_words_colors`) did not change.

**Seller dashboard**

- `components/SellerDashboard/productEdit/sections.tsx` — removed the "Similar Words" box and its two uses.
- `components/SellerDashboard/productEdit/helpers.ts` — removed the field from loading, saving (create and update) and the list of changes. `parseSimilarWords` is gone.
- `components/SellerDashboard/productEdit/aiPrefill.ts` — "Add with AI" fills only the language, name and description of a row.

**"Add with AI" on the server**

- `app/api/seller/products/ai-autofill/_autofill.ts` — the AI model is no longer asked for these words. If it sends them anyway, the server drops them.
- `app/api/seller/products/ai-autofill/route.ts` — one comment.

**Product page and texts**

- `serverRequests/product.tsx` — the page keywords are the name, brand, category and boutique.
- `public/translations/translations.ar.js`, `translations.tr.js`, `translations.ku.js` — removed the four texts nobody uses now.

**Docs**

- `docs/features/H-seller-dashboard/SL-04-product-editing.md`, `docs/testing/search-test-notes.md`,
  `docs/testing/LIVE_TEST_ROADMAP.md`, `docs/production-readiness/15-seller-dashboard-catalog.md`,
  `docs/production-readiness/BLOCKERS-BY-SECTION.md`, `E2E-PRODUCTION-SAFETY.md` — no longer describe the product words.
- `docs/testing/e2e-coverage-matrix.md` — removed row SDP-x43 (the box) and lowered the four counts that included it by one.

## Changes prepared (uncommitted)

No commit was made. The changed files are the ones above, plus these ten test files:

- `tests/services/elastic/helpers.test.ts`
- `tests/serverRequests/product.test.ts`
- `tests/app/api/seller/products/ai-autofill/_autofill.test.ts`
- `tests/app/api/seller/products/ai-autofill/route.test.ts`
- `tests/components/SellerDashboard/productEdit/helpers.test.ts`
- `tests/components/SellerDashboard/productEdit/sections.test.tsx`
- `tests/components/SellerDashboard/productEdit/aiPrefill.test.ts`
- `tests/components/SellerDashboard/productEdit/serverErrors.test.ts`
- `tests/components/SellerDashboard/productEdit/ProductEditor.test.tsx`
- `tests/components/SellerDashboard/productEdit/AiAutofillDialog.test.tsx`

`_specs/e2e-listing-filter-sort-paging/ticket.md` also shows as changed. It was
changed before this ticket started. Do not put it in this ticket's commit.

## Deviations from plan

- **12 lines, not 14.** The plan says 14 query lines. The real number is 12, as
  the review found (FND-1, the 1st review finding).
- **One old test fixed.** `sections.test.tsx`, "sets a choice, clears it by picking
  it again…", failed before any app code changed. It expected the icon address
  without `/image/upload/`. The app added that part on 2026-11-26 (`bfae3eb6e`).
  The media server answers 200 with it and 401 without it, so the app is right.
  Only the expected address in the test changed. The file is on the plan's list.
- **One check moved.** The deleted `similar_words` case in `serverErrors.test.ts`
  also proved that a refused field with no input marks nothing. That check now
  sits in the general case (AC-4 of that file), so no coverage is lost.

## Tests written

Each AC is one check that proves the work is done. The new checks were red
before the app code changed, and green after. AC-2 was green both times: it
protects something that must not change.

| AC   | Test file | Test case | Disposition carried out |
|------|-----------|-----------|-------------------------|
| AC-1 — product words are out of the search | `tests/services/elastic/helpers.test.ts` | "AC-1: '…' never looks in a product's similar words, and keeps every other field and weight" — 1, 2, 3 and 4 words | extend |
| AC-2 — colour words stay | `tests/services/elastic/helpers.test.ts` | "AC-2: '…' still looks in the similar words of colours, with the same weights" — 1, 2, 3 and 4 words | extend |
| AC-3 — no box in the form | `tests/components/SellerDashboard/productEdit/sections.test.tsx` | "shows no similar-words box when adding a product"; "…when editing or viewing a product that has some" | extend |
| AC-4 — nothing is saved | `tests/components/SellerDashboard/productEdit/helpers.test.ts` | "is saved without them, and still sends the row id, language, name and description"; "sends no similar words for a new product, even if the row holds some" | extend |
| AC-5 — not in the list of changes | `tests/components/SellerDashboard/productEdit/helpers.test.ts` | "shows no change when only the similar words differ" | extend |
| AC-6 — the AI is not asked | `_autofill.test.ts`, `route.test.ts`, `aiPrefill.test.ts` | "does not ask the model for similar words"; "drops similar words the model sends anyway"; "puts only the language, name and description into the translation row…" | extend |
| AC-7 — page keywords | `tests/serverRequests/product.test.ts` | "uses only the name, brand, category and boutique as keywords, even if the backend sends similar words" | extend |
| AC-8 — the four texts are gone | — | `pnpm lint:i18n-parity` passes; a search finds none of the four texts | existing |
| AC-9 — no app code names product words | — | a search finds only the 3 colour lines | none (a search is the proof) |

## Findings — confirmed bugs, out of scope

No confirmed app bug, so there is no `BUG-n` row. But the unit suite was already
red before this ticket. These 7 tests fail the same way on the commit this branch
starts from (`f63dfaeee`). Their files are not on the plan's list, so they were
not changed. Nobody has checked yet whether the test or the app is wrong.

| Test file | Failing tests | What it says |
|-----------|---------------|--------------|
| `tests/components/ListingPage/FilterItem.test.tsx` | 1 | a colour name is not in the shopper's language |
| `tests/components/Notifications/NotificationItem.test.tsx` | 2 | the row picture has another address |
| `tests/components/SellerDashboard/ShopInfo.test.tsx` | 1 | the banner address now has `/image/upload/` |
| `tests/components/Chat/components/ChatListSearch.test.tsx` | 1 | the contact search did not run |
| `tests/components/Chat/pages/ChatLists.test.tsx` | 2 | a chat, and a contact with no chat, are not shown |

GitHub does not show them. Its scheduled run uses `main`, which is 361 commits
behind this branch.

## Validation run during implementation

- The ten changed test files, before the app code changed — 22 failed, 562 passed. 21 failures are this ticket; 1 is the old icon test.
- The same files, after — 583 passed, 1 failed (the old icon test). After its fix, `sections.test.tsx` passes 66 of 66.
- `tsc --noEmit` — no errors.
- `eslint` on the changed code and test folders — 0 errors, 12 warnings. All 12 are about unused "disable" comments.
- `pnpm lint:i18n-parity` — passed, 3103 keys in all three files.
- Full unit suite, in 4 parts — 9279 passed, 8 failed, 1 expected failure. One of the 8 is the old icon test, fixed after that run started. The other 7 are in the table above.
- The same run also reported one error outside a test: `IntersectionObserver is not defined`, from `components/Listing/ListingHeaderCollapse.tsx` during `NavigationLoaderGate.test.tsx`. This ticket does not touch either file.
- The 6 files with failures, on the untouched commit — the same 8 failures. On this branch — 7.
