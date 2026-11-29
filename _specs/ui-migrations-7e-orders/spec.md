---
ticket: ui-migrations-7e-orders
stage: spec
mode: standard
status: complete
owner: developer
updated: 2026-11-28
links:
  clickup:
  github:
---

# Spec — ui-migrations-7e-orders

> Define *what* must be true when done. **No implementation details, no file
> names, no code.**

## Feature Name

Stage 7e part 3 — the real orders screens: the orders list, the order details with
its timeline, the Pickup Order QR sheet, and every old order action redrawn in the
new style.

## Business Goal

The designer approved the orders screens on `/demo` (`development`): boards
`Home Page – 53` (Orders), `– 60`, `– 61`, `– 62`, `– 64`, `– 66` (Orders Details),
`– 63` (the timeline icons) and `– 65` (the Pickup Order QR sheet). The real app still
shows the old orders pages. This ticket puts the approved screens in front of real
shoppers, with their real orders and every real order action, and removes the old
orders pages. The order addresses stay the same, because pushes, the bell list and the
toasts open them.

## User Story

> As a signed-in shopper, I want to see my orders in the new design, filter them by
> state, and open one order to see its items, its progress and its delivery details,
> so that I know where my order is.
>
> As a signed-in shopper, I want to cancel, change, return, report, hide, rate and
> chat about my order from the new screens, so that I can do everything the old
> pages let me do.

## Functional Requirements

### Access and addresses

- **FR-1 Addresses stay.** The list is at `/[lang]/settings/orders`, and one order is
  at `/[lang]/settings/orders/<order_group_id>`. The details address keeps
  `?order_id=<pack>` (the start pack) and `?chat_id=<chat>` (opens the delivery chat),
  as pushes, toasts and the bell list send them.
- **FR-2 Signed-in only.** A guest on either address goes to the login, with that
  address as the way back, as on the other new screens (S4-4, A-20).
- **FR-3 Screen mount.** Both screens open inside the new screen shell with no full
  page load. The list → details tap and the back move slide as the other new screens
  do. The Profile screen's Orders row opens the new list (it no longer keeps the old
  page).

### Orders list (`Home Page – 53`)

- **FR-4 Tabs.** Five tabs, as designed: All, In Progress, Delivered, Returned,
  Cancelled. The backend statuses map as follows (owner, 2026-11-28):

  | Tab | Backend group statuses |
  |---|---|
  | All | every status (no filter) |
  | In Progress | `pending`, `preparing`, `shipped` |
  | Delivered | `delivered` |
  | Returned | `partial_return` |
  | Cancelled | `canceled` |

  A group status the table does not name shows only under All.
