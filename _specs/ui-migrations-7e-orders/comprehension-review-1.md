---
ticket: ui-migrations-7e-orders
stage: review
attempt: 1
status: complete
owner: developer
updated: 2026-11-28
result: passed
score: 5/5
threshold: 1.0
decision: PASSED
missed:
degraded: "5 of 5 administered — CG-8 falsification was done by the authoring agent, not by a blind subagent (this account forbids subagents)"
evaluator:
  host: claude
  actor: owner
links:
  clickup:
  github:
---

# Comprehension — ui-migrations-7e-orders

## Review gate

The questions come from `plan.md` and `spec.md` (CG-2). Two are seeded by the `major`
panel findings already written in `review.md` (CG-6): Q2 from S-1 and Q3 from P-1. Q1 is
the integration question (CG-5), from `plan.md > Integration surface`. No earlier gate
record existed in the workspace, so nothing was retired and `attempt: 1`.

The options are listed alphabetically. Each question has a 2 x 2 set: two real values for
each half, so that no word repeats more in one option than in the others. Correct
positions across the set: 1, 2, 4, 2, 3.

**CG-8 note.** No blind falsifier could run (no subagents on this account). The authoring
agent read each question as a blind reader:
- Q1: both callers are real users of order code, and the FR half is FR-1 vs FR-23; both
  are real requirements about the details address.
- Q2: both outcomes and both AC ids are real.
- Q3: the question does not name the address form, so the sheet name gives no hint.
- Q4: both lines and both row words are real words of CL-1.
- Q5: all four names are real files of the old orders code.

Q1's correct answer sits in the first position, and the FR half could be picked by a
"first option" habit. That risk is recorded here. The `degraded` line records that the
check was not blind.

| # | Question (from the artifact) | Sources | Axis | Hops | Options (correct + distractors) | Falsified (CG-8) | Owner's answer | Correct? |
|---|------------------------------|---------|------|------|---------------------------------|------------------|----------------|----------|
| 1 | The plan keeps `settings/orders/<order_group_id>` unchanged. Which callers open it, and which spec requirement keeps it? | `plan.md > Integration surface`; `spec.md` FR-1 | integration (CG-5) | 2 | **Push worker, toasts, bell — FR-1** (correct) / Push worker, toasts, bell — FR-23 / Seller orders modal — FR-1 / Seller orders modal — FR-23 | yes (self, see note) | Push worker, toasts, bell — FR-1 | Yes |
| 2 | If the OQ-1 id match rejects a real order id, what does the shopper see, and which AC's not-found state never shows? | `review.md` S-1; `plan.md` OQ-1; `spec.md` AC-13 | major finding (CG-6) | 2 | A blank page — AC-12 / **A blank page — AC-13** (correct) / The orders list — AC-12 / The orders list — AC-13 | yes (self, see note) | A blank page — AC-13 | Yes |
| 3 | Which reused part makes the details screen's chunk heavy, and which plan step adds it? | `review.md` P-1; `plan.md` Step 7 | major finding (CG-6) | 2 | AskSheet — Step 6 / AskSheet — Step 7 / CartAddressSheet — Step 6 / **CartAddressSheet — Step 7** (correct) | yes (self, see note) | CartAddressSheet — Step 7 | Yes |
| 4 | For an item whose real status is `out_for_delivery`, what is the timeline line, and what word does the item row show? | `spec.md` FR-12; `plan.md` CL-1 | acceptance / clarification | 2 | On Way line, Delivered row / **On Way line, Shipped row** (correct) / Packing line, Delivered row / Packing line, Shipped row | yes (self, see note) | On Way line, Shipped row | Yes |
| 5 | OQ-9 keeps some old files so the seller dashboard keeps working. Which file is kept, and which other kept file imports it? | `plan.md` OQ-9; `spec.md` AC-21, FR-28 | files to change | 2 | OrderStatusCard — for OrderStatus / OrderStatusCard — for RatingStars / **OrderStatusCartsIcon — for OrderStatus** (correct) / OrderStatusCartsIcon — for RatingStars | yes (self, see note) | OrderStatusCartsIcon — for OrderStatus | Yes |

Two-hop share (X7): 5 of 5 questions are two-hop, each with two distinct sources.

## Result

5 of 5 correct (threshold 1.0). Gate passed. The decision is the owner's, recorded in
`review.md > Decision`.
