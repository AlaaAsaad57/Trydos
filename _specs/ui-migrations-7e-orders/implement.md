---
ticket: ui-migrations-7e-orders
stage: implement
mode: standard
status: complete
owner: developer
updated: 2026-11-29
links:
  clickup:
  github:
---

# Implement — ui-migrations-7e-orders

> Record of what was actually built, following `plan.md` (approved 2026-11-29, with
> CL-1..CL-4 and the review follow-ups S-6, S-2, S-3/S-4).

Branch `ticket/ui-migrations-7e-orders`, cut from a clean `ui-migrations` at `8d6c6bd47`
(the only untracked item was this ticket's own `_specs/` folder). No commit, no push (IM-9).

## Changes made

### New source

- `components/DemoApp1/orderTypes.ts` — the plain data the orders views draw (`OrderStage`,
  `TimelineStage` with `none`, `OrderFilter`, the card, chip, item, timeline, shipping and
  pickup views). The real app never imports demo data (S7e-6).
- `components/DemoApp1/orderView.ts` — the pure mapping of Step 4: the tab → statuses table
  (FR-4), the In Progress merge (OQ-17), the grouping into one card per order group, the CL-1
  status table, the line status (quantity 0 = cancelled, as the old page), the design stage
  from the least advanced item, `getExpectedDelivery` (moved unchanged from
  `OrderExpectedDeliveryCard`), the "Remaining" text, "Today" or the date, the amounts in the
  paid currency (`getOrderCurrency` + `RoundPrice`, NFR-6), the address lines.
- `components/DemoApp1/useOrdersList.ts` — the list's reads (`fetchOrders`, 10 per page), three
  reads with their own pages for In Progress, `loadMore`, `retry`, `shouldUpdateOrders`, and
  `order_history_viewed` on a tab's first page.
- `components/DemoApp1/useOrderDetails.ts` — the old details page's logic moved: the read and
  "not found" (a `null`, an empty list or a read error: F-1), `selectActivePack` /
  `activePackIdRef` / `resolvePackForItem` (`22de7f5e9`), the ratings and return details read
  together, the delivery chat (`getChatWithShipping`, `?chat_id=`, the push events),
  `order_details_viewed` once.
- `components/DemoApp1/orderActions.ts` — each old action's request, show rule and event, moved:
  pack (cancel, hide, change address), line (cancel, change variant, report, hide), returns
  (start, submit, confirm, cancel request, cancel line), hidden orders (group, restore), rating.
- `components/DemoApp1/screens/OrderListView.tsx` — the `– 53` drawing (`OrderHeader`, the five
  pills with an optional count, the card with its strip by kind: red Cancelled, orange Returned,
  OQ-16).
- `components/DemoApp1/screens/OrderDetailView.tsx` — the `– 60`..`– 66` drawing from props. Two
  items with no note keep the boards' exact card height; other counts grow. A star tap and
  "Add Comment…" stop the tap (S-2).
- `components/DemoApp1/screens/AppOrders.tsx` — the real list: skeleton cards, the empty and error
  states (the bag's empty screen under the list's tabs), infinite scroll, the three dots →
  "Hidden Orders", `order_history_filtered`.
- `components/DemoApp1/screens/AppOrderDetail.tsx` — the real details: the id decoded once with a
  guard (S-6, `orderIdFromPath`), the skeleton, "Order Not Found", the pack choice → pack actions,
  the item actions on the item's own pack, the confirmations, "Soon available" on the pickup
  parts, the star save with put-back, "Rate & Get Money", and the forms and `CartAddressSheet` with
  `next/dynamic` + `SheetSkeleton`, fetched in idle time (F-2).
- `components/DemoApp1/screens/OrderActionSheets.tsx` — the menu sheet, the confirmation (with the
  old "I Read And Agree To The … Terms." box), the cancel reasons, the pack choice, "Hidden
  Orders"; each sheet is as tall as its content (`keepHeight`).
- `components/DemoApp1/screens/OrderFormSheets.tsx` — report, return, change product, address &
  note, comment (own chunk, F-2).
- `components/DemoApp1/screens/OrderReturnPanel.tsx` — the return request part and the notes
  under an item ("Returned: n", "Back to your wallet").

### Changed source

- `components/DemoApp1/screens/OrdersScreen.tsx` — now the `/demo` wrapper of `OrderListView`
  (demo counts, demo cards); imports `useDemoNav` from `../screenNav`.
- `components/DemoApp1/screens/OrderDetailScreen.tsx` — now the `/demo` wrapper of
  `OrderDetailView`; the stage menu, `?stage=`, `?sheet=pickup` and the showcase stay here.
- `components/DemoApp1/screens/OrderTimelineWidget.tsx` — photos, counts, the three lines, the
  badges ("Remaining", "Packing", "Shipping Operations") come from `view`; the `none` look.
- `components/DemoApp1/screens/OrderPickupSheet.tsx` — takes `OrderPickupView`.
- `components/DemoApp/demoOrders.ts` — takes `OrderStage` / `OrderFilter` from `orderTypes.ts`
  and re-exports them for the demo's own files.
- `components/DemoApp1/appScreenPaths.ts` — the `settings/orders` row, `APP_ID_SCREENS`, the id
  match (one non-empty segment, only while the base row is on), `AppScreen`, `isIdScreen`,
  `idOfScreen`.
- `components/DemoApp1/AppScreens.tsx`, `ScreenMount.tsx` — the `AppScreen` key type.
- `components/DemoApp1/AppScreenView.tsx` — `settings/orders` → `AppOrders`; an id key →
  `AppOrderDetail`.
- `components/DemoApp1/ScreenSkeleton.tsx` — the list shape, the details shape
  (`OrderCardsSkeleton` and `OrderDetailBodySkeleton` exported for the screens), the
  `AppScreen` key.
- `services/order.ts` — `getOrderDetails` sends `encodeURIComponent(id)` (F-1). No other change.
- `components/DemoApp1/screens/ProfileScreen.tsx` — the Orders card calls
  `navigate("settings/orders")`.
- `components/DemoApp/demoKeys.ts` — the order keys leave the preview-only list except the demo
  data's own words and the pickup-only words (`ORDER_PREVIEW_KEYS`); new key
  `"Remaining {n} Days"`.
- `app/(client)/[lang]/settings/orders/page.tsx` — `signedInScreenPage("settings/orders")`.
- `app/(client)/[lang]/settings/orders/[id]/page.tsx` — `signedInScreenPage` with the encoded id
  and `order_id` / `chat_id` in the way back.
- `public/translations/translations.{ar,tr,ku}.js` — `"Remaining {n} Days"`, and the two old
  return words that had no translation (`"Return Request Canceled"`, `"Return Request Rejected"`).
- `docs/posthog-events.md` — the "File" column of the order events and the order-management intro
  now name the new files.
- `UI-MIGRATION-PLAN.md` — "Where Stage 7e part 3 stopped".

### Deleted (OQ-9; the import search was run again before the delete)

`app/(client)/[lang]/settings/orders/loading.tsx`, `…/[id]/loading.tsx`; in
`components/setting/orders/`: `CancelOrderItemWrapper`, `CancelOrderWrapper`,
`HiddenOrdersWidget`, `OrderDetailsWrapper`, `OrderItemBanner`, `OrderItemOptions`,
`OrderNotified`, `OrderOptionsMenu`, `OrdersListWrapper`, `OrdersOptionsMenu`, `OrdersView`,
`ReportOrderItemWrapper`, `ReturnOrderItemWrapper` and the 4 files of `confirmations/`; in
`components/settings/cards/`: `OrderAddressCard`, `OrderDateCard`, `OrderExpectedDeliveryCard`,
`OrderInvoiceCard`, `OrderItemsList`, `OrderNumberCard`, `OrderStatusCard`, `RateOrderButton`,
`index.ts`; in `components/Orders/`: `ChangeAddressWidget`, `ChangeOrderItem`,
`ConfirmAddressModal`, `HiddenOrderItem`, `ModifyOrderItemModal`, `OrderItem`,
`OrderRetailsReturnInfo`, `RatingOrderItem`; `components/settings/OrderChatIcon.tsx`;
`components/skeleton/loaders/OrderDetailsSkeleton.tsx` (38 files). The search found no importer
left outside the deleted files and their tests. Kept as planned: `OrderInvoice`, `OrderItemId`,
`OrderItemTime`, `OrderProductSlider`, `OrderStatus`, `OrderStatusIcon`, `OrderStatusCartsIcon`,
`RatingStars`, `UploadImageComponent`, `returnedQty.ts`, the page-cover shapes.

## Changes prepared (uncommitted)

All of the above, on the working tree of `ticket/ui-migrations-7e-orders`. The single commit is
made by `/wf:publish-pr`.

**Not part of this change:** `.gitignore` shows a one-line change
(`docs/mobile-image-search-api-guide.md`) that this stage did not make. It appeared in the working
tree during the stage. Leave it out of the delivery commit, or ask the owner.

## Deviations from plan

1. **`components/DemoApp1/chat/ChatDataProvider.tsx` is not changed.** Its `screen` prop is
   already `string | null`, so the wider key needed no type change.
2. **Two shared test files lost their cases of deleted files** (no case was added):
   `tests/components/shell/bottomRoom.test.tsx` (the 5 cases and the mocks of the deleted order
   sheets: the rating sheet, the list menu, the order menu, its cancel sheet, the item menu; and
   the 2 helpers only they used) and `tests/components/skeleton/loaders/pageLoaders.test.tsx`
   (the deleted `OrderDetailsSkeleton` case). Plan, "Tests — deleted with their files", covers the
   tests of every deleted file but did not name these two shared files. Also deleted:
   `tests/components/settings/OrderChatIcon.test.tsx`, the test of a deleted file that the plan's
   list missed.
3. **The redrawn sheets keep the old flows with one simplification:** the old return confirmation
   listed every draft line with its subtotal; the new confirmation shows the old lines and the
   terms box, without that list. The requests and the event are unchanged.
4. **The comment save no longer calls `router.refresh()`.** The old rating sheet refreshed the
   whole route; the details read the order and the ratings again instead (`reload`), which is
   what the screen shows.
5. **"Pickup Now" is never drawn on the real screen.** It belongs to the pickup board (`– 64`),
   which real data never reaches (no live pickup). Show In Map, the QR mark (shown for shipped
   and delivered orders, beside the waiting pill) and "+ Add Authorized Recipient" say "Soon
   available" (AC-12).
6. **Two fixes inside the planned design views, found in the browser check:**
   - the item lines kept a physical `marginLeft`, so in `ar` they ran under the photo — now
     `marginInlineStart` (`OrderDetailView.tsx`; no change in `en`, as part 2 did for its rows);
   - the sheets opened full height, with white under the last row: with `fit`, `Sheet` keeps
     its top at `y`. They now use `keepHeight` (as the sign-in request sheet): as tall as their
     content, resting on the bottom (`SHEET_TOP` is the highest they go).
7. **The Order Date shows the year only for an order of another year,** so the tile fits as the
   design's "Today | 13:59:00" does (a long "Nov 27, 2026 | 11:44:17" was cut).
8. **The pack choice marks the active pack with `aria-current`** (no visual change), so the rule
   "the choice survives a refresh" can be checked.
9. **While the order loads, the details draw their real header over the skeleton body**
   (`OrderDetailBodySkeleton`). The first speed run showed the details' first contentful paint
   at 4,336 ms (before: 444 ms): the skeleton has no words, so nothing "contentful" painted until
   staging answered. The list already drew its header over skeleton cards.

## Tests written

| AC   | Test file | Test case | Disposition carried out |
|------|-----------|-----------|-------------------------|
| AC-1 | `tests/app/settings/pages.test.tsx` | "the orders page hands its path to the signed-in screen page" | extend (replaced the old "loads the order statuses" case) |
| AC-1 | `tests/components/DemoApp1/appScreenPaths.test.ts` | "an order's details path shows the order screen with its id"; "an order id with any characters but `/` shows the order screen"; "a deeper path under orders shows no screen" | extend |
| AC-1 | `tests/components/DemoApp1/AppOrderDetail.test.tsx` | "opens the start pack from order_id and the chat from chat_id" | new |
| AC-1 | `tests/services/orderClass.test.ts` | "getOrderDetails encodes the order group id" | extend |
| AC-2 | `tests/app/settings/pages.test.tsx` | "the order page sends a guest to the login with the id, order_id and chat_id as the way back"; "the order page renders nothing for a signed-in shopper, so the mount draws the order" | extend (replaced the old "hands the order, pack and chat ids on" case) |
| AC-3 | `tests/components/DemoApp1/AppScreens.test.tsx` | "list → order → back slides inside the mount with no page load" | extend |
| AC-3 | `tests/components/DemoApp1/profileScreens.test.tsx` | "the Orders row opens the new orders screen" | extend (replaced "the Orders card opens the old orders page (D-17)") |
| AC-4 | `tests/components/DemoApp1/orderView.test.ts`; `AppOrders.test.tsx` | "maps each tab to its group statuses"; "shows five tabs with no number"; "a tab reads only its statuses" | new |
| AC-5 | `orderView.test.ts`; `AppOrders.test.tsx` | "builds one card per order group with its total in the paid currency"; "shows Today only for an order of today"; "a card tap opens that order" | new |
| AC-6 | `orderView.test.ts`; `AppOrders.test.tsx` | "merges the In Progress reads with no duplicate and no later card above a shown one"; "shows the list skeleton first"; "loads the next page at the end and stops after the last" | new |
| AC-7 | `AppOrders.test.tsx` | "an empty tab shows the empty state words"; "a failed read shows the retry, which reads again" | new |
| AC-8 | `AppOrderDetail.test.tsx` | "shows every item of two packs with each item's status" (and `orderView.test.ts` "shows every item of two packs with its own status and the chips per step") | new |
| AC-9 | `orderView.test.ts` | "maps every real status to its step, item word and timeline line" (10 cases, one per status); "picks the design stage from the least advanced item"; "an order with every item cancelled reaches no step" | new |
| AC-10 | `orderView.test.ts`; `AppOrderDetail.test.tsx` | "item row values: colour, size, pieces with unit, price in the paid currency"; "the header tiles show the real number, date and total" | new |
| AC-11 | `orderView.test.ts` | "expected date and work days follow the old rule"; the two moved `getExpectedDelivery` cases; "the remaining text for 2+ days, 1 day and a late order"; "address, recipient and contact come from the shipping address, and Waiting Shipment Number shows" | new (moved cases from the deleted `OrderExpectedDeliveryCard.test.tsx`) |
| AC-12 | `AppOrderDetail.test.tsx` | "Show In Map, the QR mark, Pickup Now and Add Authorized Recipient each say Soon available" | new |
| AC-13 | `AppOrderDetail.test.tsx` | "an empty order group shows Order Not Found, and Go to My Orders opens the list"; "an unknown id or a failed read shows Order Not Found" (also checks the S-6 decode); "shows the details skeleton while the order loads" | new |
| AC-14 | `OrderActionSheets.test.tsx`; `orderActions.test.ts` | "one pack: the pack actions open at once"; "two packs: the pack choice comes first"; "each pack action shows only with its flag"; "the address change and the cancel show with their flags"; "cancel, hide and change address send the old requests and events" | new |
| AC-15 | `AppOrderDetail.test.tsx`; `orderActions.test.ts` | "the chosen pack stays after a refresh"; "an item's cancel and return use the item's own pack" (both files) | new |
| AC-16 | `OrderActionSheets.test.tsx`; `orderActions.test.ts` | "each item action shows only when the old rules allow it"; "a delivered item offers return and report, and a reported one says so"; "a reported item shows the report answer and no report"; "change, cancel, return, report and hide send the old requests and events" | new |
| AC-17 | `AppOrderDetail.test.tsx`; `orderActions.test.ts` | "a pack with a return request shows status, confirm, cancel, returned quantity and refund line"; "confirm and cancel return request send the old requests" | new |
| AC-18 | `OrderActionSheets.test.tsx`; `AppOrders.test.tsx` | "an out for delivery pack offers the delivery chat row"; "a pack still preparing offers no delivery chat"; "Hidden Orders lists hidden packs and products, and a restore brings the order back" | new |
| AC-19 | `AppOrderDetail.test.tsx` | "a star tap saves the rating" (also: the tap opens no item sheet, S-2); "a failed save puts the stars back and shows the error" | new |
| AC-20 | `OrderFormSheets.test.tsx`; `AppOrderDetail.test.tsx` | "the comment sheet saves the comment and one photo"; "Rate & Get Money moves to the first unrated item" | new |
| AC-21 | `ProductOrdersModal.test.tsx`; `RatingCommentOptions.test.tsx` | unchanged cases | existing — confirmed present and green in the declared run |
| AC-22 | `AppOrderDetail.test.tsx` | "the real screen has no stage menu, and ?stage and ?sheet change nothing" | new |
| AC-23 | `AppOrderDetail.test.tsx` | "the form sheets are not loaded before the first tap" (also: "Add Comment…" opens no item sheet, S-2) | new |
| AC-24 | — | Step 13 compare (measurement) | existing (measurement) — see Validation |
| AC-25 | `AppOrders.test.tsx`; `AppOrderDetail.test.tsx`; `orderActions.test.ts` | "fires order_history_viewed and order_history_filtered at the old moments"; "fires order_details_viewed once"; each action case checks its event | new |

Removed with their source (plan "Tests — deleted"): the 33 test files of the deleted files under
`tests/components/setting/orders/`, `tests/components/settings/cards/`, `tests/components/Orders/`,
plus `tests/components/settings/OrderChatIcon.test.tsx` (deviation 2).

**Test fixes while writing (no app fault):** five first runs were red because of the test, not the
app — `RoundPrice` gives `1250` (no separator), `unitKey("pc")` gives `Piece` (the old page's
rule), English dates read `Jan 17`, English title-cases "Back To Your Wallet" but not "We received
your report", and one paging case had a total of 2 (one page of 10). One weak check of mine (a
fallback that passed with no error notice) was replaced by a check of the real notice.

