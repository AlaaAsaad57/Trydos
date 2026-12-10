---
ticket: remove-old-wallet-service
stage: research
mode: standard
status: complete
owner: ai_agent
updated: 2026-12-09
links:
  clickup:
  github:
---

# Research — remove-old-wallet-service

> Read-only phase. **No implementation is allowed in this command.**

## Goal

Remove the **old wallet service** from the web app: its login at sign-in, its
cookies, its Server Actions, its token route, its store state and every other
piece of it that the live app does not need. Keep the **new real wallet**
(`services/wallet/core/*`, core backend `/customer/wallet/…`) unchanged.

## The two wallets (how to tell them apart)

| | Old wallet service (remove) | New real wallet (keep) |
|---|---|---|
| Backend | separate service at `WALLET_BACKEND_URL` | core backend, `/customer/wallet/…` |
| Token | own cookie `WALLET_TOKEN` (cookie name `rdb_at`), set at sign-in | the market token (`MARKET-TOKEN`), added by `/api/proxy` |
| Code | `services/wallet/index.ts`, `services/wallet/types.ts`, `services/wallet/reauthFlag.ts` | `services/wallet/core/*.ts` |
| Calls | Server Actions with their own `fetchServerData` (`services/wallet/index.ts:25-89`) | `fetchData({ server: "market" })` (`services/wallet/core/api.ts:62-75`) |
| UI | settings card balance, old checkout "rdb" balance | `/settings/wallet` page (`components/DemoApp1/WalletPage.tsx`, `walletLive.tsx`, `useWalletData.ts`, `screens/Wallet*.tsx`) |

The new real wallet imports **nothing** from the old one: no file under
`services/wallet/core/` or the `components/DemoApp1/wallet*` / `Wallet*` files
names `WALLET_TOKEN`, `server: "wallet"`, `services/wallet/index` or
`services/wallet/types` (grep, 2026-12-09).

## Finding 1 — the old wallet login at sign-in

The wallet login is a **server** step, not a client step.

- `utils/server/finishLogin.ts:236-251` — the OTP sign-in posts to
  `WALLET_BACKEND_URL + LOG_IN_WALLET_ENDPOINT` (`/auth/phone/login-with-id-token`,
  `utils/fetch/Endpoints.ts:21`) in parallel with chat, stories and comments.
  QR sign-in already skips it (`SKIPPED`, line 194).
- `finishLogin.ts:46-53` — adds `X-merchant-api-key: WALLET_PUBLIC_API_KEY` for
  that one URL.
- `finishLogin.ts:295-300` — a failed wallet login is pushed to `failures`, so it
  reaches Sentry as "login sub-service failure" and the answer's `is_failed`.
- `finishLogin.ts:320-323` — stores `walletRes.data.accessToken.token` in the
  `WALLET_TOKEN` cookie.
- `finishLogin.ts:389, 412-417, 436` — stores the `WALLET_USER` cookie and
  returns `WalletUser` in the answer.
- Staging fact (memory note of 2026-12-06): the wallet login on the Turkish
  server answers **404** (port 8091). So today every OTP sign-in sends one
  failing wallet call and one Sentry "login sub-service failure" event.

Client side of the same login:

- `services/auth.ts:24, 91-93` — `applySignedIn` calls `checkWallet({ id: response.WalletUser.id })`
  (a Server Action) after every sign-in.
- `services/auth.ts:73, 115, 137-141` — `loginSuccessWallet({...response.WalletUser})`.
- `services/home.ts:363, 373, 381, 442` — `checkLogin` reads `meData.walletUser`
  from `/api/auth/me` and calls `loginSuccessWallet`.

## Finding 2 — old wallet code and its callers

