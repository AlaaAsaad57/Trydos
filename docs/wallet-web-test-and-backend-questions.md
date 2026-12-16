# Trydos wallet on the web: how to test it, and questions for the backend

For the backend team and the testers. Date: 2026-12-02.

The web app now uses the wallet endpoints of `trydos-wallet-app-integration.md`
(`/api/v1/customer/wallet/…` on the core backend), in the new design.

- **Branch:** `development` (merged from `ticket/wallet-rdb-s2-s5` on 2026-12-07). It stays on `development` only: it is a test tool for the backend team.
- **Not built:** section 12 of the guide ("Not now": branches, deposit card, deposit
  requests, counter cash-out).

Part 1 says how to test each feature and where to find it. Part 2 lists the
questions the backend team must answer. Questions 1 to 4 decide whether a browser can
link RDB and cash out at all. Part 3 compares the real wallet with the XD design.

---

## Part 1: how to test

### Before you start

**1. The backend switches on:**
- the wallet;
- top-up from RDB;
- cash-out to RDB;
- linking;
- WhatsApp codes.

Until then the page shows the backend's own message ("not available"), and the
buttons answer `wallet_disabled`, `method_disabled` or `step_up_unavailable`.

**2. The test customer has:**
- a Trydos account at least 7 days old, with a verified phone;
- the same phone as an RDB account that is identity-verified, with a passcode and a
  small USD balance.

**3. Run the web app from the branch:**
- locally: `pnpm dev`, then open `http://localhost:3000`;
- or a deploy of the branch.

**4. Use the `sy-en` locale** in every address (or `sy-ar` for Arabic). With
`gb-en` the region picker covers the page.

### Where to find the wallet after login

1. Sign in with your phone number and the WhatsApp code.
2. Open **Settings** (`/sy-en/settings`) and tap the **"RDB Wallet"** card.

The card opens the wallet page. Its address is **`/sy-en/settings/wallet`**
(locally: `http://localhost:3000/sy-en/settings/wallet`), so you can also open it
directly.

### What is on the wallet page

From the top of the page down:

| On the page | What it does | API |
|---|---|---|
| "Your Total Balance" and the purple card | the balance you can spend (`available_for_spend`) | `GET wallet` |
| Tap the card | the card grows and shows **Cash In**, **Cash Out** and the QR mark | — |
| "All Transactions" | the statement, newest first; a grey line is still clearing | `GET wallet/transactions` |
| The eye beside the total | stars in place of the balances; the choice stays in this browser | — |
| Scroll to the end of the list | the next page of the statement; the old wallet's lines come last | `transactions?offset=2…&include_legacy=1` |
| The settings rows, under the list | the wallet's own pages, see below | — |

### Test steps, in the order of the guide

**1. First use: legal name, device, PIN.**
- Wallet Settings → **My Legal Name** → **Add your legal name**. Write the name as on
  the ID. It locks at once. (`POST wallet/profile/legal-name`)
- Wallet Settings → **My Devices** → **Trust this device** → **Send code** → type
  the WhatsApp code. (`devices/register/start`, `devices/register`)
- The PIN is asked the first time an action needs it (a link or a cash-out). The app
  cannot see if a PIN is set (question 5), so the page first shows "Enter your PIN".
  With no PIN yet, type any 6 digits there. The backend answers `pin_not_set`, and the
  page asks you to create a PIN, twice. (`step-up set_pin` with `biometric: true`,
  then `POST wallet/pin`)
- **Blocked today:** device registration answers 422, because the backend accepts
  only `ios` and `android` (question 1).

**2. Top-up from RDB (S2).**
- Tap the card → **Cash In** → the **trydos | rdb** card → tab **From My rdb**.
- Type the amount → **Connect & request from your rdb**.
- The sheet shows:
  - the 10-digit code;
  - the QR;
  - **Open the rdb app**;
  - the time left.
- Pay it in the RDB app. The sheet changes to "Added to your wallet" by itself.
- **Cancel** cancels a top-up that is still waiting.
- APIs: `POST wallet/cash-in` (with `Idempotency-Key`), `GET wallet/cash-in/{reference}`,
  `POST …/cancel`.
- The top-up uses `pay_mode: linked` when the RDB link is active, and `code` when it
  is not.

**3. Link the RDB account.**
- Wallet Settings → **My rdb Account**. You can also tap the **rdb Account** row on
  "From My rdb" or "To My rdb".
