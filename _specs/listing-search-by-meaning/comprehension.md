---
ticket: listing-search-by-meaning
stage: verify
attempt: 2
status: complete
owner: developer
updated: 2026-12-13
result: passed
score: 3/3
threshold: 1.0
decision: PASSED
missed:
degraded: "3 of 5 administered — after both regeneration rounds, only 2 questions passed CG-8 outright, below min_questions 3. Administered the final round's 3 blind misses (Q2, Q4, Q5 of the draft); Q5 was a miss reported `answerable: yes` (injected-context, weak link). Excluded: the CG-5 integration question (caller-bucket limit, picked correctly) and the probe-score question (picked correctly) — integration question excluded. X7: 2 of 3 rows are two-hop, which meets the share."
evaluator:
  host: claude
  actor: owner
links:
  clickup:
  github:
---

# Comprehension — listing-search-by-meaning

> Gate record for the `verify` stage, attempt 2. Attempt 1 failed (3/4) and
> was retired to `comprehension-verify-1.md` (§G E1). This attempt asked new
> questions (CG-7).

## How the set was built

- **Planned:** 5 new questions, one of them the CG-5 integration question.
- **Pass 1:** the integration question (mobile answer fields) was answered
  from the git-status snapshot, and the speed-run size question from the
  auto-memory index (`injected-context`). Round 1 spent: new facts for both.
- **Pass 2:** the new integration question (`runListingSearch` flag) and the
  new error-summary question were both judged answerable from engineering
  convention (`domain-knowledge`; the second was picked correctly). Round 2
  spent: new facts for both.
- **Pass 3 (final):** the integration question (limit bucket) and the probe
  score question were picked correctly with no rounds left, so both were
  excluded. The map-size question was missed but reported `answerable: yes`
  from the git log line in the falsifier's context. Only 2 questions cleared
  CG-8 outright, so the gate ran short (degraded): the final round's 3 blind
  misses were administered.
- **Two-hop share (X7):** 2 of 3 rows are two-hop (half of 3, rounded up, is 2).

## Verify gate

| # | Question (from the artifact) | Sources | Axis | Hops | Options (correct + distractors) | Falsified (CG-8) | Owner's answer | Correct? |
|---|------------------------------|---------|------|------|---------------------------------|------------------|----------------|----------|
| 1 | A review finding worried that grid-only later pages might miss the per-page speed target. What p50 increase did the speed check measure on that path? | review.md > Panel Findings (performance major, `noFilters` pages); implement.md > Speed check (page 2, real `noFilters` path) | evidence | 2 | **+100 ms** · +166 ms · +215 ms · +411 ms | yes | +100 ms | Yes |
| 2 | The plan says the cached home readers never reach the new header read at runtime. How many unreviewed reads did the guard test still find through their imports? | plan.md > Integration surface (`serverRequests/cached/home.ts`); implement.md > Blocker — BLK-001 | deviation | 2 | 3 · 4 · **5** · 6 | yes | 5 | Yes |
| 3 | The built vector step keeps the texts it is working on in an in-memory map. At most how many texts does that map hold? | implement.md > Changes prepared (`semanticTextSearch.ts`) | implementation | 1 | 1,000 texts · **10,000 texts** · 25,000 texts · 5,000 texts | short | 10,000 texts | Yes |

- Not asked: the CG-5 integration question and the probe-score question
  (see above).
- Score (optional, only if `comprehension_gates.ai_graded`): n/a
