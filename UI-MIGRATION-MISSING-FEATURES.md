# Features that `development` has and `ui-migrations` does not

Checked on 2026-12-17: `development` at `1e546316c`, `ui-migrations` at `6a1b63075`.
We move the features in batches. Tick a box when its feature is on `ui-migrations`.

**2026-12-23:** 99 of 112 items are done in code. The other 13 need an owner answer, a design or the backend.
They were checked with types, lint, unit tests, a compile build and pictures with sample data.
They were **not** checked with real staging data or on a phone.

**2026-12-24:** the owner answered 8 of the 13. Done in code: 3.4, 5.8, 5.12, 8.7, 8.10. Not needed: 6.20, 6.21, the rest of 8.12.
The owner then left out the last 5 (3.9, 5.14, 6.17, 7.10, 8.11), so no box is open. Checked with types, lint, unit
tests and a compile build. **Not** checked in a browser, on a phone, or with a real code, a real QR scan or a real chat.

**2026-12-24, second look:** the 47 commits made on `development` after this list (`1e546316c..c0fbf7faa`) were compared
with this branch. Only the real wallet (7 commits), the CI workflow files (4 commits) and one doc-only commit are not
here. The two new features of those days, search by meaning in the box and the photo magnifier, are used by the new
screens. No new missing feature was found.

## How this list was made

- A script started from the real pages of both branches and followed the imports. It left out `/demo`,
  `/loginDemo` and the tests.
- It found **335 files** that are live on `development`, but are deleted or not used on `ui-migrations`.
  Each file got a verdict: redrawn in the new design, missing, only styling, or dead.
- A second check compared visible texts, analytics events, endpoints, env names and translation keys.
- A third check went through the 38 commits that are only on `development`.
- The result comes from **reading code**. Nobody ran the app for it. Points that need a run are in "Still to check".

**How to read an item**

- MISSING = not there. PARTIAL = a part is there. SOON = a button that only says "Soon available".
- Size: S, M or L. Importance: high, medium or low.
- "From" is the code on `development`. "To" is the place on `ui-migrations`.
- "Why" names the decision in `UI-MIGRATION-PLAN.md`. "Lost" means: lost in the redraw, and no decision was found.

Short paths: `D1/` = `components/DemoApp1/`, `SCR/` = `components/DemoApp1/screens/`,
`Chat/` = `components/Chat/`, `BAG` = `components/Cart/bagActions.ts`.

## Batches

| Batch | What | Items | High | Left | Needs |
|---|---|---|---|---|---|
| 1 | Checkout is safe and correct | 9 | 6 | 0 | almost no design, no backend |
| 2 | Ways to pay, prices, cart actions | 12 | 6 | 0 | a place in the design; code and backend are ready |
| 3 | Quick fixes: home, search, orders, account | 16 | 6 | 0 (3.9 left out) | almost nothing |
| 4 | Chat: fixes with no design | 17 | 4 | 0 | nothing (4.4 needs a place in the header) |
| 5 | Chat: parts that need a design | 14 | 4 | 0 (5.14 left out) | design |
| 6 | Product page | 22 | 6 | 0 (6.17 left out) | mostly design; the backend is ready |
| 7 | Home, listing and search | 10 | 4 | 0 (7.10 left out) | design, and some owner answers |
| 8 | Orders and account: the rest | 12 | 0 | 0 (8.11 left out) | design; backend for 8.7 and 8.10 |

---

## Batch 1 — Checkout is safe and correct

- [x] **1.1 "Add Shipping Address" can overwrite an old address** — PARTIAL · S · high
  - Missing: the sheet does not empty the form. After an address was opened for edit, "Add & save" updates that old address and adds no new one.
  - From: `components/Cart/AddressListContainer.tsx:244-247` (`initAddressForm()`)
  - To: `SCR/CartAddressSheet.tsx:196`, call `initAddressForm()` before `setAdding(true)`
  - Why: lost. Needs: nothing.
- [x] **1.2 The real policy and terms at checkout** — PARTIAL · S · high
  - Missing: the sheet "Policies and terms" shows the wallet's crypto cash-in rules. "I agree" is then saved as agreeing to our policies.
  - From: `components/Cart/PlaceOrderButtons.tsx:198, 220` (links to `/privacy-policy#privacy-policy` and `#terms-of-service`)
  - To: `Safe` with `policies` in `SCR/WalletCashInSheet.tsx:1535`, opened by `SCR/AppCheckout.tsx`
  - Why: lost (the design file reuses the wallet rules). Needs: the correct text or two links.
- [x] **1.3 Verify the phone at checkout, then go on** — PARTIAL · M · high
  - Missing: the shopper leaves for the login page. The phone on file is not filled in. After the verify, delivery, payment and terms are empty and the order does not go on. A guest who taps "Later" goes back to `/cart/checkout`, which sends a guest to the login again.
  - From: `components/Cart/OrderButton.tsx:643-666`
  - To: `SCR/AppCheckout.tsx:89` and `SCR/AppCart.tsx:110`. The overlay (`AuthOverlay` + `VerifyPhoneFlow withIntro`) is already built in the unused `components/Cart/OrderButton.tsx`.
  - Why: lost. It does not follow A-27 ("a full-screen overlay over the cart … the order goes on"). Needs: nothing.
- [x] **1.4 Change the delivery address at checkout** — MISSING · S · high
  - Missing: with a default address, the address card has no tap. The order always goes to the default address.
  - From: `components/Cart/ShippingAddressContainer.tsx:336, 472`, `components/Cart/AddressListContainer.tsx:80` (`order.SetDefault`)
  - To: `SCR/CheckoutPage.tsx:258-265` → `onChooseAddress` (`SCR/AppCheckout.tsx:105`). The sheet is already there.
  - Why: lost. D-29 says the shopper picks one in checkout, "as today". Needs: a small "change" mark.
- [x] **1.5 Checks before the checkout opens** — PARTIAL · S · medium
  - Missing: "Confirm & continue" always opens the checkout, also with an item that cannot be bought. The last button is grey and gives no reason.
  - From: `components/Cart/OrderButton.tsx:180-240`, `components/Cart/OrdersPage.tsx:808-881`
  - To: `SCR/AppCart.tsx:110`, `SCR/AppCheckout.tsx:83`
  - Why: lost. Needs: nothing.
- [x] **1.6 Show only the payment methods the backend allows** — PARTIAL · S · medium
  - Missing: `available_payment_method` is never read. The wallet is always offered.
  - From: `components/Cart/PaymentMethod.tsx:100, 129, 269-351`
  - To: `SCR/PaymentMethodSheet.tsx:271`, `D1/useBagData.ts`
  - Why: lost. Needs: nothing. Card and crypto wait for a real payment service.
- [x] **1.7 Open the product from a cart row** — MISSING · S · high
  - Missing: cart rows and "Out of Bag" rows are not links. On `development` the product opens on the right colour and size.
  - From: `components/Cart/index.tsx:1076-1185` (`CartItemLink`)
  - To: `SCR/BagPage.tsx:125, 222, 517`; `BagItemView` in `bagView.ts` needs an `href`
  - Why: lost. Needs: nothing.
