---
ticket: remove-similar-words
stage: spec
mode: standard
status: complete
owner: developer
updated: 2026-12-27
links:
  clickup:
  github:
---

# Spec — remove-similar-words

> Define *what* must be true when done. **No implementation details, no file
> names, no code.**

> **In short**
> - What changes: the app stops using the similar words of a **product**. The similar words of a **colour** stay in search.
> - Why: the owner decided it on 2026-12-27, after seeing that "blue" would fall from 34 products to 6 without the colour words.
> - What you will see: the seller form has no "Similar Words" box. Colour searches work as today.
> - Main risk: 10 of 41 test searches lose 1 to 3 products. A few are right ones, such as "chocolate sweet" for "شوكولا".
> - Next: `plan` names the files, the steps and the tests.

## Feature Name

Remove product similar words

## Business Goal

A seller sees a "Similar Words" box for every language. Those words are never
shown to a shopper, and only the search reads them. The owner wants the app to
stop using them everywhere.

On staging the words do little: 31 of 41 test searches found the same products
without them (`research.md > F-9`, the measured cost of a removal).

So the seller form gets shorter, and search depends on what the shopper can
really see: name, description, labels, category, brand and colour.

## User Story

> As the owner, I want the app to stop using product similar words everywhere,
> so that search and the seller form no longer depend on them.

## Functional Requirements

Each FR-n is one thing the app must do after the change.

- **FR-1** — A search never compares the typed text with a product's similar
  words. Example: "دراجة نارية" (motorbike) no longer finds "Single chair".
- **FR-2** — A search still compares the typed text with the similar words of a
  product's colours, exactly as today. Example: "blue" still finds blue products.
- **FR-3** — The seller's product form has no similar-words box, when adding and
  when editing, in any language.
- **FR-4** — Saving a product never sends similar words. This also holds for a
  product that already has some.
- **FR-5** — The list of changes shown before a save never names similar words.
- **FR-6** — "Add with AI" (it fills the form from a photo) does not ask the AI
  model for similar words, and does not pass any on.
- **FR-7** — The product page's keywords tag holds only the name, brand,
  category and boutique.
- **FR-8** — Texts that only this feature used are gone from the three
  translated languages.
- **FR-9** — The team docs that describe today's app no longer say that the app
  has product similar words.

## Non-Functional Requirements

- **NFR-1** — No other search field changes, and no field changes its weight (its
  share of the score). Example: the product name still counts most.
- **NFR-2** — No search becomes slower. The queries only read fewer fields.

## Constraints

- The search index and the backends do not change. They are other teams' work.
- Search by meaning (the step that compares what words mean) does not change.

## Edge Cases

- **A product with saved words is opened and nothing is changed.** The form shows
  no change to save.
- **A product with saved words is edited and saved.** The save carries the row
  id, language, name and description as today, and no similar words.
- **The AI model sends similar words anyway.** They are dropped.
- **A search with 1, 2, 3 or more words.** The app builds each kind in a
  different way. FR-1 and FR-2 hold for all of them.

## Research Questions Resolved

An `OQ-n` is an open question from research. All four have an answer.

| OQ   | Answer | Lands in |
|------|--------|----------|
| OQ-1 | The owner chose on 2026-12-27: only the product words go. The colour words stay. | FR-1, FR-2, AC-1, AC-2 |
| OQ-2 | Docs that describe today's app change. History, and copies of backend data or contracts, stay as they are. | FR-9, AC-9, Out of Scope |
| OQ-3 | No. The app does not clear saved words. Nothing in the app reads them any more. | Out of Scope |
| OQ-4 | The rule stays: a backend refusal that names a field the form does not show appears as plain text. Similar words need no special case any more. | AC-3 |

## Open Questions

- None.

## Acceptance Criteria Mapping

An `AC-n` is a numbered check that proves the work is done.

| ID   | Acceptance criterion | Maps to requirement |
|------|----------------------|---------------------|
| AC-1 | For a search of 1, 2, 3 and 4 words, no part of the query names a product's similar words. Every other product field keeps its weight. Example: "red dress" still looks in name, description and labels. | FR-1, NFR-1, NFR-2 |
| AC-2 | For the same searches, the query still names the colour words, with today's weights. Example: "blue" still finds products whose colour list has "blue". | FR-2 |
| AC-3 | The seller form shows no similar-words box when adding, editing or viewing a product. Name and description still work in each language. | FR-3 |
| AC-4 | A save sends no similar words, for a new product and for an edited one, even if the loaded product has them. The row id, language, name and description are still sent. | FR-4 |
| AC-5 | The list of changes never has a line for similar words. Name and description changes are still listed. | FR-5 |
| AC-6 | The request to the AI model does not mention similar words. If the model sends them anyway, the answer and the filled form do not hold them. | FR-6 |
| AC-7 | The keywords tag holds only name, brand, category and boutique, even if the backend sends similar words. | FR-7 |
| AC-8 | The four texts that only this feature used are gone from the Arabic, Turkish and Kurdish files. The three files still have the same keys. | FR-8 |
| AC-9 | No app code names product similar words any more, and the docs that describe today's app are updated. | FR-9 |

## Out of Scope

- The similar words of colours (owner's choice, OQ-1).
- Deleting words that are already saved in the backend or in the search index.
- Removing the field from the backend or from the index.
- The admin dashboard. It lives in another repository.
- Old records: test summaries, finished tickets, and copies of backend data or
  contracts.
- Getting back the lost right products (for example "chocolate sweet" for
  "شوكولا"). The seller can put the word in the name or description.
