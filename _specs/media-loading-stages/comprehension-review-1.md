---
ticket: media-loading-stages
stage: review
attempt: 1
status: complete
owner: developer
updated: 2026-12-01
result: passed
score: 5/5
threshold: 1.0
decision: APPROVED
missed:
degraded: "5 of 5 administered, 0 cleared CG-8 outright — falsification was a self-check by the authoring agent, not the isolated gate-falsifier subagent (account rule: no subagents); the panel lenses also ran in-session"
evaluator:
  host: claude
  actor: owner
links:
  clickup:
  github:
---

# Comprehension — media-loading-stages

## Review gate

Questions derived from `plan.md` + `spec.md` and `review.md > Panel Findings`
(written before the quiz, RP-4). Options are listed alphabetically. The owner was
pointed at `review.md > Panel Findings` and replied "ready" before the first
question.

**CG-8 note (weakened gate).** The `gate-falsifier` subagent could not be used:
this account does not allow subagents. The authoring agent checked each question
itself for construction tells (option length and form, an option that repeats the
stem's words, a single option that carries a reason) and for generic facts, and
rewrote two stems so that the answer word was not in the question. A self-check by
the author is not a blind check, so no row claims `Falsified: yes`. The rows say
`short` (administered, not cleared), and `degraded:` says why.

**Result: passed** — full record (CG-2):

| # | Question (from the artifact) | Sources | Axis | Hops | Options (correct + distractors) | Falsified (CG-8) | Owner's answer | Correct? |
|---|------------------------------|---------|------|------|---------------------------------|------------------|----------------|----------|
| 1 | When an element's `src` changes, which attribute on it makes the script keep it arrived instead of restarting the stages? | `plan.md > How the stages work` (4); `plan.md > Integration surface` (imageFallback) | integration (CG-5) | 2 | `data-arrived`; **`data-img-fallback`** ✓; `data-stages`; `data-tiny` | short | `data-img-fallback` | Yes |
| 2 | Which of these places gets the blur stage (spinner → blur → photo)? | `spec.md > Definitions` (large = more than 30 px high); `plan.md > Steps` 4–5 (colour tile 70 × 98 in step 4) | scope / AC-4, AC-5 | 2 | Listing store mark; Order list thumbnail; **Product colour tile** ✓; Product page swatch | short | Product colour tile | Yes |
| 3 | What cost does the performance-lens major finding say NFR-1 does not measure? | `review.md > Panel Findings` (performance, major); `spec.md > NFR-1` | panel major (CG-6) / performance | 2 | First-load JavaScript of the page; **Main-thread repaints of turning spinners** ✓; Server HTML bytes of the new attributes; Tiny requests made on a fast network | short | Main-thread repaints | Yes |
| 4 | What does the senior-lens major finding say the step-1 spike leaves unchecked? | `review.md > Panel Findings` (senior, major); `plan.md > Steps` 1 | panel major (CG-6) / AC-7 | 2 | A cached logo showing the spinner through its transparent parts; A hydration warning logged in development; A spinner SVG background turning in WebKit; **A video element showing its background before its first frame** ✓ | short | A video element background | Yes |
| 5 | Which one-line change turns off the blur stage but keeps the spinner? | `plan.md > Rollback` | rollback | 1 | Delete the spinner rule from the global stylesheet; **Raise the 500 ms on-screen wait to a very high value** ✓; Remove the inline script from the root layout; Revert the `?target=tiny` change on the media server | short | Raise the 500 ms wait | Yes |

- Two-hop share (X7): 4 of 5 rows are `Hops: 2`, each with two distinct sources
  (≥ 3 required).
- Score: 5/5 (100 %).