- [x] **1.8 Checkout and cart events** — PARTIAL · S · medium
  - Missing senders: `add_payment_info`, `add_shipping_info`, `payment_method_selected`, `address_selected`, `address_list_opened`, `address_add_started`, `checkout_confirm_clicked`, all `checkout_blocked_*`, `place_order_blocked_terms_not_agreed`, `wallet_modal_opened`, `cart_item_removed` (from the cart), `cart_item_moved_to_old`, `old_cart_item_removed`, `old_cart_cleared`, `discount_totals_shown`, `coupon_apply_*`, `order_success_done_clicked`.
  - Also: `terms_agreed_toggled` (false) is now sent each time a payment is chosen.
  - From, in `components/Cart/`: `PaymentMethod.tsx:27-150`, `ShippingAddressContainer.tsx:643-657`, `OrdersPage.tsx:808-881`, `OrderButton.tsx:50`, `PlaceOrderButtons.tsx:53, 290`
  - To: `SCR/AppCheckout.tsx`, `BAG:211`, `SCR/AppOrderDone.tsx:81`. Move each event together with its feature.
  - Why: lost. D-10 says the old events stay. Needs: nothing.
- [x] **1.9 Terms link on the sign-up terms step** — MISSING · S · high
  - Missing: "Terms Of Services" is plain text. A new customer must agree and cannot read the terms there.
  - From: `components/Login/Enhanced/screens/TermsScreen.tsx:23, 64`
  - To: `NewLoginDesign/NewTermsScreen.tsx:60`
  - Why: lost. Needs: nothing.

## Batch 2 — Ways to pay, prices and cart actions

- [x] **2.1 Cash on delivery** — MISSING · M · high
  - Missing: no cash option, so the Trydos wallet is the only way to pay. The wallet screens on this branch show sample money.
  - From: `components/Cart/PaymentMethod.tsx:27, 270`, `components/Cart/OrdersPage.tsx` → `POST /customer/order/checkout/cash_on_delivery`. It shows `cod_cost` and uses `total_cash`.
  - To: `SCR/PaymentMethodSheet.tsx:271-281`, `SCR/AppCheckout.tsx:165`, `BAG:336-343`
  - Why: S7d-7 (hidden, code kept). Needs: design.
- [x] **2.2 Pay with RDB (QR and short code)** — SOON · M · high
  - Missing: both RDB ways say "Soon available". The payment screen opens only for a payment that was started somewhere else.
  - From: `components/Cart/PaymentMethod.tsx:79`, `components/Cart/PlaceOrderButtons.tsx:124, 160` → `components/Cart/RdbPaymentModal.tsx`, `services/rdbPayment.ts` (the last two are the same on both branches)
  - To: `SCR/PaymentMethodSheet.tsx:236-255`, `SCR/AppCheckout.tsx:85`
  - Why: S7d-4. Needs: design.
- [x] **2.3 Discount coupon** — MISSING · M · high
  - Missing: no coupon box. A `?coupon=CODE` link saves the code, but nothing uses it.
  - From: `components/Cart/couponElement.tsx:65-111` → `GET /coupon/apply?code=`, `components/Cart/CartProvider.tsx:182`
  - To: `SCR/CheckoutPage.tsx` (payment section), an action in `BAG`
  - Why: S7d-7. Needs: design.
- [x] **2.4 Shipping cost and discount amounts** — PARTIAL · S · high
  - Missing: when shipping costs money, no text says so. The discount percent and amount do not show.
  - From: `components/Cart/OrderButton.tsx:380-530`
  - To: `SCR/CartParts.tsx:185`, `D1/useBagData.ts:207`, `BagSums` in `bagView.ts`
  - Why: lost. Needs: design (a chip with the amount).
- [x] **2.5 Luck (redeem) price and countdown** — MISSING · M · high
  - Missing: the code turns the offer off on the product page, and the listing card does not show it. The shopper pays the normal price.
  - From: `components/products/ProductRedeemCounter.tsx`, `components/Server/product/ProductPhotoSliderWrapper.tsx:27, 323`, `components/Server/product/ProductPrices/PricesRowClientLogic.tsx:17-27`, `hooks/useLuckTimer.ts`. On the card: `components/products/ProductCard/index.tsx:65-104, 424-444`.
  - To: `SCR/ProductPage.tsx:329`, `SCR/ProductBuy.tsx:610`, `SCR/ListingParts.tsx:289, 976`, `D1/listingData.ts:183`. Remove the off switches: `components/Product/ProductPageContent.tsx:128-129`, `SCR/AppProductBuy.tsx:32`, `components/Cart/buyActions.ts:446-447`.
  - Why: A-33, S7b-4. Needs: design.
- [x] **2.6 Recipient name and phone on an address** — MISSING · M · high
  - Missing: a new address silently takes the shopper's own name and phone. An old contact cannot be seen or changed. A shopper with no name cannot save an address, and the form has no name field.
  - From: `components/Cart/AddAddressForm.tsx:412-600, 705`, `components/settings/PersonalInfoAddress.tsx`
  - To: `SCR/AddressFormScreen.tsx:242-256`, `SCR/AddressListScreen.tsx:294`
  - Why: D-29. Needs: design for two or three fields.
- [x] **2.7 Window when a seller disables a cart item** — MISSING · S · medium
  - Missing: only a toast shows, and it goes away. The window stays, lists all the products, and has "View cart".
  - From, commit `1e7020e78`: `components/global/CartNoticeModal.tsx`, `store/notifications/reducer.ts` (`cartNotices`), `utils/NotificationHandler.ts:535-545`
  - To: `components/global/NotificationsContainer.tsx`, `utils/NotificationHandler.ts:523`
  - Why: left for later, no design yet. Needs: design.
- [x] **2.8 Remove a whole cart line with one tap** — PARTIAL · S · medium
  - Missing: the bin takes away one piece. A line of 8 needs 8 taps.
  - From: `components/Cart/index.tsx:840-880`
  - To: `SCR/BagPage.tsx:297` (`QtyBox`); `removeLine` is ready at `BAG:211`
  - Why: lost. Needs: design.
- [x] **2.9 "Reschedule": move an item to Out of Bag** — MISSING · S · medium
  - From: `components/Cart/index.tsx:710-740, 907-924` → `services/cart.ts:219` (`ConvertToOldCart`)
  - To: `SCR/BagPage.tsx:222`, a new action in `BAG`
  - Why: lost. Needs: design.
- [x] **2.10 Hide one or all Out of Bag items** — MISSING · S · medium
  - From: `components/Cart/OldCartContainer.tsx:295-304, 540-547` → `services/home.ts:653` (`hideOldCart`)
  - To: `SCR/BagPage.tsx:480, 517`
  - Why: lost. Needs: design.
- [x] **2.11 Saving and deal details on a cart row** — PARTIAL · S · medium
  - Missing: the old price, "Saved N%", the luck price, the flash deal end time, and the shipping days of each item.
  - From: `components/Cart/index.tsx:484, 990-1042`, `components/Cart/CartItem.tsx:32, 165-188`
  - To: `D1/useBagData.ts:136-178`, `SCR/BagPage.tsx:253`
  - Why: lost. Needs: design.
- [x] **2.12 Delivery date and item details at checkout** — PARTIAL · S · low
  - Missing: a real "Expected Delivery" date, and quantity, size and colour with the photos.
  - From: `components/Cart/ShippingAddressContainer.tsx:590, 833`, `components/Cart/PlaceOrderWidget.tsx`
  - To: `SCR/CheckoutPage.tsx:194, 755`, `SCR/OrderDonePage.tsx`
  - Why: lost. Needs: design.