- **Link my rdb account** → type your PIN.
- The sheet shows:
  - **Open the rdb app**;
  - **Open the rdb website**, only when the backend sends `web_url`. It opens the
    same approval on the RDB website in a new tab. `web_url` is null until RDB turns
    its web page on, so today this button does not show;
  - the QR;
  - the link code;
  - the 10-minute countdown.
- Approve in the RDB app, or the backend team approves in Postman. The sheet changes to
  "Your rdb account is linked" by itself.
- **Remove link** removes it.
- APIs: `step-up link_rdb`, `POST`/`GET`/`DELETE wallet/rdb-link`.

**4. Cash-out to RDB (S5).** Possible 24 hours after the link, and 72 hours after
the device.
- Tap the card → **Cash Out** → the **trydos | rdb** card → tab **To My rdb**.
- Type the amount. It may not be more than "Available" (`available_for_cash_out`).
- **Withdrawal To rdb** → type your PIN. Above 200 USD, also the WhatsApp code.
- The sheet shows "Sending…", then "Sent to your rdb account" with the receipt
  number.
- APIs: `step-up cash_out`, `POST wallet/cash-out/rdb-account` (with
  `Idempotency-Key`), `GET wallet/cash-out/{reference}`.
- During the test, RDB caps a cash-out at 10 USD, and 50 USD a day. Use 1 to 2 USD.

**5. The other pages, in Wallet Settings:**

| Menu row | What to check | API |
|---|---|---|
| **Ways To Pay** | the tabs Cash In and Cash Out; each channel's limits and fee; a channel with `usable: false` is grey | `GET wallet/methods` |
| **Cash-out History** | every cash-out, more load on scroll; a tap opens its receipt (and **Cancel** while `pending_approval`) | `GET wallet/cash-out`, `POST …/cancel` |
| **My Devices** | "This Device", the 72 h wait, **Remove** | `GET` / `DELETE wallet/devices` |
| **Change PIN** | the current PIN, then the new one twice; **Forgot your PIN?** resets it with a WhatsApp code | `step-up change_pin`, `pin/change`, `pin/reset/start`, `pin/reset` |
| **My Legal Name** | the masked name, its state; **Show full name** | `GET wallet/profile`, `GET wallet/profile/legal-name` |

**6. Pushes.**
- With the site closed, a wallet push shows a card. With the site open, it shows a
  toast.
- A tap on either opens the wallet page.
- An open wallet page loads its data again when a push arrives.

### What the web sends

| Field | The web sends |
|---|---|
| `platform` | `"web"` |
| `label` | the browser and the system, for example `"Chrome on Windows"` |
| the device key | a WebCrypto ECDSA P-256 key, kept in the browser's IndexedDB; its private half cannot be exported |
| `public_key` | the base64 of the SPKI DER |
| the step-up signature | the raw 64-byte `r||s`, in base64 |
| `Idempotency-Key` | a new UUID for each top-up or cash-out; the same key again on a `try_again` retry |

---

## Part 2: questions for the backend team

### A. Blocking: the web cannot finish the security steps without these

**1. Can `POST wallet/devices/register` accept `platform: "web"`?**
Today it accepts only `ios` or `android`, so every browser gets a 422 and cannot
register. If you prefer another value, tell us which one.

**2. Is `biometric: true` acceptable from a browser for the `set_pin` step-up?**
A browser has no biometric prompt, so the web sends the flag with no real check. If
this is not acceptable, how should the web set the first PIN? One idea: verify
`set_pin` with a WhatsApp code.

**3. Should a browser count toward the limit of 2 active devices?**
A shopper with the phone app and one laptop is already at 2. Every new browser then
gets `device_limit`.

**4. The web key can be lost. Is that OK?**
- The key lives in IndexedDB.
- Safari may delete IndexedDB after 7 days with no visit, and clearing site data
  deletes it too.
- Then the browser registers again as a new device and waits 72 hours again.

Is that acceptable? Or should the web move to passkeys (WebAuthn) later? Note that a
passkey signature has a different format, not a plain signature of
`challenge.payload_hash`.

### B. Missing data: the app has to guess today

**5. Is a PIN set?**
No answer says this. Today the app learns it only when the verify refuses with
`pin_not_set`. Can `GET wallet/profile` (or `GET wallet/devices`) return
`pin_set: true/false`?

**6. `pending_request_exists` on `POST cash-in`**
Can `data` include the `reference` of the waiting top-up? Then the app can open it, as
the guide asks ("show it, or cancel it").

**7. Channel names in `GET wallet/methods`**
Each channel has only a `code` (`rdb_to_account`). Can you add a translated `name`,
as the tile has?

