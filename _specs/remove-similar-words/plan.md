---
ticket: remove-similar-words
stage: plan
mode: standard
status: complete
owner: developer
updated: 2026-12-27
links:
  clickup:
  github:
---

# Plan — remove-similar-words

> Decide the approach before changing code. Plan only — no implementation here.

> **In short**
> - What changes: 7 code files, 3 translation files, 10 test files and 7 docs. Almost every edit deletes lines.
> - Why: the app must stop using the similar words of a product. The colour words stay, so "blue" still works.
> - What you will see: no "Similar Words" box in the seller form. Search loses a few products (`research.md > F-9`).
> - Main risk: deleting the colour words by mistake. Their name also starts with `similar_words`. A test guards them (AC-2).
> - Next: `review`, the gate where the owner approves or refuses this plan.

## Approach

Delete, do not switch off. Each place that names the product words loses those
lines, and nothing new is built. We considered an on/off setting. We rejected it: the
owner asked for a removal, and a setting would leave all the code in place.

```
seller form ──► save ──► backend ──► search index ──► search query ──► shopper
   box ✂         ✂                    (not ours)          ✂
Add with AI ✂                                       colour words stay ✔
```

✂ = this ticket cuts it here.

One name trap: `custom_products.similar_words` (product words) goes.
`similar_words_colors` (colour words) stays. So no "replace all" on `similar_words`.

## Steps

Each T-n is one step.

1. **T-1 — tests first.** Change the tests in the Tests table below. Run them and see
   the new checks fail, because the code still uses the words. The AC-2 check passes
   from the start: it guards what must not change.
2. **T-2 — search.** Remove the 14 `custom_products.similar_words.*` lines from the 9
   field lists. Example: the "exact phrase" list keeps name, slug, descriptors
   and labels. Leave the colour clause alone.
3. **T-3 — seller form.** Remove the box, the field on the translation row, its reader,
   the two save loops and the two change-list lines. Correct the two comments
   that name the field.
4. **T-4 — "Add with AI".** Remove the instruction line, the answer field, the
   cleaning function with its two limits, and the hand-off to the form.
5. **T-5 — page keywords.** Remove the one line that adds the words.
6. **T-6 — translations.** Remove the four texts from all three files in one edit.
7. **T-7 — docs.** Update the seven docs listed below.
8. **T-8 — check.** Search the app code for the words. Only `similar_words_colors`
   may be left. Then run the validation profile.

## Files to change

Code — each file, and what leaves it:

- `services/elastic/helpers.ts` — the product words in the 9 search field lists (lines 1678–2046).
- `components/SellerDashboard/productEdit/sections.tsx` — the `SimilarWordsInput` box, its two uses, and the empty value in new rows.
- `components/SellerDashboard/productEdit/helpers.ts` — `Translation.similar_words`, `parseSimilarWords`, the save loops, the change-list lines, two comments.
- `components/SellerDashboard/productEdit/aiPrefill.ts` — the field in the AI hand-off.
- `app/api/seller/products/ai-autofill/_autofill.ts` — the instruction, the answer field, `toWords` and its two limits.
- `app/api/seller/products/ai-autofill/route.ts` — one comment that lists what the route suggests.
- `serverRequests/product.tsx` — the words in `keywords` (line 385).
- `public/translations/translations.ar.js`, `public/translations/translations.tr.js`, `public/translations/translations.ku.js` — "Similar Words", "Type a word and press Enter", "Keywords", "Keywords / Search Terms".

Tests — all exist already:

- `tests/services/elastic/helpers.test.ts` — new cases for AC-1 and AC-2.
- `tests/components/SellerDashboard/productEdit/sections.test.tsx` — the two box tests go; new cases for AC-3; rows lose the field.
- `tests/components/SellerDashboard/productEdit/helpers.test.ts` — the reader test goes; AC-4 and AC-5 checks; rows lose the field.
- `tests/components/SellerDashboard/productEdit/aiPrefill.test.ts` — AC-6 for the filled form.
- `tests/components/SellerDashboard/productEdit/ProductEditor.test.tsx` — the AI test data loses the field.
- `tests/components/SellerDashboard/productEdit/AiAutofillDialog.test.tsx` — the AI test data loses the field.
- `tests/components/SellerDashboard/productEdit/serverErrors.test.ts` — the similar-words case becomes a general one: a field name with no input is shown as text.
- `tests/app/api/seller/products/ai-autofill/_autofill.test.ts` — AC-6 for the request and the answer; the two word-cleaning tests go.
- `tests/app/api/seller/products/ai-autofill/route.test.ts` — the model still sends the words, and the answer must not hold them.
- `tests/serverRequests/product.test.ts` — a new case for AC-7.

Docs — they describe today's app:

- `docs/features/H-seller-dashboard/SL-04-product-editing.md` — the "Search keywords" point and `parseSimilarWords`.
- `docs/testing/search-test-notes.md` — the product words line. The colour words line stays.
- `docs/testing/e2e-coverage-matrix.md` — row SDP-x43 goes, and the counts that include it.
- `docs/testing/LIVE_TEST_ROADMAP.md` — the old create fault about these words.
- `docs/production-readiness/15-seller-dashboard-catalog.md` — rows W-19 and W-25.
- `docs/production-readiness/BLOCKERS-BY-SECTION.md` — the same two rows.
- `E2E-PRODUCTION-SAFETY.md` — the two notes about the old create fault.