## Batch 3 — Quick fixes: home, search, orders, account

- [x] **3.1 Filter values after the first 10** — MISSING · S · high
  - Missing: the filter sheet has no "more". The 11th brand, colour or size cannot be picked.
  - From: `components/ListingPage/filterComponents/InfiniteScrollFilters.tsx:27` → `GetNextPageFilters` (already in `serverRequests/listing/index.tsx:135`)
  - To: `components/ListingPage/filterComponents/FiltersWindow/FiltersRowContainer.tsx`
  - Why: lost. Needs: nothing.
- [x] **3.2 Filter mark when only 1 product is left** — PARTIAL · S · high
  - Missing: with exactly 1 product the filter mark hides, so no button clears the filters.
  - From: `components/Server/FilterList.tsx:442` (its "clear all" button)
  - To: `SCR/AppListing.tsx:294-308` (`hasMany`). Show the mark while any filter is active.
  - Why: lost. Needs: nothing.
- [x] **3.3 Home and category analytics event** — MISSING · S · high
  - Missing: `screen_view_event` with `home_screen` or `home_category_screen`.
  - From: `components/global/InfinteScroll.tsx:90-101`
  - To: `SCR/AppHome.tsx:57`
  - Why: lost. The plan lists it under "Events to keep". Needs: nothing.
- [x] **3.4 Country and language for a guest** — PARTIAL · S/M · high
  - Done 2026-12-24 (owner: Settings shows for a guest; the change code now, the entry later): the Settings screen (`settings/preferences`) has no login gate. The country and language change is `utils/changeLocale.ts`, with no UI of its own; the old pages call it. After a change, and on "back", a guest lands on the Settings screen, not on the login. Still open: no part of the design leads a guest to Settings yet.
  - Missing: Profile and Settings send a guest to the login. A guest who picked the wrong country or language has no button to change it. My Checklist, About and Share are closed too.
  - From: `components/Home/UserNavTopSection.tsx`, `components/Home/Menu.tsx`, `app/(client)/[lang]/settings/page.tsx:50-175`
  - To: `D1/AppShell.tsx:138-146`, `SCR/SettingsScreen.tsx:61-80`, `serverRequests/settings/screenPage.ts`
  - Why: a side effect of S4-4. Needs: an owner answer (where the guest finds it).
- [x] **3.5 Open the product from an order** — MISSING · S · high
  - Missing: a tap on an item opens only the actions sheet. This link is also the only way to buy the item again.
  - From: `components/setting/orders/OrderDetailsWrapper.tsx:247, 1267`, `components/settings/cards/OrderItemsList.tsx:107`
  - To: `SCR/AppOrderDetail.tsx:276` (a new row), or the photo in `SCR/OrderDetailView.tsx:618`
  - Why: lost. Needs: a small choice (photo tap or row).
- [x] **3.6 Rate a delivered pack while another is on its way** — PARTIAL · S · high
  - Missing: the stars show only when the whole order group is delivered.
  - From: `components/setting/orders/OrderDetailsWrapper.tsx:280, 736`, `components/settings/cards/OrderItemsList.tsx:45, 171`
  - To: `SCR/OrderDetailView.tsx:97, 213, 342`. `item.rateable` is already right for each item.
  - Why: lost. It goes against FR-25. Needs: a small layout check.
- [x] **3.7 Clear mark (X) in the search field** — MISSING · S · medium
  - From: `components/Home/Search/SearchIcon.tsx:592-601`
  - To: `SCR/SearchHeader.tsx:33`, `SCR/AppSearch.tsx:128`; `clear` is ready at `components/Home/Search/useSearch.ts:411`
  - Why: lost. Needs: nothing.
- [x] **3.8 Small texts in the orders screens** — PARTIAL · S · medium
  - Missing: the cancel-product sheet says "Cancel Order" when it only closes (`development` says "Close"). Also gone: the skeletons of three sheets ("Waiting…" shows), "No more orders", and typing a quantity.
  - From: `components/setting/orders/CancelOrderItemWrapper.tsx:149`
  - To: `SCR/OrderActionSheets.tsx:379, 505`, `SCR/OrderFormSheets.tsx:415, 540`
  - Why: lost. Needs: nothing.
- [x] **3.9 Contact Us entry** — MISSING · S · medium
  - Closed 2026-12-24: the owner leaves it out. Nothing was built.
  - Missing: the page `/contact` works, but nothing links to it.
  - From: `app/(client)/[lang]/settings/page.tsx:70`
  - To: `SCR/ProfileScreen.tsx:151-161`
  - Why: D-22 (dropped). Needs: an owner answer.
- [x] **3.10 Copy the order number** — MISSING · S · low
  - From: `components/settings/cards/OrderNumberCard.tsx:11-14`
  - To: `SCR/OrderDetailView.tsx:170-181`
  - Why: lost. Needs: nothing.
- [x] **3.11 "Verify now" card when the chat or stories session is missing** — PARTIAL · S · low
  - Missing: the card exists but can never show, because of its rule.
  - From: `components/Home/UserNavTopSection.tsx:52-59`
  - To: `D1/useProfileData.ts:170, 217`
  - Why: lost. Needs: nothing.
- [x] **3.12 Address map in a country with no border data** — PARTIAL · S · low
  - Missing: a clear message, a start point in the shopper's country (it starts in Turkey), and a way to clear the point.
  - From: `components/Cart/Map.tsx:35-42, 166`, `components/Cart/AddAddressForm.tsx:32-43`
  - To: `SCR/AddressFormScreen.tsx:112-135`
  - Why: lost. Needs: nothing.
- [x] **3.13 Arabic digits in body sizes** — PARTIAL · S · medium
  - Missing: the field removes Arabic digits, so it stays empty.
  - From: `components/settings/ProfileSizeInfo.tsx:17, 418, 466, 515`
  - To: `SCR/BodyScreen.tsx:187`
  - Why: lost. Needs: nothing.
- [x] **3.14 Compare row in the settings** — PARTIAL · S · low
  - Missing: the compare page works, but after the "added" message there is no link to it.
  - From: `components/Home/Menu.tsx:205-215`
  - To: `SCR/SettingsScreen.tsx:61`
  - Why: lost (S3-11 notes that it is gone). Needs: an icon.
- [x] **3.15 "You previously visited from X"** — PARTIAL · S · low
  - From: `utils/PopupCountry.tsx:251`
  - To: `D1/AppStartFlow.tsx`
  - Why: lost. Needs: one line in the design.
- [x] **3.16 Second tap on a home category goes back to Home** — PARTIAL · S · low
  - From: `components/Home/CategoryNavMobile.tsx:34-38`
  - To: `D1/homeData.ts:99` (`toHomeChips`)
  - Why: lost. Needs: nothing.

## Batch 4 — Chat: fixes with no design

