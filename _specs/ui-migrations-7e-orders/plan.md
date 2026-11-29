---
ticket: ui-migrations-7e-orders
stage: plan
mode: standard
status: complete
owner: developer
updated: 2026-11-29
links:
  clickup:
  github:
---

# Plan — ui-migrations-7e-orders

> Decide the approach before changing code. Plan only — no implementation here.

## Approach

Split each `/demo` orders screen into a **design view** that draws plain data and a
thin **data wrapper**. `/demo` keeps its wrappers on `demoOrders.ts`. The real app gets
two new wrappers, `AppOrders` and `AppOrderDetail`, that map the real orders into the
same views (S7e-1, S7e-6). The old orders logic (the active pack, returns, the delivery
chat, the actions and their events) moves out of the old components into plain logic
files with no UI. The old actions are redrawn with the new design's sheet parts
(`Sheet`, `AskSheet`, `MenuRow`, `Field`, `CartAddressSheet`). The screen mount learns
one new kind of row: a path that ends in an id. Then the old pages and every old file
that nothing else uses are deleted (D-6).

Why this way:
- Copying the design code and changing only its data source is the stage rule
  (S7e-1). A view with plain props is the only way both `/demo` and the real app can
  draw it without the real app importing demo data (S7e-6).
- Moving the old logic as it is keeps the old requests, rules and events (D-10).
  Only the drawing changes.
- An id row in the mount keeps the push, toast and bell addresses
  (`settings/orders/<order_group_id>`) and gives the list → details tap the same slide
  as every other new screen. The chat's `?id=` way would change those addresses.

## Review follow-ups addressed (PL-7)

The review of 2026-11-28 returned `changes_requested` with two follow-ups
(`review.md > Required Follow-up Actions`). Each one is built into this plan:

- **F-1 (S-1, X-1) — any order id reaches the details screen, safely.**
  - The id row takes any one non-empty segment (OQ-1).
  - `getOrderDetails` encodes the id (OQ-1, Files to change: `services/order.ts`).
  - An unknown id or a failed read shows "Order Not Found" (OQ-1, AC-13).
  - New cases: AC-1 and AC-13 rows of Tests, and the extended
    `tests/services/orderClass.test.ts`.
- **F-2 (P-1) — the form sheets load on first need.**
  - `OrderFormSheets` and `CartAddressSheet` leave the details chunk. They load with
    `next/dynamic` and a sheet skeleton, and they are fetched in idle time after the
    details paint (Step 7).
  - New case: AC-23 row of Tests. The details screen's first load is in the NFR-1
    numbers.

## Spec clarifications (for the review gate)

These do not add scope. Each one fixes a line of `spec.md` that does not match the
design or the old page. The review gate accepts or refuses each one.

- **CL-1 (FR-12, AC-9) — which word goes where.** On the boards, each item row's
  "Item Status" shows the step word with its icon (Preparing / Shipped / Delivered).
  The words Packing, Shipping Operations and On Way are the timeline's lines under
  each step, not the item row's words. Clarified table:

  | Real item status | Step | Item row word (icon) | Timeline line |
  |---|---|---|---|
  | `pending` | Preparing | the backend's label (work icon) | the backend's label |
  | `preparing`, `shipping_center`, `ready_to_shipping` | Preparing | Preparing (work icon) | Packing |
  | `shipped`, `in_delivery_center` | Shipped | Shipped (rocket up) | Shipping Operations |
  | `out_for_delivery` | Shipped | Shipped (rocket down) | On Way |
  | `delivered` | Delivered | Delivered | the design's text |
  | `canceled`, any other | none | the backend's label | — |

- **CL-2 (FR-10, AC-10) — Order Invoice.** The old page's invoice card shows the
  amount and the payment method, and it opens nothing. The design's tile shows the
  total with the wallet mark. So the tile shows the real total in the paid currency,
  with no tap. "Opens the real invoice" in AC-10 reads "shows the real total".
- **CL-3 (FR-23, AC-18) — the delivery chat opener.** The boards have no place for a
  chat mark. The opener is a row in the three-dots sheet, shown only for an
  `out_for_delivery` pack. `?chat_id=` opens the chat as before.
- **CL-4 (FR-20) — the delivery note.** The old "Change Delivery Address & Note" sheet
  has a note field, but its request (`change-address`) never sends the note; only the
  event's `note_added` reads it. The redraw keeps the field and the event exactly so.
  Sending the note needs a backend field, so it is out of scope.

