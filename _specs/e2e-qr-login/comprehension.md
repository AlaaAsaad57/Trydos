---
ticket: e2e-qr-login
stage: verify
attempt: 1
status: complete
owner: developer
updated: 2026-12-24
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

# Comprehension — e2e-qr-login

> The record of the quiz at the `verify` gate. The owner answered all four questions
> correctly.

## Verify gate

| # | Question (from the artifact) | Sources | Axis | Hops | Options (correct + distractors) | Falsified (CG-8) | Owner's answer | Correct? |
|---|---|---|---|---|---|---|---|---|
| 1 | Which check in the spec says that the tests after the new file must still open their saved sessions? | `plan.md > Integration surface` (shared Shopper A); `spec.md` AC-12 | integration (CG-5) | 2 | AC-10; **AC-12** (correct); AC-4; AC-7 | yes | AC-12 | Yes |
| 2 | How many real phone codes does the README now count for one full run? | `implement.md > Changes made`, Notes | integration (CG-5) | 1 | **Eighteen** (correct); Fifteen; Seventeen; Sixteen | yes | Eighteen | Yes |
| 3 | Which two checks in the spec are proved by unit tests in this work? | `implement.md > Tests written`; `spec.md` AC-8, AC-11 | acceptance criteria | 2 | AC-6 and AC-11; AC-6 and AC-9; **AC-8 and AC-11** (correct); AC-8 and AC-9 | yes | AC-8 and AC-11 | Yes |
| 4 | Which finding did the review put off, although the code has its check? | `implement.md > Deviations from plan`; `spec.md` AC-1, AC-2 | deviation | 2 | **FND-1** (correct); FND-3; FND-4; FND-7 | yes | FND-1 | Yes |

## How the questions were checked

- The blind checker (`gate-falsifier`) saw only the questions and options. It ran three times.
- Eight other candidates were dropped, because it guessed them right or could give a reason for its pick.
- In the last run it got all four of these wrong and could justify none.