- [x] **4.1 Limits of the chat with the delivery worker** — PARTIAL · S · high
  - Missing: the video call, the contact page and Forward are open again. The worker's real phone can show: the code clears `phone`, but the contact page reads `mobile_phone`.
  - From: `Chat/components/ChatHeader.tsx:139, 192`, `Chat/components/OptionsMenu.tsx:302`, `Chat/pages/ConversationContainer.tsx:1034, 1105`
  - To: `SCR/ConversationScreen.tsx:682`, `SCR/ContactScreen.tsx:138`, `D1/chat/chatMapper.ts:306`, `D1/useOrderDetails.ts:142`
  - Why: lost. Needs: nothing.
- [x] **4.2 Play a voice note with no saved length** — PARTIAL · S · high
  - Missing: with an empty `duration_in_seconds` the length is 0, and the sound stops at once. The recorded length is also not sent.
  - From: `Chat/components/messages/Types/AudioMessage.tsx:72-95` (reads the length from the file)
  - To: `D1/chat/messages.tsx:1011`, `D1/chat/chatMapper.ts:234`, `D1/chat/ChatDataProvider.tsx:483`
  - Why: lost. Needs: nothing.
- [x] **4.3 Search the whole history of one chat** — PARTIAL · M · high
  - Missing: it searches only loaded messages, and says "No results" for older ones that exist.
  - From: `Chat/components/ChatSearch.tsx:116` (`POST /api/v1/channels/channelSearch`), `:178`
  - To: `SCR/ConversationScreen.tsx:413-421`
  - Why: lost. Needs: nothing.
- [x] **4.4 Online and last seen** — MISSING · S · high
  - Missing: the status does not show. The app also no longer saves the user's own status, so other people see an old time.
  - From: `Chat/components/ChatHeader.tsx:41-62`, `Chat/pages/ChatWindow.tsx:25-32`, `store/chat/actions.tsx:75` (`setLastSeen`)
  - To: `SCR/ConversationScreen.tsx` (header, about line 602), `D1/chat/ChatDataProvider.tsx` (about line 192)
  - Why: lost. Needs: a place in the header. Saving the own status needs nothing.
- [x] **4.5 Loading rows and empty texts** — PARTIAL · S · medium
  - Missing: a skeleton while chats load, "No archived chats", "No reminders".
  - From: `Chat/pages/ChatLists.jsx:44-58`, `Chat/components/ArchivedChatsList.tsx`, `Chat/components/RemindersList.tsx`
  - To: `SCR/ChatListScreen.tsx`, `D1/chat/ChatWaiting.tsx`
  - Why: lost. Needs: nothing.
- [x] **4.6 Text when a call fails, and swap the two pictures** — PARTIAL · S · medium
  - From: `Chat/components/ChatVideoCall.tsx:377-414, 591`, `Chat/components/ChatVoiceCall.tsx:441`
  - To: `D1/chat/LiveCall.tsx`, `D1/chat/useLiveCall.ts:101, 132`
  - Why: the text was left for later; the swap was lost. Needs: nothing.
- [x] **4.7 Tap a quote whose message is not loaded** — PARTIAL · S · medium
  - Missing: nothing happens. On `development` the chat loads up to the old message and jumps there.
  - From: `Chat/pages/ConversationContainer.tsx:179-205`
  - To: `SCR/ConversationScreen.tsx:386-389, 939` (`extras.openMessage` already does this for reminders)
  - Why: lost. Needs: nothing.
- [x] **4.8 Forward to any chat or contact** — PARTIAL · M · medium
  - Missing: search, the next pages, and contacts with no chat.
  - From: `Chat/pages/ChatWindow.tsx:60-104`, `Chat/components/ChatSearchResults.tsx:28`
  - To: `D1/chat/ForwardSheet.tsx:38`
  - Why: lost. Needs: nothing. Do it after 5.1.
- [x] **4.9 Download a video that cannot play** — MISSING · S · medium
  - From: `Chat/components/messages/Types/VideoMessage.tsx:40, 130`
  - To: `D1/chat/messages.tsx:391-525`
  - Why: lost. Needs: nothing.
- [x] **4.10 Mark for a message that is still sending** — PARTIAL · S · medium
  - Missing: the "sent" tick shows before the backend has the message.
  - From: `store/chat/chatUtils.tsx:16-33`
  - To: `D1/chat/chatMapper.ts:123` (the model already has `pending`)
  - Why: lost. Needs: an icon.
- [x] **4.11 Refuse a wrong file in "Send Photo"** — MISSING · S · low
  - From: `Chat/pages/ConversationContainer.tsx:339`, `isImageOrVideoFile` in `Chat/videoSupport.ts`
  - To: `D1/chat/Composer.tsx:337-350`
  - Why: lost. Needs: nothing.
- [x] **4.12 Crop a photo before sending** — MISSING · S · low
  - From: `Chat/pages/ConversationContainer.tsx:353, 685, 945` (`ImageCropWidget`)
  - To: `SCR/ConversationScreen.tsx:1130`
  - Why: lost. Needs: nothing.
- [x] **4.13 "Recording…" and "Sending file…" status** — PARTIAL · S · low
  - From: `Chat/pages/ConversationContainer.tsx:932, 1262, 1298, 1309`
  - To: `D1/chat/chatSend.ts`, `D1/chat/chatMapper.ts:329`
  - Why: lost. Needs: nothing.
- [x] **4.14 Checks when adding a contact** — PARTIAL · S · low
  - Missing: "Already saved as …", at least 6 digits, "No Contacts".
  - From: `Chat/components/ChatContactsUpload.tsx:328, 342`, `Chat/pages/ContactLists.jsx:81-83`
  - To: `D1/chat/NewChatSheet.tsx` (`canSave`)
  - Why: lost. Needs: nothing.
- [x] **4.15 Copy on a shared product gives its link** — PARTIAL · S · low
  - From: `Chat/components/messages/Types/ProductMessage.tsx:188`
  - To: `SCR/ConversationScreen.tsx:438-473`
  - Why: lost. Needs: nothing.
- [x] **4.16 Swipe buttons say Unpin, Unmute and Read** — PARTIAL · S · low
  - From: `Chat/components/ChatOptions.tsx:56-113`
  - To: `SCR/ChatListScreen.tsx:568-576`
  - Why: lost. Needs: nothing.
- [x] **4.17 Move the home stories row with the mouse** — PARTIAL · S · low
  - From: `components/global/HortiznalScrollBar.tsx:17-40`
  - To: `SCR/HomeSections.tsx:270`
  - Why: lost. Needs: nothing.

## Batch 5 — Chat: parts that need a design

- [x] **5.1 Find a contact or phone number in the chat list search** — MISSING · M · high
  - Missing: it finds only loaded chats. No contacts, no phone numbers, no archived chats.
  - From: `Chat/chatSearch.ts:88-135`, `Chat/components/ChatSearchResults.tsx`, `Chat/components/ChatListSearch.tsx`
  - To: `SCR/ChatListScreen.tsx:135-144`, `D1/chat/NewChatSheet.tsx`
  - Why: lost. Needs: a design for contact rows.
- [x] **5.2 Ask before a chat or a message is deleted** — MISSING · S · high
  - Missing: one tap deletes, with no undo. In the swipe, Delete sits between Mute and Archive.
  - From: `Chat/components/ChatOptions.tsx:119-150`, `Chat/components/ChatInfo.tsx:484`, `Chat/components/OptionsMenu.tsx:93-132`
  - To: `SCR/ChatListScreen.tsx:179`, `SCR/ContactScreen.tsx:207`, `SCR/ConversationScreen.tsx:475-482`
  - Why: lost. Needs: a small confirm sheet.
