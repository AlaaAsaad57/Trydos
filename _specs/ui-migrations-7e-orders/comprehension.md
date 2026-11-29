---
ticket: ui-migrations-7e-orders
stage: verify
attempt: 1
status: complete
owner: developer
updated: 2026-11-29
result: passed
score: 4/4
threshold: 1.0
decision: PASSED
missed:
degraded: "4 of 4 administered — CG-8 falsification was done by the authoring agent, not by a blind subagent (this account forbids subagents)"
evaluator:
  host: claude
  actor: owner
links:
  clickup:
  github:
---

# Comprehension — ui-migrations-7e-orders

## Verify gate

Questions derived from `implement.md` + `spec.md` (CG-2), including whether the plan's Integration
surface held (CG-5: Q1, the screen mount's callers). No panel at verify (ADR-010). The review's
records are retired as `comprehension-review-1.md` and `comprehension-review-2.md`; no earlier
verify record exists, so `attempt: 1`.

The options are listed alphabetically (case-insensitive). Each question has a 2 x 2 set: two real
values for each half. Correct positions across the set: 2, 3, 1, 4.

**CG-8 note.** No blind falsifier could run (no subagents on this account). The authoring agent read
each question as a blind reader:
- Q1: both files are real callers of the mount's path table, and both functions are real exports
  of `appScreenPaths.ts`.
- Q2: both numbers are real `/sy-en` growths written in `UI-MIGRATION-PLAN.md` (part 2's and this
  ticket's), and both pages are this ticket's.
- Q3: both parts are named in AC-12, and both reasons are real facts of FR-16 and implement.
- Q4: both causes and both fixes are real parts of this ticket (F-2's idle fetch and deviation 9).

The `degraded` line records that the check was not blind.

| # | Question (from the artifact) | Sources | Axis | Hops | Options (correct + distractors) | Falsified (CG-8) | Owner's answer | Correct? |
|---|------------------------------|---------|------|------|---------------------------------|------------------|----------------|----------|
| 1 | The plan's Integration surface listed one file outside the orders screens that only needed a type change; implement left it unchanged. Which file, and which mount function does it call? | `plan.md > Files to change` / `Integration surface` (ChatDataProvider); `implement.md > Deviations` (1) | integration (CG-5) | 2 | ChatDataProvider.tsx — appHrefFor / **ChatDataProvider.tsx — appScreenFromPath** (correct) / PageCover.tsx — appHrefFor / PageCover.tsx — appScreenFromPath | yes (self, see note) | ChatDataProvider.tsx — appScreenFromPath | Yes |
| 2 | Measured against the NFR-1 budget for `/sy-en`, how much did `/sy-en`'s first-load JS grow, and which page's first paint ended up later than before? | `spec.md` NFR-1, AC-23; `implement.md > Validation run` (speed) | acceptance / speed | 2 | +5,351 B — order details / +5,351 B — orders list / **+793 B — order details** (correct) / +793 B — orders list | yes (self, see note) | +793 B — order details | Yes |
| 3 | AC-12 names four pickup parts that should say "Soon available". Which one is never drawn on the real details screen, and why? | `spec.md` AC-12, FR-16; `implement.md > Deviations` (5) | acceptance / deviation | 2 | **Pickup Now — the pickup board is never reached** (correct) / Pickup Now — the QR sheet opens on /demo only / Show In Map — the pickup board is never reached / Show In Map — the QR sheet opens on /demo only | yes (self, see note) | Pickup Now — the pickup board is never reached | Yes |
| 4 | The first after-speed run showed the details' first paint at 4,336 ms. What caused it, and what was the fix? | `implement.md > Deviations` (9) | defect found | 1 | The forms were in the first load — fetch the forms in idle time / The forms were in the first load — show the real header while loading / The skeleton has no words — fetch the forms in idle time / **The skeleton has no words — show the real header while loading** (correct) | yes (self, see note) | The skeleton has no words — show the real header while loading | Yes |

Two-hop share (X7): 3 of 4 questions are two-hop (Q1, Q2, Q3), each with two distinct sources. That
meets "at least half, rounded up" (2 of 4).

## Result

4 of 4 correct (threshold 1.0). Gate passed. Decision: **PASSED**, with the exceptions the owner
accepted on 2026-11-29 ("Pass with exceptions"): O-1 (AC-24, WebKit on the signed-in screens), O-2
(AC-25, the CI unit run), O-3 (AC-14, AC-16..AC-20: write actions other than hide/restore proven by
unit tests only; no live delivery chat) and O-4 (AC-12, "Pickup Now" never drawn). See `verify.md`.
