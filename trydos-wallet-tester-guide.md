# Tester guide — Trydos wallet on the website

This guide covers **only the Trydos website** (our side). Every step and every
expected result here was checked against the website code on 2026-12-14.

**Not in this guide:** the RDB app, the RDB website and the backend rules
(limits, fees, waiting times). For those, use
`trydos-wallet-tester-scenarios.html` from the backend team.

**The admin panel** is not our code. The section "Admin panel — what you need"
below gives only the admin steps that our cases need. It is copied from the
backend team's guide (2026-12-09). We did not check it in code.

---

## Before you start
**One rule for every refusal:** when the backend refuses an action, the website
shows **the backend's own words** in orange (or in a message sheet with
**Close**). If the backend sends no words, the website shows
`Something went wrong`. So for a refusal, check that a clear message shows and
that nothing else changes. Write down the exact words.

**Capital letters:** text in `code style` is the text the website shows. In
English, most short texts show with a capital on every word. For example,
`Waiting for payment…` shows as "Waiting For Payment…". Long sentences keep
their case. A difference only in capital letters is not a failure.

---

## Admin panel — what you need

Source: the backend team's guide. Get the admin logins from the test lead.

### Where the wallet pages are
- Admin panel (test environment) → side menu **Customer wallet**.
- Each wallet page also has tabs on top: Wallet report, Customer wallets,
  Adjustments, Pending refunds, Cash-in requests, Unallocated receipts,
  Cash-out requests, Reconciliation, Safeguarding, Branches, Methods and
  channels, Pending changes, Settings, Blocklist.
- A green **Ledger on** badge beside the tabs means the wallet is on. A yellow
  **Ledger off** means the whole wallet is off.
- Admin messages show at the top of the page: green = done, red = refused,
  yellow or blue = information.


### Rules for every admin change
1. **Stricter = at once.** A change that makes a rule stricter applies at once
   (switch off, lower a maximum, raise a minimum).
2. **Looser = waits.** A change that makes a rule looser waits on
   **Pending changes** until a **second admin** (Admin B) applies it. The
   admin sees `The change waits for a second admin.` and a yellow banner.
3. **Fees always wait** for the second admin, even a lower fee.
4. **The admin who made a change can never approve it.**
5. **Changes reach the website within 30 seconds.** Wait 30 seconds, then
   **reload the page** (the backend guide says "pull to refresh"; that is for
   the phone app).
6. **Put every change back** at the end of the case. A looser value needs
   Admin B.
7. **Warn all testers** before you switch the whole wallet off. It stops the
   wallet for everyone.

### Admin steps for our cases
| Our case | In the admin panel | Who |
|---|---|---|
| W-04 wallet off | **Settings** → "wallet ledger" off. Turning it on again waits for Admin B. | A, then B |
| W-05, W-07 check the numbers | **Customer wallets** → the customer → **Balances**: Balance, Held, Uncleared, Available, Available for cash-out. They must equal the website. | C |
| W-09 statement | **Customer wallets** → the customer → **Statement**. Same lines as the website. | C |
| W-23 top-up not updating | **Cash-in requests** → the top-up → **Check with RDB now**. | A |
| W-26 top-up refused | **Settings** → cash-in switch off (at once). Or lower the USD maximum of "From my RDB" in **Methods and channels**. | A |
| W-31 WhatsApp code | **Methods and channels** → RDB → "To my RDB" → USD row → "code above amount" = 1 (at once). | A |
| W-32 approval | Same row → approval threshold = 1 (at once). Clearing the value waits for Admin B. | A |
| W-32 approve | **Cash-out requests** → the waiting request (yellow, on top) → **Approve** → confirm. | B |
| W-33 reject | **Cash-out requests** → the waiting request → type a reason (3 or more characters) → **Reject**. | B |
| W-35 ways to pay | **Methods and channels**: channel limits, fee, status. A way set to `coming_soon` shows `Soon available` on the website. Change a test method, never RDB itself: disabling RDB stops every RDB channel. | A, then B |
| W-39 name checked by Trydos | **Customer wallets** → the customer → **Profile** → new name and a reason (10 or more characters) → **Change**. The website then shows Status `Checked by Trydos`. A new 72-hour cash-out wait starts. | A |
| Give a test account money | Admin A: the customer's page → **Propose an adjustment** (credit). Admin B: **Adjustments** → **Approve**. The website then shows an `Adjustment` line. | A, then B |

