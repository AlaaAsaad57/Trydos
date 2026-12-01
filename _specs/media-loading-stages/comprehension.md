---
ticket: media-loading-stages
stage: verify
attempt: 1
status: complete
owner: developer
updated: 2026-12-01
result: passed
score: 5/5
threshold: 1.0
decision: PASSED
missed:
degraded: "5 of 5 administered, 0 cleared CG-8 outright — falsification was a self-check by the authoring agent, not the isolated gate-falsifier subagent (account rule: no subagents)"
evaluator:
  host: claude
  actor: owner
links:
  clickup:
  github:
---

# Comprehension — media-loading-stages

## Verify gate

Questions taken from `implement.md` (both rework sections), `verify.md` (run 2)
and `spec.md`. Options are listed alphabetically. No reviewer panel runs at this
stage (ADR-010).

**CG-8 note (weakened gate).** This account does not allow subagents, so the
`gate-falsifier` subagent could not be used. The authoring agent checked each
question itself:
- for construction tells: option length and form, an option that repeats the
  stem's words, or one option that carries a reason;
- for generic facts.

It changed one question. The first draft asked how the noisy result was
settled, and its "decided before running" answer could be picked from good
practice alone. The question now asks for a measured count (7 of 11). It also
moved correct answers out of a repeated position: they now sit in positions 2,
1, 3, 3 and 4.

A self-check by the author is not a blind check, so no row claims
`Falsified: yes`. The rows say `short` (administered, not cleared), and
`degraded:` says why.

**Result: passed** — full record (CG-2):

| # | Question (from the artifact) | Sources | Axis | Hops | Options (correct + distractors) | Falsified (CG-8) | Owner's answer | Correct? |
|---|------------------------------|---------|------|------|---------------------------------|------------------|----------------|----------|
| 1 | On the 3G listing, which place made the extra tiny-copy requests that cost the first product photo +273 ms? | `verify.md > Cause of the 3G listing miss`; `spec.md > Definitions` (large = more than 30 px high) + FR-1 (store categories in scope) | AC-10 / cause | 2 | Listing product sliders; **Listing store categories** ✓; Listing store marks; Listing swatch pickers | short | Listing store categories | Yes |
| 2 | After the NFR-3 fix, which file still sends the blur script to the browser, and was not changed by this ticket? | `implement.md > Rework after verify` (1: export unchanged, the layout needs no edit); `plan.md > Integration surface` (root layout inline script) | integration (CG-5) | 2 | **app/(client)/[lang]/layout.tsx** ✓; DemoApp1/screens/ListingParts.tsx; public/styles/globals.css; utils/imageFallback.ts | short | app/(client)/[lang]/layout.tsx | Yes |
| 3 | What exactly does the owner's NFR-1 exception of 2026-12-01 allow? | `implement.md > Rework 2` (owner decision); `spec.md > NFR-1` (rows and limits) | AC-10 / owner decision | 2 | Every 3G row may be +273 ms; Home 3G only may be +273 ms; **Listing 3G only may be +273 ms** ✓; Product 4G only may be +273 ms | short | Listing 3G only | Yes |
| 4 | In the deciding 11-round in-turns run, in how many paired rounds was the after build slower on the 3G listing? | `verify.md > AC-10 in detail` | AC-10 / evidence | 1 | 11 of 11; 5 of 11; **7 of 11** ✓; 9 of 11 | short | 7 of 11 | Yes |
| 5 | How was the checkout page checked in a browser, following the owner's answer of 2026-12-01? | `verify.md > Commands run` (CHECKOUT=1); `spec.md > AC-11` (every FR-1 place, one by one) | AC-11 | 2 | Added one item and kept it; Checked it with an empty bag; Recorded it as not checked; **Used one item, then removed it** ✓ | short | Used one item, then removed it | Yes |

- Two-hop share (X7): 4 of 5 rows are `Hops: 2`, each with two distinct sources
  (at least 3 required).
- Integration question (CG-5): row 2.
- Score: 5/5 (100 %).