| Symbol | File | Live caller? |
|---|---|---|
| `fetchServerData` (wallet copy), `processResponse` | `services/wallet/index.ts:25-135` | only inside this file |
| `checkWallet` | `services/wallet/index.ts:139-169` | **yes** — `services/auth.ts:91` (sign-in) |
| `createWallet` | `:171-199` | only from `checkWallet` |
| `getCurrencies`, `GetWalletBalanceInCurrency` | `:201-227`, `:378-404` | only from `GetWalletBalanceForCountryCurrency` |
| `GetWalletBalanceForCountryCurrency` | `:408-439` | **yes** — `services/order.ts:161` |
| `GetBanks`, `UploadMedia`, `CreateBankDeposit`, `CalculateFees`, `GetBankDepostits` | `:229-376` | **none** (grep, outside tests: no caller) |
| `FetchResponse`, `WalletUnauthenticated`, `isWalletUnauthenticated`, API types | `services/wallet/types.ts` (237 lines) | only `services/wallet/index.ts` |
| `WALLET_REAUTH_ON_401` (always `false`) | `services/wallet/reauthFlag.ts` | `services/order.ts:13, 168` |
| `order.GetWallet()` | `services/order.ts:118-156` | **yes** — `components/Cart/PaymentMethod.tsx:170`, `components/Cart/ShippingAddressContainer.tsx:24` |
| `order.GetWalletBalanceToShow()` | `services/order.ts:157-173` | **yes** — `GetWallet` and `components/setting/WalletLinkCard.tsx:36` |
| `order.GetWalletTransactions()` | `services/order.ts:174-196` | **none**. Note: it calls the **core** `/customer/wallet/list`, not the old service. |
| `services/RDB/index.ts`, `services/RDB/serverActions.ts` | whole files | fully commented out; the `rdb` package is not in `package.json` |
| Commented `rdb` imports | `components/setting/WalletLinkCard.tsx:7-11` | comments only |
| `/api/auth/wallet-token` | `app/api/auth/wallet-token/route.ts` | **none** in the app (grep `wallet-token`: only its own test). It served the removed `rdb` widget. |

## Finding 3 — two live screens still show the old wallet balance

This is the main risk. The old wallet is **not fully unused**:

1. **Settings page wallet card** — `app/(client)/[lang]/settings/page.tsx` →
   `components/setting/SettingsAccount.tsx:69` → `components/setting/WalletLinkCard.tsx`.
   On mount it calls `order.GetWalletBalanceToShow` →
   `GetWalletBalanceForCountryCurrency` (old service) and shows
   `totalAvailable` + `symbol` + "Your Balance" (`data-pw="user-wallet-amount"`).
   A tap opens `/settings/wallet` (the new real wallet). The card label is
   "RDB Wallet".
2. **Old checkout payment step** — `app/(client)/[lang]/layout.tsx:16` →
   `components/Cart/CartProvider.tsx:14` (dynamic) → `components/Cart/OrdersPage.tsx`
   → `ShippingAddressContainer.tsx:24` and `PaymentMethod.tsx:170` call
   `order.GetWallet()`, which stores the old balance with `setWalletUser`
   (`store/Cart/reducer.ts:211-218`). `PaymentMethod.tsx:324-336` shows it in the
   "rdb" payment row (`TryDosWalletInput balance={wallet.wallet_balance}`), and
   `store/Cart/reducer.ts:191-194` (`setWalletBalance`) reads it.

Without the old wallet login there is no `WALLET_TOKEN`, so both screens get a
401 / error from the old service. On staging today the login already fails
(404), so both screens most likely show "--" / `0` already. The new real wallet
has a replacement read: `getBalance(currency)` in `services/wallet/core/api.ts:93`.

## Finding 4 — old wallet cookies, store state and plumbing

- Cookie names: `utils/cookies/cookie-manager.ts:29-30` (`WALLET_USER`,
  `WALLET_TOKEN: "rdb_at"`), and in the HttpOnly lists at `:103, :109`.
- Cookie purge / stale-token lists: `serverRequests/HandleAuthedFetch.ts:32, 37`,
  `app/api/auth/clear-tokens/route.ts:16`, `app/api/auth/expire/route.ts:92, 99`,
  `app/api/auth/register-device/route.ts:28, 33`, `app/api/auth/update-user/route.ts:16`.