### Extra refusals to try on the website
In each one, the website must show the backend's words. Check that no money
moves.

| Admin action | Then on the website | Backend words (from their guide) |
|---|---|---|
| **Customer wallets** → the customer → **Freeze** (reason 10 or more characters). Unfreeze needs Admin B. | Open the wallet, try a top-up, a cash-out and a wallet order. | The card is grey, the balance stays, and a dashed box says why. The top-up works. A tap on **Cash Out** shows the reason. Wallet order: `Your wallet cannot pay for orders right now.` |
| **Blocklist** → add type "customer" with the customer's ID | Try a top-up and a cash-out | `The wallet cannot move money for this account.` |
| **Settings** → "payout API paused" on | Try a cash-out | `Cash-out to RDB is paused for now. Please try again later.` |
| **Methods and channels** → "From my RDB" → status disabled | Try a top-up | `This way to move money is not available right now.` |

---

## 1. Open the wallet

**Where:** `/sy-en/settings` → the **Trydos Wallet** card. The wallet page is
`/sy-en/settings/wallet`.

### W-01 · Signed in and verified · High
1. Sign in. Open **Settings**. Tap **Trydos Wallet**.
   **Expect:** the wallet page opens. The site's top bar is hidden.
2. Look at the top of the page.
   **Expect:** "Your Total Balance" and one purple card per currency the
   backend returns (today: USD).

### W-02 · Guest (not signed in) · High
1. Sign out. Open **Settings**.
   **Expect:** the **Trydos Wallet** card looks faded.
2. Tap **Trydos Wallet**.
   **Expect:** the login opens. The wallet does not open.
3. Open `/sy-en/settings/wallet` directly.
   **Expect:** the login opens over the page. No wallet card shows.
4. Close the login without signing in.
   **Expect:** the site goes back to **Settings**.
5. Open the page again and sign in with a verified phone.
   **Expect:** the wallet shows without a reload.

#
### W-04 · Wallet switched off by the backend · Medium
Admin: Admin A sets **Settings** → "wallet ledger" off. Warn all testers
first. Turning it on again needs Admin B.
1. Wait 30 seconds. Open the wallet page.
   **Expect:** an orange note under "Your Total Balance" with the backend's
   words (or `The wallet is not available right now`). No balance card shows.

---

## 2. Balance cards and statement

### W-05 · Card shows the money you can spend · High
1. Open the wallet. Read the amount on the USD card.
   **Expect:** the amount has 2 decimals and commas for thousands
   (for example `1,234.50`). Ask the backend team for the "available to spend"
   value and compare. They must be the same.

### W-06 · Grow a card · Medium
1. Tap the USD card.
   **Expect:** the card grows to full width. It shows **Cash In**,
   **Cash Out** and a QR mark. Dots show under the cards. The list title
   changes to the USD list.
2. Tap the grown card again.
   **Expect:** it goes back to the small size.
3. Grow the card again, then tap the back arrow.
   **Expect:** the card goes back to small. The page stays open.
4. Tap the back arrow again.
   **Expect:** the site goes to **Settings**.

### W-07 · Statement lines · High
1. Look at the list under the cards.
   **Expect:** lines are newest first. Each line has a title, a date, an
   amount, and an arrow (down = money in, up = money out). A money-out amount
   starts with `-`. A money-in amount has no sign. The list does not show the
   balance after each line. This is the design, not a bug. A line for an order
   shows the order number (`#5120`).