## Answers to the deferred questions (PL-12)

- **OQ-1 — the details screen in the mount.** `appScreenPaths.ts` gets an id-row list,
  `APP_ID_SCREENS = ["settings/orders"]`. A path that is one of these plus exactly one
  more **non-empty segment** (any characters but `/`; F-1) shows a screen whose key is
  the path itself (`settings/orders/123`). A deeper path (`settings/orders/1/x`) shows
  no screen. The match never judges the id itself, so no real order id can fall
  through to a blank page; an id with no order is the details screen's job (below).
  That key is already a `DemoOrderScreen` by type, so:
  - `parentOf` gives `settings/orders` (Back from a cold open goes to the list);
  - `direction` gives forward for list → details, back for details → list;
  - `appHrefFor` already returns `/<locale>/settings/orders/123`;
  - `AppShell`, `PageCover`, `pageCoverState`, `pageSlide` and `ChatDataProvider` only
    test the key for "a screen or not" or for `isTabRoot`, so they work unchanged.
  The mount's `shown` type widens from `DemoStaticScreen` to
  `AppScreen = DemoStaticScreen | DemoOrderScreen`. `isAppScreenOn` accepts an id key.
  `AppScreenView` draws `AppOrderDetail` for an id key; the details screen reads its
  id from `useDemoNav().shown`, and `?order_id=` / `?chat_id=` from the URL.
  `isOrderScreen` of `demoRoutes.ts` is not used: it reads the demo data.
  - **The id is untrusted (F-1, X-1).** `getOrderDetails` in `services/order.ts` sends
    it as `order_group_id=${encodeURIComponent(id)}`. So `&`, `?` or `#` in the
    segment can never add a key to the market request. The old details page is the
    only other caller, and it is deleted. An id that is already plain (`grp-1`)
    encodes to itself, so the request does not change for a real id.
  - **An id with no order shows "Order Not Found"** (FR-17, AC-13): an empty answer, a
    `null` answer (the service returns `null` on a failed read) or a read error all
    end there, never on a blank screen.
