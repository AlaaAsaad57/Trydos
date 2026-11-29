---
ticket: ui-migrations-7e-orders
stage: verify
mode: standard
status: complete
owner: developer
updated: 2026-11-29
links:
  clickup:
  github:
---

# Verify — ui-migrations-7e-orders

> Final validation and impact review before the ticket is closed.

## Checks performed

- Validation profile: `full` (lint, typecheck, unit-tests, build), `pre-existing` in
  `.claude/project-config.yaml`; plus `pnpm lint:i18n-parity` (plan: NFR-4, AC-25).
- `unit-tests` ran as the declared files, one run, locally (the plan's validation strategy; the
  owner's rule of 2026-11-04: the full suite runs in CI). CI needs the branch pushed: open item O-2.
- The browser evidence is the final production build of this tree, recorded in `implement.md`
  (`xd-parity/perf/s7e3-real.cjs`, `s7e3-demoshots.cjs`, `s7e3-speed.cjs`, `s7e3-compare.cjs`).
  No source file changed after that build; verify's own `pnpm build` passed on the same tree.
- New in verify: one reversible write against staging, `s7e3-hide.cjs` (Hide This Pack on a
  cancelled QA order, then restore from "Hidden Orders"). Afterwards the hidden-orders read of the
  market backend answered 0 hidden orders: staging is as it was.
- All checks were read-only for the repository: the count of changed tracked files was the same
  before and after (VP-2, VF-7).

Declared-files command (D): `npx vitest run tests/components/DemoApp1/orderView.test.ts
tests/components/DemoApp1/orderActions.test.ts tests/components/DemoApp1/AppOrders.test.tsx
tests/components/DemoApp1/AppOrderDetail.test.tsx tests/components/DemoApp1/OrderActionSheets.test.tsx
tests/components/DemoApp1/OrderFormSheets.test.tsx tests/components/DemoApp1/appScreenPaths.test.ts
tests/components/DemoApp1/AppScreens.test.tsx tests/components/DemoApp1/profileScreens.test.tsx
tests/app/settings/pages.test.tsx tests/services/orderClass.test.ts
tests/components/DemoApp1/AppShell.screens.test.tsx
tests/components/SellerDashboard/productOrders/ProductOrdersModal.test.tsx
tests/components/Server/product/ProductBuyersComment/RatingCommentOptions.test.tsx
tests/components/setting/orders/returnedQty.test.ts tests/components/shell/bottomRoom.test.tsx
tests/components/skeleton/loaders/pageLoaders.test.tsx --reporter=verbose`
→ **exit 0**: 17 files, 283 tests, all pass. Every case named in `plan.md > Tests` passed by name
(53 names checked against the verbose output; the status table runs as 10 cases).

| AC ID | Check / test case | Command (resolved) | Exit | Output summary | Result |
|-------|-------------------|--------------------|------|----------------|--------|
| AC-1 | "the orders page hands its path…"; "an order's details path shows the order screen…"; "an order id with any characters but `/`…"; "a deeper path under orders shows no screen"; "opens the start pack from order_id and the chat from chat_id"; "getOrderDetails encodes the order group id"; browser: list and a real order open in the mount | D; `s7e3-real.cjs` | 0 / 0 | cases ✓; 10 cards, real order `SA8881I5RWWFWDBB` details | met |
| AC-2 | "the order page sends a guest to the login with the id, order_id and chat_id as the way back"; browser: guest on `/sy-en/settings/orders/G-1?order_id=7&chat_id=8` | D; `s7e3-real.cjs` | 0 / 0 | ✓; lands on `/sy-en/login`, `next` = the full address. The way back after the login is the shared login page (`safeReturnPath`, proven on the other screens in part 2) | met |
| AC-3 | "list → order → back slides inside the mount with no page load"; "the Orders row opens the new orders screen"; browser: same document list → order → back, and Profile → Orders | D; `s7e3-real.cjs` | 0 / 0 | ✓; `sameDocument: true` at each step | met |
| AC-4 | "maps each tab to its group statuses"; "shows five tabs with no number"; "a tab reads only its statuses"; browser: the market reads per tab | D; `s7e3-real.cjs` | 0 / 0 | ✓; In Progress reads `pending`, `preparing`, `shipped`; Delivered `delivered`; Returned `partial_return`; Cancelled `canceled` (10 cards) | met |
| AC-5 | "builds one card per order group with its total in the paid currency"; "shows Today only for an order of today"; "a card tap opens that order" | D; `s7e3-real.cjs` | 0 / 0 | ✓; real card "# SA8881I5RWWFWDBB 1 Item . 101000 Sp, Nov 27 \| 11:44:17, Canceled" | met |
| AC-6 | "merges the In Progress reads…"; "shows the list skeleton first"; "loads the next page at the end and stops after the last" | D | 0 | ✓ | met |
| AC-7 | "an empty tab shows the empty state words"; "a failed read shows the retry, which reads again" | D | 0 | ✓ | met |
| AC-8 | "shows every item of two packs with each item's status" (both files) | D | 0 | ✓ | met |
| AC-9 | "maps every real status to its step, item word and timeline line" (10 statuses); "picks the design stage…"; "an order with every item cancelled reaches no step"; browser: a cancelled order shows the "no step" timeline | D; `s7e3-real.cjs` | 0 / 0 | ✓ (read through CL-1) | met |
| AC-10 | "item row values: colour, size, pieces with unit, price in the paid currency"; "the header tiles show the real number, date and total"; browser tiles | D; `s7e3-real.cjs` | 0 / 0 | ✓; "# SA8881I5RWWFWDBB", "Nov 27 \| 11:44:17", "101000 Sp" (Order Invoice shows the real total, CL-2) | met |
| AC-11 | "expected date and work days follow the old rule" (+ the moved `getExpectedDelivery` cases); "the remaining text…"; "address, recipient and contact… Waiting Shipment Number shows" | D | 0 | ✓ | met |
| AC-12 | "Show In Map, the QR mark, Pickup Now and Add Authorized Recipient each say Soon available"; browser: Show In Map and + Add Authorized Recipient | D; `s7e3-real.cjs` | 0 / 0 | ✓; "Pickup Now" is never drawn on the real screen (its board is never reached) | **met with exception O-4** |
| AC-13 | "an empty order group shows Order Not Found…"; "an unknown id or a failed read shows Order Not Found" (with the S-6 decode); "shows the details skeleton while the order loads"; browser: `/sy-en/settings/orders/NO-SUCH-ORDER-%26x` | D; `s7e3-real.cjs` | 0 / 0 | ✓ | met |
| AC-14 | "one pack: the pack actions open at once"; "two packs: the pack choice comes first"; "each pack action shows only with its flag"; "cancel, hide and change address send the old requests and events"; browser: three dots with no stage menu; **staging: Hide This Pack** | D; `s7e3-real.cjs`; `s7e3-hide.cjs` | 0 / 0 / 0 | ✓; PATCH `/customer/order/<id>/visibility` → 200 on the market backend, back on the list. Cancel and the address change: unit tests only | **met with exception O-3** |
| AC-15 | "the chosen pack stays after a refresh"; "an item's cancel and return use the item's own pack" (both files) | D | 0 | ✓ | met |
| AC-16 | "each item action shows only when the old rules allow it" (+ 2 rule cases); "change, cancel, return, report and hide send the old requests and events"; browser: the item's sheet | D; `s7e3-real.cjs` | 0 / 0 | ✓; writes: unit tests only | **met with exception O-3** |
| AC-17 | "a pack with a return request shows status, confirm, cancel, returned quantity and refund line"; "confirm and cancel return request send the old requests" | D | 0 | ✓; no live return on staging | **met with exception O-3** |
| AC-18 | "an out for delivery pack offers the delivery chat row"; "a pack still preparing offers no delivery chat"; "Hidden Orders lists hidden packs and products, and a restore brings the order back"; **staging: restore** | D; `s7e3-hide.cjs` | 0 / 0 | ✓; the hidden order listed, restore PATCH → 200, the order back in Cancelled. The chat opener: no live check (no order out for delivery) | **met with exception O-3** |
| AC-19 | "a star tap saves the rating"; "a failed save puts the stars back and shows the error" | D | 0 | ✓ (comments backend mocked; a live rating would publish a public review) | **met with exception O-3** |
| AC-20 | "the comment sheet saves the comment and one photo"; "Rate & Get Money moves to the first unrated item" | D | 0 | ✓ (mocked backends) | **met with exception O-3** |
| AC-21 | `ProductOrdersModal.test.tsx`, `RatingCommentOptions.test.tsx` unchanged cases; the import search before the deletes; `pnpm build` | D; `pnpm build` | 0 / 0 | ✓; no importer of a deleted file left; build ✓ | met |
| AC-22 | "the real screen has no stage menu, and ?stage and ?sheet change nothing"; browser: no stage menu; `/demo` still switches stages (the 6 board shots) | D; `s7e3-real.cjs`; `s7e3-demoshots.cjs` | 0 / 0 / 0 | ✓ | met |
| AC-23 | "the form sheets are not loaded before the first tap"; the NFR-1 numbers in `UI-MIGRATION-PLAN.md` | D; `s7e3-speed.cjs` | 0 / 0 | ✓; `/sy-en` +793 B (budget 1,024 B); the timeline is only in the details chunk; the list → details tap shows the skeleton at once | met |
| AC-24 | the `/demo` compare at 3 sizes, `en` and `ar`; `/demo` no pixel change | `s7e3-compare.cjs`; `s7e3-demoshots.cjs` | 0 (Chromium) / 0 | Chromium: header + tabs 0.14–0.16 % (`en`), 1.8–2.0 % (`ar`), from the missing counts; every difference written in `UI-MIGRATION-PLAN.md`; `/demo` 0 changed pixels on 8 screens. WebKit: the sign-in cannot land on `http://localhost` | **met in Chromium; WebKit open (O-1)** |
| AC-25 | lint, i18n parity, typecheck, build; the event cases; CI unit run | `pnpm lint`; `pnpm lint:i18n-parity`; `node_modules/.bin/tsc --noEmit --pretty false`; `pnpm build`; D | 0 / 0 / 0 / 0 / 0 | 0 errors (68 old warnings, none in this ticket's files); 3018 keys; no type errors; build ✓; every event case ✓ | **met except CI (O-2)** |

**The plan's Integration surface held:** the mount's callers (`AppShell`, `PageCover`,
`pageCoverState`, `pageSlide`, `ChatDataProvider`) needed no change; `AppShell.screens.test.tsx`
and `AppScreens.test.tsx` pass; the push/toast/bell addresses (`settings/orders/<id>?order_id=&chat_id=`)
open the details and keep their keys through the login; `getOrderDetails` encodes the id and has
no other caller; `CartAddressSheet` and `AskSheet` are reused unchanged; the three translation files
stayed key-parallel.

## Commands run

- `node_modules/.bin/tsc --noEmit --pretty false`
  ```
  exit 0 (no output)
  ```
- `pnpm lint:i18n-parity`
  ```
  exit 0 — ✓ i18n parity OK — 3018 keys present in all three files.
  ```
- `pnpm lint`
  ```
  exit 0 — ✖ 68 problems (0 errors, 68 warnings); none in this ticket's new or changed files
  ```
- D (the declared files, above)
  ```
  exit 0 — Test Files 17 passed (17); Tests 283 passed (283)
  ```
- `pnpm build`
  ```
  exit 0 — ✓ Compiled successfully (the log's ioredis time-outs are this laptop's network)
  ```
- `node xd-parity/perf/s7e3-hide.cjs http://localhost:3000` (production build, staging)
  ```
  exit 0 — hide: PATCH /customer/order/<id>/visibility 200, back on the list; Hidden Orders lists
  it; restore: PATCH …/visibility 200, back in the Cancelled tab. Then 0 hidden orders on staging.
  ```
  Two earlier runs stopped inside the script (the "Hidden Orders" sheet stayed open over the tabs,
  and a success notice took a tap). Each time the hidden-orders read answered 0 hidden orders
  afterwards, so the restore had landed and staging was clean.

## Findings — confirmed bugs, out of scope

none. `implement.md` carries no `BUG-n`, and this run confirmed none.

Old reds, not this ticket's (they are in files outside `plan.md > Files to change`): the 9
`Demo1Shell` reds, the `tinyUtils` page-lock reds and part 2's F-A. They show in the CI run (O-2).

### Open items the owner accepted (2026-11-29, "Pass with exceptions")

- **O-1 (AC-24).** Compare the signed-in orders screens in WebKit on the PR preview (https), and on
  a real iPhone. Locally WebKit drops the `Secure` cookies on `http://localhost`, so the sign-in
  never lands.
- **O-2 (AC-25).** `gh workflow run Tests --ref ticket/ui-migrations-7e-orders` after the push;
  allowed reds: the 9 `Demo1Shell`, the `tinyUtils` page-lock reds, F-A.
- **O-3 (AC-14, AC-16..AC-20).** Only hide → restore ran against staging. Cancel, the address
  change, change product, return, report and rating are proven by unit tests with mocked services
  (on staging they write lasting data, or publish a public review). The delivery chat opener has no
  live check: the QA shopper has no order out for delivery.
- **O-4 (AC-12).** "Pickup Now" is never drawn on the real screen: real orders never reach the
  pickup board (no live pickup).
- Also open, not an AC: `components/settings/OrderSkeletons.tsx` and
  `components/skeleton/loaders/ChangeOrderItemSkeleton.tsx` have no app user left; the e2e
  selectors of the old orders pages (Stage 8); the unrelated `.gitignore` change in the working tree
  stays out of the delivery commit.

## Observability & runtime impact review

- Were any `observability/` runtime configs changed by this ticket? No.
- Protected runtime paths (`proxy.ts`, `next.config.ts`, instrumentation, Sentry, workflows): not
  changed.
- Analytics: no new event; the 17 order events fire from the new files at their old moments
  (`docs/posthog-events.md` updated).

## Sign-off

- Outcome: verified (with the owner's accepted exceptions O-1..O-4)
- Final ticket state: verified
- Sign-off: developer — 2026-11-29 (comprehension gate 4/4, `comprehension.md`)
- Commit: none created at verify (VF-10 / ADR-008 — committing is the delivery boundary's job,
  owned by `/publish-pr`)
- Notes: every change beyond the plan's wording (two shared test files trimmed, the RTL margin, the
  sheet height, the date length, the loading header) is listed in `implement.md > Deviations`, and
  each lies inside `plan.md > Files to change` except the trimmed shared tests, which only lost
  cases of deleted files.
