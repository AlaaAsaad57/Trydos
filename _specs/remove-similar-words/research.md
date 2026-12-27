---
ticket: remove-similar-words
stage: research
mode: standard
status: complete
owner: ai_agent
updated: 2026-12-27
links:
  clickup:
  github:
---

# Research — remove-similar-words

> Read-only phase. **No implementation is allowed in this command.**

> **In short**
> - What changes: nothing yet. This doc lists every use of similar words and what a removal costs.
> - Why: the app has two kinds of similar words, and they are not equal. The words of a **product** change little. The words of a **colour** carry the one-word colour searches.
> - What you will see: without the colour words, "blue" finds 6 products on staging instead of 34. Without the product words, it still finds 34.
> - Main risk: the colour words. Search by meaning does not bring those products back.
> - Next: `spec` fixes the scope. The owner answers OQ-1 (do the colour words go too?).

## Goal

Stop every use of similar words in the app: the search queries, the seller
dashboard, and any other place.

## Relevant directories

- `services/elastic/` — builds the search queries. `helpers.ts` is the only file
  that names the words.
- `components/SellerDashboard/productEdit/` — the seller's product form.
- `app/api/seller/products/ai-autofill/` — "Add with AI": reads a photo and
  fills the form.
- `serverRequests/` — `product.tsx` builds the product page's SEO tags.
- `public/translations/` — the texts in Arabic, Turkish and Kurdish.
- `tests/` — the unit suite.

### Every use in the app code

**F-1 — product words in search.** `custom_products.similar_words` is in 9 field
lists of `services/elastic/helpers.ts`: lines 1678–1679, 1695–1697, 1714–1715,
1733, 1750, 1893, 1909, 2032 and 2046. Each list also names other fields (name, details, labels …), so no
list becomes empty.

**F-2 — colour words in search.** `similar_words_colors` is in one clause of its
own, lines 1834–1845. It names no other field. So without it the whole clause goes.

**F-3 — who runs these queries.** All three builders sit under one function,
`buildBaseConditions` (`helpers.ts:1326`, called at `:1458`). The listing pages,
the search box and the mobile app's route all use it.

**F-4 — the seller form** (`components/SellerDashboard/productEdit/`):

| Part | Where |
|---|---|
| the input box | `sections.tsx:1723–1800`, used at `:1880` and `:1913` |
| empty rows and the setter | `sections.tsx:1805–1831`, `:1899` |
| the row type and the reader | `helpers.ts:319–335`, `:900` |
| what a save sends | `helpers.ts:1626–1633` (create), `:1645–1647` (update) |
| the change list before a save | `helpers.ts:2302`, `:2320–2324` |
| comments that name the field | `helpers.ts:1256`, `:1311` |

**F-5 — "Add with AI".** The route asks the AI model for "3 to 10 similar words"
(`_autofill.ts:310`), lists the field as part of the answer (`:358`, `:369`) and
cleans it (`:430–440`, `:464`). `aiPrefill.ts:26` and `:109` put it into the form.

**F-6 — product page keywords.** `serverRequests/product.tsx:385` adds
`product.similar_words` to the page's `keywords`. The backend's answer has no
such field: 3 of 3 staging products gave only `name, details, images, brand,
category, label_names, boutique` (2026-12-27). So this line does nothing today.

**F-7 — translated texts only this feature uses:** "Similar Words", "Type a word
and press Enter", "Keywords" and "Keywords / Search Terms", in all 3 files. No
other code asks for them.

**F-8 — docs and data files that name the words:**

- Say what the app does today: `docs/features/H-seller-dashboard/SL-04-product-editing.md`,
  `docs/testing/search-test-notes.md`, `docs/testing/e2e-coverage-matrix.md` (SDP-x43),
  `docs/testing/LIVE_TEST_ROADMAP.md`, `docs/production-readiness/15-seller-dashboard-catalog.md`,
  `docs/production-readiness/BLOCKERS-BY-SECTION.md`, `E2E-PRODUCTION-SAFETY.md`,
  `search-rules-audit.ar.md`.
- Copies of backend data or contracts: `es_cataloug_mapping.json`,
  `product-edit-json.json`, `shop-seller-product-boutique-apis.md`.
- History: `docs/testing/summaries/*`, older `_specs/*`.

### What a removal costs (staging, 2026-12-27)

You type "ازرق" (blue). Today 36 products match. Without the colour words, 3 do.

The test ran the app's own query builder against the staging index for shoppers
in `sy`, and only read data. The index has 126 visible products: 41 hold product
words and 69 hold colour words. 41 searches ran.

**F-9 — product words: a small cost, but not zero.** 10 of the 41 searches lost
products. No search gained one.

