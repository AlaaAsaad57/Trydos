# API Requirement — Test Data, Clean-up and Stable Test Runs

**Requested by:** Frontend (the browser test suite that runs against staging)
**Backends:** market (core), plus a few notes for chat, stories, comments, admin
dashboard and fleet
**Goal:** every test run starts from the same state, cleans up what it wrote,
and never skips a case because data or a setting is missing.

## 1. Why we need this

The browser suite runs about 200 cases against real staging. Many cases write
real data: orders, addresses, a shop location, stories, comments, chat
messages. Each case removes what it wrote, **but only when a delete exists**.
When no delete exists, the data stays for ever, and the next run starts from a
different state.

Example from staging today: orders **1251, 1257, 1266, 1279 and 1289** are test
orders. Each one is stuck in `ready_to_shipping`. Nobody can cancel them, and no
endpoint can delete them. Every run of the review test (CMT-09) adds one more.

## 2. The rules we agree on

1. **The tester flag.** The market backend already stores a flag that marks an
   account as a tester. The new test-only endpoints below use this flag.
2. **Test-only endpoints answer tester accounts only.** A request from any other
   account gets `403`. These endpoints are not part of the business.
3. **Owner check too.** A tester account may delete only rows that it owns (its
   own order, its own shop's location, its own product). A tester account must
   never delete another user's data.
4. **If a normal delete already exists, the frontend uses it.** The backend does
   not need to build a second one. Section 5 lists what we will use.
5. **Account delete is a business feature**, not a test-only endpoint. So it
   does not check the tester flag.

## 3. What the tests leave behind today

| Data | Written by | Removed today? | What we need |
|---|---|---|---|
| Order stuck in `ready_to_shipping` | CMT-09, when the fleet never receives it | **No** — cancel is refused after this status | R1 delete order |
| Delivered order | CMT-09 | **No** — a delivered order cannot be cancelled | R1 delete order |
| Cancelled orders | BUY-01, ORD-01 | They stay in the list as cancelled | R1 (optional, keeps the list small) |
| Shop location | SD-06 (one new location every run) | **No** — the API has no delete, so we only deactivate it | R2 delete location |
| QA product | QA seed (once per environment) | **No** — the API has no product delete | R3 delete product |
| QA seller record | QA seed (once per environment) | **No** | R4 delete seller |
| QA boutique | QA seed (once per environment) | A delete exists: `DELETE /shop/boutiques/{id}/delete` | None — please confirm it really deletes (see question Q1) |

## 4. Requests

Paths are suggestions. Please choose your own, and tell us the final ones.

### R1 — Delete a test order (test-only) — priority 1

- **Why:** an order that reached `ready_to_shipping` or `delivered` can never be
  cancelled. Today these orders stay on the QA shop for ever.
- **Suggested call:** `POST /qa/orders/{order_group_id}/delete`
- **Who may call it:** the tester shopper who placed the order.
- **What it must do:**
  - delete every pack in the group, in any status;
  - delete the matching delivery row in the fleet;
  - give the stock back to the product;
  - remove the order from the search index, if orders are indexed.
- **Answer:** `200` with the deleted pack ids. `403` for a non-tester or a
  non-owner. `404` for an unknown id.
- **First use:** delete the stuck orders 1251, 1257, 1266, 1279 and 1289.

### R2 — Delete a shop location (test-only) — priority 1

- **Why:** SD-06 creates one location every run, because it tests the "create"
  form. Today the location can only be deactivated, so inactive test locations
  pile up in the QA shop.
- **Suggested call:** `POST /qa/shop/locations/{location_id}/delete`
- **Who may call it:** a tester account that owns the shop.
- **Rule:** refuse the delete when a product still uses the location, and say
  so in `message`. The test will then move the product first.

### R3 — Delete a product (test-only) — priority 2

- **Why:** the app has no product delete. We need it to rebuild the QA shop on
  a fresh environment, and to remove a broken QA product.
- **Suggested call:** `POST /qa/shop/products/{product_id}/delete`
- **Who may call it:** a tester account that owns the shop.
- **What it must do:** remove the product, its images, its stock rows, and its
  search index document.
- **Question:** do sellers need a real "delete product" button? If yes, build
  that business feature instead, and we use it.

### R4 — Delete a seller (test-only) — priority 2

- **Why:** to reset the QA seller to "not a seller yet". Then the QA seed can
  test the full path again: become a seller → admin approves → boutique →
  location → product.
- **Suggested call:** `POST /qa/seller/delete`
- **Who may call it:** the tester account that is the seller.
- **What it must do:** delete the seller record, the vendor request, the shop
  team members, and everything that belongs to the shop (boutiques, locations,
  products). After it, `GET /shop/permissions` for this account must say "not a
  seller".

### R5 — Delete my account (business feature) — priority 2

- **Why:** this is a new product feature.
- **Who may call it:** any signed-in shopper. No tester check.
- **What it must do:**
  - delete or anonymise the account in every service: market, chat, stories,
    comments;
  - **free the phone number**, so the same number can sign up again;
  - sign the account out everywhere (its refresh tokens stop working).

## 5. What the frontend will do itself (no backend work)

A normal delete already exists for each of these, so the tests use it:

- **Chat:** Shopper B deletes its own side of the test chat after each run
  (`/api/v1/channels/destroy`, called from Shopper B's own session). Messages
  are deleted with the normal message delete.
- **Stories:** shopper stories (`/api/v1/stories/delete_story`) and seller
  stories (`/api/v1/stories/delete-seller-story`).
- **Questions, answers and likes** on the product page (comments service).
- **The review** written from a delivered order.
- **Addresses** (`/customer/address/delete`) and the default address
  (`/customer/address/set-default`).
- **Wishlist and bag** lines.
- **Boutique** (`/shop/boutiques/{id}/delete`).
- **Shopper B in Shopper A's contacts:** the test adds the contact with the
  normal "add contact" action when it is missing.

## 6. Backend faults that make runs differ

These are not clean-up items. Each one makes a case red, and the case stays red
until the fault is fixed.

| Case | What happens | Service |
|---|---|---|
| CMT-09 | The admin dashboard sets the order to `ready_to_shipping`, but the order never appears in the fleet's delivery list. The test waits 120 seconds. Seen with orders 1251, 1257, 1266, 1279, 1289. | admin → fleet hand-over |
| PROF-07 | The address form offers no region, so no address can be saved. The new backend has no region data for the country the test uses (`iq`). | market (core) |
| — | `POST /public_comment/auth/exchange_token` answered `504` after 10 seconds, twice in run 50628924785 (13:34 and 13:45 UTC on 2026-12-20). | comments |

## 7. Question for the backend

- **Q1:** does `DELETE /shop/boutiques/{id}/delete` really delete the boutique,
  or only hide it? Does it also remove the boutique from the search index?
