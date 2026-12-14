---
ticket: listing-search-by-meaning
stage: review
attempt: 1
status: complete
owner: developer
updated: 2026-12-13
result: passed
score: 4/4
threshold: 1.0
decision: CHANGES_REQUESTED
missed:
degraded: "4 of 5 administered, 3 cleared CG-8 outright — 1 admitted on the falsifier's miss (Q3); the question for the second performance major (serial calls) was excluded after both rounds were spent; the CG-5 integration question (Q1) is included; X7 shortfall: 0 of 4 questions are two-hop, every answer can be read in review.md > Panel Findings alone"
evaluator:
  host: claude
  actor: owner
links:
  clickup:
  github:
---

# Comprehension — listing-search-by-meaning

> Gate record for the `review` stage, attempt 1. No earlier record existed, so
> nothing was retired (§G E1).

## How the set was built

- **Planned:** 5 questions. One integration question (CG-5) plus one question
  for each of the 4 `major` panel findings (CG-6), up to the ceiling of 5.
- **Falsifier, pass 1:** it picked Q1, Q2 and Q3 correctly. Q2's basis was
  `injected-context` (the session's auto-memory index names "k200"). Q5 showed
  a `construction-tell`, and the set showed a sibling leak (Q2 ↔ Q5).
  Round 1 spent: the facts of Q1, Q2 and Q3 changed, and Q5's options were
  rewritten.
- **Falsifier, pass 2:** Q1 and Q3 showed a `construction-tell`, so their
  options were rewritten (no round spent). Q5 was picked correctly with basis
  `domain-knowledge`. Round 2 spent: Q5's fact changed.
- **Falsifier, pass 3 (final):** Q1, Q2 and Q4 missed, with `answerable: no`.
  Q3 missed, but it said `answerable: yes`, so Q3 was admitted under the
  degraded rule (`Falsified: short`). Q5 was picked correctly from the order of
  the steps, and no rounds were left, so Q5 was excluded.
- **Two-hop share (X7):** the final questions all draw on `review.md > Panel
  Findings`, and each finding row states the fact on its own. So every row is
  recorded `Hops: 1`. X7 yields in degraded mode, and the shortfall is in
  `degraded:`.

## Review gate

| # | Question (from the artifact) | Sources | Axis | Hops | Options (correct + distractors) | Falsified (CG-8) | Owner's answer | Correct? |
|---|------------------------------|---------|------|------|---------------------------------|------------------|----------------|----------|
| 1 | The plan and the senior lens give different counts for the call sites of `buildBaseConditions`. By how many call sites does the plan's count differ from the lens's count? | review.md > Panel Findings (senior, info: "8 callers" vs 12 call sites) | integration (CG-5) | 1 | 2 · 3 · **4** · 5 | yes | 4 | Yes |
| 2 | The senior lens's `major` finding says one spec rule needs a request that the step 1 probe does not check. Which rule? | review.md > Panel Findings (senior, major) | panel finding (CG-6) | 1 | **FR-10** · FR-11 · FR-12 · FR-13 | yes | FR-10 | Yes |
| 3 | The performance lens's outage finding compares a vector wait with a spec target. Which wait, and which target? | review.md > Panel Findings (performance, major 2) | panel finding (CG-6) | 1 | 1.5 s vs +300 ms per-page · **1.5 s vs +650 ms first-search** · 3 s vs +300 ms per-page · 3 s vs +650 ms first-search | short | 1.5 s vs +650 ms | Yes |
| 4 | The security lens's `major` finding (the Gemini quota) rests on one owner answer recorded in the spec. Which one? | review.md > Panel Findings (security, major) | panel finding (CG-6) | 1 | OQ-4 · OQ-5 · OQ-7 · **OQ-8** | yes | OQ-8 | Yes |

- The first performance major (2 more serial calls per page) has no question:
  its question was excluded (see above). It is still dispositioned in
  `review.md`.
- Score (optional, only if `comprehension_gates.ai_graded`): n/a
