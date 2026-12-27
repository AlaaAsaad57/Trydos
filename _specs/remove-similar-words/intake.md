---
ticket: remove-similar-words
stage: intake
mode: standard
status: complete
owner: developer
updated: 2026-12-27
links:
  clickup:
  github:
---

# Intake — remove-similar-words

> First stage. Qualify the request only. **No technical planning allowed.**

> **In short**
> - What changes: the app stops using "similar words" in search, in the seller's product form, and in every other place.
> - Why: the owner asked for it on 2026-12-27. The request gives no reason.
> - What you will see: the seller form has no "Similar Words" box, and a search no longer matches those hidden words.
> - Main risk: a product found today only through its similar words may leave the search results.
> - Next: `research` (read-only) finds every use and measures which searches change on staging.

## Ticket Reference

- Slug: `remove-similar-words`
- No ClickUp ticket was given.
- Source: the owner's message in chat on 2026-12-27: "we need to delete the
  similar words usage in queries and in the seller dashboard and in any place,
  run as wf ticket".

## Ticket Summary

"Similar words" are extra search words stored with a product. A shopper never
sees them on the page. The search reads them, so a product can match a word that
is not in its name. The owner wants the app to stop using them.

A first look at the code shows these uses:

| Place | What it does today | Source |
|---|---|---|
| Search queries | matches the typed text against each product's similar words | `services/elastic/helpers.ts:1678`–`2032` |
| Search queries, colours | matches the typed text against the similar words of the product's **colours** | `services/elastic/helpers.ts:1838`–`1840` |
| Seller product form | a "Similar Words" box for each language | `components/SellerDashboard/productEdit/sections.tsx:1723` |
| Seller save and change list | sends the words to the backend, and lists a change to them | `components/SellerDashboard/productEdit/helpers.ts:1631`, `:1645`, `:2302`, `:2320` |
| "Add with AI" | asks the AI model for 3 to 10 similar words | `app/api/seller/products/ai-autofill/_autofill.ts:310` |
| Product page keywords | adds the words to the page's `keywords` tag | `serverRequests/product.tsx:385` |

## Ticket Metadata

- id / slug: `remove-similar-words`
- title: Remove similar words from the search queries, the seller dashboard and every other place
- owner: developer
- created: 2026-12-27
- links: none yet

## User Story

> As the owner, I want the app to stop using similar words everywhere, so that
> search and the seller form no longer depend on them.

## Acceptance Criteria Presence Check

- Present? no, not as a list.
- Notes: the request gives the outcome: no use of similar words in the queries,
  in the seller dashboard, or in any other place. `spec` turns it into `AC-n`
  (a numbered check that proves the work is done).

## Test Cases Presence Check

- Present? no.
- Notes: unit tests for today's behaviour exist (for example
  `tests/components/SellerDashboard/productEdit/sections.test.tsx:1243`). `plan`
  says which ones change.

## Workflow Type Check

- Is the goal to *understand* something that already exists? no.
- Is the goal to *choose between options*? no — the owner already decided to
  remove the words.
- Does a command reproduce behaviour contradicting a *sourced* expectation? no —
  nothing is reported as broken.
- Is the change to make already known, leaving only building it? yes.

**How the type was resolved** (CU-7):

| | |
|---|---|
| Resolved type | `development` |
| Source | `argument` (the owner wrote "run as wf ticket"; the change is a code change) |
| ClickUp field said | — |
| Argument said | `development` |

## Missing Information

For `research` (none of these block intake):

- Which searches lose products on staging when the words are gone.
- What the backend does with the words already saved, when an update no longer
  sends them.
- Whether search by meaning depends on the words.

For the owner:

- Do the similar words of **colours** go too? They are a separate field
  (`similar_words_colors`). `docs/testing/search-test-notes.md:13` says they let
  "red" or "احمر" find red products.
- One other ticket is still open: `chat-reminders-tags-archive-unread-edit`, at
  `verify`, last changed 2026-09-27. This ticket does not wait for it.

## Readiness Status

`READY`

- Justification: the goal and the scope are clear. The colour question is about
  the edge of the scope, and `research` first measures what it costs.
