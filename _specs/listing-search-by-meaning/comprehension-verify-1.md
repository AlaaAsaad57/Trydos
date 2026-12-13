---
ticket: listing-search-by-meaning
stage: verify
attempt: 1
status: complete
owner: developer
updated: 2026-12-13
result: failed
score: 3/4
threshold: 1.0
decision:
missed: "Q1"
degraded: "4 of 5 administered — Q4 (the old TEXT_TIMEOUT_MS value) was picked correctly by the falsifier after both regeneration rounds were spent, so it was excluded; the CG-5 integration question (Q1) was administered"
evaluator:
  host: claude
  actor: owner
links:
  clickup:
  github:
---

# Comprehension — listing-search-by-meaning

> Gate record for the `verify` stage, attempt 1. The review's records were
> retired first (§G E1): `comprehension-review-1.md`, `comprehension-review-2.md`.
> The attempt failed (3 of 4), so this record holds **no answer key** (CG-7).
> The next attempt asks new questions.

## How the set was built

- **Planned:** 5 questions from `implement.md`, `spec.md`, `plan.md` and
  `review.md`, one of them the CG-5 integration question.
- **Pass 1:** the integration question was answered from the auto-memory
  index (`injected-context`); a speed question was picked correctly
  (`domain-knowledge`). Round 1 spent: new facts for both. A guard-test
  question showed a `construction-tell`; options rewritten, no round.
- **Pass 2:** the new integration question and the guard-test question were
  answered from the git-status snapshot in the falsifier's context
  (`injected-context`). Round 2 spent: new facts for both. A sibling leak from
  the timeout question's stem was fixed by rewording that stem, no round.
- **Pass 3 (final):** the timeout question was picked correctly, with no
  rounds left, so it was excluded. The other four missed with
  `answerable: no` and were administered.
- **Two-hop share (X7):** 4 of 4 administered rows are two-hop.

## Verify gate

| # | Question (from the artifact) | Sources | Axis | Hops | Options | Falsified (CG-8) | Owner's answer | Correct? |
|---|------------------------------|---------|------|------|---------|------------------|----------------|----------|
| 1 | This work item extends a shared Elasticsearch condition builder that other flows also call. How many call sites, in how many files, does the plan count for it? | plan.md > Integration surface; implement.md > Changes prepared (helpers.ts comment) | integration (CG-5) | 2 | 10 call sites in 3 files · 12 call sites in 5 files · 14 call sites in 4 files · 16 call sites in 6 files | yes | 10 call sites in 3 files | No |
| 2 | The spec sets a target for the first search of a new text. What increase at p50, against today's page 1, did the speed check measure for it? | spec.md > NFR-1; implement.md > Speed check | evidence | 2 | +411 ms · +587 ms · +797 ms · +973 ms | yes | +797 ms | Yes |
| 3 | The spec asks the meaning list request for k = 200 products. How many hits did the staging probe of that request, run inside a snapshot, actually return? | spec.md > FR-4; implement.md > Step 1 (b) | evidence | 2 | 113 · 128 · 87 · 99 | yes | 99 | Yes |
| 4 | Of the four major review findings, which one did the implementation record as "not built", because the owner accepted the risk? | review.md > Panel Findings; implement.md > Deviations from plan | deviation | 2 | Major 1 · Major 2 · Major 3 · Major 4 | yes | Major 1 | Yes |

- Not asked: the timeout question (see above).
- Score (optional, only if `comprehension_gates.ai_graded`): n/a
