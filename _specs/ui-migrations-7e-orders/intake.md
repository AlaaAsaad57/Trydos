---
ticket: ui-migrations-7e-orders
stage: intake
mode: standard
status: complete
owner: developer
updated: 2026-11-28
links:
  clickup:
  github:
---

# Intake — ui-migrations-7e-orders

> First stage. Qualify the request only. **No technical planning allowed.**

## Ticket Reference

- Slug: `ui-migrations-7e-orders`
- Source: `UI-MIGRATION-PLAN.md` on `ui-migrations`, section "Stage 7e", Step 6
  (at commit `8d6c6bd47`, the merge of PR #149).
- No ClickUp task. No GitHub issue.
- Comes after: `ui-migrations-7e-merge` (part 1, merged as PR #148) and
  `ui-migrations-7e-start-flow` (part 2, merged as PR #149).

## Ticket Summary

Part 3 of 3 of Stage 7e. Part 1 brought the `/demo` orders screens into
`ui-migrations`. This ticket makes them real:

- **Orders list** (`Home Page – 53`): the tabs All / In Progress / Delivered /
  Returned / Cancelled on the real orders, counts and hidden orders.
- **Order details** (`– 60`, `– 61`, `– 62`, `– 64`, `– 66`): packs, the timeline
  (`– 63` icons), the shipment, the recipient and address, the product lines,
  prices, the rating, and the three-dots actions.
- **Pickup Order QR sheet** (`– 65`): shown as designed; its taps say
  "Soon available", because the backend has no pickup centres (S7d-2).
- The real routes stay `/[lang]/settings/orders` and `/[lang]/settings/orders/[id]`,
  because the "order placed" push (`c2a6720e0`), the bell list and the toasts open them.

## Ticket Metadata

- id / slug: `ui-migrations-7e-orders`
- title: Stage 7e part 3: the orders screens (orders list, order details, timeline, pickup QR sheet) on real data
- owner: developer
- created: 2026-11-28
- links: none

## User Story

> As the owner of the UI migration, I want the orders screens that the designer
> approved on `/demo` to work in the real app with real orders and real actions,
> so that a shopper sees and manages their orders in the new design, and the old
> orders pages can go.

## Scope of this ticket (from the plan, Stage 7e, Step 6)

- Code from part 1: `OrdersScreen`, `OrderDetailScreen`, `OrderPickupSheet`,
  `OrderTimelineWidget`, `components/orderTimeline/animatedDemo/*`, the 41
  `order*.svg` icons, and the label fixes of `343861377`.
- The plan's data map (Step 6) names a real source for each design part:
  `fetchOrders`, `fetchOrdersCount`, `fetchHiddenOrders` (`services/orders.ts`);
  `order.getOrderDetails(id)` with the active pack logic of `22de7f5e9`; the order
  and item status fields; the order dates, `shipping_days`,
  `shipping_duration_days`; the shipment fields; the address; the order item with
  `count_of_pieces` and `unit` (S7d-14); `order.RateOrderWithhComment` and
  `order.UploadImageForRating`; the old actions (cancel a pack, change the
  delivery address and note, hide a pack, return request, cancel / report an item,
  change a variant, invoice).
- A design part with no source keeps its design text (S7e-3). The money reward of
  "Rate & Get Money" is fixed text.
- The old actions have no board. They are redrawn in the new style with
  `AskSheet` and the sheets' parts, as in S7d-11. They stay: they are real actions.
- The old orders page events stay. `demoOrders.ts` stays demo-only. Delete an old
  `components/setting/orders/*` file only when nothing uses it (D-6).
- The Profile screen's Orders row opens the new orders screen.

**Not in this ticket:** Stage 8 (the e2e selectors and the clean-up after the
migration), and the open items O-1 / O-2 of part 2 (run on the `ui-migrations`
preview).

**Rules that apply** (plan, S7e-1 to S7e-9): the real screens look and move exactly
as `/demo` on `development`; real data, or "Soon available" with the UI kept; no
designed part removed; shipping code never imports `/demo` data files; the proof
compares with `/demo` at 3 phone sizes, in Chromium and WebKit, in `en` and `ar`;
skeletons, RTL, old events only, words in all three translation files; speed as
now, measured before and after on a production build, with no cache as the fix
(S7e-9); the plan's test rule of 2026-11-04.

## Acceptance Criteria Presence Check

- Present? Partly.
- Notes: the plan's Step 6 names the boards, the code, and a real source for each
  design part. They are not yet testable `AC-n` lines. The spec stage writes them.

## Test Cases Presence Check

- Present? No.
- Notes: the plan's rule of 2026-11-04 says no new unit tests in the migration,
  and the full unit suite runs in CI. Tests that exist for the old
  `components/setting/orders/*` files and for the demo orders screens may go
  stale when the pages are replaced. The plan stage must say which tests change
  and why.

## Workflow Type Check

- Is the goal to *understand* something that already exists? No.
- Is the goal to *choose between options*? No. The owner already chose (plan Stage 7e, 2026-11-28).
- Does a command reproduce behaviour contradicting a *sourced* expectation? No. Both branches are staging; there is no open incident.
- Is the change to make already known, leaving only building it? Yes.

**How the type was resolved** (CU-7):

| | |
|---|---|
| Resolved type | `development` |
| Source | `argument` |
| ClickUp field said | — |
| Argument said | `development` |

**Base branch exception** (plan S7e-5, the owner's choice on 2026-11-28): the repo
default base branch is `development`. For this ticket, `implement` cuts
`ticket/ui-migrations-7e-orders` from `ui-migrations`, and `/wf:publish-pr` opens
the PR against `ui-migrations`.

## Missing Information

This does not block the start. The default below applies until the owner answers
("Open for the owner" in the plan, item 3):

- **The orders' old actions** — default: redraw them in the new style (S7d-11),
  with no board. The designer is asked for boards.

The research stage answers these:

- Every file under `app/(client)/[lang]/settings/orders/` and
  `components/setting/orders/*`, what each renders, and every place that imports
  them (pushes, the bell list, toasts, the Profile row, the parallel `@modal` slot).
- The real order shapes from `services/orders.ts` and `services/order.ts`: which
  field feeds each line of the plan's data map, and which design parts have no field.
- How the timeline and item statuses map onto the real status values.
- Which `/demo` orders parts read `demoOrders.ts` or other `/demo` data files and
  need a plain-data split (S7e-6).
- Every old action (cancel, return, report, change variant, change address, hide,
  invoice, rate) with its service call and its events.
- How the screen mount and the page slide work for the two order routes today.
- The speed numbers before the change (S7e-9) for the two order pages.
- The unit tests that cover the old orders files and the demo orders screens.

## Readiness Status

`READY`

- Justification: the owner asked to start round 3 (2026-11-28). Parts 1 and 2 are
  merged into `ui-migrations` (PR #148, PR #149), and `development` has no newer
  commit than `9517cb02b`. Scope, boards, real sources and rules are written down.
  The one owner question has a written default; the rest are research questions.
