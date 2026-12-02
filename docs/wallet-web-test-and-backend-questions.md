# Trydos wallet on the web: how to test it, and questions for the backend

For the backend team and the testers. Date: 2026-12-02.

The web app now uses the wallet endpoints of `trydos-wallet-app-integration.md`
(`/api/v1/customer/wallet/…` on the core backend), in the new design.

- **Branch:** `ticket/wallet-rdb-s2-s5` (cut from `development`).
- **Not built:** section 12 of the guide ("Not now": branches, deposit card, deposit
  requests, counter cash-out).

Part 1 says how to test each feature and where to find it. Part 2 lists the
questions the backend team must answer. Questions 1 to 4 decide whether a browser can
link RDB and cash out at all.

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
2. Open the wallet page by its address: **`/sy-en/settings/wallet`**.
   (Locally: `http://localhost:3000/sy-en/settings/wallet`.)

> The "RDB Wallet" card on the Settings page does **not** open this page yet. It
> still opens an "Under Development" sheet. Use the address above.

### What is on the wallet page

From the top of the page down:

| On the page | What it does | API |
|---|---|---|
| "Your Total Balance" and the purple card | the balance you can spend (`available_for_spend`) | `GET wallet` |
| Tap the card | the card grows and shows **Cash In**, **Cash Out** and the QR mark | — |
| "All Transactions" | the statement, newest first; a grey line is still clearing | `GET wallet/transactions` |
| **Load More** | the next page of the statement | `transactions?offset=2…` |
| **Show Old History** | adds the old wallet's lines | `transactions?include_legacy=1` |
| **Wallet Settings** menu | the wallet's own pages, see below | — |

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
| **Cash-out History** | every cash-out, **Load More**; a tap opens its receipt (and **Cancel** while `pending_approval`) | `GET wallet/cash-out`, `POST …/cancel` |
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
Does `total` count the old lines too? The app uses `total` to know when to stop
"Load more".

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
