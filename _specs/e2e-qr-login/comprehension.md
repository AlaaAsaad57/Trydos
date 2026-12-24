---
ticket: e2e-qr-login
stage: review
attempt: 1
status: complete
owner: developer
updated: 2026-12-24
result: passed
score: 2/2
threshold: 1.0
decision: APPROVED
missed:
degraded: "2 of 3 administered — the other candidates did not clear CG-8 within the allowed rounds; the integration question was kept, admitted with one miss and one lucky guess"
evaluator:
  host: claude
  actor: owner
links:
  clickup:
  github:
---

# Comprehension — e2e-qr-login

> The record of the quiz at the `review` gate. The owner answered both questions
> correctly.

## Review gate

| # | Question (from the artifact) | Sources | Axis | Hops | Options (correct + distractors) | Falsified (CG-8) | Owner's answer | Correct? |
|---|---|---|---|---|---|---|---|---|
| 1 | Which two checks in the spec ask for what FND-1 says the plan is missing? | `review.md > Panel Findings` FND-1 (senior); `spec.md > Acceptance Criteria Mapping` | panel finding (CG-6) | 2 | **AC-1 and AC-2** (correct); AC-1 and AC-7; AC-2 and AC-3; AC-3 and AC-7 | yes | AC-1 and AC-2 | Yes |
| 2 | The plan makes a new sign-in, so that a fault in the QR login cannot turn which existing test red? | `plan.md > Approach` (OQ-5) | integration (CG-5) | 1 | AUTH-02; **AUTH-03** (correct); PROF-01; RECOV-01 | short | AUTH-03 | Yes |

## How the set became short

- The blind checker (`gate-falsifier`) saw only the questions and options. It ran five
  times.
- Candidates were dropped because it could justify an answer, or because it guessed the
  right one.
- Question 1 cleared the check: a wrong pick, with no reason for it.
- Question 2 cleared the third check in the same way. The fourth check repeated it with the
  same words. That time the pick was right, and the checker called it random. So the row
  says `short`, not `yes`.
- One of the two questions needs two places to answer, which meets the half that X7 asks
  for.