- Tester route: `app/api/auth/simulate/route.ts:36, 70-72` sets / deletes
  `WALLET_TOKEN`. CLAUDE.md says this route is known and slated for removal; do
  not build on it.
- `/api/auth/me`: `utils/server/tokenManager.ts:294-305` returns `walletUser`;
  `utils/authMe.ts:10` types it.
- Proxy plumbing: `utils/server/tokenManager.ts:17, 60, 214-215, 227-228`
  (`"wallet"` as a proxied server: base URL `WALLET_BACKEND_URL`, token
  `WALLET_TOKEN`); `utils/fetchData.ts:27, 457` (`"wallet"` server type and its
  401 case). The only `server: "wallet"` callers are inside the **commented-out**
  block in `services/auth.ts:846-897` and the dead rollback at `:1081-1133`
  (`wallet_done` is never set to `true`).
- `sanitizeWalletUser`: `utils/server/tokenManager.ts:325-344, 442`, used by
  `finishLogin.ts` and `getCurrentUser`.
- Store: `store/auth/reducer.tsx:6, 85-91, 107-111` (`userWallet`,
  `loginSuccessWallet`); `store/Cart/reducer.ts:191-194, 211-218`
  (`setWalletBalance`, `setWalletUser`, `wallet`).
- Nav: `components/Home/AuthNavContainer.tsx:6-18` reads `WALLET_USER`;
  `components/Home/UserNavTopSection.tsx:20` and `hooks/useUserData.tsx:13-61`
  carry `userWallet`.
- `app/api/internal/mobile-error-log/route.ts:19-20, 39` sends the raw
  `walletToken` in the error log body.
- Observability lists: `utils/server/httpObservability.mjs:76`,
  `reqLogger/index.ts:15, 90` (comments / server names).
- Env: `.env.example:51-52`, `.env.server.example:73-74`
  (`WALLET_BACKEND_URL`, `WALLET_PUBLIC_API_KEY`). **Both files have uncommitted
  local changes** in the working tree that this ticket did not make.
- `next.config.ts:150` mentions `settings/wallet` in a comment only. No change
  needed there (it is a protected path).

## Relevant directories

- `services/wallet/` — old service files (`index.ts`, `types.ts`, `reauthFlag.ts`) next to the new `core/` folder.
- `services/RDB/` — commented-out bridge to the removed `rdb` package.
- `utils/server/` — `finishLogin.ts` (wallet login), `tokenManager.ts` (wallet proxy + sanitizer).
- `app/api/auth/` — cookie lists in several routes; `wallet-token/` route.
- `components/setting/`, `components/Cart/` — the two screens of Finding 3.
- `store/auth/`, `store/Cart/` — wallet store state.
- `tests/` and `tests/e2e/` — tests listed below.

## Relevant config files

- `.env.example`, `.env.server.example` — wallet env vars (with local uncommitted edits).
- `utils/fetch/Endpoints.ts` — `LOG_IN_WALLET_ENDPOINT`.
- `utils/cookies/cookie-manager.ts` — cookie names and HttpOnly list.
- `.claude/project-config.yaml` — validation profile (lint, typecheck, i18n-parity, unit-tests).

## Possibly affected services

- **Sign-in (OTP and QR)** — `finishLogin.ts` loses one parallel call; the
  answer loses `WalletUser`; `is_failed` stops listing `WALLET`.
- **Sign-out / session expiry** — purge lists; keeping the old cookie names in
  the purge lists lets old browsers drop `rdb_at` / `WALLET_USER` (the same
  pattern CLAUDE.md uses for the legacy `DEVICE-TOKEN`).
- **Settings page** — wallet card balance (Finding 3.1).
- **Old checkout** — "rdb" payment row balance (Finding 3.2).
- **`/api/auth/me` and the nav** — `walletUser` field.
- **Error reporting** — one fewer Sentry "login sub-service failure" per sign-in;
  `mobile-error-log` body loses `walletToken`.
