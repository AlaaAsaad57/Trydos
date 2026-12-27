---
ticket: remove-similar-words
stage: review
attempt: 1
status: complete
owner: developer
updated: 2026-12-27
result: passed
score: 3/3
threshold: 1.0
decision: APPROVED
missed:
degraded:
evaluator:
  host: claude
  actor: owner
links:
  clickup:
  github:
---

# Comprehension — remove-similar-words

> The owner answered 3 questions about the spec, the plan and the research on
> 2026-12-27, before the decision. All 3 answers were right.

## Review gate

| # | Question (from the artifact) | Sources | Axis | Hops | Options (correct + distractors) | Falsified (CG-8) | Owner's answer | Correct? |
|---|---|---|---|---|---|---|---|---|
| 1 | Four test searches lose a right product when only the words clause is counted. For which one does the plan say that search by meaning still finds the product? | `plan.md` > Integration surface (Overlapping flows); `research.md` > F-9 | integration (CG-5) | 2 | chocolate · clothes · **laptop** · t-shirt | yes | laptop | Yes |
| 2 | In step T-1 the changed tests run before any app code changes. Which criterion's check does the plan expect to pass already in that run? | `plan.md` > Steps, T-1; `spec.md` > AC-2 | acceptance criteria | 2 | AC-1 · **AC-2** · AC-4 · AC-7 | yes | AC-2 | Yes |
| 3 | The owner chose to keep one kind of similar words. How many products did the search "blue" find on staging without that kind? | `spec.md` > OQ-1; `research.md` > F-10 | risk | 2 | 3 · **6** · 7 · 22 | yes | 6 | Yes |

**How the set was built.** Four questions were sent to the blind checker. It guessed
two of the first four, so both were replaced. One new question was then reworded,
because its text pointed to the answer of question 2. The last blind check cleared
all four. The fourth was about finding FND-5. It was dropped before the gate,
because the owner answered that finding and it is dismissed (CG-6).