**8. Statement lines (`GET wallet/transactions`)**
The design shows a status, a note, a reference and a receipt for each line. Can you
add:
- a `reference`;
- a `status`;
- a short `description`;
- a link to the cash-in or the cash-out of that line?

**9. `total` with `include_legacy=1`**
Does `total` count the old lines too? Until we know, the app also asks for the next
page after every full page of 20 lines.

**10. Currencies**
The design has a USD card and an SYP card. Is the wallet USD only for this release?
Will SYP come later on the same endpoints?

**11. The Wallet Info QR**
What should the shopper's own QR code contain? Today the web encodes only
`client_number_display`.

### C. Behaviour: please confirm

**12. A refused verify**
After `pin_not_set`, `pin_invalid` or `otp_invalid`, can the same step-up be verified
again, or is it used up? Today:
- after `pin_not_set`, the web starts a new step-up;
- after a wrong PIN, it tries the same step-up again.

**13. A retry of `POST cash-out/rdb-account`**
If it answers 503 or times out, is it safe to send it again with the same
`Idempotency-Key`? The guide says this only for cash-in.

**14. `outcome_unknown`**
How long can a cash-out stay in this state? What should the app say after, for
example, 10 minutes?

**15. `GET wallet/profile` writes on its first call**
It gives the shopper a client number. Is it safe when two calls arrive at the same
time, for example from two tabs?

**16. Wallet pushes**
- Do they come with `data.title = "market"`, like the other market pushes? The web
  routes on that field.
- Do they also go to web FCM tokens, or only to the phone apps?

**17. The legal-name match with RDB**
How strict is it? For example:
- Arabic script in Trydos and Latin script in RDB;
- a middle name in one name and not in the other.

When should the app warn the shopper before they link?

### D. For the joint test

**18.** What will the backend switch on before our test, and when? The guide names
the wallet, top-up from RDB, cash-out to RDB, linking and WhatsApp codes.

**19.** Which test customer do we use? The guide asks for an account at least 7 days
old, with the same phone as an identity-verified RDB account that has a small USD
balance.

**20.** Until the RDB app's link screen is ready, who approves our link in Postman?

---

## Part 3: the real wallet and the XD design

This part compares the real wallet at `/settings/wallet` with the XD boards. The
`/demo` wallet did not change: it still matches the design and uses the mock data.

**Rule since 2026-12-11:** where the XD file has a board, the real wallet draws the
board. A field the backend does not send shows **empty**: the row stays, with no
value, and is never hidden or guessed. The screens with no board are listed in
`docs/wallet-screens-needing-design.md`.

### 3.1 Built, but not in the design

The XD file has no board for these. They are built from the wallet sheets' own
parts:
- the sheet from y 90 with 50 px corners;
- the title row and the "try**dos** | **rdb**" brand;
- the grey fields, the 60 px buttons and the code boxes.

| What | Where it opens |
|---|---|
| **First-use setup:** legal name, "Trust this device", WhatsApp code, the device list at the limit of 2, "This device is trusted" | before a link, a cash-out or a PIN change |
| **PIN approval:** "Enter your PIN", the WhatsApp code above 200 USD, "Create your PIN" twice, "Forgot your PIN?" reset | before each link and cash-out |
| **Top-up code screen:** amount, state, 10-digit code, QR, "Open the rdb app", countdown, Cancel, then the end state | after "Connect & request from your rdb" |
| **RDB link screen:** first why and how; then pending (QR, link code, 10-minute countdown, open the app, open the website when `web_url` is set); then linked (masked name, first cash-out date, Remove link) | the "rdb Account" row, and the "My rdb Account" menu row |
| **Cash-out state screen:** Sending…, paid with the receipt number, refused, reference | after "Withdrawal To rdb", or from the history |
| **Message sheet** with the backend's own words, and Close | every refusal |
| **The settings rows** under the statement, 6 rows with no title | the wallet screen |
| **The list that loads on scroll**, with the old wallet's lines last | the statement |
| **Ways To Pay, Cash-out History, My Devices, Change PIN, My Legal Name** sheets | the menu rows |
| **A notice line** under "Your Total Balance", with the backend's words (for example "Verify your phone") | when the wallet cannot be used |
| **A "Soon available" line** | the "Cash Deposit" and "Cash Withdrawal" tabs |

### 3.2 In the design, but built differently