- **Browser suite** — `tests/e2e/actions/auth.ts:815-838, 903, 984` asserts the
  wallet sign-in (`session.wallet`, `missing("WALLET", …)`). After removal that
  check is always red unless it changes.
- **New real wallet** — must not change. Its unit tests
  (`tests/services/wallet/core/*`, `tests/components/DemoApp1/*Wallet*`,
  `walletLive.test.tsx`, `useWalletData.test.ts`) are the guard.

## Test / validation commands available

From `.claude/project-config.yaml` and CLAUDE.md (not run here):

- `pnpm lint` — ESLint, including i18n key rules.
- `node_modules/.bin/tsc --noEmit --pretty false` — typecheck (CI runs
  `next typegen` first).
- `pnpm lint:i18n-parity` — ar/tr/ku keys in step.
- `pnpm test:run` — unit suite (Vitest).
- `pnpm knip` — unused files / exports (useful to prove "no caller").
- `pnpm test:e2e:live` — browser suite against staging (by hand / Friday only).

## Test layout and naming convention

- Unit suite: Vitest, under `tests/`, mirroring the source path:
  `services/order.ts` → `tests/services/orderClass.test.ts`;
  `app/api/auth/<x>/route.ts` → `tests/app/api/auth/<x>/route.test.ts`;
  `components/setting/WalletLinkCard.tsx` → `tests/components/setting/WalletLinkCard.test.tsx`.
  File names end in `.test.ts` / `.test.tsx`. Shared mocks live in
  `tests/mocks/` (`authGraph.ts` has `makeWalletMock`, `cookieManager.ts`).
- Expected-failure marker: Vitest `it.fails(...)` with the `BUG-n` id.
- Browser suite: Playwright, `tests/e2e/*.live.spec.ts`, actions in
  `tests/e2e/actions/`, long flows use `test.step()`.

Unit tests that touch the old wallet (grep, 2026-12-09) — each needs a decision
at `plan`: delete with its code, or change:

- Delete candidates (their unit goes away): `tests/services/wallet/index.test.ts`,
  `tests/services/walletReauthFlag.test.ts`,
  `tests/app/api/auth/wallet-token/route.test.ts`.
- Change candidates (their unit stays, a wallet part goes):
  `tests/app/api/auth/{clear-tokens,expire,login,logout,me,refresh,register-device,simulate,update-user}/route.test.ts`,
  `tests/app/api/proxy/route.test.ts`, `tests/app/api/qr-login/routes.test.ts`,
  `tests/components/Home/{AuthNavContainer,UserNavTopSection}.test.tsx`,
  `tests/components/setting/WalletLinkCard.test.tsx`,
  `tests/hooks/useUserData.test.ts`, `tests/mocks/{authGraph,cookieManager}.ts`,
  `tests/serverRequests/HandleAuthedFetch.test.ts`,
  `tests/services/{auth.otp,auth.profile,auth.session,authRefreshSession,home.checkLogin,orderClass}.test.ts`,
  `tests/store/auth/reducer.test.ts`, `tests/store/cartReducer.test.ts`,
  `tests/utils/{cookieManager,fetchData}.test.ts`,
  `tests/utils/server/tokenManager.test.ts`.
- Browser suite: `tests/e2e/actions/auth.ts`, `tests/e2e/auth.live.spec.ts`,
  `tests/e2e/session-recovery.live.spec.ts`, `tests/e2e/harness/env.ts`,
  `tests/e2e/harness/guard.ts:34` (host `trydos_wallet_develop.ramaaz.dev`),
  `tests/e2e/scenarios/{chat,index}.ts`.

## Risks and unknowns

- **Live screens lose their balance** (Finding 3) — high impact if nothing
  replaces it; the owner must choose what those screens show (OQ-1, OQ-2).
- **Wide change** — about 30 app files and about 40 test files. Risk of a missed
  reference is real; `tsc`, `pnpm knip` and grep after the change reduce it.
