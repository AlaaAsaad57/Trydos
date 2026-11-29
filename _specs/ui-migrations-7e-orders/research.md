---
ticket: ui-migrations-7e-orders
stage: research
mode: standard
status: complete
owner: ai_agent
updated: 2026-11-28
links:
  clickup:
  github:
---

# Research — ui-migrations-7e-orders

> Read-only phase. **No implementation is allowed in this command.**

## Goal

Make the `/demo` orders screens (`Home Page – 53`, `– 60`, `– 61`, `– 62`, `– 63`, `– 64`,
`– 65`, `– 66`) work in the real app on `/[lang]/settings/orders` and
`/[lang]/settings/orders/[id]`, with real orders and the real actions. Remove the old orders
pages where nothing else uses them (plan Stage 7e, Step 6). Base: `ui-migrations` at
`8d6c6bd47`.

## Relevant directories

### The old orders pages (to be replaced)

- `app/(client)/[lang]/settings/orders/page.tsx` (24 lines) — server page. It reads
  `order_group_statuses` from the starter settings (`getOrderStatues`,
  `serverRequests/settings/index.ts`) and renders `OrdersView`. `loading.tsx` shows
  `OrdersSkeleton`. **No guest redirect**: a guest sees the page.
- `app/(client)/[lang]/settings/orders/[id]/page.tsx` (31 lines) — reads `params.id`
  (`order_group_id`), `?order_id=` (the pack) and `?chat_id=` (the delivery chat), and
  renders `OrderDetailsWrapper`. `loading.tsx` shows `OrderSkeleton`.
- `components/setting/orders/` (20 files, 5,446 lines with `confirmations/`):
  - `OrdersView.tsx` (106) — the list, plus a "Hidden Orders" view opened from the header's
    three dots (`OrdersOptionsMenu`), with `?view=hidden` pushed by `history.pushState`.
  - `OrdersListWrapper.tsx` (226) — tabs = "All" + the backend's `order_group_statuses`;
    `fetchOrders(page, 10, status)` with infinite scroll. It groups rows by `order_group_id`
    and adds up `order_amount`. The cards are `components/Orders/OrderItem.tsx`. Texts:
    "No orders found for this status.", "No more orders". Events: `ORDER_HISTORY_VIEWED`
    (first page of each filter), `ORDER_HISTORY_FILTERED`.
  - `OrderDetailsWrapper.tsx` (1,474) — the details page:
    - `Order.getOrderDetails(order_group_id)` → an array of packs (`OrderInterface[]`).
      An empty array or `null` → "Order Not Found" with "Go to My Orders".
    - The active pack (`22de7f5e9`): `activePackIdRef` keeps the shopper's pack across a
      refresh. The start pack is `?order_id=` or the first pack. `resolvePackForItem` finds
      an item's own pack for a return or a cancel.
    - Ratings: when a pack is `delivered`, `POST /api/products/comments/order_rating`
      (local route) with every detail id.
    - Returns: when a pack has `return_request_id`, `Order.GetReturnDetailsForOrderGroup` →
      return status, "Confirm Return Request", "Cancel Return Request", the returned
      quantity (`returnedQty.ts`), "Back to your wallet".
    - The delivery chat: an icon on an `out_for_delivery` pack. `?chat_id=` from a push
      opens that chat (`chatHref(local, "chat/conversation", id)`).
    - Expected delivery: `getExpectedDelivery`
      (`components/settings/cards/OrderExpectedDeliveryCard.tsx`) = the largest item
      `shipping_days` + the starter setting `shipping_duration_days`, added to the order date.
    - Event `ORDER_DETAILS_VIEWED`, once.
  - `OrderOptionsMenu.tsx` (284) — pack actions, "Action About Your Order":
    - "Change Delivery Address & Note" (`can_update_address`, opens
      `components/Orders/ChangeAddressWidget`);
    - "Hide This Pack" (`Order.HideOrder`, then back to the list);
    - "Cancel This Pack" (`can_cancele_order`, `OrderCancelConfirmationWindow`).
    - Events `ORDER_OPTIONS_OPENED`, `ORDER_PACK_HIDDEN`, `ORDER_CANCELLED`.
  - `OrderItemOptions.tsx` (591) — item actions, "Action About This Product":
    - "Change Product Request" (`can_change_variant`, `ChangeOrderItemConfirmWindow`);
    - "Cancel This Product" (`can_cancele_order` and `qty > 0`);
    - "Return This Product" / "Update Return Request For This Product"
      (`can_return_product`; the return window comes from `return_days_limit`);
    - "Report This Product" (or "We received your report" when `is_reported`);
    - "Hide This Product" (`Order.HideOrderDetail`).
    - Events `ORDER_ITEM_OPTIONS_OPENED`, `ORDER_ITEM_CHANGE_REQUESTED`,
      `ORDER_ITEM_CANCELLED`, `ORDER_RETURN_REQUESTED`, `ORDER_ITEM_REPORTED`,
      `ORDER_ITEM_HIDDEN`.
  - `HiddenOrdersWidget.tsx` (138) — `fetchHiddenOrders`; restore a pack or a product.
    Events `HIDDEN_ORDERS_OPENED`, `ORDER_RESTORED`.
  - `CancelOrderWrapper`, `CancelOrderItemWrapper`, `ReportOrderItemWrapper`,
    `ReturnOrderItemWrapper`, `confirmations/*` — the sheets behind the actions.