2. Find a line for money that is still clearing (for example, a top-up paid by
   an RDB account that is not linked).
   **Expect:** the line is grey and shows `Waiting Due in` with a time and a
   date.

### W-08 · The list loads on scroll · Medium
1. Use an account with more than 20 lines. Scroll down.
   **Expect:** the next lines load before you reach the end. There is no
   button. No line shows twice.
2. Scroll to the end, with an account that has lines from the old wallet.
   **Expect:** the old lines come after the new lines. Then the settings rows
   show (Ways to pay, Cash-out history, and so on).

### W-08b · Hide the balance · Medium
1. Tap the eye beside "Your Total Balance".
   **Expect:** every card shows `*****`. The eye is now open.
2. Reload the page.
   **Expect:** the stars are still there.
3. Tap the eye again.
   **Expect:** the balances show. The eye is crossed again.

### W-09 · Receipt of a line · Medium
1. Tap any statement line.
   **Expect:** the receipt opens with the date, the amount and the type.
   Fields the backend does not send (number, reference, sender, receiver)
   are **empty**. This is expected.

### W-10 · Wallet Info · Medium
1. Grow the USD card. Tap the QR mark.
   **Expect:** Wallet Info opens. It shows your masked legal name, your Trydos
   client ID, your masked phone and a QR code.
2. Tap the eye beside the name.
   **Expect:** the full legal name shows. Tap again: it is masked again.
3. Tap **copy**.
   **Expect:** your client ID is copied. Paste it somewhere to check.
4. Tap **share** on a phone.
   **Expect:** the phone's share menu opens with your client ID.
5. Tap **share** on a desktop browser.
   **Expect:** if the browser has a share window (for example Edge or Chrome
   on Windows, Safari on Mac), it opens with your client ID. If the browser
   has none (for example Firefox), the website copies your client ID and
   shows `Copied` above the buttons for about 2 seconds. Paste it somewhere
   to check. Write down the browser and what you saw.

---

## 3. First use: legal name, trusted device, PIN

> **Important: the legal name must match RDB.** To link RDB, the legal name
> you save in Trydos must be **the same name as the identity (KYC) name of
> the RDB account**. Write it exactly as RDB has it. The legal name locks
> once saved. After that, only an admin can change it (admin panel →
> **Customer wallets** → the customer → **Profile**).

The website asks for these steps the first time you link RDB, cash out or
change the PIN. Start with an account that has no legal name and no trusted
device on this browser.

### W-11 · Safety rules sheet · High
1. Scroll to the settings rows. Open **My rdb account → Link my rdb account**.
   **Expect:** a sheet titled `Your transactions are safe` with three rules:
   `Your legal name`, `Trust this device` (`You can trust 2 devices.`) and
   `Cash-out opens 72 hours later`.
2. Tap **I disagree & cancel**.
   **Expect:** the sheet closes. Nothing is saved.

### W-12 · Save the legal name · High
1. Open the rules sheet again. Tap **I agree**.
   **Expect:** the `Your legal name` step, with the field
   `Full name (Exact ID)` and the orange note
   `Write your full name exactly as it is on your ID. You cannot change it later.`
2. Type one word only.
   **Expect:** **Save** stays disabled.
3. Type two or more words. Tap **Save**.
   **Expect:** the sheet moves to `Trust this device`.
4. Repeat on a new account with a name the backend refuses (for example
   digits).
   **Expect:** the backend's words show in orange. The sheet stays on the name.

### W-13 · Trust this device · High
1. On `Trust this device`, tap **Send code**.
   **Expect:** six code boxes, with
   `enter verification code sent to your WhatsApp`. A WhatsApp message arrives.
2. Type a wrong code.
   **Expect:** the boxes clear and show as wrong. The backend's words show.
3. Type the right code.
   **Expect:** `This device is trusted` and
   `For your safety, cash out opens on {date}.` with a date 72 hours later.
4. Tap **Continue**.
   **Expect:** the flow goes on to the PIN step (W-15).