- **Old cookies in browsers** — removing the cookie names from the purge lists
  would leave `rdb_at` / `WALLET_USER` in old browsers for up to 1 year
  (`SECURE_USER_COOKIE_OPTIONS`). Keeping them in the purge lists only avoids that (OQ-6).
- **Uncommitted local edits** in `.env.example` and `.env.server.example` — a
  change to those files must not sweep up the other edits (OQ-5).
- **Server env** — the Turkish server and Vercel still hold `WALLET_BACKEND_URL`
  / `WALLET_PUBLIC_API_KEY`. Unused env vars do no harm; removing them on the
  servers is an ops step outside the repo.
- **Docs drift** — CLAUDE.md ("Wallet has no refresh", backend list naming
  `wallet`), `docs/claude/sessions-and-tokens.md:18`, and the feature docs under
  `docs/features/C-payments-wallet-banking/` describe the old wallet (OQ-8).
- **Browser suite** turns red on `missing("WALLET", …)` unless it changes in the
  same change (CLAUDE.md: "adding a step or backend to a flow adds its own
  check" — removing one removes its check).

## Open questions

| ID   | Question | Why it matters |
|------|----------|----------------|
| OQ-1 | The **settings wallet card** (`WalletLinkCard.tsx`) shows the balance from the old service. After removal, what should it show: (a) the balance from the new wallet (`services/wallet/core/api.ts > getBalance`), (b) no balance — keep the card as a link to `/settings/wallet`, or (c) remove the card? | Live screen. (a) adds new behaviour (scope growth); (b) and (c) are pure removal. |
| OQ-2 | The **old checkout "rdb" payment row** (`PaymentMethod.tsx:324-336`) shows the old balance via `order.GetWallet()`. After removal: (a) new wallet balance, (b) row without a balance, or (c) remove the row? | Live checkout. Same trade-off as OQ-1; payment logic (`setOrderData({ payment: [{ id: 1 }] })`) is a separate concern. |
| OQ-3 | `order.GetWalletTransactions()` has no caller, but it calls the **core** `/customer/wallet/list`, not the old service. Remove it in this ticket? | The owner asked to remove "unused wallet code", but chose scope "old wallet service only". |
| OQ-4 | `services/RDB/*` (fully commented) and the commented `rdb` imports in `WalletLinkCard.tsx` — remove? | Dead code for the removed `rdb` widget, the same family as `/api/auth/wallet-token`. |
| OQ-5 | Remove `WALLET_BACKEND_URL` / `WALLET_PUBLIC_API_KEY` from `.env.example` and `.env.server.example`, given both files have uncommitted local edits? | The edit must be limited to those lines and must not commit the other local edits. |
| OQ-6 | Keep `WALLET_TOKEN` (`rdb_at`) and `WALLET_USER` **only** in the logout / expire purge lists (like the legacy `DEVICE-TOKEN`), or remove them everywhere? | Keeping them clears old browsers; removing them leaves stale cookies for up to 1 year. |
| OQ-7 | `"wallet"` as a server type in `fetchData` and as a proxied server in `tokenManager` (`ALLOWED_SERVERS`, base URL, token) — remove? Its only callers are commented-out code in `services/auth.ts`. | Removing it closes a proxy path to an unused backend; it also changes `/api/proxy` behaviour for `server=wallet`. |
| OQ-8 | Update the docs that describe the old wallet: CLAUDE.md (sessions summary, backend list in the testing rules), `docs/claude/sessions-and-tokens.md`, and `docs/features/C-payments-wallet-banking/*`? | Docs that name a removed login mislead the next reader; CLAUDE.md is read every session. |
| OQ-9 | Translation keys used only by removed UI (for example "Failed to load wallet balance", "Retry fetching wallet balance") — remove from ar/tr/ku or leave? | Depends on OQ-1/OQ-2. Leaving unused keys is harmless; removing them must keep the three files key-parallel. |

## Notes

- No code was changed during research.
- No observability runtime configs were modified.
- No protected runtime path needs a change for this ticket on current evidence
  (`next.config.ts:150` is a comment).
