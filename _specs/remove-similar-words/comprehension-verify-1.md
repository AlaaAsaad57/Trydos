---
ticket: remove-similar-words
stage: verify
attempt: 1
status: complete
owner: developer
updated: 2026-12-27
result: failed
score: 2/3
threshold: 1.0
decision: none
missed: "Q3 (evidence): where the failures of the first test run came from"
degraded: "3 of 3 administered, 2 cleared the last blind check - Q2 cleared the first three checks and was guessed once in the fourth, by a random pick"
evaluator:
  host: claude
  actor: owner
links:
  clickup:
  github:
---

# Comprehension — remove-similar-words

> The owner answered 3 questions about what was built, on 2026-12-27. Two
> answers were right. The gate needs all three, so there is no decision and the
> ticket stays at `verify`. The next attempt asks new questions.

## Verify gate

| # | Question (from the artifact) | Sources | Axis | Hops | Falsified (CG-8) | Owner's answer | Correct? | Re-read |
|---|---|---|---|---|---|---|---|---|
| 1 | All product searches share one query builder. In how many of its field lists did the similar words of a product sit, and how many entry points does the plan name as users of that builder? | `plan.md` > Files to change; `plan.md` > Integration surface | integration (CG-5) | 2 | yes | 9 field lists, 3 entry points | Yes | — |
| 2 | The test "shows no change when only the similar words differ" proves one acceptance criterion. Which one? | `implement.md` > Tests written; `spec.md` > Acceptance Criteria Mapping | acceptance criteria | 2 | short | AC-5 | Yes | — |
| 3 | The ten changed test files were run before any app code changed. How many failures came from this ticket, and how many from an older problem? | `implement.md` > Validation run during implementation; `implement.md` > Deviations from plan | evidence | 2 | yes | 22 from this ticket, 1 older | No | `implement.md` > Validation run during implementation, first line |

**How the set was built.** A blind checker saw only the questions, in four
rounds. Questions it guessed were replaced. Question 2 was missed three times and
guessed once by chance, so it is marked `short`.