## Findings — confirmed bugs, out of scope

none.

Left for a later ticket (not bugs; dead code after this change, not in the plan's list):
`components/settings/OrderSkeletons.tsx` and `components/skeleton/loaders/ChangeOrderItemSkeleton.tsx`
have no app user left (only their own tests).

## Validation run during implementation

- `npx tsc --noEmit -p tsconfig.json` — exit 0.
- `pnpm lint:i18n-parity` — "✓ i18n parity OK — 3018 keys present in all three files."
- `pnpm lint` — 0 errors, 68 warnings, none in the new or changed files.
- `npx vitest run <the 11 declared files + AppShell.screens + ProductOrdersModal +
  RatingCommentOptions + returnedQty + bottomRoom + pageLoaders>` — 17 files, 283 tests, all
  passed.
- `pnpm build` — exit 0 (Redis time-outs in the log are this laptop's network, not this change).
- `/demo` split, no pixel change (Step 2): `xd-parity/perf/s7e3-demoshots.cjs` on the base build
  and on the branch build, 8 screens (list, preparing, split, shipped, pickup, delivered,
  showcase, pickup sheet) at 440 x 802, Chromium: **0 changed pixels on all 8**.
- Browser checks, final production build, signed-in staging shopper (`s7e3-real.cjs`): **11 of
  11 pass** (details in `UI-MIGRATION-PLAN.md` "Where Stage 7e part 3 stopped").
- Speed (`s7e3-speed.cjs`, median of 5, 4x CPU): `/sy-en` JS +793 B (budget 1,024 B: met); list
  JS +30,157 B, first paint 1,432 → 1,296 ms, largest paint 4,312 → 1,296 ms; details JS
  −64,919 B, first paint 444 → 1,304 ms (cold load; the old page was drawn on the server),
  largest paint 3,788 → 1,304 ms.
- `/demo` compare (`s7e3-compare.cjs`): Chromium at 3 sizes, `en` and `ar`, done; header and tabs
  differ 0.14–0.16 % (`en`) and 1.8–2.0 % (`ar`), from the missing counts. **WebKit not run on the
  real screens:** WebKit drops the `Secure` cookies on `http://localhost`, so the sign-in never
  lands (as in part 2). Open item: check on the PR preview (https) and a real iPhone.
- Lint and parity were run again on the final code: 0 errors, parity OK. The 17 declared files
  were run again on the final code: 283 tests passed.
- The full unit suite in CI (`gh workflow run Tests --ref ticket/ui-migrations-7e-orders`) needs a
  push: open item for after `/wf:publish-pr`.