- `components/settings/cards/Order*.tsx` and `RateOrderButton.tsx` (10 files, 1,803 lines) —
  the cards of the old details page. Only the old orders files import them.
- `components/Orders/*.tsx` (9 files, 3,284 lines) — `OrderItem` (list card),
  `ChangeAddressWidget`, `ChangeOrderItem`, `ConfirmAddressModal`, `HiddenOrderItem`,
  `ModifyOrderItemModal`, `OrderRetailsReturnInfo`, `RatingOrderItem` (rating with photos),
  `UploadImageComponent`.

**Files the old pages share with other features (they stay, D-6):**
- `components/SellerDashboard/productOrders/ProductOrdersModal.tsx` imports `OrderItemTime`,
  `OrderItemId`, `OrderStatus`, `OrderInvoice` and `OrderProductSlider` from
  `components/setting/orders/`.
- `components/Server/product/ProductBuyersComment/RatingCommentOptions.tsx` imports
  `components/Orders/UploadImageComponent`.

### The `/demo` orders screens (from part 1)

- `components/DemoApp1/screens/OrdersScreen.tsx` (418):
  - `OrderHeader`: back, "Profile | Orders", three dots.
  - The list: 5 fixed pills All / In Progress / Delivered / Returned / Cancelled (counts
    drawn on All and In Progress).
  - Cards: a 4 px status strip (`#4A31E7` in progress, `#2BAF0B` delivered), order number,
    item count, total in USD, "Today | time", status, thumbnails.
- `components/DemoApp1/screens/OrderDetailScreen.tsx` (960) — one order, drawn in 6 stages
  (`preparing`, `split`, `shipped`, `pickup`, `delivered`, `showcase`). `?stage=` or a stage
  menu on the header's three dots switches them (demo only). Parts:
  - Order Number, Order Date and Order Invoice tiles; "Rate & Get Money";
  - "Order Details & Status" with status chips;
  - item rows: category words, colour, size, "Composed Of", price, "Item Status", stars,
    "Add Comment…";
  - `OrderTimelineWidget`;
  - "Shipping & Delivery": "Pickup Point", "Total Packages You Will Pickup", "Package
    Shipment Company & ID" ("Waiting Shipment Number…" and a QR button), "Expected Delivery
    Date" (date | work days), "Delivery Pickup Address" + "Show In Map", "Recipient",
    "Recipient Contact", "+ Add Authorized Recipient The Shipment".
  - **The design draws only a pickup delivery.**
  - Many texts are fixed demo words (`t("Denim Blue")`, `t("Medium 38")`, `t("Women")`,
    `t("Pajama")`).
- `components/DemoApp1/screens/OrderPickupSheet.tsx` (348) — the Pickup Order QR sheet (`– 65`).
- `components/DemoApp1/screens/OrderTimelineWidget.tsx` (573) — the timeline (`– 63` icons).
- `components/orderTimeline/` (`OrderJourney`, `journeyMotion`, `journeyMarkup`,
  `animatedDemo/*`; 3,905 lines) — the animated timeline. Also used by
  `app/(client)/[lang]/timeline/page.tsx` and `components/orderParcelJourney/parcelMarkup.ts`.