| Board | Design | Real wallet now |
|---|---|---|
| **– 11 / – 17**, balance cards | a USD card and an SYP card | a card for every currency the backend returns, in its order; none when it returns none. USD and SYP use the design's cards; another currency (for example EUR) uses the same layout with its sign (`€`). Today the backend returns USD only |
| **– 11 / – 17**, card amount | one amount | `available_for_spend`; what can be cashed out shows only in the cash-out form |
| **– 11 / – 17**, statement lines | titles such as "Cash Deposit" and "Cash in request"; a note ("Jamilya Center Office 20019rf"); statuses Success, Blocked, Waiting; "1000 $" | the title comes from `entry_type`; the note is only the order number (`#5120`); the only status is "Waiting Due in", for money still clearing, because the backend sends no status, note or reference (question 8). The amount is written as the design writes it ("25.00 $") |
| **– 32**, "From My rdb", rows | "rdb Client ID 100-708 American Dollars", the phone, the full name | the design's rows. **rdb Client ID is empty**: the backend sends none. The phone is `phone_masked`, the name `legal_name_masked`. The link is reached from "My rdb Account" in the menu, or by a cash-out with no link |
| **– 32**, the tab it opens on | "Cash Deposit" | "From My rdb" (the cash deposit is not open yet) |
| **– 35 / – 36 / – 20**, "To My rdb" form | the design's form | the design's own form, with the same keyboard as `/demo`. "Available" is `available_for_cash_out`, and the too-big state (– 20) uses it too. **rdb Client ID is empty**. The "Cash Withdrawal" tab shows "Soon available" |
| **– 19 / – 21**, the cash-out form's first tab | "Cash Withdrawal" | "To My rdb" |
| **– 23**, Wallet Info QR | a drawn QR picture | a real QR of the client number; the format is our choice (question 11) |
| **– 23**, Wallet Info name, ID and phone | the demo client | `legal_name_masked`, `client_number_display`, `phone_masked`. The design's eye beside the name shows the full legal name (`GET wallet/profile/legal-name`); a second tap masks it again |
| **All boards**, English words | Apple's title or sentence style | a capital on every word ("Waiting For Payment…"); the English style work is on `ui-migrations` only |
| **All boards**, Arabic and Kurdish | right to left | left to right; the right-to-left work (Stage 5a) is on `ui-migrations` only |

### 3.3 In the design, but not built in the real wallet

| Board | What | Real wallet now |
|---|---|---|
| **– 26 / – 31**, Cash Deposit | counter deposit code, QR, client fields, copy / download / share, picture | "Soon available" (section 12 of the guide, "not now") |
| **– 19 / – 20 / – 25 / – 27 / – 29**, Cash Withdrawal | recipient fields, authorized recipient, "Withdrawal Now", "Withdrawal Request" | "Soon available" (section 12) |
| **– 30**, the code reader | "Withdrawal Now" at a center | not reachable |
| **– 101 / – 28 / – 24**, a withdrawal request | WhatsApp code, request ready, picture | not reachable (a counter feature) |
| **– 33 / – 34 / – 37 / – 38 / – 39**, crypto top-up | network, fee, code, safety rules | the crypto tile does nothing; there is no backend for it |
| **– 22 / – 21**, Sham Cash, Syriatel Cash, Irsal tiles | tiles | drawn, but a tap does nothing (the same on `/demo`) |
| **– 22 / – 21**, "Available branches" and "More Info" | buttons | drawn, but a tap does nothing (the same on `/demo`) |
| **– 23**, "request" and "download" | actions | do nothing; "copy" and "share" work, with the client number |
| **– 11 / – 17**, the eye beside "Your Total Balance" | hides the balance | drawn, but does nothing (the same on `/demo`) |
| **– 22**, the Visa / Mastercard tile | "Soon Available" | the same, still "Soon Available" |

### 3.4 The receipt (– 18)

- **Every statement line opens the receipt.** A line has a date, an amount and a
  type; its number, reference, status, sender and receiver are **empty**, because the
  backend sends none (question 8). With no number, the QR's place stays empty.
- **A paid cash-out to rdb is shown on the same receipt**: rdb's receipt number (and
  its QR), the date, the reference, the amount, "send | Cash Out", "succeeded", and
  the linked rdb account as the receiver. The other cash-out states keep the
  hand-built screen.

### 3.5 Two more points

- **Loading, empty and error states have no boards.** While the wallet loads, the
  cards and the lines are empty, as decided before (D-33). A refusal shows the
  backend's words.
- **The Cash In and Cash Out sheets do not use `wallet/methods` yet.** They still
  draw the design's fixed tiles. The real answer, with `usable` and `coming_soon`,
  shows only on the "Ways To Pay" page. Making the sheets follow it is a possible
  next step.
