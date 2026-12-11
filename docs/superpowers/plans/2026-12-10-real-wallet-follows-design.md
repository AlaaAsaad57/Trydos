# Real wallet follows the XD design — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. This account
> does not allow subagents, so one agent does every task in order. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** The real wallet (`/sy-en/settings/wallet`) draws every screen that has an XD
board exactly as the board shows it. Each field the backend does not send stays empty.

**Architecture:** The design screens are shared with `/demo`. They already pick their
values in one place (`live ? real : demo`). We keep that pattern:
- `/demo` gets the same constants as today, so its pixels do not change.
- The real wallet gets values from a new pure module, `walletView.ts`.
- The screens with no board stay in their own live-only files
  (`WalletLiveSheets.tsx`, `WalletLiveTools.tsx`).

**Tech Stack:** Next.js 16, React 19, framer-motion, Vitest + Testing Library, and
Playwright (screenshot checks only, run from `C:\Users\DELL\xd-parity`, outside the repo).

**Spec:** the owner's decisions in the chat of 2026-12-10, summed up in
"Decisions" below. Background:
- `docs/wallet-web-test-and-backend-questions.md` (Part 3);
- `C:\Users\DELL\wallet-shots\wallet-changed-screens.png` (the 8 changed screens);
- `C:\Users\DELL\wallet-shots\wallet-xd-and-backend-gaps.png` (the 21 screens with no board).

## Decisions

1. Respect the design. A design field the backend does not send shows an **empty
   value**. We never hide the row, and we never fill it with a guess.
2. **Currencies follow the backend exactly.**
   - Every currency `GET wallet` returns gets a card, in the backend's order.
   - No currency means no card (no USD fallback).
   - USD and SYP use their design cards.
   - Any other currency (e.g. EUR) uses the same card layout, with:
     - the currency's symbol in place of the drawn icon;
     - its name from `Intl.DisplayNames`;
     - the code (`EUR`) wherever neither exists.
3. **Receipt (– 18):** every statement line opens it. Missing fields stay empty.
4. **Receipt "Receiver" on a statement line:** empty (the line does not carry it).
5. **Paid cash-out:** shown with the – 18 receipt, not the hand-built screen.
6. **Assumed, waiting for the owner's OK:**
   - the "Wallet settings" menu, "Load more" and "Show old history" stay;
   - the counter tabs and crypto stay "Soon available";
   - the "Success" status stays empty.

## Global Constraints

- **`/demo` must not change.** The Task 0 freeze check must show 0 changed pixels on
  every `/demo` wallet screen, in Chromium and WebKit, at 430×932, 440×802 (touch)
  and 402×712 (touch). The existing `/demo` wallet tests stay as they are and pass.
- **Every change for the real wallet sits behind `useWalletLive()` being non-null**, or
  in a live-only file (`walletView.ts`, `walletLive.tsx`, `WalletLiveSheets.tsx`,
  `WalletLiveTools.tsx`, `useWalletData.ts`).
- **A shared design component gets only optional props.** When a prop is not given,
  the component behaves exactly as today.
- **iOS / Safari 26 rules** (see the memories `safari26-top-tint-rules`,
  `global-fixed-will-change-blur`, `global-willchange-stale-click` and
  `tailwind-important-inline-styles`):
  - no new `fixed` or `sticky` box that is full width or full height. Reuse `Sheet`,
    `FlowSheet`, `Under` and `UNDER_BAR`;
  - no `will-change` on a utility class;
  - no `overflow: hidden` on `<html>`;
  - to override a Tailwind utility, use `setProperty(…, "important")` or
    `@layer utilities`;
  - do not change `NATIVE_WALLET_KEYBOARD` (it stays `true`).
- **i18n:** a new word goes into `ar`, `tr` and `ku` in the same edit. The new keys are
  `"send"` (ar `إرسال`, tr `gönderme`, ku `ناردن`), plus the 2 currency lines in
  Task 2b.
- **Branches:** work on `development`; it is the wallet test tool's branch. After
  merge, add the new commits to the "leave out of ui-migrations" list in the memory
  `wallet-rdb-branch`.
- **Tests:** every assertion has a plain message. Never assert on a count
  (`docs/claude/testing-rules.md`).
- **Commits:** commit only when the owner says so, with explicit paths. Never use
  `git add -A`.

## Review Focus

1. **An all-empty receipt** (a line with no reference, sender or receiver): the cells
   keep their height and show no `undefined`. The receiver never reads
   `" wallet USD"`. → Task 3 test.