- `components/DemoApp/demoOrders.ts` (185) — the demo data (2 orders). It must stay demo-only.

**Imports from `/demo` data files (S7e-6 split needed):**
- `OrdersScreen` imports `DEMO_ORDERS`, `DemoOrder` and `OrderFilter` from `demoOrders`.
- `OrderDetailScreen` imports from `demoOrders`, and `storeBySlug` from `demoStores`.
- `OrderPickupSheet` imports the type `DemoOrder`.
- `OrderTimelineWidget` imports `ORDER_PHOTO_PAJAMA`, `ORDER_PHOTO_SHIRT` and `OrderStage`.
- `OrdersScreen` and `OrderDetailScreen` import `useDemoNav` from `../Demo1Shell`. Part 2
  moved other screens to `../screenNav`, so the real app does not pull in the demo shell.

### The screen mount (how a real path gets a new screen)

- `components/DemoApp1/appScreenPaths.ts` — `APP_SCREENS`, one row per **exact** path,
  keyed by `DemoStaticScreen`. `settings/orders` is a static screen (`DEMO_SCREENS`), so the
  list can take a row. **The details path is dynamic** (`settings/orders/<id>`,
  `DemoOrderScreen`), and `isOrderScreen` accepts only ids found in `demoOrders.ts`.
- `components/DemoApp1/AppScreens.tsx` — the mount: `appScreenFromPath` (exact match),
  `shown: DemoStaticScreen | null`, the slide, the scroll keep, the back trail.
  `ScreenMount.tsx` and `AppScreenView.tsx` (`APP_SCREEN_VIEWS`, keyed by
  `DemoStaticScreen`, one `next/dynamic` per screen). No dynamic screen exists in the real
  mount yet. The chat carries its id in `?id=` instead (`chat/chatPaths.ts`).
- A turned-on path's `page.tsx` returns `signedInScreenPage("<path>")`
  (`serverRequests/settings/screenPage.ts`): a guest goes to the login, with this path as
  the way back (S4-4, A-20). Example: `settings/wallet/page.tsx`.
- `components/DemoApp1/ScreenSkeleton.tsx` — `SHAPES[screen]`, with a menu shape as the
  fallback. It has no orders shape. `components/skeleton/pageKinds.ts` already knows
  `orders` / `order` (page cover skeletons; `OrdersSkeleton`, `OrderSkeleton` in
  `pageShapes.tsx`).
- `components/DemoApp1/screens/ProfileScreen.tsx:373` — the Orders row calls
  `openPage("settings/orders")`, with the comment "The orders keep the old page (D-17)".

### Who opens the orders routes (the URLs must stay)

- `public/firebase-messaging-sw.js:454, 474, 592, 748` — "order placed" opens
  `settings/orders/<order_group_id>`; a delivery message opens
  `settings/orders/<group>?order_id=<pack>&chat_id=<chat>`.
- `utils/NotificationHandler.ts:489, 492, 570, 810` — the in-app toasts, same URLs (plus `&mid=`).
- `components/Notifications/NotificationItem.tsx:168` — the bell list.
- `components/Orders/OrderItem.tsx:25` — the old list card.

## Real data (checked)

- **Group statuses** — staging core `GET /web/home/startingSettings` (headers `lang: en`,
  `country: sy`, 2026-11-28) returns `order_group_statuses`: `pending`, `preparing`,
  `shipped`, `delivered`, `canceled`, `partial_return`. It also returns
  `shipping_duration_days: 2`.
- **List** — `fetchOrders(page, size, status)` → `GET /customer/order/list` (market):
  `data.orders` (one row per pack), `data.total`, `data.total_order_group`. The filter takes
  **one** `order_group_status`.
- **Count** — `fetchOrdersCount` → `total_order_group` (used by the Profile row).
- **Details** — `Order.getOrderDetails(id)` → `GET /customer/order/getOrdersByOrderGroupID`
  → `OrderInterface[]` (`utils/types/OrderInterface.ts`). Per pack:
  - `order_status`, `order_group_status`, `payment_method`, `currency`
    (`utils/orderCurrency.ts`), `order_amount`, `shipping_cost`, `discount_amount`;
  - `shipping_address_data` (contact name, phone, country, province, city, street,
    building…), `created_at`, the `can_*` flags, `return_request_id`;
  - `details[]`: qty, price, offer_price, image, variant, `variation`, `product_details`
    (`count_of_pieces`, `unit`, `shipping_days`, name, slug), `return_days_limit`,
    `can_return_product`, `is_reported`, `is_hidden`.
