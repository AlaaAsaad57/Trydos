---
ticket: e2e-search-from-home
stage: review
attempt: 2
status: complete
owner: developer
updated: 2026-12-23
result: passed
score: 3/3
threshold: 1.0
decision: CHANGES_REQUESTED
missed:
degraded: "3 of 3 administered, 2 cleared CG-8 outright — 1 admitted on the falsifier's miss (the integration question); the rounds left FND-11, FND-20 and FND-21 without a question in this attempt"
evaluator:
  host: claude
  actor: owner
links:
  clickup:
  github:
---

# Comprehension — e2e-search-from-home

> The gate asks the owner about the plan before a decision is recorded.
> This is the second try: 3 right answers out of 3. The first try (2 of 3) is in
> `comprehension-review-1.md`.

## Review gate

| # | Question (from the artifact) | Sources | Axis | Hops | Options (correct + distractors) | Falsified (CG-8) | Owner's answer | Correct? |
|---|------------------------------|---------|------|------|---------------------------------|------------------|----------------|----------|
| 1 | The search index refuses the new sort script during a shopper's search. What does the search box show, under the plan as it is written now? | `plan.md > Integration surface` ("What breaks if this is wrong"); `review.md > FND-12` | integration (CG-5), panel finding (CG-6) | 2 | **No results** (correct); The meaning results; The previous results; The word results | short | No results | Yes |
| 2 | Finding FND-1 says one existing unit case must change. Which test file holds that case? | `review.md > FND-1` | panel finding (CG-6) | 1 | `elasticSearch.test.ts`; `helpers.test.ts`; **`Search.test.ts`** (correct); `SearchIcon.test.tsx` | yes | `Search.test.ts` | Yes |
| 3 | Which browser check sends the same text twice on purpose? | `plan.md > How the browser tests stay honest`; `spec.md > AC-28` | tests | 2 | SRCH-12; SRCH-14; **SRCH-15** (correct); SRCH-16 | yes | SRCH-15 | Yes |
