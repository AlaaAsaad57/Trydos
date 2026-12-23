---
ticket: e2e-search-from-home
stage: review
attempt: 6
status: complete
owner: developer
updated: 2026-12-23
result: passed
score: 4/4
threshold: 1.0
decision: APPROVED
missed:
degraded: "4 of 4 administered, 2 cleared CG-8 outright — 2 admitted on the falsifier's miss (questions 3 and 4)"
evaluator:
  host: claude
  actor: owner
links:
  clickup:
  github:
---

# Comprehension — e2e-search-from-home

> The gate asks the owner about the plan before a decision is recorded.
> This is the gate for the fifth version of the plan: 4 right answers out of 4.
> The earlier tries are in `comprehension-review-1.md` to `comprehension-review-5.md`.

## Review gate

| # | Question (from the artifact) | Sources | Axis | Hops | Options (correct + distractors) | Falsified (CG-8) | Owner's answer | Correct? |
|---|------------------------------|---------|------|------|---------------------------------|------------------|----------------|----------|
| 1 | One step must land before any SRCH test runs. If not, the tests write unmarked words into the log that other apps read. Which step? | `plan.md > Integration surface` (ordering); `plan.md > T-3` | integration (CG-5) | 2 | **T-3** (correct); T-4; T-5; T-6 | yes | T-3 | Yes |
| 2 | In T-1, only check (a) fails. What happens next? | `plan.md > T-1` | approach | 1 | T-3 is left out; The backup way is used; **Back to plan** (correct); Back to spec | yes | Back to plan | Yes |
| 3 | The text is usable, but the search has not answered yet. Which header value does the route hold? | `plan.md > T-5`; `spec.md > FR-6` | approach | 2 | **failed-search** (correct); skipped-deadline; skipped-no-text; used-none-close | short | failed-search | Yes |
| 4 | No product has two usable words. What does SRCH-12 do? | `plan.md > How the browser tests stay honest`; `spec.md > AC-29` | tests | 2 | **It fails** (correct); It passes; It skips; It uses a full name | short | It fails | Yes |
