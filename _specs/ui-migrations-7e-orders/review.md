---
ticket: ui-migrations-7e-orders
stage: review
mode: standard
status: complete
owner: developer
updated: 2026-11-29
links:
  clickup:
  github:
---

# Review — ui-migrations-7e-orders

> Review gate — run by the ticket owner themselves (self-review). A comprehension
> check at the gate is the integrity control. Evaluates the spec and plan before
> any implementation.

## Review Scope

Round 2. It covers the revised `plan.md` (updated 2026-11-29) against `spec.md`
(FR-1..FR-28, NFR-1..NFR-7, AC-1..AC-25). The focus is the section "Review follow-ups
addressed (PL-7)", OQ-1, Step 7, Files to change, the Integration surface and the Tests
rows AC-1, AC-13 and AC-23.

Code read for context in this round: `services/order.ts` (`getOrderDetails`, line 411),
`tests/services/orderClass.test.ts` (the details block, line 610),
`components/skeleton/SheetSkeleton.tsx`, and the callers of `Order.getOrderDetails`.

**Round 1 (2026-11-28).** The owner passed the gate 5/5 (`comprehension-review-1.md`) and
chose `changes_requested`, with **mitigate** for S-1 (a rejected order id shows a blank
page) and P-1 (every sheet loads with the details screen). The brief was F-1 and F-2.

**Step 1 validation (RV-8).** PL-1..PL-5 hold.
- PL-7: both follow-ups are built in (see the plan's "Review follow-ups addressed").
- PL-11: the Integration surface now names `services/order.ts` and the first-need load of
  `CartAddressSheet`.
- PL-12: no OQ is open.
- PL-13: one Tests row per AC-1..AC-25. The newly named `tests/services/orderClass.test.ts`
  is under Files to change.
- PL-14: the AC-1 case extends the existing `orderClass.test.ts` instead of adding a
  parallel file. The AC-23 row's disposition is `new`.

**How the panel ran on this account.** The account owner forbids subagents and parallel
agents. So the main agent applied the three advisory lenses (senior, security,
performance) one after another, using each lens's own instructions. The same agent wrote the
plan, so this panel is less independent than the framework intends. The CG-8 falsifier
check is also done by the main agent, not blind (see `comprehension.md > degraded`).

## Plan Summary

The plan is unchanged from round 1 except for two follow-ups:
- **F-1.** The details id row takes any one non-empty segment. `getOrderDetails` encodes
  the id. An unknown id or a failed read shows "Order Not Found".
- **F-2.** `OrderFormSheets` and `CartAddressSheet` load on first need, with
  `next/dynamic` and a sheet skeleton. Their code is fetched in idle time after the
  details paint.

The four spec clarifications (CL-1..CL-4) are still asked of this gate.

## Risks

- A tap before the idle load ends shows the sheet skeleton for a moment (F-2, by design).
- The action sheets have no board, so the `/demo` compare cannot check their look
  (S-3, carried).
- 38 deletions in one change. A missed importer fails the build, but only at build time.

## Assumptions

- `Order.getOrderDetails` has one caller today, `OrderDetailsWrapper` (checked with a
  search). It is deleted, so the encoding changes no other flow.
- The existing case in `orderClass.test.ts` uses `grp-1`, which encodes to itself, so that
  case keeps passing.

## Open Questions

- none.

## Panel Findings (advisory)

| Lens | Severity | Finding | Ref (AC-n / step / file) | Owner's disposition |
|------|----------|---------|--------------------------|---------------------|
| senior | minor | **S-6.** The id comes from the path, which the browser may keep percent-encoded (`a%20b`). F-1 then encodes it again (`a%2520b`), and the backend gets a wrong id: "Order Not Found" for a real order. The segment should be decoded once (guarded, since a bad `%` sequence throws) before the encode. Real ids seen so far (`grp-1`, `GRP-1`) have no such character, so the risk is small. | plan OQ-1 (F-1); AC-1, AC-13 | minor, no disposition required — noted for implement |
| senior | minor | **S-2 (carried from round 1).** A star tap or "Add Comment…" on a delivered item row must not also open the item sheet that a tap on the row opens. | plan Step 7; FR-21, FR-25, FR-26 | minor, no disposition required — noted |
| senior | minor | **S-3 (carried).** The redrawn sheets have no board, so AC-24's `/demo` compare does not check their look. | plan Steps 7, 13; AC-24 | minor, no disposition required — noted |
| senior | minor | **S-4 (carried).** The timeline's "no step reached" look is a new drawing. It must be written as a difference in "Where Stage 7e stopped". | plan Step 2; AC-24 | minor, no disposition required — noted |
| performance | minor | **P-4.** The idle fetch of F-2 downloads the form sheets' code on every details open, even when the shopper never taps an action. It costs bytes on the network, not on the first paint, which is the point of F-2. | plan Step 7 (F-2); NFR-1 | minor, no disposition required — noted |
| performance | minor | **P-2, P-3 (carried).** In Progress makes three reads per page. The new skeleton shapes and the order words add bytes to every page. | plan OQ-17, Steps 3, 10; NFR-1 | minor, no disposition required — checked by the Step 13 numbers |
| security | info | **X-1 is closed by F-1.** The id is encoded inside `getOrderDetails`, so a segment with `&` or `?` cannot add query keys to the market request. | plan OQ-1; `services/order.ts` | info — noted |
| senior | info | **S-1 is closed by F-1.** No real order id can fall through to a blank page, and an id with no order shows "Order Not Found". | plan OQ-1; AC-13 | info — noted |
| performance | info | **P-1 is closed by F-2.** The address form and the form sheets are out of the details chunk. | plan Step 7 | info — noted |

No `major` finding in this round.

## Decision

`APPROVED`

- Rationale: the revised plan meets PL-7 and PL-11..PL-14. F-1 and F-2 close round 1's
  two `major` findings (S-1, P-1) and the minor X-1. Round 2 has no `major` finding. The
  owner passed the gate 3/3 (`comprehension.md`, attempt 2) and chose `approved` on
  2026-11-29.
- The four spec clarifications CL-1..CL-4 are accepted with the plan. From here on,
  implement and verify read FR-10, FR-12, FR-20, FR-23, AC-9, AC-10 and AC-18 through
  them.

## Approvals

> Single self-approval by the ticket owner (no distinct reviewer, no second approver).

- Approver (owner): developer — 2026-11-29

## ADR reference

- ADR: none

## Required Follow-up Actions

These are minor findings that implement handles inside the files and test files
`plan.md` already names. They add no file.

1. **S-6.** Decode the path's id once before `getOrderDetails` encodes it. Guard the
   decode, because a bad `%` sequence throws, and keep the raw id when it does. A
   decoded id with no order still shows "Order Not Found".
2. **S-2.** A star tap and "Add Comment…" on a delivered item row stop the tap, so the
   row's item sheet does not open as well.
3. **S-4 and S-3.** Write the timeline's "no step reached" look and the redrawn sheets
   (no board) as differences in "Where Stage 7e stopped".