2. **Amount between the two balances** (cash-out max 100.50, card 125.50, the shopper
   types 110): the form must show the – 20 "short" state. The check uses
   `available_for_cash_out`, not the card's amount. → Task 5 test.
3. **The backend returns no currencies:** no card, no crash, no USD card with 0.
   → Task 2 test.
4. **A short iPhone window** (402×712) with the phone's keyboard open on the cash-out
   form: the button can still be reached, and the sheet is not cut at Safari's bar.
   → Task 8 probe.
5. **A double tap on "Withdrawal To rdb"** while a cash-out is starting: only one
   cash-out flow starts. → Task 5 test.
6. **3 or more currencies** (USD, SYP, EUR): every card can be grown, the dots show
   one per card, and Cash In / Cash Out on the EUR card send `currency_code: "EUR"`.
   → Task 2b tests.

---

### Task 0: Freeze `/demo` before any change

**Files (outside the repo):**
- Create: `C:\Users\DELL\xd-parity\demofreeze.cjs`
- Create: `C:\Users\DELL\xd-parity\freezediff.py`

**What the scripts do:**
- `demofreeze.cjs <save|now>` takes the `SCREENS` list (copied from `wcompare.cjs`) and
  screenshots only the app, never the board.
- It runs in 2 engines (chromium, webkit) × 3 sizes: 430×932 mouse, 440×802 touch,
  402×712 touch. It uses `reducedMotion: "reduce"`.
- It writes `freeze/<mode>/<engine>-<w>x<h>/<key>.png`.
- `freezediff.py` compares `freeze/save` with `freeze/now` using Pillow `ImageChops`.
  It prints `<engine-size>/<key>: <n> px` for each changed screen and exits 1 if any
  screen changed.

- [ ] **Step 1:** Start `pnpm dev`. Clear the proxy variables. Run `node demofreeze.cjs save`.
- [ ] **Step 2:** Run `node demofreeze.cjs now`, then `python freezediff.py`.
  Expected: no line printed, exit 0. This proves the shots are stable. If they are not,
  fix the script's waits first.
- [ ] **Step 3:** Run `pnpm test:run tests/components/DemoApp1`. Expected: PASS. Note any
  failure that was already there (see the memory `unit-suite-flaky-tests`).

---

### Task 1: `walletView.ts`, the real values for the design screens

**Files:**
- Create: `components/DemoApp1/walletView.ts`
- Modify: `components/DemoApp1/useWalletData.ts`: export `lineTitle(entryType: string): DemoKey` and `lineDate(iso, language)` (they exist today as `LINE_LOOK` and the private `lineDate`).
- Modify: `public/translations/translations.{ar,tr,ku}.js`: add `"send"`.
- Test: `tests/components/DemoApp1/walletView.test.ts`

**Interfaces (Produces):**
```ts
export type BankRowsView = { clientId: string; phone: string; name: string };
export type ReceiptView = {
  number: string; date: string; reference: string; amount: string; code: string;
  type: string; status: string; sender: string; receiver: string; // receiver = the whole line
};
export function bankRowsView(profile: WalletProfile | null): BankRowsView;
export function receiptFromLine(line: ApiEntry, t: (k: DemoKey) => string, language: string): ReceiptView;
export function receiptFromCashOut(c: CashOut, link: RdbLink | null, t: (k: DemoKey) => string, language: string): ReceiptView;
```