### W-14 · Device limit (2 devices) · Medium
1. Use an account that already has 2 trusted devices. Start W-13 on a new
   browser and tap **Send code**.
   **Expect:** the `Your devices` list, with the backend's words in orange.
   Each device has **- Remove**.
2. Tap **- Remove** on one device.
   **Expect:** the device leaves the list. The sheet goes back to
   **Send code**.

### W-15 · Create the PIN · High
Use an account that has no PIN yet.
1. Reach the PIN step (from W-13, or by **Link my rdb account** with the name
   and the device done).
   **Expect:** a grey skeleton, then `Enter your PIN` with six boxes.
2. Type any 6 digits.
   **Expect:** the backend answers that no PIN is set. The website then moves
   to `Create your PIN`, with
   `6 digits that are not easy to guess.`
3. Type a new PIN. Then type a **different** PIN at `Enter your PIN again`.
   **Expect:** `The two PINs are not the same`. The sheet goes back to
   `Create your PIN`.
4. Type the same PIN twice.
   **Expect:** the action goes on by itself (the link starts).

### W-16 · Wrong PIN · High
1. Start any action that asks for the PIN. Type a wrong PIN.
   **Expect:** the boxes clear. The backend's words show. You can type again.
2. Keep typing wrong PINs until the backend locks the PIN.
   **Expect:** the backend's lock message shows. The action does not go on.

### W-17 · Forgot your PIN · High
1. On `Enter your PIN`, tap **Forgot your PIN?**.
   **Expect:** six boxes with
   `enter verification code sent to your WhatsApp`.
2. Type the WhatsApp code.
   **Expect:** `Enter a new PIN`.
3. Type a new PIN.
   **Expect:** the action goes on with the new PIN.
4. Repeat with a wrong WhatsApp code.
   **Expect:** the website does not check the code at once. It still moves
   to `Enter a new PIN`. After you type the new PIN, the backend's words show
   and the sheet goes back to the code boxes.

---

## 4. Link the RDB account

**Where:** the settings row **My rdb account**.

> **Before you link:** the Trydos legal name must be the same as the RDB
> account's identity (KYC) name (see section 3). The RDB account must also
> use the same phone number. The backend compares the two names after you
> approve in RDB. Its guide says (marked "to confirm"):
> - **Same name:** linked normally.
> - **Name matches only in part** (for example "Ahmad Omar" and
>   "Ahmad Khaled Ali"): linked, but each cash-out to it is limited to 100,
>   and to 200 a day.
> - **Different name:** Trydos removes the link right after the approval.
>   The website may still show `Your rdb account is linked`. After the push
>   arrives, or after you reload the page, **My rdb account** shows
>   `Link your rdb account`.

### W-18 · Start a link · High
1. Open **My rdb account** with no link.
   **Expect:** `Link your rdb account`, with
   `The code works for 10 minutes.` and the note about the RDB passcode and
   the same phone number. Buttons **Link my rdb account** and **Cancel**.
2. Tap **Link my rdb account**. Finish the setup and the PIN if asked.
   **Expect:** a QR, `Within mm:ss minutes` counting down, a `Link code`,
   and `Open the rdb app on this phone, or scan the code with it.`
3. On a phone, tap **Open the rdb app**.
   **Expect:** the RDB app opens on the approval.
4. Look for **Open the rdb website**.
   **Expect:** it shows only when the backend sends a website link. Ask the
   backend team whether they send one now. When it shows, a tap opens the RDB
   website in a new tab, and this sheet stays open.

### W-19 · Approve in RDB · High
1. With the link screen open, approve the link in the RDB app.
   **Expect:** within about 4 seconds, with no tap, the sheet changes to
   `Account name` (masked), an empty `rdb client ID`,
   `Your rdb account is linked`, and **- Remove link**.
2. Look under the account name.
   **Expect:** while the first cash-out date is still in the future, the
   orange note `Cash out to rdb opens on {date}`.