No protected runtime path is in this list.

## Integration surface

- **Components / shared config touched:** `buildBaseConditions` in
  `services/elastic/helpers.ts`. It builds the conditions of every product
  search. No env variable, port or index setting changes.
- **Who else depends on them:** the listing pages, the search box, and the mobile
  app's search route (`/api/products/searchInCatalog`). All three change in the
  same way. The filter counts and the price cards use the same conditions, so
  they stay in step with the products.
- **Overlapping flows:**
  - *Search by meaning* joins its products to the words search with OR. It does
    not read the words. It still finds "HP ProBook" for "لابتوب" (laptop).
  - *The product editor* uses one form for typing, for "Add with AI" and for
    editing. All three share the translation row that loses the field.
  - *Backend refusals* are matched to form fields by name. Similar words were
    never on that list, so the matching does not change.
- **Ordering / lockstep dependencies:** none. During a deploy, an open seller tab
  can still hold the old code. It accepts an AI answer without the words
  (`aiPrefill.ts:109` uses an empty list). Its old save still sends the words,
  and the backend accepts them as today.
- **What breaks if this is wrong:** if the colour clause goes by mistake, "ازرق"
  (blue) falls from 36 products to 3. No error shows, only a short list. The
  AC-2 test catches it.

## Tests

One row per check. "extend" means: the test file exists, and the case goes into it.

| AC   | Existing coverage found | Disposition | Test file | Test case / name |
|------|-------------------------|-------------|-----------|------------------|
| AC-1 | none for the field names — searched `tests/services/elastic/` (`helpers.test.ts:2042–2082` checks the shape, not the fields) | extend | `tests/services/elastic/helpers.test.ts` | "never looks in a product's similar words, for 1, 2, 3 and 4 words, and keeps every other product field and weight" |
| AC-2 | none — searched `tests/services/elastic/` | extend | `tests/services/elastic/helpers.test.ts` | "still looks in the similar words of colours, with the same weights" |
| AC-3 | `sections.test.tsx::adds similar words by button and Enter…` and `::has no word controls in view mode` prove the opposite | extend | `tests/components/SellerDashboard/productEdit/sections.test.tsx` | "shows no similar-words box when adding, editing or viewing"; the name and description cases stay |
| AC-4 | `helpers.test.ts:940` and `:1020` prove the opposite | extend | `tests/components/SellerDashboard/productEdit/helpers.test.ts` | "a product that has similar words is loaded and saved without them", for create and update |
| AC-5 | `helpers.test.ts:1203` and `:1208` prove the opposite | extend | `tests/components/SellerDashboard/productEdit/helpers.test.ts` | the change-list case: name and description only; and no change for a loaded product nobody edited |
| AC-6 | `_autofill.test.ts:213`, `:366`, `:380` and `aiPrefill.test.ts:63` prove the opposite | extend | `tests/app/api/seller/products/ai-autofill/_autofill.test.ts`, `tests/app/api/seller/products/ai-autofill/route.test.ts`, `tests/components/SellerDashboard/productEdit/aiPrefill.test.ts` | "does not ask the model for similar words"; "drops similar words the model sends anyway"; "the filled row holds only language, name and description" |
| AC-7 | none for `keywords` — searched `tests/serverRequests/product.test.ts` | extend | `tests/serverRequests/product.test.ts` | "the keywords are the name, brand, category and boutique only" |
| AC-8 | the parity check and the lint rule for missing keys | existing | — | `pnpm lint:i18n-parity` and `pnpm lint`, plus a search for the four texts at verify |
| AC-9 | none — a search is the proof, not a unit test | none — a text search at verify proves it; a unit test that reads source files adds nothing | — | — |

## Validation strategy

- Validation profile: logic-change
- Profile source: `pre-existing`
- The profile runs lint, the type check and the unit suite (`pnpm test:run`).
- Also run `pnpm lint:i18n-parity` for AC-8. The profile does not include it.
- For AC-9, search the app code for `similar_words`, `similar words` and
  `parseSimilarWords`. Only `similar_words_colors` may be left.
- After the deploy to staging, search "blue" and "ازرق" once by hand. Compare
  with 34 and 36 products (2026-12-27). Staging stock changes, so the numbers can
  move a little.

## Rollback

- Revert the one commit. No data, index or env change is needed.
- One limit: we do not know if the backend keeps the saved words when a save
  does not send them (`research.md > Risks and unknowns`). If it clears them, a
  revert brings back the box, but not the words of products saved in between.

## Out of scope

- The colour words, the backend field, the index field and the admin dashboard.
- `es_cataloug_mapping.json`, `product-edit-json.json` and
  `shop-seller-product-boutique-apis.md`: copies of backend data and contracts.
- `docs/testing/summaries/*` and finished `_specs/*`: history.
- `search-rules-audit.ar.md`: a local file that git does not track.
- A new way to add synonyms.