- [x] **5.3 Full-screen photo and video** — MISSING · M · high
  - From: `Chat/components/MediaMessagePreview.tsx:186-201`
  - To: `D1/chat/messages.tsx:269, 391`, and the Media & Files sheet
  - Why: the plan says two things. D-36b keeps "image preview", but line 1050 says the viewer is "not back". Needs: an owner answer and a design.
- [x] **5.4 Red dot for a message from the delivery worker** — MISSING · S/M · high
  - Missing: the store still saves the mark, but no screen draws it. On `development` it shows on the avatar, the Orders card, the order row and the chat button.
  - From: `components/Home/AuthNavSection.tsx:123`, `components/setting/orders/OrderNotified.tsx`, `components/Orders/OrderItem.tsx:28`, `components/settings/OrderChatIcon.tsx:30`
  - To: `D1/Demo1BottomNav.tsx:348`, `SCR/ProfileScreen.tsx:373`, `SCR/OrderListView.tsx:257`, `SCR/AppOrderDetail.tsx:225`. `ShowNotificationSign` in `utils/tinyUtils.tsx` is ready.
  - Why: lost. Needs: a dot in the design.
- [x] **5.5 Reply quote on photo, video, voice, file and product** — PARTIAL · M · medium
  - From: the folder `components/Chat/components/messages/RepliedMessage`
  - To: `D1/chat/chatMapper.ts:221`, `SCR/ConversationScreen.tsx:883, 924`
  - Why: lost. Needs: design.
- [x] **5.6 Camera inside the chat, with video** — PARTIAL · M · medium
  - Missing: only a photo, with the phone's own camera. A computer gets a file window.
  - From: `Chat/components/CameraComponent.tsx:25-149`
  - To: `D1/chat/Composer.tsx:345-350`
  - Why: lost. Needs: design.
- [x] **5.7 More reminder times** — PARTIAL · S · medium
  - Missing: 20 minutes, 3 hours, and an own date and time.
  - From: `Chat/components/messages/MessageReminderPicker.tsx:12-35`
  - To: `D1/chat/ReminderSheet.tsx`
  - Why: D-40. Needs: design.
- [x] **5.8 Own tags, and several per message** — PARTIAL · M · medium
  - Done 2026-12-24 (owner: do what development does): several tags per message, an own tag (30 characters), and older tags show. Same request as development (`ToggleMessageTag`). The look is the Remind me sheet's rows, not development's.
  - Missing: only 5 fixed labels, one per message. Older tags do not show.
  - From: `Chat/components/messages/MessageTagPicker.tsx`, `Chat/components/messages/messageExtras.ts`, `Chat/components/messages/MessageMarks.tsx`
  - To: `D1/chat/CategorySheet.tsx`, `D1/chat/chatActions.ts`
  - Why: D-37. Needs: an owner answer about older tags.
- [x] **5.9 Delete a call from the Calls tab** — PARTIAL · S · medium
  - From: `Chat/components/CallItem.tsx:97`, `Chat/pages/CallList.jsx:42-43`
  - To: `CallRowFace` in `SCR/ChatListScreen.tsx`
  - Why: lost. Needs: design.
- [x] **5.10 Contact page: copy the number, counts, recent photos** — PARTIAL · S · low
  - From: `Chat/components/ChatInfo.tsx:56, 220, 291-327`
  - To: `SCR/ContactScreen.tsx:136-139`
  - Why: lost. Needs: design for the counts; copy needs nothing.
- [x] **5.11 Forwarded mark and time on media messages** — PARTIAL · S · low
  - From: `Chat/components/messages/MessageMarks.tsx`
  - To: `D1/chat/messages.tsx:269-525`
  - Why: lost. Needs: design.
- [x] **5.12 Sent, received and read times of a message** — MISSING · S · low
  - Done 2026-12-24 (owner: yes, by swipe): a message I sent is pulled the other way from a reply (56 px) and opens the "Message info" sheet with the sent, received and seen times. No board: built from the design's sheet rows.
  - From: `Chat/components/messages/MessageHoverDates.tsx`
  - To: a row in `D1/chat/MessageMenu.tsx`
  - Why: the plan says "not back" (line 1050). Needs: an owner answer and a design.
- [x] **5.13 Side column of chats with new messages (computer)** — PARTIAL · M · low
  - From: `Chat/components/NewChatsSide.tsx`
  - To: `SCR/ConversationScreen.tsx`
  - Why: lost. Needs: design.
- [x] **5.14 Blur while a missed file is being saved** — MISSING · S · low
  - Closed 2026-12-24: the owner leaves it out. Nothing was built.
  - From: `Chat/useIsAutoSaving.ts`, `Chat/components/messages/AutoSaveVeil.tsx`
  - To: `D1/chat/messages.tsx`
  - Why: the plan says no blur (line 1048). Needs: an owner answer.

## Batch 6 — Product page

- [x] **6.1 Related products ("You May Also Like")** — MISSING · M · high
  - From: `components/Server/product/RelatedProductsSection.tsx`, `components/Product/RelatedProductsInfiniteScroll.tsx`, `GetRelatedProducts` (`serverRequests/listing/index.tsx:194`)
  - To: `SCR/ProductPage.tsx:1867`, data in `components/Product/ProductPageContent.tsx:165`. The listing card can draw it.
  - Why: A-33. Needs: a small design.
- [x] **6.2 Flash deal badge with countdown** — MISSING · S · high
  - Missing: the listing shows the deal, but the product page and the buy sheet do not.
  - From: `components/products/FlashDealBanner.tsx`, `components/Server/product/ProductPhotoSliderWrapper.tsx:111, 316`, `components/Cart/AddToCart/ExtraInfoArea.tsx:191`
  - To: `SCR/ProductPage.tsx:329` or `:1807`. The countdown exists: `flashLeft`, `SCR/ListingParts.tsx:889`.
  - Why: lost. Needs: the owner confirms the place.
- [x] **6.3 Real product labels** — MISSING · S · high
  - Missing: `label_names` is never read. Every product shows the fixed words "Best price" and "Best sell last week".
  - From: `components/Server/product/ProductFeaturesWrapper.tsx:10`
  - To: `SCR/ProductPage.tsx:1807-1816`, `components/Product/productView.ts`. The listing card already reads them (`D1/listingData.ts:186`).
  - Why: A-33 and S7c-4. Needs: nothing.
- [x] **6.4 Pack info (pieces and unit)** — MISSING · S · high
  - Missing: the shopper learns how many pieces the pack holds only in the bag.
  - From: `components/Server/product/ProductPackInfoWrapper.tsx`, `components/products/packInfo.tsx`, `components/Cart/AddToCart/Card.tsx:133`
  - To: `SCR/ProductPage.tsx:1768-1789`, the buy sheet, and `buyProduct` in `components/Product/ProductPageContent.tsx:103`
  - Why: lost. Needs: one text line.
- [x] **6.5 Reviews: full list, filters and full text** — PARTIAL · M · high
  - Missing: a long review is cut at 2 lines and cannot be opened. No sheet and no filter.
  - From: `components/Server/product/ProductBuyersComment/BuyersCommentTopBar.tsx`, `components/products/BuyersCommentModal.tsx:75, 139`
  - To: `SCR/ProductPage.tsx:1060, 1278`
  - Why: S7c-8. Needs: design. Opening the full text needs very little.