| Search | Before → after | Products that leave | Search by meaning keeps it? |
|---|---|---|---|
| شوكولا (chocolate) | 5 → 4 | chocolate sweet | no |
| t-shirt | 119 → 118 | قميص الارجنتين (Argentina shirt) | no |
| ملابس (clothes) | 26 → 25 | Adult Princess Peach Costume | no |
| لابتوب (laptop) | 2 → 1 | HP ProBook | yes |
| عباية سوداء (black abaya) | 11 → 10 | Womens Abaya | yes |
| فستان (dress) | 19 → 18 | telfast | no |
| فستان احمر (red dress) | 31 → 30 | telfast | no |
| دراجة نارية (motorbike) | 13 → 10 | Single chair, HP Wireless Mouse, Double Blanket | no |
| العاب (toys) | 34 → 33 | Womens Abaya | no |
| اسود (black) | 28 → 27 | The Emerald Monarch Cuff | no |

By name, the first 3 rows are right products that shoppers lose. Rows 4 and 5
are right products that stay. Rows 6 to 9 are wrong matches, so losing them is
good. For the last row we did not check the colour of the product.

**F-10 — colour words: a large cost for one-word colour searches.**

| Search | Today | Without product words | Without colour words | Still lost when search by meaning helps |
|---|---|---|---|---|
| blue | 34 | 34 | 6 | 27 |
| ازرق (blue) | 36 | 36 | 3 | 31 |
| black | 31 | 31 | 7 | 24 |
| اسود (black) | 28 | 27 | 7 | 21 |
| red | 32 | 32 | 22 | 10 |
| احمر (red) | 14 | 14 | 2 | 12 |
| white | 18 | 18 | 6 | 12 |
| ابيض (white) | 12 | 12 | 3 | 8 |

The last column removes both kinds of words, then adds the products that search
by meaning finds.

**F-11 — why nothing else catches a colour.** The AI step that reads a colour
out of the text runs only for two or more words
(`docs/testing/search-test-notes.md` > "The color / size analyzer"). So "black
shoes" gets a real colour filter, and "black" alone does not. The colour buttons
in the filter panel read another field, `text_colors`, so they do not change.

**F-12 — the colour words also bring wrong products.** "men" matches 6 products
only through colour words, for example a "Women Summer Shirts".

## Relevant config files

- None. No env variable or feature flag controls the words.

## Possibly affected services

- **Search (Elasticsearch, the search copy):** the queries name fewer fields.
  The index itself does not change.
- **Core backend (seller saves):** a save no longer sends
  `custom_data[i][similar_words][]`. **F-13:** today the app already sends no such
  key when the list is empty (`helpers.ts:1631`, `:1645`), so a save without it is
  a normal request.
- **AI model:** a shorter request and answer.
- **Mobile app:** uses the same search code, so its results change in the same way.
- **Admin dashboard:** another repository. It is not changed here.

## Test / validation commands available

- `pnpm lint` — ESLint and the translation-key rule.
- `node_modules/.bin/tsc --noEmit --pretty false` — types.
- `pnpm lint:i18n-parity` — the 3 translation files have the same keys.
- `pnpm test:run` — the unit suite (Vitest).
- `pnpm build` — the production build.

**Test layout.** Unit tests mirror the source path under `tests/`, named
`<file>.test.ts(x)`. The runner is Vitest. The strict expected-failure marker is
`it.fails` (example: `tests/components/Orders/ChangeAddressWidget.test.tsx:189`).

Tests that name the words today:

- `tests/components/SellerDashboard/productEdit/`: `sections`, `helpers`,
  `aiPrefill`, `serverErrors`, `ProductEditor`, `AiAutofillDialog`
- `tests/app/api/seller/products/ai-autofill/`: `_autofill`, `route`
- `tests/services/elastic/helpers.test.ts` tests the search conditions
  (`:2042–2082`) but never names the words.
- No browser test in `tests/e2e/` names them.

## Risks and unknowns

- **One-word colour searches shrink** if the colour words go (F-10). Impact: high
  for that kind of search. Likelihood: certain.
- **Words already saved.** We cannot see what the backend does with them when an
  update does not send them: keep them or clear them. Impact on this app: none,
  because nothing reads them any more. Impact elsewhere: unknown.
- **Order inside a result list changes a little.** Example: for "ملابس"
  (clothes), 19 of the first 20 products stay in the first 20.
- **Small catalogue.** Staging shows 126 products. A bigger shop can give other
  numbers.

## Open questions

| ID   | Question | Why it matters |
|------|----------|----------------|
| OQ-1 | Do the colour words (`similar_words_colors`) go too, or only the product words? | "blue" falls from 34 products to 6 (F-10). |
| OQ-2 | Which docs and data files change (F-8)? | History and backend copies would become false if edited. |
| OQ-3 | Must the app clear the words that are already saved? | The app cannot see what the backend does with them. |
| OQ-4 | A backend refusal that names `similar_words` shows as plain text today (`tests/components/SellerDashboard/productEdit/serverErrors.test.ts:358`). Does this stay? | The box is gone, so a refusal can have no box to point at. |

## Notes

- No code was changed during research.
- The staging test only read data. It ran inside the storefront container. The
  scripts are outside the repository.
