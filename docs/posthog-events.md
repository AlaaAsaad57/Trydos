# PostHog — Event Registry (single source of truth)

_Trydos (Next.js 16 · React 19 · Vercel · Go backend)._

This file is the **canonical list of every PostHog event** we send, what it means, and
the properties attached to each. **When you add a new event, add it here in the same PR.**

Companion docs:
- `docs/posthog-events-mobile.md` — **mobile-app parity spec** (platform-agnostic hand-off; same event names/props, `platform_source: "MOBILE"`). Keep in sync when events change here.
- `docs/posthog-order-funnel.md` — deep dive on the create-order funnel (correlation, drop-off analysis, how to build the funnel in the PostHog UI).
- `docs/posthog-vs-smartlook-comparison.md` — why we use PostHog and what it replaced.

---

## How events reach PostHog

There are **several event streams** plus identity and error capture. All wrappers live in
`utils/posthog.ts` and **no-op outside production / off the client**, and never throw.

1. **GA-mirrored stream** — `utils/gtag.ts:GAevent({ action, params })` fires the GA
   event *and* fans the same event out to `posthogCapture(action, …)`. Every name in
   `utils/GAEvents.ts:GA_EVENT_NAMES` therefore exists in PostHog under its GA name. See
   [GA-mirrored events](#1-ga-mirrored-events).
2. **PostHog-only order stream** — `utils/orderFunnel.ts:trackOrder(event, props)` →
   `posthogCapture` only (never touches GA). Names come from `ORDER_EVENTS`. See
   [Order-funnel events](#2-order-funnel-events-posthog-only).
3. **PostHog-only order-management stream** — `utils/orderFunnel.ts:trackOrderMgmt(event, props)`
   → `posthogCapture` only. Names come from `ORDER_MGMT_EVENTS`. Same wrapper file, but a
   cart-free base-prop set for post-purchase screens. See [Order-management events](#3-order-management-events-posthog-only--order_mgmt_events).
4. **PostHog-only chat/stories stream** — `utils/posthogEvents.ts:trackPosthog(event, props)`
   → `posthogCapture` only. Attaches the shared `globalProps()` block (the same context the GA
   fan-out adds), but names live in `STORY_EVENTS` / `CHAT_EVENTS` / `PRODUCT_EVENTS`, **not** in
   `GA_EVENT_NAMES` — use this for new events with no GA counterpart. See
   [Chat & stories events](#4-chat--stories-events-posthog-only) and `funnels/chat-stories-funnels.md`.
5. **Identity** — `posthogIdentify(userId, props)` on login (`components/Home/Init.tsx`,
   `services/auth.ts`); `posthogReset()` on logout (`utils/tinyUtils.tsx`).
6. **Exceptions** — `LogError` → `posthogCaptureException(error, props)` (PostHog
   error-tracking, linked to the matching session replay).
7. **Server-side OTP stream** — `utils/server/otpTelemetry.ts:captureOtpAttempt()` POSTs
   straight to the PostHog capture API from the `sendOtpAction` Server Action (NOT through
   `posthog-js` or the `/ingest` proxy). This is the only stream that carries the **raw client
   IP** (client events can't — see §5) and the only one that sees server-side blocks and
   scripted RSC-direct attacks. See [Server-side OTP events](#5-server-side-otp-events).

> Autocapture, pageviews, pageleave, and session replay are enabled by the
> `defaults: "2025-05-24"` preset in `posthogInit()` — those are automatic and **not**
> listed below (this file covers explicit/custom events only).

---

## Global properties

### Auto-attached to every GA-mirrored event (`utils/gtag.ts`)
Merged into every `posthogCapture` call made by `GAevent` — you don't pass these per call:

| Property | Source | Notes |
|---|---|---|
| `screen_name` | `DetectScreen()` | logical screen (see source mapping in funnel doc) |
| `screen_path` | `window.location.pathname` | |
| `country_name` | URL locale segment | e.g. Syria / Turkey / Iraq / Lebanon |
| `device_language` | URL locale segment | English / Turkish / Arabic / Kurdish |
| `device_type` | UA sniff | `mobile` / `tablet` / `desktop` |
| `operating_system` | UA sniff | Android / iOS / Windows / Macintosh / Linux / … |
| `session_id` | store (`session_id`) | |
| `platform_source` | constant | always `"WEB"` |
| `user_id_guest` **or** `user_id_verify` | `userProfile` | guest if phone unverified/absent, else verified |

### Auto-attached to every order event (`utils/orderFunnel.ts:baseProps`)
Merged into every `trackOrder` call (explicit props override these):

| Property | Source |
|---|---|
| `order_attempt_id` | `orderData.attempt_id` — correlation id for one checkout attempt |
| `screen` | `DetectScreen()` |
| `currency` | `currency.code` |
| `item_count` | `cart.length` |
| `cart_value` | `total_cash` ?? `total` |
| `is_phone_verified` | `userProfile.is_phone_verified` |
| `user_id` | `auth.UserID()` |

### Person properties (`posthogIdentify`)
Set on login (`components/Home/Init.tsx`): `name`, `phone`. `person_profiles` is
`identified_only`, so guests get session replay but no person profile.

---

## 1. GA-mirrored events

These reach PostHog via the `GAevent` → `posthogCapture` fan-out under their GA name.
All carry the [global GA props](#auto-attached-to-every-ga-mirrored-event-utilsgtagts);
the **Key params** column lists the notable extras passed at the call site.

### Auth / onboarding
| Event (`action`) | Description | Key params |
|---|---|---|
| `login` | User logged in | user identity props |
| `sign_up` | New account created | |
| `login_start` | Login flow opened | |
| `sign_up_start` | Sign-up flow opened | |
| `create_account_continue` | Continued past create-account step | |
| `confirm_phone_number` | Phone number confirmed | |
| `send_otp` | OTP requested | delivery method (sms/whatsapp) |
| `resend_otp` | OTP re-requested | |
| `verify_otp` | OTP submitted/verified | |
| `timer_expired` | OTP resend timer elapsed | |
| `cancel_login` | Login flow abandoned | |
| `cancel_signup` | Sign-up flow abandoned | |
| `later_take_look_clicked` | "Later, take a look" dismiss | |
| `terms_services` | Terms & services viewed/accepted | |
| `custom_user_mapping` | User identity mapping | |

### Browsing / discovery
| Event (`action`) | Description | Key params |
|---|---|---|
| `screen_view_event` | Screen/page viewed | `screen_name`, `screen_path` |
| `view_item` | Product page viewed | product id/name |
| `view_time_product` | Time spent on a product | duration |
| `view_item_list` | Product list/grid viewed | list context |
| `view_boutique_event` | Boutique/seller page viewed | boutique id |
| `view_story` | Story viewed | `story_id`, `item_id`, `item_name`, `user_id_custom` |
| `view_story_button` | Story opened via button | |
| `search` | Search performed | `search_keyword`, `search_item_select` (id/name) |
| `apply_filter` | Filter applied | `filter_type`, `filter_value`, `user_id_custom` |
| `recommended` | Navigated via a recommendation | recommendation context |
| `view_image` | Product image viewed | |
| `zoom_image` | Product image zoomed | |
| `view_size_color_chart` | Size/color chart opened | |
| `view_comments` | Product comments/reviews viewed | |
| `read_more_about_product` | Read-more on description | |
| `button_clicked` | Generic button click | button name (see `GA_BUTTONS_NAMES`) |
| `programming_event` | Internal/programmatic event | |

### Engagement
| Event (`action`) | Description | Key params |
|---|---|---|
| `like_item` | Product liked | product id |
| `add_product_to_favorites` | Added to wishlist/favorites | product id |
| `share_content` | Content shared | channel (whatsapp/telegram/email/…) |
| `enable_product_notifications` | Back-in-stock / product notify enabled | product id |
| `change_color` | Variant color changed | color |
| `change_size` | Variant size changed | size |
| `item_variant _exchange` | Variant swapped _(note: name has a literal space — legacy)_ | |
| `exception` | Handled exception logged via GA | `description` (see `GA_EXCEPTIONS_DESCRIPTIONS`) |

### Commerce (GA taxonomy — coexists with the richer order stream in §2)
| Event (`action`) | Description | Key params |
|---|---|---|
| `add_to_cart` | Item added to cart | items, value |
| `remove_from_cart` | Item removed from cart | items |
| `view_cart` | Cart viewed | items, value |
| `begin_checkout` | Checkout started | items, value |
| `add_shipping_info` | Shipping address added | `shipping_tier` (Paid/Free), items |
| `add_payment_info` | Payment method added | payment type |
| `purchase` | Order completed | transaction id, value, items |
| `coupon_page_viewed` | Coupon entry viewed | |
| `coupon_used` | Coupon applied on order | coupon code |

---

## 2. Order-funnel events (PostHog-only)

Emitted by `trackOrder()` (`utils/orderFunnel.ts`), names from `ORDER_EVENTS`. All carry
the [order base props](#auto-attached-to-every-order-event-utilsorderfunnelts).
**Full reference (per-event props, files, funnel build):** `docs/posthog-order-funnel.md`.
Summary of what exists today:

| Group | Events |
|---|---|
| Cart edit | `add_to_cart_widget_opened` (`product_id`, `item_name`, `brand`, `category`, `is_luck`, `is_flash_deal`, `source`; fires once when the add-to-cart bottom sheet mounts, `AddToCartComponent.tsx`), `add_to_cart_buy_clicked` (`product_id`, `item_name`, `brand`, `category`, `variant`, `selected_color`, `selected_size`, `is_valid`, `reached_max`, `already_in_cart`, `is_luck`, `source`; fires on every tap of the "Add To Bag" button **before validation** — so taps that fail because no size/color was picked, or max qty was hit, are captured too, `AddToCart/Button.tsx`), `order_add_to_cart` (enriched: `source`, `has_discount`, `is_flash_deal`, `is_luck`, `color_changed`, `size_changed`, `brand`, `category`, `quantity`, `price`, `original_price`, …), `cart_item_qty_increased`, `cart_item_qty_decreased`, `cart_item_removed` (also fires with `reason: "price_changed"` when the shopper taps Remove in the "Price Changed" question after an add, `AddToCart/Button.tsx`), `cart_item_moved_to_old`, `old_cart_item_removed`, `old_cart_item_re_added` (`product_id`, `item_name`; fires when a shopper taps "Add Again?" on an Out-Of-Bag item to bring it back into the active cart, `OldCartContainer.tsx`), `old_cart_cleared`, `order_cart_viewed` |
| Discount | `coupon_apply_attempt`, `coupon_apply_succeeded`, `coupon_apply_failed`, `discount_totals_shown`, `order_coupon_used` |
| Checkout entry | `order_begin_checkout` (mints `order_attempt_id`), `checkout_address_screen_viewed` |
| Address | `address_list_opened` (`address_count`; checkout list bottom-sheet mount, `AddressListContainer.tsx`), `address_add_started` (`source`; "Add New Shipping Address" tap, `AddressListContainer.tsx`), `address_saved`, `address_save_failed`, `address_selected`, `address_deleted` |
| Payment method | `payment_method_selected` (`payment_type`, `auto_selected`) |
| Confirm step | `checkout_confirm_clicked`, `checkout_blocked_address_missing`, `checkout_blocked_payment_missing`, `checkout_blocked_balance_insufficient`, `checkout_blocked_phone_unverified`, `checkout_blocked_cart_unavailable`, `checkout_empty_cart` |
| Verify sub-flow | `verify_flow_opened` (`flow_source`; verify widget mount, `ConfirmMobilePhoneWidget.tsx`), `verify_otp_failed` (`flow_source`, `reason`; OTP failure, `services/auth.ts:VerifyOtp`), `verify_completed_returned_to_checkout` (`flow_source`; verify success when opened from checkout, `ConfirmMobilePhoneWidget.tsx`) |
| Place order | `terms_agreed_toggled`, `place_order_clicked`, `place_order_blocked_terms_not_agreed`, `place_order_blocked_phone_unverified`, `place_order_blocked_cart_unavailable`, `place_order_empty_cart` |
| Payment exec (COD/Trydos wallet/crypto/card) | `order_submit_attempt`, `payment_redirect_opened`, `order_place_failed` (`reason`, `stage`, `payment_method`) |
| Payment exec (wallet) | `wallet_modal_opened` (the shopper picked the RDB payment method; this opens the RDB payment screen, `PlaceOrderButtons.tsx`) |
| Payment exec (RDB) | see [RDB payment requests](#rdb-payment-requests-posthog-only) below |
| Completion | `order_completed` (clears `order_attempt_id`), `order_success_done_clicked` |

> **Add-to-cart drop-off funnel:** `add_to_cart_widget_opened` → `add_to_cart_buy_clicked` →
> `order_add_to_cart`. Step 1→2 measures users who open the bottom sheet but never tap "Add To
> Bag"; step 2→3 measures taps that didn't result in an add (filter `add_to_cart_buy_clicked`
> by `is_valid = false` / `reached_max = true` to see why). `order_add_to_cart` only fires on a
> successful add, so the two new events are the true denominators for intent.

> **`flow_source`** on the verify events is resolved by `resolveVerifyFlowSource()` from the
> auth store's `shouldAuthinticated` marker: `"open Story"→story`, `"open chat"→chat`,
> `"seller"→seller`, and the bare boolean gate (cart/checkout purchase buttons) → `checkout`.
> `verify_completed_returned_to_checkout` fires **only** when `flow_source === "checkout"`.

> **`wallet_modal_opened`** keeps its old name for continuity, but today it means the shopper
> picked the RDB payment method and the RDB payment screen (`RdbPaymentModal.tsx`) opened.
> The old wallet checkout (a signed call straight to RDB) is gone — see
> [RDB payment requests](#rdb-payment-requests-posthog-only) for what happens next.

### RDB payment requests (PostHog-only)

The browser no longer talks to RDB directly. It asks the Trydos **core** backend to create a
payment request, shows the shopper a QR code and a short code, and polls the core backend until
the request ends. These events are emitted by `trackOrder()` from `components/Cart/RdbPaymentModal.tsx`
and `components/Cart/RdbPaymentLockedSheet.tsx`, and from the cart-lock check in `services/cart.ts`,
`services/order.ts` and `services/home.ts`. All carry the
[order base props](#auto-attached-to-every-order-event-utilsorderfunnelts).

| Event | Fires when | Properties | File |
|---|---|---|---|
| `rdb_request_created` | The core backend created a payment request | `reference` | `RdbPaymentModal.tsx` |
| `rdb_request_start_failed` | The core backend refused to create one — a validation error, a business-rule refusal, or an unexpected error | `http_status` | `RdbPaymentModal.tsx` |
| `rdb_payment_paid` | A poll answered `paid` | `reference` | `RdbPaymentModal.tsx` |
| `rdb_payment_expired` | A poll answered `expired`, or the on-screen countdown reached zero | `reference`, `status`, `failure_reason` | `RdbPaymentModal.tsx` |
| `rdb_payment_ended` | A poll answered `cancelled` or `failed`, or the shopper tapped "Cancel payment" | `reference`, `status`, `failure_reason`, `by` (`"shopper"` on a manual cancel; absent otherwise) | `RdbPaymentModal.tsx` |
| `rdb_cart_lock_hit` | A cart write or checkout came back `409` because a payment request is still pending | `at` (`"cart"`, `"checkout"` or `"old_cart"` — which call site hit the lock) | `services/cart.ts`, `services/order.ts`, `services/home.ts` |
| `rdb_cart_lock_cleared` | The lock lifted through the cart-lock sheet, without the shopper reaching the payment screen | `by` (`"cancel"` — the shopper tapped "Cancel payment" and it succeeded; `"gone"` — the cancel came back `404`, so the reference no longer existed; `"poll"` — the sheet's own background poll found the request had left `awaiting_payment`) | `RdbPaymentLockedSheet.tsx` |

> `rdb_payment_ended` and `rdb_payment_expired` both fire from the same `settle()` function in
> `RdbPaymentModal.tsx`: `expired` gets its own event, `cancelled` and `failed` share
> `rdb_payment_ended`. A manual cancel (the shopper tapping "Cancel payment" on the open payment
> screen) also reports through `rdb_payment_ended`, with `status: "cancelled"` and `by: "shopper"`.
>
> `rdb_cart_lock_cleared` fires only from the **cart-lock sheet** (`RdbPaymentLockedSheet.tsx`),
> covering every way its own view can end without the shopper ever opening the payment screen: a
> successful cancel (`"cancel"`), a cancel that 404s because the request is already gone
> (`"gone"`), and the sheet's own background poll noticing the request ended on its own
> (`"poll"`). Finishing the payment through the payment screen (`paid`) also clears the lock, but
> that path fires `rdb_payment_paid` instead, not this event.

---

## How to add a new event

1. **Pick the stream.**
   - Checkout-funnel step / drop-off (cart is live) → add to `ORDER_EVENTS`, call `trackOrder()`.
   - Post-purchase order-management (cart is empty) → add to `ORDER_MGMT_EVENTS`, call
     `trackOrderMgmt()` (see §3).
   - Cross-cutting event that should also live in GA → `GAevent()` with a name in `GA_EVENT_NAMES`.
   - Never call `posthog.capture` directly — go through a wrapper.
2. **Use snake_case**, PostHog-friendly names. Import the constant; never hardcode strings.
3. **Add a row here** (event name, when it fires, key props, file) in the same PR — this is
   mandated by `CLAUDE.md`.
4. Verify on a **preview/prod deploy** (wrappers early-return in dev) — watch it land in
   PostHog → Activity.

---

## 3. Order-management events (PostHog-only) — `ORDER_MGMT_EVENTS`

Everything that happens to an order **after `order_completed`** — the order history +
order-management UI of the new orders screens (`components/DemoApp1/`: `useOrdersList.ts`,
`useOrderDetails.ts`, `orderActions.ts`, `screens/AppOrders.tsx`; Stage 7e part 3), backed by
`services/order.ts` / `services/orders.ts`. All are now wired.

Emitted by **`trackOrderMgmt()`** (`utils/orderFunnel.ts`), names from `ORDER_MGMT_EVENTS`.
These do **not** use `trackOrder()`: `baseProps()` reads the live `cart` / `total` /
`order_attempt_id`, which are empty post-purchase. `trackOrderMgmt` instead attaches a
cart-free base set: **`screen`, `currency`, `user_id`** (explicit props override).

### Browse past orders
| Event | Fires when | Props | File |
|---|---|---|---|
| `order_history_viewed` | Orders list first page loads (per applied filter, not per scroll page) | `status_filter`, `order_count`, `page` | `DemoApp1/useOrdersList.ts` |
| `order_history_filtered` | Status tab changed (skipped if unchanged) | `from_status`, `to_status` | `DemoApp1/screens/AppOrders.tsx` |
| `order_details_viewed` | Order detail screen's first load (ref-gated; refreshes don't re-fire) | `order_id`, `order_group_id`, `order_status`, `item_count` | `DemoApp1/useOrderDetails.ts` |

### Modify / cancel / return / rate a placed order
| Event | Fires when | Props | File |
|---|---|---|---|
| `order_item_change_requested` | "Change Product Request" confirmed → `changeOrderItemVariant()` | `change_type` (`Color`/`Size`), `order_detail_id`, `product_id`, `from_variant`, `to_variant` | `DemoApp1/orderActions.ts` (`changeVariant`) |
| `order_address_changed` | "Change Delivery Address & Note" confirmed → `changeOrderAddress()` | `order_id`, `from_address_id`, `to_address_id`, `note_added` | `DemoApp1/orderActions.ts` (`changeAddress`) |
| `order_cancelled` | "Cancel This Pack" confirmed → `CancelOrder()` | `order_id`, `order_value`, `order_status`, `payment_type`, `cancel_reason` (selected reasons, from the cancel reasons sheet) | `DemoApp1/orderActions.ts` (`cancelPack`) |
| `order_item_cancelled` | "Cancel This Product" (3-hr window) confirmed → `CancelOrderItem()` | `order_id`, `item_id`, `qty` | `DemoApp1/orderActions.ts` (`cancelLine`) |
| `order_return_requested` | "Return This Product" (24-hr, delivered) confirmed → `ReturnProduct()` / `UpdateReturnedProduct()` | `order_id`, `item_id`, `product_id`, `return_reason`, `is_update`, `qty`, `image_count` | `DemoApp1/orderActions.ts` (`submitReturn`) |
| `order_item_rated` | Star rating + comment submitted → `RateOrderWithhComment()` | `product_id`, `order_detail_id`, `star_rating`, `has_comment`, `image_count`, `is_edit` | `DemoApp1/orderActions.ts` (`rateLine`: a star tap or the comment sheet) |
| `order_item_reported` | "Report This Product" (delivery time/man/car) tapped | `order_id`, `item_id`, `product_id` | `DemoApp1/orderActions.ts` (`trackLineReport`) |

### Option-sheet entry points + list hygiene (denominators / lower-value)
| Event | Fires when | Props | File |
|---|---|---|---|
| `order_options_opened` | Order-level options bottom-sheet mounts | `order_id`, `order_group_id`, `order_status` | `DemoApp1/orderActions.ts` (`trackPackOptions`) |
| `order_item_options_opened` | Item-level options bottom-sheet mounts | `order_id`, `item_id`, `product_id`, `order_status` | `DemoApp1/orderActions.ts` (`trackLineOptions`) |
| `order_pack_hidden` | "Hide This Pack" tapped | `order_id`, `order_group_id` | `DemoApp1/orderActions.ts` (`trackPackHide`) |
| `order_item_hidden` | "Hide This Product" tapped | `order_id`, `item_id`, `product_id` | `DemoApp1/orderActions.ts` (`trackLineHide`) |

### Restore hidden orders/products (CO-29 — the un-hide counterpart)
| Event | Fires when | Props | File |
|---|---|---|---|
| `hidden_orders_opened` | Hidden-Orders view mounts (opened from the list's ⋮ sheet) | — (base props only) | `DemoApp1/orderActions.ts` (`trackHiddenOpened`) |
| `order_restored` | A hidden pack is restored (eye → confirm) | `order_group_id`, `pack_count` | `DemoApp1/orderActions.ts` (`restoreOrder`) |
| `order_item_restored` | A hidden product is restored (eye → confirm) | `order_group_id`, `detail_id` | `DemoApp1/orderActions.ts` (`restoreLine`) |

> `order_options_opened` / `order_item_options_opened` are the denominators for "opened menu →
> took an action" — pair them with the modify/cancel/return events above to measure intent-to-action.

---

## 4. Chat & stories events (PostHog-only)

Engagement-flow events for **chat** and **stories**, used to relate active users / purchasers to
those flows. Emitted by **`trackPosthog()`** (`utils/posthogEvents.ts`); names live in
`STORY_EVENTS` / `CHAT_EVENTS` — **not** in `GA_EVENT_NAMES` (no GA counterpart). Each carries the
shared [global props](#auto-attached-to-every-ga-mirrored-event-utilsgtagts) via `globalProps()`.
Funnel designs that use these: `funnels/chat-stories-funnels.md`.

> Stories *viewing* is already covered by the GA-mirrored `view_story` (§1) — these add the
> shoppable click + creation. Chat had zero custom events before this.

### Stories
| Event | Fires when | Props | File |
|---|---|---|---|
| `story_product_clicked` | "View Product" tapped in the story viewer (shoppable bridge) | `story_id`, `product_slug`, `story_type` | `components/Home/Stories/StoryViewer.tsx` |
| `story_link_clicked` | "View More" external link tapped | `story_id`, `story_type`, `link` | `components/Home/Stories/StoryViewer.tsx` |
| `story_uploaded` | Story upload succeeds (image + video paths) | `media_type` (`image`/`video`), `has_link` | `components/Home/Stories/AddStoryWidget.tsx` |

### Chat
| Event | Fires when | Props | File |
|---|---|---|---|
| `chat_opened` | Chat panel opens (`chatVar` → true) | — (global props only) | `components/Chat/ChatModal.tsx` |
| `chat_message_sent` | A message is sent — text + media (image/voice/video/file) | `conversation_id`, `message_type`, `is_order_chat`, `is_reply` | `components/Chat/pages/ConversationContainer.tsx` |
| `chat_product_shared` | A product is shared into a chat → `ShareProduct()` (commerce bridge) | `product_id`, `product_slug`, `receiver_user_id` | `services/chat.ts` |

### Product page
| Event | Fires when | Props | File |
|---|---|---|---|
| `delivery_stats_viewed` | The "Expected Shipping & Delivery" bottom sheet first opens for a product (fires once per opened product, on the lazy delivery-time fetch) | `product_id`, `expected_days` (`starting_setting.shipping_duration_days` + product `shipping_days`) | `DeliverySheet` in `components/DemoApp1/screens/ProductSheets.tsx` (the product page); `components/products/ExpectedDeleiveryModal.tsx` (the old modal) |

---

## 5. Server-side OTP events

Emitted by **`captureOtpAttempt()`** (`utils/server/otpTelemetry.ts`) from the `sendOtpAction`
Server Action (`serverActions/sendOtp.ts`). Best-effort: **production-only**, never throws, and
fired in `after()` so it never adds latency to the send.

**Why a server stream exists at all:** the client `send_otp` event **cannot carry the IP** —
PostHog geo-enriches at ingestion and then discards the raw IP, so `properties.$ip` is `null` on
every client event (verified in-project). It also can't see two cases: server-side rate-limit
blocks, and scripted attackers hitting the RSC action endpoint directly (no browser → no client
event). `otp_send_attempt` is the authoritative, one-per-server-attempt record with the real IP.

| Event | Fires when | Props | File |
|---|---|---|---|
| `otp_send_attempt` | Every send that reaches `sendOtpAction` — one per outcome branch | `outcome` (`sent`/`blocked`/`failed`), `block_reason` (`cooldown`/`session_cap`/`ip_cap`/`ok`/`test_phone`/`backend_rejected`/`no_verification_id`), `ip` (raw client IP — the blocklist value), `normalized_ip` (IPv6→/64, the Redis key), `is_whatsapp`, `source` (`server_action`) | `serverActions/sendOtp.ts` |

Notes:
- `distinct_id` is the hashed durable session key (`sid`, from the `VISIT-ID` cookie) — no PII,
  stable across the token/user-id churn the limiter defends against.
- `$process_person_profile: false` (no person profile, mirrors the client `identified_only`
  config) and `$geoip_disable: true` (don't geo-resolve the *server's* IP).
- **`ip` is PII.** It's stored deliberately for abuse forensics/blocklisting. Blocking itself
  happens at the **Vercel Firewall** edge, not in PostHog.
- `block_reason: test_phone` means the number is on the `OTP_TEST_PHONES` allowlist, so our
  limiter was skipped for it (`utils/server/otpAllowlist.ts`). Exclude it when counting real
  traffic — those sends are the testers and the live suite, not shoppers and not abuse.
- Insight + how to read it: `docs/posthog-otp-abuse-insight.md`.

---

## Future ideas (not yet wired)

Post-purchase flows that exist in `services/order.ts` but aren't instrumented yet, if deeper
coverage is wanted later: **return cancellation** (`CancelReturn()` / `CancelReturnRequest()`,
`DemoApp1/orderActions.ts`), **return confirmation** (`ConfirmReturnRequest()`), and
**order/delivery chat opened** (`getChatWithShipping`, `DemoApp1/useOrderDetails.ts`). Add to
`ORDER_MGMT_EVENTS` + `trackOrderMgmt()` and document in §3 when wired.