- [x] **6.6 Reviews: translate, edit and delete** — PARTIAL · M · high
  - Missing: translate and delete exist nowhere. Edit works only from the order page.
  - From, in `components/Server/product/ProductBuyersComment/`: `BuyersCommentMenu.tsx:37-69`, `RatingCommentOptions.tsx`, `ProductBuyersCommentList.tsx:99, 143`
  - To: `SCR/ProductPage.tsx:1185` (`ReviewCard`)
  - Why: S7c-8. Needs: a place for the menu.
- [x] **6.7 Questions: full list, filters, translate, edit and delete** — MISSING · M · medium
  - Also missing: "Waiting Seller Reply..." on a question with no answer.
  - From, in `components/Server/product/ProductFAQSection/`: `FaqSectionModal.tsx:86`, `FaqItemOptions.tsx`, `FaqItemComponent.tsx:257`, `FaqQuestionsList.tsx:115, 160`
  - To: `SCR/ProductPage.tsx:1219, 1445`
  - Why: S7c-8, S7c-6. Needs: design.
- [x] **6.8 Delivery statistics sheet** — MISSING · M · medium
  - Missing: how many orders came in 1 to 10 days, the shipping company, the promises, and the event `delivery_stats_viewed`.
  - From: `components/products/ExpectedDeleiveryModal.tsx`, `GetProductDeliveryTimes` in `services/products.ts` (`/web/product/delivery_times/<id>`)
  - To: `SCR/ProductPage.tsx:899`
  - Why: S7c-8. Needs: design.
- [x] **6.9 Product stories** — MISSING · M · medium
  - From: `components/Server/product/ProductStoriesWrapper.tsx`, `components/products/ProductStories.tsx`, `GetProductStoriesData` (`serverRequests/product.tsx:579`)
  - To: `SCR/ProductPage.tsx`, between lines 1856 and 1864
  - Why: A-33. Needs: design.
- [x] **6.10 Rating sheet (how many gave each star)** — MISSING · S · medium
  - From: `components/products/ProductGeneralProperties.tsx:50-52`, `components/products/GeneralPropertiesModal.tsx`
  - To: `SCR/ProductPage.tsx:677`
  - Why: S7c-8. Needs: design. The data is already read.
- [x] **6.11 Sizes on the page, and the `?size=` link** — PARTIAL · S · medium
  - Missing: the size chips. A link with `?size=` does not pick the size.
  - From: `components/Server/product/ProductSizesWrapper.tsx`, `components/Server/product/SizeItemWrapper.tsx:17`, `components/Cart/AddToCart/AddToCartComponent.tsx:216, 268`
  - To: `SCR/ProductPage.tsx:1835`, `SCR/ProductBuy.tsx:1685`, `SCR/AppProduct.tsx:217`
  - Why: A-33 for the chips; the link was lost. Needs: design for the chips; nothing for the link.
- [x] **6.12 Bag button in the product header** — PARTIAL · S · medium
  - Missing: the product page has no tab bar, so a shopper who only looks has no way to the bag.
  - From: `components/products/ProductBackButton.tsx:75`, `components/products/ProductCartHeader.tsx:20`
  - To: `SCR/ProductPage.tsx:194`
  - Why: lost. Needs: design.
- [x] **6.13 Share when the product is already in the bag** — PARTIAL · S · medium
  - From: `components/Server/product/ProductFooter.tsx/ProductShareButton.tsx`
  - To: `SCR/ProductBuy.tsx:686, 1851`, or a row in `components/products/MoreOptionsSection.tsx`
  - Why: lost. Needs: the owner picks the place.
- [x] **6.14 Price and stock alert bells** — SOON · S · medium
  - Missing: both bells say "Soon available". The real alerts work in the More sheet.
  - From: `components/products/MoreOptionsSection.tsx`
  - To: `SCR/AppProduct.tsx:410`
  - Why: S7c-3. Needs: nothing.
- [x] **6.15 Question count on the comment button** — PARTIAL · S · low
  - From: `components/Server/product/ProductFooter.tsx/ProductCommentButton.tsx:21`, `components/products/ExtendedAreaInfo.tsx:59`
  - To: `SCR/AppProduct.tsx:488`
  - Why: S7d-9. Needs: nothing.
- [x] **6.16 More than one video in the small card** — PARTIAL · S · low
  - From: `components/products/ProductVideo.tsx`
  - To: `SCR/ProductPage.tsx:283`, `SCR/AppProduct.tsx:94`
  - Why: lost. Needs: nothing.
- [x] **6.17 Icons in the product information** — PARTIAL · S · low
  - Closed 2026-12-24: the owner leaves it out. Nothing was built.
  - From: `components/Server/product/ProductDescriptorsWrapper.tsx:22, 39-45`
  - To: `components/Product/productView.ts:129`
  - Why: lost. Needs: an owner answer.
- [x] **6.18 "Last N" and "Sale N %" under a colour** — PARTIAL · S · low
  - From: `components/Cart/AddToCart/ColorSelect.tsx:124-150`
  - To: `SCR/ProductBuy.tsx:1587`
  - Why: lost. Needs: design.
- [x] **6.19 "Prices may change at any moment" tip** — MISSING · S · low
  - From: `components/Server/product/ProductPrices/ProductPricesWrapper.tsx:47-80`
  - To: `SCR/ProductBuy.tsx:622` (the icon is there, but has no tap)
  - Why: lost. Needs: nothing.
- [x] **6.20 "Only This Piece" mark** — MISSING · S · low
  - Closed 2026-12-24: not needed (owner).
  - It is fixed text with no data on `development` too.
  - From: `components/products/ProductImageIndicator.tsx`
  - To: `SCR/ProductPage.tsx:329`
  - Why: A-33. Needs: an owner answer.
- [x] **6.21 Virtual try-on button** — MISSING · L · low
  - Closed 2026-12-24: not needed (owner).
  - It is not real on `development`: it waits 3 seconds and shows the same photo.
  - From: `components/products/TryOnModal.tsx:141-147`
  - To: `SCR/ProductPage.tsx:329`
  - Why: A-33. Needs: a real service first.

- [x] **6.22 "Touch to inspect" mark on the product photo** — PARTIAL · S · low (new, 2026-12-23)
  - Missing: the small mark that says a photo has parts to look at. The magnifier itself works: a tap on the photo opens it.
  - From: `components/products/ProductTactileBadge.tsx`, `components/Server/product/ProductPhotoSliderWrapper.tsx:302`
  - To: the gallery in `SCR/ProductPage.tsx:372`
  - Why: left for later, no design yet. Needs: a place in the design.

## Batch 7 — Home, listing and search

- [x] **7.1 Add to cart from a listing card** — SOON · M · high
  - Missing: the add mark says "Soon available" on every listing and in the colour sheet.
  - From: `components/ServerWrapper/ProductWrapper/ProductButtonWrapper.tsx:29-40`, `components/ServerWrapper/ProductWrapper/ProductColorsCards.tsx:169`
  - To: `SCR/AppListing.tsx:350`, `SCR/StorePage.tsx:875, 1073`
  - Why: S7b-1, "until D-45". The buy bar is now built (`SCR/AppProductBuy.tsx:55`), so the reason may be over. Needs: an owner answer (open the buy sheet, or go to the product).
