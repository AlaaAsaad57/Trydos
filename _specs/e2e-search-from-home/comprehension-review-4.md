---
ticket: e2e-search-from-home
stage: review
attempt: 4
status: complete
owner: developer
updated: 2026-12-23
result: passed
score: 3/3
threshold: 1.0
decision: CHANGES_REQUESTED
missed:
degraded: "3 of 3 administered, 2 cleared CG-8 outright — 1 admitted on the falsifier's miss (the integration question)"
evaluator:
  host: claude
  actor: owner
links:
  clickup:
  github:
---

# Comprehension — e2e-search-from-home

> The gate asks the owner about the plan before a decision is recorded.
> This is the gate for the third version of the plan: 3 right answers out of 3.
> The earlier tries are in `comprehension-review-1.md` to `comprehension-review-3.md`.

## Review gate

| # | Question (from the artifact) | Sources | Axis | Hops | Options (correct + distractors) | Falsified (CG-8) | Owner's answer | Correct? |
|---|------------------------------|---------|------|------|---------------------------------|------------------|----------------|----------|
| 1 | Which of these does the text analyser share with the search box's meaning step? | `plan.md > Integration surface`; `review.md > FND-27` | integration (CG-5) | 2 | The first AI key; The per-caller limit; The saved vector; **The second AI key** (correct) | short | The second AI key | Yes |
| 2 | How many good samples does each group need in the speed check? | `plan.md > Validation strategy` | speed check | 1 | 6; **12** (correct); 15; 18 | yes | 12 | Yes |
| 3 | Which browser check asks the route for 100 products? | `plan.md > How the browser tests stay honest`; `spec.md > AC-26` | tests | 2 | SRCH-09; **SRCH-12** (correct); SRCH-14; SRCH-16 | yes | SRCH-12 | Yes |