### W-20 · Request ends without approval · High
1. Start a link. Decline it in RDB, or wait until the time ends.
   **Expect:** within about 4 seconds the sheet goes back to the start, with
   `The request ended. Please try again.`

### W-21 · Remove the link · High
1. With an active link, tap **- Remove link**.
   **Expect:** the sheet goes back to `Link your rdb account`.

---

## 5. Top-up from RDB

**Where:** grow the USD card → **Cash In** → the **trydos | rdb** card.

### W-22 · The top-up form · High
1. Open the form.
   **Expect:** it opens on the **From My rdb** tab. The rows show your
   masked phone and masked name. `rdb client ID` is **empty** (the backend
   sends none).
2. Tap the **Cash Deposit** tab.
   **Expect:** `Soon available`.
3. Go back to **From My rdb**. Leave the amount empty, or type `0`. Tap
   **Connect & request from your rdb**.
   **Expect:** nothing happens. Only an amount above 0 starts a top-up.

### W-23 · Start and pay a top-up · High
1. Type `1`. Tap **Connect & request from your rdb**.
   **Expect:** a sheet with a QR, `Deposit 1.00 USD`,
   `Within mm:ss minutes`, a `Request code`, the amount, Status
   `Waiting for payment…`, the note
   `Type this code in the rdb app, or scan it.`, **Open the rdb app**,
   **copy** and **Cancel**.
2. Tap **copy**.
   **Expect:** the request code is copied.
3. Pay the code in the RDB app.
   **Expect:** within about 4 seconds the sheet changes to the receipt by
   itself. The balance and the statement update.

### W-24 · Cancel a top-up · High
1. Start a top-up. Tap **Cancel**.
   **Expect:** Status `Cancelled` in orange, and a **Done** button.
2. Tap **Done**.
   **Expect:** the sheet closes. The balance has not changed.

### W-25 · Top-up expires · Medium
1. Start a top-up and do not pay. Wait until the time ends.
   **Expect:** Status `Expired, not paid` in orange, and **Done**.

### W-26 · Top-up refused by the backend · Medium
Admin (one of these): Admin A sets **Settings** → cash-in switch off, or lowers
the USD maximum of "From my RDB" in **Methods and channels**.
1. Wait 30 seconds. Start a top-up. With a lower maximum, use an amount above
   it. (With no admin change: close a waiting top-up's sheet without
   **Cancel**, then start a new one.)
   **Expect:** a message sheet with the backend's words and **Close**. No
   code sheet opens.

### W-27 · Double tap · Medium
1. Type an amount. Tap **Connect & request from your rdb** twice fast.
   **Expect:** only one top-up starts.

---

## 6. Cash-out to RDB

**Where:** grow the USD card → **Cash Out** → the **trydos | rdb** card.

### W-28 · The cash-out form · High
1. Open the form.
   **Expect:** it opens on the **To My rdb** tab. `Available` shows the
   money you can cash out. It can be less than the card amount.
2. Tap the **Cash Withdrawal** tab.
   **Expect:** `Soon available`.
3. Go back to **To My rdb**. Type an amount above `Available`.
   **Expect:** `Your Balance is insufficient`. No **Withdrawal To rdb**
   button.
4. Type `1` and close the keypad.
   **Expect:** **Withdrawal To rdb** shows.

### W-29 · Cash-out with no link · High
1. Remove the RDB link (W-21). Try a cash-out of `1`.
   **Expect:** the RDB link sheet opens. No cash-out starts.

### W-30 · Link too new · High
1. Link RDB (W-19). Try a cash-out at once.
   **Expect:** a message sheet with `Cash out to rdb opens on {date}`.

### W-31 · Cash out 1 USD · High
Use an account where the link and the device are old enough. To see the
WhatsApp code step, Admin A sets **Methods and channels** → RDB →
"To my RDB" → USD row → "code above amount" = 1 first.
1. Type `1`. Tap **Withdrawal To rdb**. Type your PIN.
   **Expect:** if the backend asks for it, also
   `enter verification code sent to your WhatsApp`. Then the status sheet
   shows `Account name`, the amount and a `Reference`.
