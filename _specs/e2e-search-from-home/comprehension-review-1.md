---
ticket: e2e-search-from-home
stage: review
attempt: 1
status: complete
owner: developer
updated: 2026-12-23
result: failed
score: 2/3
threshold: 1.0
decision: none
missed: "Q1 (integration): who reads the search log"
degraded: "3 of 3 administered, 2 cleared CG-8 outright — 1 admitted on the falsifier's miss; the ceiling and the rounds left FND-1, FND-12 and FND-20 without a question"
evaluator:
  host: claude
  actor: owner
links:
  clickup:
  github:
---

# Comprehension — e2e-search-from-home

> The gate asks the owner about the plan before a decision is recorded.
> All answers must be right. This round had 2 right answers out of 3, so there
> is no decision and the ticket stays at `review`.

## Review gate

| # | Question (from the artifact) | Sources | Axis | Falsified (CG-8) | Owner's answer | Correct? | Re-read |
|---|------------------------------|--------|------|------------------|----------------|----------|---------|
| 1 | Finding FND-11 says one reader of the search log is missing from the plan's "Integration surface". Which reader of that log does the section already name? | `review.md > FND-11`; `plan.md > Integration surface` | integration (CG-5) | yes | The search sitemap | No | `plan.md > Integration surface` ("Who else depends on them"), then `review.md > Panel Findings`, row FND-11 |
| 2 | Finding FND-21 says one kind of text hides the time that the meaning step adds. Which kind? | `review.md > FND-21` | panel finding (CG-6) | short | A two-word text | Yes | — |
| 3 | Which browser check has no case of its own in the plan? | `spec.md > AC-27`; `plan.md > How the browser tests stay honest` | tests | yes | SRCH-17 | Yes | — |

The next attempt asks new questions.