- [ ] **Step 1: Write the failing tests**
  - `bankRowsView leaves the rdb client ID empty and shows the masked phone and name`:
    the input is `{phone_masked: "+963 9** *** 512", legal_name_masked: "Al** As***"}`.
    Expect `clientId === ""` ("the backend sends no rdb client ID, so the row stays
    empty"), plus `phone` and `name` equal to the input.
  - `bankRowsView gives empty rows before the profile loads`: `null` gives all `""`.
  - `receiptFromLine fills only what a statement line carries`: a credit `cash_in`
    line for 25.00 USD, created `2026-12-10T14:55Z`. Expect:
    - `type === "receive | Cash In"` and `amount === "25.00"` and `code === "USD"`;
    - `date` matches `/^10\.december \| \d\d:\d\d$/`;
    - `number`, `reference`, `status`, `sender` and `receiver` are each `""`, each
      with its own message.
  - `receiptFromLine says send for a debit line`: expect `type` to start with `"send | "`.
  - `receiptFromCashOut shows the paid cash-out`: `receipt_number "RDB-7781204"`,
    reference `CO-24A8C2`, link `masked_name "AL** AS***"`. Expect `number`,
    `reference`, `status === "succeeded"`, `type === "send | Cash Out"`,
    `receiver === "AL** AS***"` and `sender === ""`.
  - `receiptFromCashOut with no link leaves the receiver empty`.
- [ ] **Step 2:** Run `pnpm test:run tests/components/DemoApp1/walletView.test.ts`.
  Expected: FAIL (the module is missing).
- [ ] **Step 3:** Implement the 3 functions.
  - The date is `lineDate(iso) + " | " + HH:mm`, in 24 h, in the page's language.
  - The amount is `formatAmount` of the absolute value.
  - The cash-out date is `paid_at ?? created_at`.
  - Add the `"send"` key to the 3 files.
- [ ] **Step 4:** Run the test again, then `pnpm lint:i18n-parity`. Expected: PASS, PASS.

---

### Task 2: Statement lines and currencies follow the rules

**Files:**
- Modify: `components/DemoApp1/useWalletData.ts`:
  - `toEntries`: `unit` is `"$"` for USD and `"SYP"` for SYP, as the board writes it;
  - `toEntries`: `receipt: true` on every line;
  - `reload`: remove the `getBalance("USD")` fallback (lines 243–247);
  - add `receiptFor(entryId: string, t, language): ReceiptView | null`.
- Modify: `components/DemoApp1/walletLiveContext.ts`: add `receiptFor` to `WalletData` / `WalletLive`.
- Test: `tests/components/DemoApp1/useWalletData.test.ts`

- [ ] **Step 1: Write the failing tests**
  - `shows no card when the backend returns no currency`: `getBalances` gives `[]`.
    Expect `cards` to equal `[]` ("no currency from the backend must mean no card"),
    and `getBalance` not to be called.
  - `writes USD lines with the design's $ unit`: expect `unit === "$"`.
  - `opens a receipt from every line`: expect `receipt === true` on the line `"9"`.
  - `receiptFor finds the line by its id`: expect `receiptFor("9", …).amount === "25.00"`
    and `receiptFor("nope", …) === null`.
- [ ] **Step 2:** Run `pnpm test:run tests/components/DemoApp1/useWalletData.test.ts`.
  Expected: the 4 new cases FAIL. Update the old case that expects the USD fallback;
  that old behaviour is now wrong by the owner's rule.
- [ ] **Step 3:** Implement the changes.
- [ ] **Step 4:** Run the test again. Expected: PASS.

---

### Task 2b: Every currency the backend returns gets a card

**Why this is needed:** `toCards` keeps only the currencies that have a design card
(`isDesignCurrency`). `WalletCurrency` is `"usd" | "syp"`, and each card's picture
(`icon`, `mark`) and words (`name`, `total`, `list`) are fixed per currency.

**Files:**
- Modify: `components/DemoApp/demoWallet.ts`:
  - `WalletCurrency = "usd" | "syp" | (string & {})`;
  - `WalletBalance` gets the optional `symbol?: string` and
    `text?: { name: string; total: string; list: string }`.
  - The demo data does not change.
- Create: `components/DemoApp1/CurrencyMark.tsx`. `CurrencyMark({ balance, tone })`
  draws `Icon` of `balance.icon` (`tone="card"`) or `balance.mark` (`tone="mark"`) when
  there is no `symbol`. With a `symbol`, it draws the symbol as text in the same box as
  that icon: white on the card, ink on a sheet title. Read both boxes from `xdIcons`.
- Modify the render sites to use `CurrencyMark` and `balance.text ?? t(key)`. No other
  change at these sites:
  - `WalletScreen.tsx` 168, 264, 348, 355;
  - `WalletCashInSheet.tsx` 256, 262, 293;
  - `WalletCashOutSheet.tsx` 211, 262, 833, 1344;
  - `WalletInfoSheet.tsx` 120;
  - `WalletLiveSheets.tsx` 426.
  The `mark` props they feed become `XdIconName | { symbol: string }`.
- Modify: the 3 lookups `WALLET_BANK_ACCOUNT.currency[balance.currency]`
  (`WalletCashInSheet.tsx` 641, 752; `WalletCashOutSheet.tsx` 888) get `?? ""`, so a
  currency with no entry shows an empty word and not `undefined`.
- Modify: `components/DemoApp1/useWalletData.ts`:
  - `toCards(balances, language, t)`: USD and SYP give their design card, as today;
  - any other code gives the USD card's layout with:
    - `currency` = the code in small letters;
    - `code` = the code;
    - `symbol` from `Intl.NumberFormat(language, { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0)`;
    - `text.name` from `Intl.DisplayNames([language], { type: "currency" }).of(code)`;
    - `text.total` / `text.list` from the new keys, with `{currency}` replaced by the code.
    Each `Intl` call is in a try/catch, and falls back to the code.
    The Intl locale is the page language, with one exception: `ku` maps to `ckb`. The
    app's Kurdish is Sorani in Arabic script, and `ku` gives Latin Kurmanji ("ewro").
    `ckb` gives the code (`EUR`) when it has no name; that is fine.
  - `loadFirstPages` reads the statement of every returned currency, not only the
    design ones. For a currency with no design unit, the line `unit` is its code.
- Modify: `public/translations/translations.{ar,tr,ku}.js`: add 2 keys. `{currency}` is
  replaced by the code (`EUR`), as the English USD lines write `USD`.

  | key | ar | tr | ku |
  |---|---|---|---|
  | `"your total {currency} balance"` | `إجمالي رصيدك بعملة {currency}` | `Toplam {currency} bakiyeniz` | `کۆی باڵانسەکەت بە {currency}` |
  | `"All {currency} Transactions"` | `جميع معاملات {currency}` | `Tüm {currency} İşlemleri` | `هەموو مامەڵەکانی {currency}` |
- Test: `tests/components/DemoApp1/useWalletData.test.ts`, `tests/components/DemoApp1/screens/WalletScreen.live.test.tsx` (new)

- [ ] **Step 1: Write the failing tests**
  - `gives a card to every currency the backend returns`: USD, SYP and EUR come back.
    Expect, card by card: the `usd` card, then the `syp` card, then `eur`, each with
    its own message ("the backend returned EUR, so EUR needs a card").
  - `keeps the backend's order`: EUR first, then USD. Expect `cards[0].code === "EUR"`.
  - `names a currency with no design card from Intl`: in English, expect
    `text.name === "Euro"` and `symbol === "€"`.
  - `never names a currency in Latin Kurdish`: in `ku`, expect `text.name` not to be
    `"ewro"` ("the app's Kurdish is Sorani; Intl's ku is Kurmanji").
  - `falls back to the code when Intl has no name`: for the made-up code `"XTS"`,
    expect `text.name` to be `"XTS"` or Intl's own name. It must never be empty.
  - `reads the statement of a currency with no design card`: expect `getStatement`
    to be called with `"EUR"`.
  - In `WalletScreen.live.test.tsx`: `draws an EUR card with its symbol and grows it`.
    Expect `[data-pw="demo-wallet-card-eur"]` to show `"€"`; after a tap, expect the
    dots to show one dot per card (check each dot by its card's name, not by a count),
    and `"All EUR Transactions"`.
  - In `WalletScreen.live.test.tsx`: `tops up the EUR card in EUR`. Cash In on the EUR
    card → `live.topUp` is called with the currency `"eur"`, so the core backend gets
    `currency_code: "EUR"`.
- [ ] **Step 2:** Run both files. Expected: the new cases FAIL.
- [ ] **Step 3:** Implement the changes.
- [ ] **Step 4:** Run both files, then `pnpm lint:i18n-parity`. Run `pnpm next typegen`
  and `pnpm tsc --noEmit` too: the wider `WalletCurrency` must not break a `/demo` file.
  Then run the Task 0 freeze check. Expected: PASS, PASS, no type error, 0 px on `/demo`.

---

### Task 3: The – 18 receipt opens from every real line

**Files:**
- Modify: `components/DemoApp1/screens/WalletReceipt.tsx`:
  - add the optional prop `view?: ReceiptView`;
  - with no `view`, build today's demo view from `WALLET_RECEIPT`, with the same
    `t("receive") | t("Cash Deposit")` and `t("succeeded")` as now;
  - with a `view`, draw its fields. In place of the drawn `receiptQr` icon, draw
    `CustomQRCode` of `view.number` in the same 69.72 px box, or an empty box of
    that size when `number` is `""`;
  - share does nothing when `number` is `""`.
- Modify: `components/DemoApp1/screens/WalletScreen.tsx` (lines 106–149, 280): in the live
  wallet, `onOpen` on every line keeps `live.receiptFor(entry.id, t, language)` in state,
  and passes it as `view`.
- Test: `tests/components/DemoApp1/screens/WalletReceipt.test.tsx` (new)

- [ ] **Step 1: Write the failing tests**
  - `draws the demo receipt unchanged with no view`: expect the texts `"200192"` and
    `"TSCR10012"` and `"succeeded"`.
  - `keeps every cell when the view's fields are empty`: pass a view with empty
    `reference`, `sender`, `receiver`, `status` and `number`. For each cell, expect
    `[data-pw="demo-wallet-receipt-<cell>"]` (`reference`, `status`, `sender`,
    `receiver`) to exist and its value text to be `""` ("<cell> must stay on the
    receipt with an empty value"). Expect no text containing `"undefined"` and no
    text `" wallet "`.
  - `shares nothing when the receipt has no number`: `navigator.share` is not called.
- [ ] **Step 2:** Run it. Expected: the 2 view cases FAIL.
- [ ] **Step 3:** Implement the changes.
- [ ] **Step 4:** Run it, then the Task 0 freeze check. Expected: PASS, and 0 px changed on `/demo`.

---

### Task 4: "From My rdb" uses the design's rows

**Files:**
- Modify: `components/DemoApp1/screens/WalletCashInSheet.tsx` (lines 683–807):
  - the rows of `– 32` always draw;
  - their values are `live ? bankRowsView(live.profile) : demo`, where demo is
    `WALLET_BANK_ACCOUNT.id` + currency, and `WALLET_RECIPIENT`;
  - an empty `clientId` draws no currency word either;
  - remove the `LiveBankRows` import and use.
- Test: `tests/components/DemoApp1/walletLive.test.tsx` (or a new `WalletCashInSheet.live.test.tsx`)

- [ ] **Step 1: Write the failing test** `shows the design rows on From My rdb, with an
  empty rdb client ID`. Render the sheet inside a fake `WalletLiveCtx`. Expect:
  - `[data-pw="demo-wallet-cash-in-bank-id"]` exists and its text is `""`;
  - the phone row shows `"+963 9** *** 512"`;
  - `[data-pw="wallet-cash-in-bank-account"]` is not there.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement the changes. `LiveBankRows` still has one caller
  (`LiveCashOutForm`); Task 5 deletes both.
- [ ] **Step 4:** Run it, then the freeze check. Expected: PASS, 0 px.

---

### Task 5: "To My rdb" uses the design's form (– 35 / – 36 / – 20)

**Files:**
- Modify: `components/DemoApp1/screens/WalletCashOutSheet.tsx`. `Form` gets optional props:
  - `startTab?: "cash" | "bank"` (default `"cash"`);
  - `available?: string`, used by `short` (line 756) and by the "Available" text
    (line 1117). The default is `balance.amount`;
  - `rows?: BankRowsView`, used by the rows (lines 886–932). The default is the demo
    constants;
  - `onBank?: () => void`, set on the "Withdrawal To rdb" button (line 1264);
  - `cashTab?: React.ReactNode`, drawn under the tabs in place of the counter fields
    when the cash tab is chosen.
- In the sheet (line 264), the live wallet draws `<Form …>` with these props:
  - `startTab="bank"`;
  - `available={live.cashOutMax(currency)}`;
  - `rows={bankRowsView(live.profile)}`;
  - `onBank` calls `live.cashOut(amount, currency)` only when `!live.busy`;
  - `cashTab={<SoonLine …/>}`.
  Remove `LiveCashOutForm` and `LiveBankRows` (no caller is left) from
  `WalletLiveSheets.tsx`, with their test cases.
- Test: `tests/components/DemoApp1/screens/WalletCashOutSheet.live.test.tsx` (new)

- [ ] **Step 1: Write the failing tests**
  - `opens on To My rdb with the design rows`: expect the bank tab to be chosen and the
    rdb client ID row text to be `""`.
  - `judges the amount against what can be cashed out`: cash-out max `"100.50"`,
    card `"125.50"`, type `110`. Expect the – 20 short mark
    (`[data-pw="demo-wallet-amount-short"]`) ("110 is more than the 100.50 that can
    leave the wallet").
  - `shows Available with the cash-out amount`: expect the text `"100.50"` in the label line.
  - `starts one cash-out on a double tap`: type `5`, tap the button twice. Expect
    `live.cashOut` to be called once, with `("5", "usd")`.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement the changes.
- [ ] **Step 4:** Run it, then the freeze check (the cash-out keys: `cash-short`,
  `cash-add`, `cash-full`, `cash-ready`, `cash-bank`). Expected: PASS, 0 px.

---

### Task 6: The eye on Wallet Info (– 23) shows the full name

**Files:**
- Modify: `components/DemoApp1/screens/WalletInfoSheet.tsx` (line 183). In the live wallet
  only, a tap on the name row's eye calls `api.revealLegalName()` and shows
  `legal_name`. A second tap shows the masked name again. A refusal keeps the masked
  name. `/demo` stays as it is.
- Test: `tests/components/DemoApp1/screens/WalletInfoSheet.live.test.tsx` (new)

- [ ] **Step 1: Write the failing tests**
  - `shows the full name after a tap on the eye`: expect `"Alaa Asaad"`.
  - `keeps the masked name when the core backend refuses the reveal`: expect `"Al** As***"`.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement the changes.
- [ ] **Step 4:** Run them. Expected: PASS.

---

### Task 7: A paid cash-out shows the – 18 receipt

**Files:**
- Modify: `components/DemoApp1/screens/WalletLiveSheets.tsx` (`CashOutStatusSheet`, line
  1418). When `status === "paid"`, draw
  `<WalletReceipt open view={receiptFromCashOut(cashOut, link, t, language)} onClose={onClose} />`
  in place of the hand-built paid view. The other statuses stay as they are.
- Modify: `components/DemoApp1/walletLive.tsx`: pass `data.link` to `CashOutStatusSheet`.
- Test: `tests/components/DemoApp1/screens/WalletLiveSheets.test.tsx`

- [ ] **Step 1: Write the failing tests**
  - `shows a paid cash-out on the design receipt`: expect
    `[data-pw="demo-wallet-receipt"]` with `"RDB-7781204"` and `"CO-24A8C2"`.
  - `keeps the hand-built screen while the cash-out is sending`: `submitting` →
    expect the text `"Sending…"`.
- [ ] **Step 2:** Run them. Expected: the paid case FAILS.
- [ ] **Step 3:** Implement the changes.
- [ ] **Step 4:** Run them. Expected: PASS.

---

### Task 8: iOS checks, `/demo` freeze, docs

**Files:**
- Create: `docs/wallet-screens-needing-design.md`: the screens with no board, one row
  each (name, `data-pw`, the file it lives in, the board it should get). The list:
  - setup: name, device, code, limit, trusted;
  - PIN: enter, create, change;
  - top-up: code screen, refusal message;
  - link: intro, pending, linked;
  - cash-out: sending, refused, history;
  - menu, Ways To Pay, My Devices, My Legal Name;
  - the "not available" notice.
- Modify: `docs/wallet-web-test-and-backend-questions.md` Part 3:
  - "From My rdb" is board – 32, not – 26;
  - update the 3.1 and 3.2 tables to the new state;
  - remove the line about the old card balance (removed on 2026-12-09).

- [ ] **Step 1:** Run the freeze check. Expected: exit 0 in every engine and size.
- [ ] **Step 2:** Run `pnpm test:run`. Expected: PASS, apart from the failures noted in Task 0.
- [ ] **Step 3:** In WebKit with the Safari 26 user agent, at 440×802 and 402×712, run
  the probes on `/sy-en/settings/wallet` (mocked wallet answers, `wallet-shots/shots.cjs`
  style):
  - `bottomprobe.cjs`, `tintprobe.cjs` and `tailcheck.cjs`;
  - each with these open: the cash-in form, the cash-out form with the keyboard, the
    receipt, and Wallet Info.

  Expected:
  - no full-width fixed box at the bottom edge;
  - the top strip stays as today;
  - every sheet runs past the window by `UNDER_BAR`;
  - the cash-out button can be reached at 402×712.
- [ ] **Step 4:** Rebuild `wallet-changed-screens.png` with the new shots, for the owner.
- [ ] **Step 5:** Write the 2 docs.
- [ ] **Step 6:** Ask the owner to check on the real iPhone (440 pt and 402 pt): the
  cash-in form, the cash-out form with the keyboard, the receipt, and Wallet Info.
- [ ] **Step 7:** When the owner says so, commit the changed paths by name. Then add
  the commit hashes to the memory `wallet-rdb-branch` (the "leave out of
  ui-migrations" list).
