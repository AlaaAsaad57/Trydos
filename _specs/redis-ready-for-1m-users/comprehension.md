---
ticket: redis-ready-for-1m-users
stage: verify
attempt: 1
status: complete
owner: developer
updated: 2026-12-19
result: passed
score: 4/4
threshold: 1.0
decision: PASSED
missed:
degraded:
evaluator:
  host: claude
  actor: owner
links:
  clickup:
  github:
---

# Comprehension — redis-ready-for-1m-users

> **In short**
> - What changes: nothing in code. This is the record of the verify quiz.
> - Why: the owner shows they understood what was actually built before the ticket closes.
> - What you will see: 4 questions, 4 correct answers, decision PASSED.
> - Main risk: none in the quiz. Every question cleared the blind check on the first try.
> - Next: the ticket is completed; publishing the PR is a separate step.

## Verify gate

Questions come from `implement.md` and `spec.md`. Before the owner saw them, a
blind check (the falsifier) answered them with no docs. It picked wrong on all
five drafts, and called each one `answerable: no`.

Five drafts passed. Four were asked: the question tool takes four at a time, so
the draft about the T-2 control country was dropped. The falsifier said its pick
there had a faint lean from project memory, so it was the weakest of the five.
The CG-5 integration question (row 1) is in the set.

| # | Question (from the artifact) | Sources | Axis | Hops | Options (correct + distractors) | Falsified (CG-8) | Owner's answer | Correct? |
|---|------------------------------|---------|------|------|---------------------------------|------------------|----------------|----------|
| 1 | A mobile call has no country header. Where does it become `sy`, and which check covers it? | `implement.md > Tests written` (AC-14 note); `spec.md > AC-14` | integration (CG-5) | 2 | **In the mobile routes; AC-14** ✓ · In the mobile routes; AC-15 · In the product readers; AC-14 · In the product readers; AC-15 | yes | Mobile routes; AC-14 | Yes |
| 2 | How many deliberate breaks of the guard code did implement record, and which check's test caught the "no resume gap" break? | `implement.md > Tests written` (guard checks); `spec.md > AC-13` | test evidence | 2 | 4 breaks; AC-11 · 4 breaks; AC-13 · 6 breaks; AC-11 · **6 breaks; AC-13** ✓ | yes | 6 breaks; AC-13 | Yes |
| 3 | In the full run, how many unit tests failed and how many lint errors appeared, all outside this ticket's files? | `implement.md > Validation run during implementation` | validation | 1 | 3 tests, 3 lint errors · 3 tests, 9 lint errors · **9 tests, 3 lint errors** ✓ · 9 tests, 9 lint errors | yes | 9 tests, 3 lint errors | Yes |
| 4 | With `CACHE_PAUSE_AT_MEMORY_PERCENT=80`, when do vector writes pause, and below what do they start again? | `spec.md > FR-12`; `implement.md > Deviations` (P-4, P-6) | behaviour | 2 | Pause 70%, resume below 60% · **Pause 70%, resume below 65%** ✓ · Pause 75%, resume below 60% · Pause 75%, resume below 65% | yes | Pause 70%, resume <65% | Yes |

Two-hop rows: 3 of 4 (rows 1, 2, 4), each with two sources.

- Score (optional, only if `comprehension_gates.ai_graded`): n/a
