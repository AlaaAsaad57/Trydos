---
ticket: listing-search-by-meaning
stage: review
attempt: 2
status: complete
owner: developer
updated: 2026-12-13
result: passed
score: 3/3
threshold: 1.0
decision: APPROVED
missed:
degraded: "3 of 5 administered, all 3 cleared CG-8 outright — the CG-5 integration question and the question for the analyser-wait major were picked correctly by the falsifier after both rounds were spent, so both were excluded; integration question excluded"
evaluator:
  host: claude
  actor: owner
links:
  clickup:
  github:
---

# Comprehension — listing-search-by-meaning

> Gate record for the `review` stage, attempt 2 (round 2, plan revision 2).
> The attempt 1 record was retired to `comprehension-review-1.md` (§G E1).

## How the set was built

- **Planned:** 5 questions. One integration question (CG-5) plus one question
  for each of the 4 `major` panel findings (CG-6), up to the ceiling of 5.
- **Pass 1:** the falsifier picked the integration question and the analyser
  question correctly (`domain-knowledge`). It answered the `_source` question
  from the session's auto-memory index (`injected-context`). The speed-target
  question's stem leaked into the `_source` question (sibling leak).
  Round 1 spent: new facts for those three; the leaking stem was reworded.
- **Pass 2:** the analyser question showed a `construction-tell` (its stem
  matched two option names); options rewritten, no round spent.
- **Pass 3:** the `_source` question was picked correctly at random. Round 2
  spent: new fact (the plan step it cites).
- **Pass 4:** the `_source` question (a weak sibling leak from the analyser
  question's stem) and the analyser question were picked correctly. No rounds
  were left, so the analyser question was excluded. The `_source` question's
  options were rewritten (`construction-tell`, no round).
- **Pass 5:** the integration question showed a `construction-tell` (one AC id
  stood out); its options were rewritten.
- **Pass 6 (final):** the integration question was picked correctly at random,
  with no rounds left, so it was excluded. The other three missed with
  `answerable: no` and were administered.
- **Two-hop share (X7):** 2 of 3 rows are two-hop, which meets CG-2(d)
  (half of 3, rounded up, is 2).

## Review gate

| # | Question (from the artifact) | Sources | Axis | Hops | Options (correct + distractors) | Falsified (CG-8) | Owner's answer | Correct? |
|---|------------------------------|---------|------|------|---------------------------------|------------------|----------------|----------|
| 1 | The security lens's major finding (the overlay's open path to Gemini) is a gap that `plan.md > Out of scope` leaves open on purpose. Which spec rule does that Out of scope line cite? | review.md > Panel Findings (security, major); plan.md > Out of scope ("A per-caller limit on the overlay (FR-16)") | panel finding (CG-6) | 2 | FR-12 · FR-13 · FR-15 · **FR-16** | yes | FR-16 | Yes |
| 2 | The performance lens has a major finding about how much each meaning-search hit loads (the stored source). Which plan step does that finding cite? | review.md > Panel Findings (performance, major: `_source`) | panel finding (CG-6) | 1 | **step 3** · step 5 · step 6 · step 7 | yes | step 3 | Yes |
| 3 | The performance lens says one kind of later page (grid-only, `noFilters`) is at risk of missing a spec speed target. What is that target? | review.md > Panel Findings (performance, major: grid-only pages, "per-page speed target of NFR-1"); spec.md > NFR-1 (+300 ms p50 on each page) | panel finding (CG-6) | 2 | **+300 ms at p50** · +300 ms at p90 · +650 ms at p50 · +650 ms at p90 | yes | +300 ms at p50 | Yes |

- Not asked: the CG-5 integration question and the question for the
  analyser-wait major (see above). Both majors without a question are still
  dispositioned in `review.md`.
- Score (optional, only if `comprehension_gates.ai_graded`): n/a