- [x] **7.2 Home rows: Featured, Flash Deals, Recommended** — MISSING · L · high
  - Missing: the three rows and the `recommended` event. The pages `/featured` and `/flashDeals` work, but only the "not found" page links to them. Two links are a size S first step.
  - From: `components/ServerWrapper/FeaturedProduct.tsx`, `components/ServerWrapper/FlashDealsProduct.tsx`, `components/ServerWrapper/RecommendedWrapper.tsx`, `components/Server/FeatureProducts.tsx`, `components/Server/FlashDealsProducts.tsx`, `components/Server/RecomendedProducts.tsx`, `serverRequests/recommendations.ts`
  - To: `SCR/AppHomeView.tsx:61`, `SCR/HomeSections.tsx:1187`
  - Why: S7-1. Needs: design.
- [x] **7.3 Old price, video and verified brand on the card** — PARTIAL · M · high
  - Missing: the old price crossed out (so no discount shows), the product video, the verified mark and the orange border. A product with only a video shows a grey box.
  - From: `components/products/ProductCard/index.tsx:224-260, 380, 412`
  - To: `SCR/ListingParts.tsx:277, 289, 572`, `StoreCard` in `D1/listingData.ts:55`
  - Why: S7b-2, S7b-4. Needs: design.
- [x] **7.4 Bar of active filters, with "clear all"** — MISSING · M · high
  - From: `components/Server/FilterList.tsx:146, 408, 442`
  - To: `SCR/StorePage.tsx:1018-1025`; `getClearFiltersHref` is ready in `components/Listing/ListingEmpty.tsx:12`
  - Why: S7b-7. Needs: design.
- [x] **7.5 Quick filter rows on the page** — PARTIAL · M · medium
  - Missing: brands, colours, prices, sizes and sub-categories with one tap. The category tiles show no picked mark.
  - From: `components/Server/FilterList.tsx:60-122`, `components/ListingPage/FilterItem.tsx`
  - To: `SCR/StorePage.tsx:605`, `D1/listingData.ts:252`
  - Why: S7b-7. Needs: design.
- [x] **7.6 "AI" mark on products found by meaning** — MISSING · S · medium
  - From, commits `1eef8cee4`, `a16e298a3`, `510571234`: `components/products/MeaningBadge.tsx`, `services/elastic/elasticSearch.ts:735`, `serverRequests/Search.tsx:170`, `utils/listing/normalizeListingProduct.ts:48`
  - To: `SCR/StorePage.tsx:781`, `D1/listingData.ts:166`, `components/Home/Search/Results/ProductItem.tsx`, and the field `found_by_meaning` in the data files
  - Why: left for later, no design yet. Needs: design.
- [x] **7.7 Search by meaning inside the search page** — DONE 2026-12-23 (always on, owner 2026-12-21)
  - Missing: the search page finds by words only. The listing after it already uses meaning.
  - From: `components/Home/Search/SearchIcon.tsx:44, 85, 283, 451, 827-850` (part of commit `c391e177f`)
  - To: `components/Home/Search/useSearch.ts:216, 362`
  - Why: left for later. Needs: an owner answer (a switch, or always on).
- [x] **7.8 Boutique card on Home: banners, description, product photos** — PARTIAL · M · medium
  - From: `components/ServerWrapper/BoutiqueWrapper.tsx:17-155`, `components/Home/OfferWidgets/BoutiqueElement.tsx`
  - To: `D1/homeData.ts:56`, `SCR/HomeSections.tsx:498`
  - Why: S7-1. Needs: design.
- [x] **7.9 Banner photos on the boutique page** — PARTIAL · S · medium
  - From: `components/Listing/BoutiqueHeader.tsx:26-128`, `components/clientWrapper/filtersPage/BoutiquePhotoSliderWrapper.tsx`
  - To: `SCR/StorePage.tsx:1000`, `components/Listing/FiltersPageContent.tsx:445`
  - Why: S7b-6. Needs: design.
- [x] **7.10 Open the product from the colour sheet** — PARTIAL · S · low
  - Closed 2026-12-24: the owner leaves it out. Nothing was built.
  - Missing: a tap only picks the colour. One more tap on the card opens the product.
  - From: `components/ServerWrapper/ProductWrapper/ProductColorsCards.tsx:33-44`
  - To: `SCR/ListingColorSheet.tsx:145`, `SCR/StorePage.tsx:1072`
  - Why: no decision found. Needs: an owner answer.

## Batch 8 — Orders and account: the rest

- [x] **8.1 Confirm a colour or size change with photos and names** — PARTIAL · S · medium
  - From: `components/setting/orders/confirmations/ChangeOrderItemConfirmWindow.tsx:43, 109-157, 285-314`
  - To: `SCR/AppOrderDetail.tsx:593-604`, `SCR/OrderFormSheets.tsx:630`
  - Why: lost. Needs: design for the photos; nothing for the name.
- [x] **8.2 Address change on an order: edit, and see who receives it** — PARTIAL · S · medium
  - From: `components/Orders/ChangeAddressWidget.tsx:204, 256, 319, 394`, `components/Orders/ConfirmAddressModal.tsx:308`
  - To: `SCR/AppOrderDetail.tsx:741`, `SCR/CartAddressSheet.tsx`
  - Why: lost. Needs: an edit mark. Do it with 2.6.
- [x] **8.3 See the products and money before confirming a return** — PARTIAL · S/M · medium
  - From: `components/setting/orders/confirmations/OrderItemReturnConfirmationWindow.tsx:80, 344-399`
  - To: `SCR/AppOrderDetail.tsx:562-590`
  - Why: lost. Needs: design.
- [x] **8.4 Price and pack details on an order** — PARTIAL · M · medium
  - Missing: the old price, the amount and expected date of each pack, the full address and its type, the status word, and the icon of the real payment method. A cancelled order still shows an expected date.
  - From: `components/setting/orders/OrderDetailsWrapper.tsx:1405`; in `components/settings/cards/`: `OrderExpectedDeliveryCard.tsx:219`, `OrderStatusCard.tsx`, `OrderInvoiceCard.tsx:148`
  - To: `D1/orderView.ts:418-500`, `SCR/OrderDetailView.tsx:280-560`
  - Why: partly FR-9 and CL-2; the rest was lost. Needs: small design choices.
- [x] **8.5 Visible "Chat with delivery worker" button** — PARTIAL · S · medium
  - Missing: it is now only a row in the three-dots menu.
  - From: `components/settings/OrderChatIcon.tsx`
  - To: `SCR/OrderDetailView.tsx`
  - Why: CL-3. Needs: design, if you want it visible.
- [x] **8.6 Return progress steps** — PARTIAL · S/M · low
  - From: `components/Orders/OrderRetailsReturnInfo.tsx:53-58, 240`
  - To: `SCR/OrderReturnPanel.tsx:32-39, 177`
  - Why: lost. Needs: design.