2. Wait.
   **Expect:** the status shows `Sending…` (and maybe `Processing…`). When
   RDB pays, the receipt opens by itself, with RDB's receipt number. The
   balance updates.

### W-32 · Cash-out waits for approval · High
Admin: Admin A sets **Methods and channels** → RDB → "To my RDB" → USD row →
approval threshold = 1. Put it back at the end (clearing it needs Admin B).
1. Cash out `2`.
   **Expect:** `Waiting for approval` and **Cancel**. A countdown shows too
   when the backend sends an end time.
2. Tap **Cancel**.
   **Expect:** `Not sent, the money is back in your wallet` in orange, and
   **Done**. The balance is back.
3. Cash out `2` again. Keep the status sheet open. Admin B opens
   **Cash-out requests** → the waiting request → **Approve** → confirms.
   **Expect:** within about 3 seconds the status changes to `Sending…`. When
   RDB pays, the receipt opens by itself.

### W-33 · Cash-out not paid · Medium
1. Keep the status sheet of a waiting cash-out open (see W-32). Admin B opens
   **Cash-out requests** → the request → types a reason (3 or more
   characters) → **Reject**.
   **Expect:** within about 3 seconds the sheet shows
   `Not sent, the money is back in your wallet` and **Done**.

### W-34 · Double tap on Withdrawal To rdb · High
1. Tap **Withdrawal To rdb** twice fast.
   **Expect:** only one PIN step and one cash-out. Check **Cash-out
   history**.

---

## 7. Wallet settings pages

**Where:** under the statement. There are 6 rows, with no title.

### W-35 · Ways to pay · Medium
1. Tap **Ways to pay**.
   **Expect:** two tabs, **Cash In** and **Cash Out**, and a grey skeleton until
   the ways show.
   The trydos | rdb card shows `Recommended` when the backend marks it, and a
   line like `1 – 2,000 USD . No commission`.
2. Tap another way's tile.
   **Expect:** the grey card under the tiles shows that way. A way that is not
   open shows `Soon available`. A channel that cannot be used is grey with
   `Soon available`.
3. Switch to the **Cash Out** tab.
   **Expect:** the list reloads for cash-out.

### W-36 · Cash-out history · Medium
1. Tap **Cash-out history** on an account with no cash-outs.
   **Expect:** `No cash-outs yet`.
2. Open it on an account with cash-outs.
   **Expect:** newest first. Each line shows the date, the reference, the
   amount and the state. More load when you scroll.
3. Tap a line that waits for approval.
   **Expect:** its status sheet opens, with **Cancel**.

### W-37 · My devices · Medium
1. Tap **My devices**.
   **Expect:** each device with its name and date. This browser has the tag
   `This device`. A removed one has `Removed`. A device in its first 72 hours
   shows `For your safety, cash out opens on {date}.`
2. Tap **- Remove** on a device.
   **Expect:** the list reloads. The device either shows the `Removed` tag
   with no **- Remove** button, or leaves the list. (It depends on what the
   backend sends back. Write down which one you see.)
3. Open the page on a browser that is not trusted.
   **Expect:** a **Trust this device** button. It starts the setup (W-13).

### W-38 · Change PIN · High
1. Tap **Change PIN**.
   **Expect:** `Enter your current PIN`, then `Enter a new PIN`, then
   `Enter your PIN again`.
2. Type two different new PINs.
   **Expect:** `The two PINs are not the same`. Back to `Enter a new PIN`.
3. Type a wrong current PIN, then a good new PIN twice.
   **Expect:** the backend's words. Back to `Enter your current PIN`.
4. Type the right current PIN, then a too-simple new PIN (for example
   `111111`) twice.
   **Expect:** the backend's words. Back to `Enter a new PIN`.