- **OQ-9 — files deleted.** Proven with a search of every import on 2026-11-28; the
  implement stage runs the same search again before each delete:
  - **Deleted (no user outside the old orders pages):** the two old pages' `loading.tsx`;
    in `components/setting/orders/`: `CancelOrderItemWrapper`, `CancelOrderWrapper`,
    `HiddenOrdersWidget`, `OrderDetailsWrapper`, `OrderItemBanner`, `OrderItemOptions`,
    `OrderNotified`, `OrderOptionsMenu`, `OrdersListWrapper`, `OrdersOptionsMenu`,
    `OrdersView`, `ReportOrderItemWrapper`, `ReturnOrderItemWrapper`, and the 4 files of
    `confirmations/`; in `components/settings/cards/`: `OrderAddressCard`,
    `OrderDateCard`, `OrderExpectedDeliveryCard` (its `getExpectedDelivery` moves to
    `orderView.ts`), `OrderInvoiceCard`, `OrderItemsList`, `OrderNumberCard`,
    `OrderStatusCard`, `RateOrderButton`, `index.ts`; in `components/Orders/`:
    `ChangeAddressWidget`, `ChangeOrderItem`, `ConfirmAddressModal`, `HiddenOrderItem`,
    `ModifyOrderItemModal`, `OrderItem`, `OrderRetailsReturnInfo`, `RatingOrderItem`;
    `components/settings/OrderChatIcon.tsx`;
    `components/skeleton/loaders/OrderDetailsSkeleton.tsx`.
  - **Kept:** `OrderInvoice`, `OrderItemId`, `OrderItemTime`, `OrderProductSlider`,
    `OrderStatus` (the seller dashboard's `ProductOrdersModal`); `OrderStatusIcon` and
    `OrderStatusCartsIcon` (imported by `OrderStatus`); `RatingStars` (4 product and
    seller files); `UploadImageComponent` (`RatingCommentOptions`); `returnedQty.ts`
    (the new details uses it); `OrdersSkeleton` / `OrderSkeleton` in `pageShapes.tsx`
    (the page-cover table still names them).
- **OQ-10 — tests.** The table under **Tests**: 6 new test files, 4 test files
  extended, and the tests of every deleted file deleted with it (listed under Files to
  change). The tests of kept files stay as they are.
- **OQ-13 — speed with a signed-in shopper.** A new script outside the repo,
  `C:\Users\DELL\xd-parity\perf\s7e3-speed.cjs`. It signs in once with part 2's real
  staging sign-in (`s7e2-signin.cjs`, an `OTP_TEST_PHONES` number), saves the browser
  storage, and then measures each page with that storage: a production build, 4x CPU,
  median of 5. "Before" is a build of the base `8d6c6bd47`; "after" is a build of the
  branch.
- **OQ-16 — cancelled and returned cards (owner, 2026-11-28).** The Delivered card's
  shape (no mini timeline). Strip colour from the design's colour table: Cancelled =
  red `#FF5F61` (`C.red`), Returned = orange `#F4BB7A` (`C.orange`). The status word is
  the backend's label.
- **OQ-17 — In Progress reads three statuses.** Three reads, one per status
  (`pending`, `preparing`, `shipped`), each with its own page number, joined by a pure
  merge in `orderView.ts`:
  - the joined rows are sorted newest first (`created_at`);
  - a row shows only when it is not older than the oldest row loaded so far from every
    status that still has more pages. So a later page can never put a card above one
    already shown;
  - "load more" reads the next page only of the statuses that still have more.
  The other tabs keep one read with the one-status filter, as the old list does.

## Steps

1. **Before numbers.** Build the base (`8d6c6bd47`) and run `s7e3-speed.cjs` on the
   orders list, one order's details and `/sy-en` (NFR-1). Save the base screenshots of
   `/demo` orders for the compare.
2. **Split the design from the demo data (no visible change on `/demo`).**
   - New `orderTypes.ts`: the plain view types (`OrderStage`, the card, the details and
     the item views). `demoOrders.ts` takes `OrderStage` from it.
   - New `OrderListView.tsx` (the `– 53` drawing: `OrderHeader`, the 5 pills, the card)
     and `OrderDetailView.tsx` (the `– 60`..`– 66` drawing), both drawing only their
     props. Pill counts are an optional prop. The card takes its strip colour and shape
     from its status (OQ-16). The timeline gets a "no step reached" look for an order
     with every item cancelled (spec edge case).
   - `OrdersScreen.tsx` and `OrderDetailScreen.tsx` become the `/demo` wrappers: they
     map `demoOrders.ts` into the views, keep the stage menu, `?stage=` and
     `?sheet=pickup`, and import `useDemoNav` from `../screenNav`.
   - `OrderTimelineWidget.tsx` takes its photos and step counts as props;
     `OrderPickupSheet.tsx` takes plain props.
   - Check `/demo` against the Step 1 screenshots: no pixel change.
3. **The mount's id rows** (OQ-1): `appScreenPaths.ts`, `AppScreens.tsx`,
   `ScreenMount.tsx`, `AppScreenView.tsx`, `ScreenSkeleton.tsx` (a list shape and a
   details shape, measured from the real screens at 440 px).
4. **`orderView.ts` — pure mapping, no React:**
   - tab → statuses (FR-4); the In Progress merge (OQ-17);
   - packs → one card per order group (the old list's grouping and summed totals);
   - the CL-1 table; the design stage from the least advanced item (any Preparing
     item: `split` when some item is past it, else `preparing`; else any Shipped:
     `shipped`; else `delivered`; every item cancelled: no step);
   - the step counts for the chips and the timeline pills;
   - `getExpectedDelivery` (moved), work days, and the remaining text: 2+ days
     "Remaining {n} Days", 1 day the design's "Remaining 1 Day", 0 or less the
     expected date;
   - amounts with `getOrderCurrency` (NFR-6); the address lines as the old address
     card built them; item colour, size, `count_of_pieces` + `unitKey`, price.
5. **The list:** `useOrdersList.ts` (reads, paging, the merge, the hidden orders read,
   `ORDER_HISTORY_VIEWED` / `ORDER_HISTORY_FILTERED` at the old moments) and
   `AppOrders.tsx` (skeleton, the view, the empty and error states as the bag's error
   (`EmptyTabScreen`, `MainAnswer`), the three dots → "Hidden Orders").
6. **The details:** `useOrderDetails.ts` — the old page's read, "not found", the
   active pack (`selectActivePack`, `activePackIdRef`, `resolvePackForItem` from
   `22de7f5e9`), return details, saved ratings, the delivery chat
   (`getChatWithShipping`, `?chat_id=`), `ORDER_DETAILS_VIEWED` once — moved, not
   rewritten. `AppOrderDetail.tsx` maps it into `OrderDetailView`, with the
   "Soon available" taps (FR-16) and the return part (`OrderReturnPanel.tsx`).
7. **The actions:** `orderActions.ts` — each old action's request, result, error
   message and event, moved from the old components (cancel / hide pack, change
   address, change product, cancel / return / report / hide item, confirm / cancel
   return request, restore, rate). `OrderActionSheets.tsx` — the three-dots sheet
   (with the pack choice first when there are several packs, and the CL-3 chat row),
   the item sheet (a tap on an item row), the confirmations (`AskSheet`), the hidden
   orders sheet. `OrderFormSheets.tsx` — report, return (reason, quantity, photos),
   change product, address & note (`CartAddressSheet` + the note field), comment
   (stars, text, photos). Each row shows only under the old page's rule.
   - **Load on first need (F-2, P-1).** The details screen's own chunk holds the view,
     the three-dots and item menus, the pack choice, the confirmations (`AskSheet`) and
     the hidden orders sheet: they are small and open at once. `OrderFormSheets` and
     `CartAddressSheet` (which brings the profile's address form) are **not** in it.
     `AppOrderDetail` loads each of them with `next/dynamic`, and a sheet-shaped
     skeleton (`components/skeleton/SheetSkeleton`) shows while one loads (the project
     rule: never a `null` loader).
   - **No wait on the tap (S7e-9).** After the details screen paints, `AppOrderDetail`
     asks for both chunks in idle time (`requestIdleCallback`, with a `setTimeout`
     fallback for Safari). So the first tap usually finds the code already there. The
     skeleton covers only a tap that comes before the idle load ends.
8. **Rating:** a star tap saves at once through `orderActions.ts` and goes back on a
   failure; "Add Comment…" opens the comment sheet; "Rate & Get Money" scrolls to the
   first delivered item with no rating.
9. **Turn the paths on:** both `page.tsx` files return `signedInScreenPage(...)` (the
   details page keeps `order_id` and `chat_id` in the way back); delete both
   `loading.tsx`; the Profile row calls `navigate("settings/orders")`.
10. **Words:** the order keys of `demoKeys.ts` leave the preview-only list, except the
    demo data's own words (product names, colours, sizes). Old words of the redrawn
    sheets are looked up with `translateFunction`, as `AppCart` does. Every new key
    goes into `ar`, `tr` and `ku` in one edit (after a `grep -F` check).
11. **Delete** the OQ-9 files and their tests, after the import search shows no user.
    Update `docs/posthog-events.md` only where it names a deleted file as the place an
    event fires.
12. **Checks:** lint, i18n parity, typecheck, build, the declared test files.
13. **Browser (staging shopper, production build):** each AC that needs real data
    (AC-1..AC-5, AC-8, AC-10..AC-20), the `/demo` compare at the three sizes, two
    engines, `en` and `ar` (`s7e3-compare.cjs`), the after numbers
    (`s7e3-speed.cjs`). Write the numbers and every difference left in
    `UI-MIGRATION-PLAN.md` under "Where Stage 7e stopped".

## Files to change

New (source):
- `components/DemoApp1/orderTypes.ts` — the plain view types (S7e-6).
- `components/DemoApp1/orderView.ts` — the pure mapping of Step 4.
- `components/DemoApp1/useOrdersList.ts` — the list's reads and events.
- `components/DemoApp1/useOrderDetails.ts` — the details' reads, active pack, chat,
  events (moved from `OrderDetailsWrapper`).
- `components/DemoApp1/orderActions.ts` — the old actions' requests and events.
- `components/DemoApp1/screens/OrderListView.tsx` — the `– 53` design view.
- `components/DemoApp1/screens/OrderDetailView.tsx` — the `– 60`..`– 66` design view.
- `components/DemoApp1/screens/AppOrders.tsx` — the real list.
- `components/DemoApp1/screens/AppOrderDetail.tsx` — the real details.
- `components/DemoApp1/screens/OrderActionSheets.tsx` — menus, pack choice,
  confirmations, hidden orders.
- `components/DemoApp1/screens/OrderFormSheets.tsx` — report, return, change product,
  address & note, comment.
- `components/DemoApp1/screens/OrderReturnPanel.tsx` — the return request part.

Changed (source):
- `components/DemoApp1/screens/OrdersScreen.tsx` — `/demo` wrapper of `OrderListView`.
- `components/DemoApp1/screens/OrderDetailScreen.tsx` — `/demo` wrapper of
  `OrderDetailView` (stage menu, `?stage=`, `?sheet=pickup` stay here).
- `components/DemoApp1/screens/OrderTimelineWidget.tsx` — photos and counts as props;
  the "no step" look.
- `components/DemoApp1/screens/OrderPickupSheet.tsx` — plain props, no demo type.
- `components/DemoApp/demoOrders.ts` — takes `OrderStage` from `orderTypes.ts`.
- `components/DemoApp1/appScreenPaths.ts` — the `settings/orders` row and the id rows.
- `components/DemoApp1/AppScreens.tsx` — the `AppScreen` key type.
- `components/DemoApp1/ScreenMount.tsx` — the `AppScreen` key type.
- `components/DemoApp1/AppScreenView.tsx` — the two orders views.
- `components/DemoApp1/ScreenSkeleton.tsx` — the list and details shapes; key type.
- `components/DemoApp1/chat/ChatDataProvider.tsx` — the `screen` prop type only.
- `services/order.ts` — `getOrderDetails` encodes the id (F-1). No other change.
- `components/DemoApp1/screens/ProfileScreen.tsx` — the Orders row opens the new list.
- `components/DemoApp/demoKeys.ts` — order keys for the real screens; new keys.
- `app/(client)/[lang]/settings/orders/page.tsx` — `signedInScreenPage("settings/orders")`.
- `app/(client)/[lang]/settings/orders/[id]/page.tsx` — `signedInScreenPage` with the
  id, `order_id` and `chat_id`.
- `public/translations/translations.ar.js`, `translations.tr.js`, `translations.ku.js`
  — the new keys.
- `docs/posthog-events.md` — only if it names a deleted file (Step 11).
- `UI-MIGRATION-PLAN.md` — "Where Stage 7e part 3 stopped": numbers and differences.

Deleted (source, OQ-9): the files listed under OQ-9 "Deleted", including
`app/(client)/[lang]/settings/orders/loading.tsx` and
`app/(client)/[lang]/settings/orders/[id]/loading.tsx`.

Tests — new:
- `tests/components/DemoApp1/orderView.test.ts`
- `tests/components/DemoApp1/orderActions.test.ts`
- `tests/components/DemoApp1/AppOrders.test.tsx`
- `tests/components/DemoApp1/AppOrderDetail.test.tsx`
- `tests/components/DemoApp1/OrderActionSheets.test.tsx`
- `tests/components/DemoApp1/OrderFormSheets.test.tsx`

Tests — extended:
- `tests/components/DemoApp1/appScreenPaths.test.ts`
- `tests/components/DemoApp1/AppScreens.test.tsx`
- `tests/components/DemoApp1/profileScreens.test.tsx`
- `tests/app/settings/pages.test.tsx`
- `tests/services/orderClass.test.ts` (F-1: the encoded id)

Tests — deleted with their files:
- `tests/components/setting/orders/`: `CancelOrderItemWrapper`, `CancelOrderWrapper`,
  `HiddenOrdersWidget`, `OrderDetailsWrapper`, `OrderItemBanner`, `OrderItemOptions`,
  `OrderNotified`, `OrderOptionsMenu`, `OrdersListWrapper`, `OrdersOptionsMenu`,
  `OrdersView`, `ReportOrderItemWrapper`, `ReturnOrderItemWrapper` (`.test.tsx`), and
  every test under `confirmations/`.
- `tests/components/settings/cards/`: `OrderAddressCard`, `OrderDateCard`,
  `OrderExpectedDeliveryCard` (its `getExpectedDelivery` cases move to
  `orderView.test.ts`), `OrderInvoiceCard`, `OrderItemsList`, `OrderNumberCard`,
  `OrderStatusCard`, `RateOrderButton` (`.test.tsx`).
- `tests/components/Orders/`: `ChangeAddressWidget`, `ChangeOrderItem`,
  `HiddenOrderItem`, `ModifyOrderItemModal`, `OrderItem`, `OrderRetailsReturnInfo`,
  `RatingOrderItem` (`.test.tsx`).

Not changed: `proxy.ts`, `next.config.ts`, instrumentation, Sentry, workflows (no
protected path); `services/orders.ts` and every call of `services/order.ts` except
`getOrderDetails`'s id encoding (the requests stay as they are); the push, toast and
bell code (the addresses stay); the e2e files (Stage 8).

## Integration surface

- **Components / shared config touched:**
  - the screen mount (`appScreenPaths.ts`, `AppScreens.tsx`, `ScreenMount.tsx`,
    `AppScreenView.tsx`, `ScreenSkeleton.tsx`) — in the `[lang]` layout of every page;
  - `demoKeys.ts` → the layout's `screenWords` dictionary, sent with every page;
  - the `/demo` orders screens and `demoOrders.ts`;
  - `CartAddressSheet` and `AskSheet` (reused, not changed; `CartAddressSheet` is now
    loaded on first need from the details screen, F-2);
  - `services/order.ts` `getOrderDetails` (the id is encoded, F-1; its only other caller
    is the old details page, which is deleted);
  - the three translation files.
- **Who else depends on them:**
  - `AppShell` (the bar and `openHere`), `PageCover`, `pageCoverState`, `pageSlide`
    and `ChatDataProvider` call `appScreenFromPath`;
  - the push worker, the in-app toasts and the bell open `settings/orders/<id>` with
    `?order_id=` / `?chat_id=`;
  - the seller dashboard's `ProductOrdersModal` and the product comments use kept old
    files;
  - the checkout uses `CartAddressSheet`; the bag and the checkout use `AskSheet`;
  - `/timeline` and the parcel journey use `components/orderTimeline/*` (not changed).
- **Overlapping flows:** the profile → orders tap; a push opened while signed out
  (the login, then back to the order); the chat screens (the delivery chat opens a
  chat screen of the same mount).
- **Ordering / lockstep dependencies:**
  - the id rows (Step 3) before the details page returns `signedInScreenPage` (Step 9),
    or the details path would show an empty page;
  - the new views and wrappers before the old files are deleted (Step 11);
  - each new key in all three translation files in the same edit.
- **What breaks if this is wrong:**
  - a wrong id match makes another path (for example `settings/orders/x/y`) show the
    orders screen, or a details push show an empty page — `appScreenPaths.test.ts`
    and the push link check in the browser catch it. Since F-1 the match takes any one
    segment, so a real id cannot miss it, and an id with no order shows "Order Not
    Found";
  - an id with `&` or `?` would add keys to the market request — the encoding (F-1)
    and its `orderClass.test.ts` case stop it;
  - the form sheets load on the first tap (F-2): a slow network shows the sheet
    skeleton for a moment instead of the sheet;
  - a widened key that some caller compares to a fixed list would hide the tab bar or
    the page cover — `AppShell.screens.test.tsx` and `AppScreens.test.tsx` run in the
    declared files;
  - a deleted file that is still imported fails the build — Step 11's search and
    `pnpm build`;
  - the order words in `screenWords` add bytes to every page — measured in NFR-1.

## Tests

The unit runner is Vitest (`tests/`, `*.test.ts(x)`, `renderWithProviders`). Coverage
was searched in `tests/components/DemoApp1/`, `tests/components/setting/orders/`,
`tests/components/settings/cards/`, `tests/components/Orders/`, `tests/app/settings/`
on 2026-11-28. No test covers the `/demo` orders screens, and none covers a real
orders screen (the new units have no file yet, so `new` is correct for them).

| AC | Existing coverage found | Disposition | Test file | Test case / name |
|----|-------------------------|-------------|-----------|------------------|
| AC-1 | `pages.test.tsx` "the orders page loads the order statuses…" (old page); `appScreenPaths.test.ts` exact rows only | extend | `tests/app/settings/pages.test.tsx`; `tests/components/DemoApp1/appScreenPaths.test.ts`; `tests/components/DemoApp1/AppOrderDetail.test.tsx` | "the orders page hands its path to the signed-in screen page"; "an order's details path shows the order screen with its id"; "an order id with any characters but `/` shows the order screen" (F-1); "a deeper path under orders shows no screen"; "opens the start pack from order_id and the chat from chat_id"; and in the extended `tests/services/orderClass.test.ts`: "getOrderDetails encodes the order group id" (F-1) |
| AC-2 | none for the orders paths — searched `tests/app/settings/` | extend | `tests/app/settings/pages.test.tsx` | "the order page sends a guest to the login with the id, order_id and chat_id as the way back" |
| AC-3 | `AppScreens.test.tsx` (exact screens); `profileScreens.test.tsx` (count only) | extend | `tests/components/DemoApp1/AppScreens.test.tsx`; `tests/components/DemoApp1/profileScreens.test.tsx` | "list → order → back slides inside the mount with no page load"; "the Orders row opens the new orders screen" |
| AC-4 | none — searched `tests/components/DemoApp1/` | new | `tests/components/DemoApp1/orderView.test.ts`; `tests/components/DemoApp1/AppOrders.test.tsx` | "maps each tab to its group statuses"; "shows five tabs with no number"; "a tab reads only its statuses" |
| AC-5 | `OrderItem.test.tsx` (old card, deleted) | new | `tests/components/DemoApp1/orderView.test.ts`; `tests/components/DemoApp1/AppOrders.test.tsx` | "builds one card per order group with its total in the paid currency"; "shows Today only for an order of today"; "a card tap opens that order" |
| AC-6 | `OrdersListWrapper.test.tsx` (old, deleted) | new | `tests/components/DemoApp1/orderView.test.ts`; `tests/components/DemoApp1/AppOrders.test.tsx` | "merges the In Progress reads with no duplicate and no later card above a shown one"; "shows the list skeleton first"; "loads the next page at the end and stops after the last" |
| AC-7 | `OrdersListWrapper.test.tsx` (old, deleted) | new | `tests/components/DemoApp1/AppOrders.test.tsx` | "an empty tab shows the empty state words"; "a failed read shows the retry, which reads again" |
| AC-8 | `OrderDetailsWrapper.test.tsx` (old, deleted) | new | `tests/components/DemoApp1/AppOrderDetail.test.tsx` | "shows every item of two packs with each item's status" |
| AC-9 | `OrderStatusIcon.test.tsx` (icons only) | new | `tests/components/DemoApp1/orderView.test.ts` | "maps every real status to its step, item word and timeline line" (one case per status); "picks the design stage from the least advanced item"; "an order with every item cancelled reaches no step" |
| AC-10 | `OrderNumberCard` / `OrderDateCard` / `OrderInvoiceCard` tests (old, deleted) | new | `tests/components/DemoApp1/orderView.test.ts`; `tests/components/DemoApp1/AppOrderDetail.test.tsx` | "item row values: colour, size, pieces with unit, price in the paid currency"; "the header tiles show the real number, date and total" |
| AC-11 | `OrderExpectedDeliveryCard.test.tsx` (`getExpectedDelivery`, moved); `OrderAddressCard.test.tsx` (old, deleted) | new | `tests/components/DemoApp1/orderView.test.ts`; `tests/components/DemoApp1/AppOrderDetail.test.tsx` | "expected date and work days follow the old rule" (the moved cases); "the remaining text for 2+ days, 1 day and a late order"; "address, recipient and contact come from the shipping address, and Waiting Shipment Number shows" |
| AC-12 | none — searched `tests/components/DemoApp1/` | new | `tests/components/DemoApp1/AppOrderDetail.test.tsx` | "Show In Map, the QR mark, Pickup Now and Add Authorized Recipient each say Soon available" |
| AC-13 | `OrderDetailsWrapper.test.tsx` "not found" (old, deleted) | new | `tests/components/DemoApp1/AppOrderDetail.test.tsx` | "an empty order group shows Order Not Found, and Go to My Orders opens the list"; "an unknown id or a failed read shows Order Not Found" (F-1); "shows the details skeleton while the order loads" |
| AC-14 | `OrderOptionsMenu.test.tsx`, `CancelOrderWrapper.test.tsx` (old, deleted) | new | `tests/components/DemoApp1/OrderActionSheets.test.tsx`; `tests/components/DemoApp1/orderActions.test.ts` | "one pack: the pack actions open at once"; "two packs: the pack choice comes first"; "each pack action shows only with its flag"; "cancel, hide and change address send the old requests and events" |
| AC-15 | `OrderDetailsWrapper.test.tsx` (active pack, old, deleted) | new | `tests/components/DemoApp1/AppOrderDetail.test.tsx`; `tests/components/DemoApp1/orderActions.test.ts` | "the chosen pack stays after a refresh"; "an item's cancel and return use the item's own pack" |
| AC-16 | `OrderItemOptions.test.tsx` etc. (old, deleted) | new | `tests/components/DemoApp1/OrderActionSheets.test.tsx`; `tests/components/DemoApp1/orderActions.test.ts` | "each item action shows only when the old rules allow it"; "change, cancel, return, report and hide send the old requests and events" |
| AC-17 | `OrderDetailsWrapper.test.tsx` (returns, old); `returnedQty.test.ts` (kept) | new | `tests/components/DemoApp1/AppOrderDetail.test.tsx`; `tests/components/DemoApp1/orderActions.test.ts` | "a pack with a return request shows status, confirm, cancel, returned quantity and refund line"; "confirm and cancel return request send the old requests" |
| AC-18 | `HiddenOrdersWidget.test.tsx` (old, deleted) | new | `tests/components/DemoApp1/OrderActionSheets.test.tsx`; `tests/components/DemoApp1/AppOrders.test.tsx` | "an out for delivery pack offers the delivery chat row"; "Hidden Orders lists hidden packs and products, and a restore brings the order back" |
| AC-19 | `RatingOrderItem.test.tsx` (old, deleted) | new | `tests/components/DemoApp1/AppOrderDetail.test.tsx` | "a star tap saves the rating"; "a failed save puts the stars back and shows the error" |
| AC-20 | `RatingOrderItem.test.tsx` (old, deleted) | new | `tests/components/DemoApp1/OrderFormSheets.test.tsx`; `tests/components/DemoApp1/AppOrderDetail.test.tsx` | "the comment sheet saves the comment and one photo"; "Rate & Get Money moves to the first unrated item" |
| AC-21 | `ProductOrdersModal.test.tsx`; `RatingCommentOptions.test.tsx` | existing | `tests/components/SellerDashboard/productOrders/ProductOrdersModal.test.tsx`; `tests/components/Server/product/ProductBuyersComment/RatingCommentOptions.test.tsx` | unchanged cases pass; plus the Step 11 import search and `pnpm build` |
| AC-22 | none — searched `tests/components/DemoApp1/` | new | `tests/components/DemoApp1/AppOrderDetail.test.tsx` | "the real screen has no stage menu, and ?stage and ?sheet change nothing" (`/demo` is checked in the browser: no unit tests for `/demo`) |
| AC-23 | none — a measurement; no test loads the details screen's sheets | new | `tests/components/DemoApp1/AppOrderDetail.test.tsx` | "the form sheets are not loaded before the first tap" (F-2); plus Steps 1 and 13 (`s7e3-speed.cjs`, the details screen's first load included); numbers in `UI-MIGRATION-PLAN.md` |
| AC-24 | none — a browser compare | existing (measurement) | — | Step 13 (`s7e3-compare.cjs`); differences in `UI-MIGRATION-PLAN.md` |
| AC-25 | the event cases above | existing (commands) + new cases | `tests/components/DemoApp1/AppOrders.test.tsx`; `tests/components/DemoApp1/AppOrderDetail.test.tsx`; `tests/components/DemoApp1/orderActions.test.ts` | "fires order_history_viewed and order_history_filtered at the old moments"; "fires order_details_viewed once"; each action case checks its event; plus lint, i18n parity, typecheck, build, the CI unit run |

## Validation strategy

- Validation profile: `full` (lint, typecheck, unit-tests, build), plus
  `pnpm lint:i18n-parity`.
- Profile source: `pre-existing` (`.claude/project-config.yaml`).
- `unit-tests` runs as the declared files, one run, with `npx vitest run <files>`
  (the owner's rule of 2026-11-04: the full suite runs in CI). The declared files are
  the 11 test files of the Tests table plus `AppShell.screens.test.tsx`,
  `ProductOrdersModal.test.tsx`, `RatingCommentOptions.test.tsx` and
  `returnedQty.test.ts`. The CI run (`gh workflow run Tests --ref
  ticket/ui-migrations-7e-orders`) needs a push, so it is an open item for after
  `/wf:publish-pr`.
- The browser checks of Step 13 (a production build, a real staging shopper) are the
  evidence for the ACs that need real data. The scripts live in
  `C:\Users\DELL\xd-parity\perf\`, outside the repo.
- Known reds that are not this ticket's: the 9 `Demo1Shell` reds, the `tinyUtils`
  page-lock reds and part 2's F-A.

## Rollback

- Revert the ticket's single commit. The old pages, their files and their tests come
  back with it, and the mount loses the id rows. No backend, data or protected path
  changes, so nothing else needs undoing.

## Out of scope

- The e2e selectors and specs (Stage 8, owner 2026-11-28).
- Tab counts (owner, 2026-11-28).
- Sending the delivery note (CL-4: needs a backend field).
- A live pickup flow, shipment data and the rating reward amount (no backend).
- Changing `services/orders.ts` or any `services/order.ts` request beyond F-1's id
  encoding, the push, toast and bell code,
  `/timeline` and the parcel journey.
- Removing the page-cover shapes `OrdersSkeleton` / `OrderSkeleton` (still named in
  the page-cover table).
- New analytics events.