- [x] **8.7 Change the phone number in the profile** — SOON · M · medium
  - Done 2026-12-24 (owner: as development, keep this UI): "Change my Phone Number Request" opens the sign-in's phone and code screens, checks the code with `VerifyOtpForUpdatePhone` and saves with `auth.UpdateProfile`. No new backend.
  - From: `components/setting/profile/PersonalInfoForm.tsx:362-380`, `services/auth.ts:391` (`VerifyOtpForUpdatePhone`)
  - To: `SCR/ClientInfoScreen.tsx:80-88`
  - Why: D-26 / D-27. Needs: backend C-4 for the new request way. The old way needs no backend.
- [x] **8.8 Photo: position, crop and computer camera** — PARTIAL · M · low
  - Missing: the picked file is sent as it is, in full size.
  - From: `components/settings/UploadProfilePhoto.tsx:96, 512`
  - To: `SCR/PhotoScreen.tsx:40-42, 216`
  - Why: the design has no crop step. Needs: design.
- [x] **8.9 Error messages in Personal Info, and removing the e-mail** — PARTIAL · S/M · low
  - From: `components/setting/profile/PersonalInfoForm.tsx:244, 285`
  - To: `SCR/PersonalInfoScreen.tsx:115, 124`
  - Why: lost. Needs: an error line in the design.
- [x] **8.10 QR login and QR scan** — SOON · L · low
  - Done 2026-12-24 (owner: implement): the designed QR sheet shows a real code, and the profile's "Web" mark opens the scan and approve flow. Same services, routes and flag as development (`NEXT_PUBLIC_QR_LOGIN_ENABLED`). The flag is off in `.env.server` on this branch: with it off, both keep saying "Soon available".
  - It is behind a flag on `development` (`NEXT_PUBLIC_QR_LOGIN_ENABLED`). The env files in the repository keep it off.
  - From: `components/Login/Enhanced/screens/QrLoginScreen.tsx`, the `Qr*` files in `components/Login`, `services/qrLogin/index.ts`
  - To: `NewLoginDesign/QrBottomSheet.tsx:196`, `NewLoginDesign/NewLoginWidget.tsx:702`, `SCR/ProfileScreen.tsx`
  - Why: A-23, A-28, D-22. Needs: backend G-1, and a design for the profile part.
- [x] **8.11 Second phone in the profile** — MISSING · S · low
  - Closed 2026-12-24: the owner leaves it out. Nothing was built.
  - From: `components/setting/profile/PersonalInfoForm.tsx:38, 99, 126`
  - To: `SCR/PersonalInfoScreen.tsx`
  - Why: D-26 / D-27 (dropped). Needs: an owner answer.
- [x] **8.12 Two help texts** — MISSING · S · low
  - Closed 2026-12-24: the other half ("Why We Know You?") is not needed (owner).
  - Half done 2026-12-23: the SMS help is on the code step. "Why We Know You?" waits for the guest entry of 3.4.
  - "Why We Know You?" for a guest, and "SMS delivery can take up to a minute" on the code step.
  - From: `components/Home/UserNavTopSection.tsx:200-225`, `components/Login/Enhanced/screens/EnterPinScreen.tsx:216-217`
  - To: the guest entry of 3.4, `NewLoginDesign/NewEnterPinScreen.tsx:230`
  - Why: lost. Needs: design.

---

## Not in a batch: decided to stay out

| What | Decision |
|---|---|
| **The real wallet**: live balances, statement on scroll, receipts, hide balance, frozen wallet, legal name, trusted devices, PIN, RDB link, top-up, cash-out, ways to pay, wallet pushes, the `Idempotency-Key` support in `utils/fetchData.ts` and `app/api/proxy/route.ts`, its docs and tester guide, and commit `1e546316c` (the day beside an Arabic month) | Stays on `development` only (owner, 2026-12-10). `ui-migrations` shows the sample wallet (A-17). |
| Deploy on push: `.github/workflows/deploy-storefront.yml`, `deploy/server-deploy-storefront.sh`, its part of `docs/server-deploy.md`, and the removal of `deploy.yml` (`de402689d`, `f24b57fc9`) | Protected path. They arrive when the branches merge. |
| Stories tab inside the chat | Dropped (S6-6). |
| Orders: fixed tabs with no counts, Hidden Orders as a sheet, pickup says "Soon available" | FR-4, FR-5, FR-24, FR-16 |
| Bank Cards page, Navigation demo page, login splash step, "Report a review", size guide tabs | Empty, a demo, or dead on `development` too. Nothing to move. |

**The wallet and the launch:** shoppers on `ui-migrations` see sample balances, and the wallet is also the only way to
pay at checkout (see 2.1 and 2.2). One of the two must change before this branch goes live.

## Sample or fixed text that shoppers see on `ui-migrations`

These are not missing features. Decide about them before launch.

| Text | Place |
|---|---|
| Sample balances and history in the wallet | `components/DemoApp/demoWallet.ts` (A-17) |
| AI review summary, its stars and "110k" likes, also on a product with no reviews | `SCR/ProductPage.tsx:98, 1168` (S7c-4) |
| "Best price" and "Best sell" on every product and cart item | `SCR/ProductPage.tsx:1807, 1816` (S7c-4, S7d-8) |
| "in 6 hours shipping … 30 minute" | `SCR/ProductPage.tsx:1825` |

## Commits that are only on `development`

`git log ui-migrations..development` shows 38 commits. Most fixes were cherry-picked on 2026-12-16, so git still lists
them, but they are already here. Still missing from these commits: 2.7, 7.6, 7.7, the real wallet and the deploy workflows.

## Same on both branches

- Seller dashboard: no feature difference (only the look of the loading skeleton).
- Order write actions: cancel, return, change, report, hide and rate send the same requests. Only 3.6 differs.
- Login steps, session expired, start flow, notification settings, become a seller, checklist.
- Search history, trending, voice, photo search, sorting, SEO data, sitemaps, landing page.
- Home stories: row, viewer, add, delete and report.

## Still to check (reading code was not enough)

| Question | How to settle it |
|---|---|
| 1.3: does a guest who taps "Later" really go round in a loop? | Open `/sy-en/cart/checkout` as a guest and tap "Later". |
| 4.1: does the backend send the delivery worker's `mobile_phone`? | Read one real `get-recipient` answer. |
| 4.1: can the delivery worker's chat show in the normal chat list? `development` filters it out. | Open an order chat, then the chat list. |
| 4.2: does the chat backend fill `duration_in_seconds` for voice notes? | Read one real voice message. |
| Product delivery date: `ui-migrations` reads `shipping_days` from another record than `development` (`components/Product/ProductPageContent.tsx:191`). If it is empty there, the date is too early. | Compare both answers for one product with `shipping_days` above 0. |
| 8.1: is `color_option` a name or a code? | Read one real product. |
| 2.5: how many products have a luck price? | One count in Elasticsearch. |
| 3.1: how many listings have more than 10 brands, colours or sizes? | One query in Elasticsearch. |
| 3.12: which countries have no border data? | One request per country to `/api/addresses/CountryBoundaryByIso/<ISO>`. |
| Is the camera view for return and rating photos cut inside its sheet? | Try it on a phone. |
| After a new address in the order's change sheet: does the backend always send its id? Without it, the new address is not picked. | Add one address on staging. |
| Does the checkout answer have a `receipt_number`? `development` shows it on the success page. | Read one real checkout answer. |
| 8.10: is the QR login flag on for the staging server? | Read the server's env file. |