- **Item statuses seen in code** (`components/settings/cards/OrderStatusIcon.tsx`):
  `pending`; `preparing`, `shipping_center`, `ready_to_shipping`; `shipped`,
  `out_for_delivery`, `in_delivery_center`; `delivered`; `canceled`.
- **Fields the design needs that the order does not have:** the shipment company and
  shipment id, a pickup point, pickup times, an authorized recipient, the money reward of a
  rating, and "Remaining 1 Day" / "EST Today In 6 Hours" (no live estimate field). No
  `tracking`, `shipment`, `company` or `pickup` field exists in `OrderInterface` or in the
  test fixture `tests/fixtures/order.ts`.
- **Rating** — `Order.RateOrderWithhComment` (comments backend, create or update) and
  `Order.UploadImageForRating`. Old UI: `components/Orders/RatingOrderItem.tsx`. Event:
  `ORDER_ITEM_RATED`.

## Relevant config files

- `.claude/project-config.yaml` — validation checks `lint`, `typecheck`, `i18n-parity`,
  `unit-tests`, `build`; profiles `ui-change`, `logic-change`, `full`.
- `public/translations/translations.{ar,tr,ku}.js` — every new word goes in all three files.
- `docs/posthog-events.md` — documents the order events. No new event is planned
  (S7e-8: old events only).

## Possibly affected services

- Market backend (core for a signed-in shopper): order list, details, cancel, hide, change
  address, change variant, report, return requests.
- Comments backend: ratings. Local route `/api/products/comments/order_rating`.
- Chat backend: the delivery chat opened from an order.
- Push, toasts and the bell: they open the order URLs, which stay.
- Seller dashboard: shares 5 old order files, and it must keep working.

## Test / validation commands available

- `pnpm lint`, `pnpm lint:i18n-parity`, `node_modules/.bin/tsc --noEmit --pretty false`,
  `pnpm build`, `pnpm test:run` (in CI, by hand: `gh workflow run Tests --ref <branch>`).