5. Do it right.
   **Expect:** `Your PIN is changed` and **Done**.
6. Use **Forgot your PIN?** on this page too.
   **Expect:** the link shows only on the `Enter your current PIN` step. Then
   the WhatsApp code, then a new PIN, then `Your PIN is changed`. A wrong
   code shows the backend's words only after you type the new PIN.

### W-39 · My legal name · Medium
1. Tap **My legal name** on an account with no name.
   **Expect:** Status `Not set` and an **Add your legal name** button. The
   button opens the safety rules sheet (W-11). **I agree** then opens the
   name step (W-12).
2. Open it after saving a name.
   **Expect:** the masked name, Status `Written by you`, Script
   `Latin letters` or `Arabic letters`, and your `Trydos client ID`. No
   **Add your legal name** button.
3. Tap the eye beside the name.
   **Expect:** the full name shows.

---

## 8. Pay an order with the Trydos wallet

**Where:** the cart → checkout → **Payment Method**.

### W-40 · Pay in full with the wallet · High
1. Add an item. Go to checkout.
   **Expect:** a **Trydos Wallet** option. It shows only when the backend
   offers it for this order.
2. Tap **Trydos Wallet** twice.
   **Expect:** the first tap chooses it. The second tap removes the choice.
3. Choose **Trydos Wallet** and place the order.
   **Expect:** the order success screen. The wallet pays the **full** amount.
   The wallet statement shows a money-out line `Order Invoice Payment` with
   the order number.

### W-41 · Not enough money · High
1. Use an account with less money than the order. Choose **Trydos Wallet**.
   Place the order.
   **Expect:** a red message with the backend's words. No success screen. The
   balance does not change.

---

## 9. Wallet notifications

Allow notifications for the site before you start.

**Check first with the backend team:** the website shows a wallet push only if
the backend sends wallet pushes to website browsers, not only to the phone
apps. If no push arrives at all, mark these cases **Blocked** and write that
down.

### W-42 · Site open · Medium
1. Keep the site open on any page. Pay a top-up from another device.
   **Expect:** a toast with the backend's text. If the backend sends no text,
   a link push shows `Your RDB account is now linked` or
   `Your RDB account link was removed`, and a failed cash-out shows
   `Not sent, the money is back in your wallet`.
2. Tap the toast.
   **Expect:** the wallet page opens.
3. Keep the wallet page open when a push arrives.
   **Expect:** the balance and the statement update with no reload.

### W-43 · Site closed · Medium
1. Close all tabs of the site. Pay a top-up.
   **Expect:** a system notification from the browser.
2. Tap it.
   **Expect:** the wallet page opens.

---

## 10. Known limits — not bugs

Do not report these. They are known and decided.

- The eye beside "Your Total Balance" does nothing.
- `rdb client ID` is empty in all forms. The backend sends none.
- The **Cash Deposit** and **Cash Withdrawal** tabs show `Soon available`.
- The crypto, Sham Cash, Syriatel Cash and Irsal tiles do nothing.
  **Available branches** and **More Info** on the Cash In and Cash Out sheets
  do nothing.
- In Wallet Info, **request** and **download** do nothing.
- Receipt fields the backend does not send are empty.
- English labels use a capital on every word.

---

## Pass / fail and how to report

- **Pass:** every **Expect** in the case matches what you see.
- **Fail:** one **Expect** does not match. Mark it and go on to the next case.
- **Blocked:** you cannot prepare the case (for example, the backend has the
  wallet switched off). Write why.

**Bug report:**
- Title: `[Wallet web] W-NN: short summary`
- The page address, the case ID and the step number
- Browser, device and language (`sy-en` or `sy-ar`)
- What you expected (copy the **Expect**) and what you saw
- A screenshot or a screen video
- Any reference on the screen (top-up code, cash-out reference, receipt number)

**Never** write a PIN, an RDB passcode, a WhatsApp code or a full phone number
in a bug.