- **FR-5 No tab counts.** The tabs show no number (owner, 2026-11-28: "Map, no
  counts"). This is a written difference from `/demo`, which draws "All 1" and
  "In Progress 1".
- **FR-6 Cards.** One card per order group, as designed: the status strip, the order
  number, the item count, the total in the order's currency, the date and time, the
  status word and the item photos. "Today" shows only for an order of today; an older
  order shows its date. A tap opens that order's details.
- **FR-7 Loading and paging.** A skeleton in the list's shape shows while the first
  page loads. More orders load when the shopper reaches the end of the list (infinite
  scroll), with no duplicate card.
- **FR-8 Empty and error.** A tab with no orders shows an empty state redrawn in the
  new style with the old words ("No orders found for this status."). A failed read
  shows the old error words and a retry, in the new style (as the bag's read error,
  S7d-11).

### Order details (`– 60`, `– 61`, `– 62`, `– 64`, `– 66`)

- **FR-9 One screen, every pack.** The screen shows every item of every pack of the
  order group, each with its own item status (the design's `split` board; owner,
  2026-11-28).
- **FR-10 Header tiles.** Order Number, Order Date and Order Invoice show the real
  order group's values. Order Invoice opens the real invoice, as the old page does.
- **FR-11 Item rows.** Each item shows its real photo, name or category words, colour,
  size, "Composed Of" with `count_of_pieces` and `unit` (S7d-14), price in the order's
  currency, and its item status. A design word with no data source stays as fixed text
  (S7e-3). A demo word that names a demo product (for example "Denim Blue",
  "Pajama") is replaced by the real value.
- **FR-12 Status words.** The order's chips, the timeline and each item's status
  follow the real statuses:

  | Real item status | Timeline step | Item status word |
  |---|---|---|
  | `pending` | Preparing | the backend's own status label |
  | `preparing`, `shipping_center`, `ready_to_shipping` | Preparing | Packing |
  | `shipped`, `in_delivery_center` | Shipped | Shipping Operations |
  | `out_for_delivery` | Shipped | On Way |
  | `delivered` | Delivered | the backend's own status label |
  | `canceled` | no step reached | the backend's own status label |

  A status not in the table shows the backend's own label and reaches no step. The
  chips count items per step, as the design's "2 Preparing" and "1 Shipped".
- **FR-13 Timeline.** The timeline (`– 63` icons and motion) shows the real progress
  of FR-12. It loads only on the details screen.
- **FR-14 Dates.** "Expected Delivery Date" and "Work Days" come from the order date,
  the largest item `shipping_days` and the starter setting `shipping_duration_days`
  (the old page's rule). "Remaining N Day(s)" comes from the expected date. A design
  text with no source ("EST Today In 6 Hours", "Waiting Pickup 30 m") stays as fixed
  design text (S7e-3, plan Step 6).
- **FR-15 Shipping & Delivery (home delivery).** Every designed part and label stays
  (owner, 2026-11-28). "Delivery Pickup Address", "Recipient" and "Recipient Contact"
  show the order's real shipping address, contact name and phone. "Pickup Point" and
  "Total Packages You Will Pickup" show the design text. "Package Shipment Company &
  ID" shows "Waiting Shipment Number…" (no shipment fields exist).
- **FR-16 Pickup parts say "Soon available".** "Show In Map", the shipment QR mark,
  "Pickup Now" and "+ Add Authorized Recipient The Shipment" show "Soon available"
  (S7d-2, S7e-3). The Pickup Order QR sheet (`– 65`) stays drawn as designed and opens
  on `/demo` only. The real screen has no live pickup, so its openers say "Soon
  available".
- **FR-17 Not found.** An order group with no packs, or a failed read with no data,
  shows "Order Not Found" with "Go to My Orders", redrawn in the new style.
- **FR-18 Loading.** A skeleton in the details screen's shape shows while the order
  loads.
- **FR-19 No demo controls.** The real screen has no stage menu on the three dots, and
  it ignores `?stage=` and `?sheet=pickup`. `/demo` keeps them.

### Pack and item actions (no board; redrawn in the new style, S7d-11)

- **FR-20 Pack actions (three dots).** "Change Delivery Address & Note", "Hide This
  Pack" and "Cancel This Pack", each shown only when the old page shows it (the same
  `can_*` flags), with the old confirmations and results. With one pack, the actions
  open at once. With several packs, a sheet first asks which pack. The start pack is
  `?order_id=` or the first pack, and the shopper's pack choice survives a data
  refresh (`22de7f5e9`).
- **FR-21 Item actions.** "Change Product Request", "Cancel This Product", "Return This
  Product" / "Update Return Request For This Product", "Report This Product" (or "We
  received your report") and "Hide This Product", each shown only when the old page
  shows it. Each acts on the item's own pack (`22de7f5e9`).
- **FR-22 Returns.** A pack with a return request shows its return status, "Confirm
  Return Request", "Cancel Return Request", the returned quantity and the refund line
  ("Back to your wallet"), with the old rules.
- **FR-23 Delivery chat.** An `out_for_delivery` pack shows the delivery chat opener,
  and it opens that chat. `?chat_id=` from a push opens the chat, as the old page does.
- **FR-24 Hidden orders.** The list's three dots open "Hidden Orders": every hidden
  pack and product, each with a restore. A restored order shows in the list again.

### Rating (`– 66`)

- **FR-25 Inline stars.** On a delivered item, a star tap saves the rating at once to
  the comments backend (owner, 2026-11-28). A saved rating shows on the next visit.
- **FR-26 Add Comment.** "Add Comment…" opens a comment sheet in the new style, with
  the old photo upload. Its save sends the rating, the comment and the photos.
- **FR-27 Rate & Get Money.** The card's button moves the screen to the first
  delivered item with no rating. The money amount stays fixed design text (no
  source).

### Old pages

- **FR-28 Old pages removed.** The old orders list and details pages no longer render.
  Each old orders file is deleted when nothing else uses it (D-6). The seller
  dashboard's orders modal and the product comments keep working.

## Non-Functional Requirements

- **NFR-1 Speed (S7e-9).** Measure before and after on a production build, 4x CPU,
  median of 5, as a signed-in staging shopper, on three pages: the orders list, one
  order's details, and `/sy-en` (a page that does not show orders).
  - `/sy-en` grows by at most 1,024 B of JS (gzip) by the load event.
  - The timeline motion loads only on the details screen.
  - The list → details tap shows the details skeleton at once, as the other new
    screens do.
  - No cache is added as a speed fix.
  - The numbers go in "Where Stage 7e stopped".
- **NFR-2 Same design (S7e-1, S7e-7).** Compare every real screen with `/demo` on
  `development` at 440 x 802, 402 x 712 and 375 x 635, in Chromium and WebKit, in `en`
  and `ar`. Each difference that is left, and why, goes in "Where Stage 7e stopped".
- **NFR-3 RTL.** Logical sides; `ar` mirrors as `/demo` does (A-13, A-14).
- **NFR-4 Words.** Every user-visible word is translated in `ar`, `tr` and `ku`; no
  English leaks in `ar`.
- **NFR-5 Events.** The old orders events fire at the same moments, with the same
  properties (D-10): the list, details, pack, item, hidden, restore and rating events
  of the old pages. No new event.
- **NFR-6 Money.** Every amount shows in the currency the order was paid in, with the
  old page's currency rule.
- **NFR-7 Reduced motion.** With "reduce motion" on, the timeline and the sheets move
  as `/demo` does with it on.

## Constraints

- Work on `ui-migrations`. The ticket branch is cut from it, and the PR goes to it
  (S7e-5).
- Shipping code never imports the `/demo` data files or the demo shell (S7e-6).
  `/demo` keeps its own data and still draws all its stages.
- No designed part is removed or hidden because the backend lacks it (S7e-3). No mock
  data and no fake success.
- The old actions have no board. They are redrawn with the sheets' parts of the new
  design (S7d-11).
- The protected runtime paths change only if `plan.md` lists them.
- Tests: tests that exist stay green, or change or go with a reason (an old file's
  test goes with that file). New tests only where `plan.md > Tests` declares them. The
  full unit suite runs in CI. E2E selectors move in Stage 8 (owner, 2026-11-28).
- The seller dashboard's orders modal and the product comments keep the old files
  they use.

## Edge Cases

- An order group with several packs in different states: each item shows its own
  status, and the chips count each step.
- `?order_id=` names a pack that is not in the order group: the first pack is the
  start pack.
- `?chat_id=` on an order whose pack is no longer out for delivery: the chat still
  opens (the push asked for it), as on the old page.
- A pack is hidden from the details screen: the screen goes back to the list, as on
  the old page.
- Every pack of an order is cancelled: no timeline step is reached. The cards and
  chips show the backend's label.
- A `partial_return` order: it shows under All and Returned, and its items show their
  own statuses.
- A guest opens a push link to an order: the login, then that order.
- A product with no `count_of_pieces`: "Composed Of" shows the design text, never a
  wrong number.
- Infinite scroll on a short list: no read past the last page.
- A rating save fails: the stars go back to the saved value, and the old error message
  shows.
- A shopper with no orders: the empty state on All.

## Research Questions Resolved

| OQ | Answer | Lands in |
|----|--------|----------|
| OQ-1 | The details address stays `settings/orders/<order_group_id>` and opens in the screen shell with the slide. How the mount draws a screen with an id is the plan's call. | FR-1, FR-3, AC-1, AC-3; Open Questions (OQ-1) |
| OQ-2 | Owner (2026-11-28): All = no filter; In Progress = `pending` + `preparing` + `shipped`; Delivered; Returned = `partial_return`; Cancelled = `canceled`. No counts on the tabs. | FR-4, FR-5, AC-4 |
| OQ-3 | Owner (2026-11-28): keep every designed part and label; fill the address, recipient and contact from the order's shipping address; pickup-only parts keep design text, and their taps say "Soon available". | FR-15, FR-16, AC-11, AC-12 |
| OQ-4 | The table in FR-12. A status with no design word shows the backend's own label. | FR-12, FR-13, AC-9 |
| OQ-5 | Yes: always "Waiting Shipment Number…". The QR mark says "Soon available" (no live pickup). | FR-15, FR-16, AC-11, AC-12 |
| OQ-6 | Owner (2026-11-28): one screen with every item of every pack; item actions use the item's pack; the three dots ask which pack when there are several; `?order_id=` is the start pack, and the choice survives a refresh. | FR-9, FR-20, FR-21, AC-8, AC-14, AC-15 |
| OQ-7 | Owner (2026-11-28): all in this ticket — returns, hidden orders, the delivery chat, not found, the empty list, infinite scroll. | FR-7, FR-8, FR-17, FR-22, FR-23, FR-24, AC-6, AC-7, AC-13, AC-17, AC-18 |
| OQ-8 | Owner (2026-11-28): a star tap saves at once; "Add Comment…" opens a new-style comment sheet with photo upload; "Rate & Get Money" moves to the first unrated item; the money amount is fixed text. | FR-25, FR-26, FR-27, AC-19, AC-20 |
| OQ-9 | Delete an old file only when nothing uses it (D-6). The seller dashboard's 5 files and the photo upload part stay. The exact list is the plan's call. | FR-28, Constraints, AC-21; Open Questions (OQ-9) |
| OQ-10 | Tests of deleted files go with them; tests of kept files stay green; new tests only as `plan.md > Tests` declares. The list is the plan's call. | Constraints, AC-25; Open Questions (OQ-10) |
| OQ-11 | Yes: a guest goes to the login with the address as the way back, as on every other new screen (S4-4, A-20). A guest has no orders, so a guest loses nothing. | FR-2, AC-2 |
| OQ-12 | The old page's currency rule: each amount in the currency the order was paid in. | NFR-6, FR-6, FR-11, AC-5, AC-10 |
| OQ-13 | With a real staging sign-in in the speed tool, as part 2's sign-in check did. The exact way is the plan's call. | NFR-1, AC-23; Open Questions (OQ-13) |
| OQ-14 | Owner (2026-11-28): Stage 8. | Constraints, Out of Scope |
| OQ-15 | Yes: the real screen has no stage menu and ignores `?stage=` and `?sheet=pickup`; `/demo` keeps them. | FR-19, AC-22 |

## Open Questions

- **OQ-1** (deferred to `/plan`): how the screen mount draws a screen whose address
  holds an id (`settings/orders/<order_group_id>`), with the slide and the back trail.
- **OQ-9** (deferred to `/plan`): the exact list of old files to delete, each proven
  unused.
- **OQ-10** (deferred to `/plan`): the tests to add, change and delete.
- **OQ-13** (deferred to `/plan`): how the speed tool signs in a staging shopper.
- **OQ-16** (new, for `/plan`): the status strip colour and card shape of a cancelled
  or returned order. The design draws only In Progress (`#4A31E7`) and Delivered
  (`#2BAF0B`) cards. The plan proposes a colour from the design language, and the
  owner confirms it.
- **OQ-17** (new, for `/plan`): how the In Progress tab reads three statuses when the
  list filter takes one, while paging stays right (FR-4, FR-7).

## Acceptance Criteria Mapping

| ID | Acceptance criterion | Maps to requirement |
|----|----------------------|---------------------|
| AC-1 | A signed-in shopper on `/sy-en/settings/orders` sees the new list; on `/sy-en/settings/orders/<real id>` the new details; on `?order_id=<pack>&chat_id=<chat>` the details with that start pack and the chat opened. | FR-1 |
| AC-2 | A guest on either address lands on the login with the address as the way back; after the login, the shopper is on that address. | FR-2 |
| AC-3 | Profile → Orders → an order → back runs inside the screen shell with no full page load, and each move slides as the other new screens do. | FR-3 |
| AC-4 | The five tabs show with no number; each tab shows exactly the orders of its statuses in FR-4 (checked on a staging shopper with orders in at least two tabs). | FR-4, FR-5 |
| AC-5 | Each list card shows the real order number, item count, total with the order's currency, date ("Today" only for today), status word and photos; a tap opens that order. | FR-6, NFR-6 |
| AC-6 | A skeleton in the list's shape shows before the first page; scrolling to the end loads the next page with no duplicate card and stops after the last page. | FR-7 |
| AC-7 | A tab with no orders shows the new-style empty state with "No orders found for this status."; a failed read shows the error words and a retry that reads again. | FR-8 |
| AC-8 | An order group with two packs shows every item of both packs, each with its own status word. | FR-9 |
| AC-9 | For each real status in FR-12, the item status word, the timeline step and the chips match the table (unit-checked for every status; seen on staging for each status present there). | FR-12, FR-13 |
| AC-10 | Order Number, Order Date, item photos, names, colour, size, "Composed Of" pieces and prices show the real values in the order's currency; no demo product word shows; Order Invoice opens the real invoice. | FR-10, FR-11, NFR-6 |
| AC-11 | "Expected Delivery Date", "Work Days" and "Remaining N Day(s)" match the old page's rule for the same order; address, recipient and contact show the order's shipping address; "Waiting Shipment Number…" shows. | FR-14, FR-15 |
| AC-12 | "Show In Map", the QR mark, "Pickup Now" and "+ Add Authorized Recipient The Shipment" each show "Soon available"; every designed part of "Shipping & Delivery" is on screen. | FR-15, FR-16 |
| AC-13 | An order group with no packs shows "Order Not Found" and "Go to My Orders", which opens the list. A skeleton in the details shape shows while an order loads. | FR-17, FR-18 |
| AC-14 | The three dots: with one pack, the pack actions open at once; with two, a pack choice comes first; each action shows only when its `can_*` flag allows it; cancel, hide and change address reach the market backend and show their results. | FR-20 |
| AC-15 | After a pack choice and a data refresh, the same pack stays chosen; an item's cancel and return use that item's own pack. | FR-20, FR-21 |
| AC-16 | Each item action shows only when the old page shows it, and change, cancel, return, report and hide reach the market backend with the old requests. | FR-21 |
| AC-17 | A pack with a return request shows the return status, confirm, cancel, returned quantity and the refund line, with the old rules. | FR-22 |
| AC-18 | An `out_for_delivery` pack shows the chat opener, which opens the chat; `?chat_id=` opens it too. "Hidden Orders" lists hidden packs and products, and a restore brings the order back into the list. | FR-23, FR-24 |
| AC-19 | A star tap on a delivered item saves the rating to the comments backend; after a reload the stars show it; a failed save puts the stars back and shows the error. | FR-25 |
| AC-20 | "Add Comment…" opens the new-style sheet; a save with a comment and one photo reaches the comments backend; "Rate & Get Money" moves to the first unrated delivered item. | FR-26, FR-27 |
| AC-21 | The old orders pages no longer render; every deleted file has no user left; the seller dashboard's orders modal and the product comments still render and pass their tests. | FR-28 |
| AC-22 | On the real details screen the three dots show no stage menu, and `?stage=shipped` and `?sheet=pickup` change nothing; `/demo` still switches stages. | FR-19 |
| AC-23 | The NFR-1 numbers (before and after, three pages) are written in "Where Stage 7e stopped"; `/sy-en` grows by at most 1,024 B; the timeline motion is not loaded on the list or on `/sy-en`. | NFR-1, FR-13 |
| AC-24 | The list, the details (one state per real status present on staging) and the action sheets match `/demo` on `development` at the NFR-2 sizes and engines in `en` and `ar`; each difference left (the tab counts of FR-5 included) is written with its reason. | NFR-2, NFR-3, NFR-7 |
| AC-25 | `pnpm lint` (with the i18n rule), `pnpm lint:i18n-parity`, typecheck and `pnpm build` pass; the full unit suite in CI has no red beyond the known old reds; each old orders event fires at its old moment (checked by tests or in the browser). | NFR-4, NFR-5, Constraints |

## Out of Scope

- The e2e selectors and specs of the old orders page (Stage 8, owner 2026-11-28).
- Counts on the tabs (owner, 2026-11-28).
- A live pickup flow: pickup points, the QR code, authorized recipients (no backend,
  S7d-2).
- Shipment company and number data (no backend field).
- The rating money reward amount (no backend field).
- New analytics events.
- The seller dashboard's orders modal (it keeps its files).
- `/timeline` and the parcel journey pages (they keep using the timeline code).
