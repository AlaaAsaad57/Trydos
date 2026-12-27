---
ticket: remove-similar-words
stage: review
mode: standard
status: complete
owner: reviewer
updated: 2026-12-27
links:
  clickup:
  github:
---

# Review — remove-similar-words

> Review gate — run by the ticket owner themselves (self-review). A comprehension
> check at the gate is the integrity control. Evaluates the spec and plan before
> any implementation.

> **In short**
> - What changes: nothing yet. Three read-only reviewers read the spec and the plan.
> - Why: this is the last cheap moment to change the plan.
> - What you will see: 1 major finding and 7 minor ones. None says that the approach is wrong.
> - Main risk: a few right products leave the search results. FND-5 (stored words) is closed by the owner's answer.
> - Next: approved by the owner on 2026-12-27. `implement` creates the branch and makes the change.

## Review Scope

`spec.md` and `plan.md`, with `research.md` as the evidence. The reviewers also
read the code that the plan names. They changed nothing and ran no test.

## Plan Summary

The app stops using the similar words of a **product**: in search, in the seller
form, in saves, in "Add with AI" and in the page keywords. The similar words of a
**colour** stay, so "blue" still finds 34 products and not 6. Nothing new is built.

## Risks

- The colour words could be deleted by mistake, because the names look alike
  (FND-1). The AC-2 test guards them.
- A few right products leave the search results (`research.md > F-9`).

## Assumptions

- The backend accepts a save without the words. Today's app already sends such a
  save when the list is empty (`research.md > F-13`).
- Nothing else in this app reads the product words.
- The backend ignores the similar words that a save sends (the owner, 2026-12-27).

## Open Questions

- None. The owner answered the one question (FND-5).

## Panel Findings (advisory)

> Written before the gate questions. They inform the owner and never block the
> decision. `FND-n` is the n-th finding. When two reviewers raised the same point,
> it has one row.

| ID | Lens | Severity | Finding | Ref (AC-n / step / file) | Status | Owner's disposition | Notes / Rationale |
|---|---|---|---|---|---|---|---|
| FND-1 | senior (also security, performance) | minor | The plan says 14 product-word lines leave the search file. The code has 12, in 9 lists. A person who looks for 2 more could delete a colour line. Also, research writes "1695–1697", but line 1696 is a label field that must stay. | T-2; `services/elastic/helpers.ts:1678–2046`; `research.md > F-1` | OPEN | | The AC-1 test should name each expected field and weight by hand. |
| FND-2 | senior | minor | Two more lines in one doc describe the box in other words: "search keywords" (line 43) and "keywords" (line 80). A search for "similar words" does not find them. | AC-9; `docs/features/H-seller-dashboard/SL-04-product-editing.md` | OPEN | | |
| FND-3 | senior | minor | The final text search can miss names such as `SimilarWordsInput` and `toWords`, so unused code could stay. | T-8; AC-9 | OPEN | | Search without regard to capital letters, and include `toWords`. |
| FND-4 | senior | minor | The plan rewrites one test into a general case that another test in the same file already proves. | Tests; `serverErrors.test.ts:358` and `:63` | OPEN | | Delete the case instead. |
| FND-5 | security (also senior, as minor) | **major** | The first normal save after the deploy may clear the words that are stored in the backend. An update sends every language row, so even a price edit could clear the words in all four languages at once. Nobody knows today if the backend keeps or clears words that are not sent. A code revert does not bring them back. The spec says "The app does not clear saved words", and that may be false. | `components/SellerDashboard/productEdit/helpers.ts:1645`; `spec.md > OQ-3`; `plan.md > Rollback` | OPEN | DISMISS | The owner said on 2026-12-27: "backend will ignore what we sent for similar words". So a save with or without the words gives the same result. We did not test this on staging. |
| FND-6 | security | minor | One commit holds the search part, which a revert undoes fully, and the save part, which it may not. | Rollback | OPEN | | Two commits: search first, then the form, the saves and the AI part. |
| FND-7 | security | minor | The check after the deploy tests only colour words. No product-word search and no call to the mobile route is listed. | Validation strategy | OPEN | | Also search "red dress" and "لابتوب", and call `/api/products/searchInCatalog` once. |
| FND-8 | security | minor | The admin dashboard, in another repository, may still show or edit these words. They would have no effect in search. Nobody checked that repository. | Integration surface | OPEN | | Tell the admin dashboard and backend teams before the deploy. |

The performance reviewer found no speed problem: the change only removes fields,
adds no request, and leaves no field list empty. The reviewer also noted that the
AI answer format names the field twice (`_autofill.ts:358` and `:369`), and both
must go together.

## Decision

`APPROVED`

- Rationale: the owner passed the gate (3 of 3) and chose `approved` on 2026-12-27.
  The major finding, FND-5, is dismissed: the backend ignores the similar words
  that a save sends.
- The seven minor findings stay open and need no new plan. FND-1 to FND-4 and FND-6
  are about how to build inside the approved files, so `implement` follows them.
  FND-7 adds checks after the deploy. FND-8 is a message to other teams.

## Approvals

- Approver (owner): developer, 2026-12-27

## ADR reference

- ADR: none

## Required Follow-up Actions

- none