- One file: `npx vitest run <file>`.
- Browser and speed tools outside the repo: `C:\Users\DELL\xd-parity\perf\`. The part 2
  scripts `s7e2-*.cjs` are the model (compare, speed at 4x CPU, real checks).
- **Test layout:** unit tests live under `tests/` and mirror the source path
  (`components/setting/orders/X.tsx` → `tests/components/setting/orders/X.test.tsx`). Names
  are `*.test.ts(x)`; the runner is Vitest; renders use `tests/render.tsx`
  (`renderWithProviders`). The expected-failure marker is Vitest `it.fails` (none in use
  for orders). Browser tests: `tests/e2e/*.live.spec.ts` (Playwright, staging).
- **Tests that cover the old files:**
  - 22 files under `tests/components/setting/orders/`;
  - 9 under `tests/components/settings/cards/`;
  - 8 under `tests/components/Orders/`;
  - `tests/app/settings/pages.test.tsx` (the orders page), `tests/services/orders.test.ts`,
    `tests/services/orderClass.test.ts`, `tests/utils/orderFunnel.test.ts`,
    `tests/components/orderTimeline/journeyMotion.test.ts`,
    `tests/components/DemoApp1/profileScreens.test.tsx`.
  - E2E: `tests/e2e/orderRating.live.spec.ts`, `tests/e2e/actions/orders.ts` and
    `tests/e2e/selectors.ts` use the old page's selectors.

## Risks and unknowns

- **Design vs. delivery model** — the boards show only a pickup order. Every real order is
  a home delivery today (the backend has no pickup centres, S7d-2). High impact on the
  details screen; certain.
- **Packs** — one order group can hold several packs, each with its own status and actions.
  The design's `split` stage shows two statuses in one order, but has no pack switcher.
  Medium impact.
- **Tabs vs. statuses** — 5 design tabs vs. 6 backend statuses, with a filter that takes one
  status. "In Progress" covers 3 statuses. The counts per tab have no source. Medium impact.
- **The mount has no dynamic screen** — the details path needs a new kind of row, or a
  different way in. Medium impact; it touches the shared mount.
- **Size** — the old details page (1,474 lines) and its actions (about 4,000 lines) carry
  many real flows with no board (returns, delivery chat, hidden orders). Redrawing them all
  is large. Leaving one out loses a real action (plan: "They stay").
- **Speed** — the timeline motion is large (`animatedOrderTimelineMotion.ts`, 1,746 lines).
  It must load only on the details screen (S7e-9).
- **Old reds** — the 9 `Demo1Shell` reds and the page-lock reds stay as before.
- **E2E** — the rating spec and the order actions use the old selectors (Stage 8).

## Open questions

| ID   | Question | Why it matters |
|------|----------|----------------|
| OQ-1 | How does the mount draw the details screen on `settings/orders/<order_group_id>`: a pattern row (a dynamic screen) in the real mount, or another way? | The URL must stay (pushes, bell, toasts), and the list → details tap must slide like the other screens. |
| OQ-2 | How do the 5 design tabs map onto the 6 backend statuses (`pending`, `preparing`, `shipped`, `delivered`, `canceled`, `partial_return`), with a filter that takes one status? Where do the tab counts come from? | "In Progress" spans 3 statuses. The design shows counts that the backend does not give. |
| OQ-3 | How does the details screen show a home-delivery order, when the boards draw only a pickup order? Which pickup parts show, and with what? | Every real order is a home delivery. The plan says the pickup parts show as designed, with "Soon available" taps. |
| OQ-4 | How do the real item statuses (9 values) map onto the timeline steps (Preparing / Shipped / Delivered) and the item status words (Packing, Shipping Operations, On Way, Picked)? What do `pending` and `canceled` show? | The timeline and the chips must tell the truth. |
| OQ-5 | With no shipment fields, does "Package Shipment Company & ID" always show "Waiting Shipment Number…"? What does the QR button open? | S7e-3: no source → the design text. |
| OQ-6 | How are packs shown: all packs' items in one screen with a status per item (the design's `split`), or a pack choice as on the old page (`?order_id=`)? Which pack do the three dots act on? | The active pack logic of `22de7f5e9` must carry over, and the actions are per pack. |
| OQ-7 | Which old flows with no board are redrawn in this ticket: hidden orders, the delivery chat (`out_for_delivery`, `?chat_id=`), return requests (confirm, cancel, returned quantity, refund line), "Order Not Found", the empty list, infinite scroll? | Plan: "They stay: they are real actions." The size of the ticket depends on the answer. |
| OQ-8 | Rating: inline stars and "Add Comment…" on each item (the design), or the old rating sheet with photos? What does "Rate & Get Money" open? | Real calls `RateOrderWithhComment` and the photo upload; event `ORDER_ITEM_RATED`. |
| OQ-9 | Which old files are deleted (D-6)? The seller dashboard keeps 5 files, and `UploadImageComponent` stays. | A delete must not break the seller dashboard or the product comments. |
| OQ-10 | Which unit tests does this ticket add, change or delete (the plan's rule of 2026-11-04 vs. the tests part 2 added)? | `plan.md > Tests` must declare each one. |
| OQ-11 | Does a guest on the orders routes go to the login (`signedInScreenPage`, as on the other turned-on screens), when the old pages render for anyone? | A change for guests, and for push links opened while signed out. |
| OQ-12 | Money: the design shows "160 USD", and real orders carry `currency` (`utils/orderCurrency.ts`). Which rule shows the amounts? | The shopper must see the currency they paid with. |
| OQ-13 | How are the speed numbers before and after taken (S7e-9) on pages that need a signed-in shopper? | The part 2 tools ran as a guest. |
| OQ-14 | Do the e2e selectors of the old orders page move in this ticket or in Stage 8? | `orderRating.live.spec.ts` breaks when the old page goes. |
| OQ-15 | The demo's stage menu on the header's three dots, and `?stage=` / `?sheet=pickup`: removed from the real screen and kept on `/demo`? | The real three dots open the old pack actions. |

## Notes

- No code was changed during research.
- No observability runtime configs were modified.
- One read-only call to staging: `GET /web/home/startingSettings` (no token), to confirm the
  status list.
