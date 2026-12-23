---
ticket: e2e-search-from-home
stage: verify
attempt: 1
status: complete
owner: developer
updated: 2026-12-23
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

# Comprehension — e2e-search-from-home

> The gate asks the owner about what was built, before the ticket is closed.
> 4 right answers out of 4. The review tries are in `comprehension-review-1.md`
> to `comprehension-review-6.md`.

## Verify gate

| # | Question (from the artifact) | Sources | Axis | Hops | Options (correct + distractors) | Falsified (CG-8) | Owner's answer | Correct? |
|---|------------------------------|---------|------|------|---------------------------------|------------------|----------------|----------|
| 1 | One browser case now loads the page a second time before it decides. Which acceptance check does that case prove? | `implement.md > Second round`; `spec.md > AC-28` | tests | 2 | AC-25; AC-26; AC-27; **AC-28** (correct) | yes | AC-28 | Yes |
| 2 | In BUG-1, which file gives no currency, and which file then crashes? | `implement.md > BUG-1` | findings | 1 | FilterListContainer.tsx, then FilterItem.tsx; FilterListContainer.tsx, then FilterList.tsx; **FiltersPageContent.tsx, then FilterItem.tsx** (correct); FiltersPageContent.tsx, then FilterList.tsx | yes | FiltersPageContent.tsx, then FilterItem.tsx | Yes |
| 3 | The search box's AI step tries a first key, then a second key. Which of the two does photo search use, and which does the text analyser use? | `plan.md > Integration surface` | integration (CG-5) | 1 | Photo search: first key. Text analyser: first key; **Photo search: first key. Text analyser: second key** (correct); Photo search: second key. Text analyser: first key; Photo search: second key. Text analyser: second key | yes | Photo search: first key. Text analyser: second key | Yes |
| 4 | Until BUG-1 is fixed, that bug can turn one of these acceptance checks red. Which one? | `implement.md > BUG-1`; `spec.md > AC-26` | findings | 2 | AC-17; AC-20; AC-24; **AC-26** (correct) | yes | AC-26 | Yes |
