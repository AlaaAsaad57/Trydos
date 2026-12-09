---
ticket: remove-old-wallet-service
stage: plan
mode: standard
status: complete
owner: developer
updated: 2026-12-09
links:
  clickup:
  github:
---

# Plan — remove-old-wallet-service

> Decide the approach before changing code. Plan only — no implementation here.

## Approach

Delete the old wallet service from the outside in: first its UI reads (the
settings card balance and the old checkout "rdb" balance), then its client
calls (`order.GetWallet*`, `checkWallet`, `loginSuccessWallet`), then its server
pieces (the wallet login in `finishLogin.ts`, the token route, the proxy entry,
the cookies), and last the files that nothing imports any more. Each test is
changed in the same file as today's test for that unit; three test files go away
with their unit. Pure removal — nothing new is added, and no file of the core
wallet is opened for editing. The other option, "leave the code but stop calling
it", was refused: the owner asked for the code to be removed.

## Steps

1. **UI reads.** `WalletLinkCard.tsx`: remove the balance state, the
   `order.GetWalletBalanceToShow` effect, the spinner / "--" / retry button and
   tooltip, and the commented `rdb` imports. Keep the icon, the "RDB Wallet"
   label, the `aria-label`, the dimmed look and the tap (wallet page or sign-in).
   `PaymentMethod.tsx`: remove `refreshWallet`, the refresh button, the
   `walletLoading` state, `wallet` and `setWalletBalance` from the store read,
   the `setWalletBalance()` call in `handleWalletPayment`, and the "Your Balance"
   label + `data-pw="wallet-balance"` number in `TryDosWalletInput`.
   `handleWalletPayment` still calls `setOrderData({ payment: [{ id: 1, balance: total }] })`.
   `ShippingAddressContainer.tsx`: remove the `order.GetWallet()` call.
2. **Client service and store.** `services/order.ts`: remove `GetWallet`,
   `GetWalletBalanceToShow` and the two old-wallet imports; keep
   `GetWalletTransactions` (core wallet, OQ-3). `store/Cart/reducer.ts`: remove
   `wallet`, `setWalletUser`, `setWalletBalance`. `utils/orderFunnel.ts`: remove
   `WALLET_BALANCE_REFRESHED` (its only emitter goes in step 1);
   `docs/posthog-events.md`: drop `wallet_balance_refreshed` from the wallet row
   (CLAUDE.md: keep that file in sync with emitted events).
3. **Sign-in, client side.** `services/auth.ts`: remove the `checkWallet` import
   and call, `loginSuccessWallet` / `userWallet` in `applySignedIn` and
   `UpdateProfile`, the commented-out wallet `/users/me` PATCH block, the
   `wallet_done` flag and its rollback block. `services/home.ts`: remove
   `walletUser` / `loginSuccessWallet` in `checkLogin`. `store/auth/reducer.tsx`:
   remove `userWallet` (initial state, the expiry branch) and
   `loginSuccessWallet`. `hooks/useUserData.tsx`,
   `components/Home/AuthNavContainer.tsx`, `components/Home/UserNavTopSection.tsx`:
   remove `userWallet`.
4. **Sign-in, server side.** `utils/server/finishLogin.ts`: remove the wallet
   `safeServiceLogin` call (the `Promise.all` becomes three entries in both
   branches; the QR `SKIPPED` placeholder and the `SKIPPED` constant go if
   nothing else uses them), the `X-merchant-api-key` header branch, the `WALLET`
   failure push, the `WALLET_TOKEN` entry in `tokensToSet`, the `WALLET_USER`
   cookie write, and `WalletUser` in the answer; update the doc comments that
   name the wallet. `utils/fetch/Endpoints.ts`: remove `LOG_IN_WALLET_ENDPOINT`.
5. **Session read and proxy.** `utils/server/tokenManager.ts`: remove `"wallet"`
   from `ProxiedServer` and `ALLOWED_SERVERS`, its base-URL and token cases,
   `walletUser` in `getCurrentUser`, and `sanitizeWalletUser` (function and
   export); fix the comments that list the wallet. `utils/authMe.ts`: remove
   `walletUser`. `utils/fetchData.ts`: remove `"wallet"` from the server type,
   its `STALE_TOKENS_FOR` entry and its `case "wallet":` label (the shared
   `need_auth` code under it stays for the services that fall through to it).
6. **Cookies.** `utils/cookies/cookie-manager.ts`: remove `WALLET_USER` and
   `WALLET_TOKEN` and their two list entries. Remove them from the lists in
   `serverRequests/HandleAuthedFetch.ts`, `app/api/auth/clear-tokens/route.ts`,
   `app/api/auth/expire/route.ts`, `app/api/auth/register-device/route.ts`,
   `app/api/auth/update-user/route.ts`, `app/api/auth/simulate/route.ts` (the
   `walletToken` body field and its set/delete), and
   `app/api/internal/mobile-error-log/route.ts` (`walletToken`). Fix the comments
   in those files that list the wallet.
7. **Delete dead files.** `services/wallet/index.ts`, `services/wallet/types.ts`,
   `services/wallet/reauthFlag.ts`, `services/RDB/index.ts`,
   `services/RDB/serverActions.ts`, `app/api/auth/wallet-token/route.ts`.
   `services/wallet/core/` stays untouched.
8. **Translations.** Remove `"Failed to load wallet balance"`,
   `"Retry fetching wallet balance"` and `"Your Balance"` from
   `public/translations/translations.{ar,tr,ku}.js` — each key only, in all
   three files. Before each removal, re-run `git grep -F '"<key>"'` on `*.ts` /
   `*.tsx` and keep the key if any caller is left. Keep `"RDB Wallet"`,
   `"Wallet Transactions"` and `"Retry"` (still used).
9. **Env examples.** Remove the `WALLET_BACKEND_URL` and `WALLET_PUBLIC_API_KEY`
   lines from `.env.example` and `.env.server.example`. These files hold
   uncommitted local edits that are not ours: edit only those lines, and at
   commit time stage only those hunks (`git add -p`), never the whole file.
10. **Docs.** `CLAUDE.md`: drop "Wallet has no refresh.", drop `RDB/` from the
    services list, drop "wallet" from the backend list in the testing summary,
    and say "chat/stories tokens" in the simulate note. `docs/claude/sessions-and-tokens.md`:
    remove the wallet row. `docs/claude/testing-rules.md`: rule 3 lists no wallet
    backend and no `WALLET` label, rule 4's example says "a dead chat service"
    instead of "a dead wallet". `docs/claude/e2e-known-causes.md`: remove the
    AUTH-01 "wallet backend 502" row (the cause is gone).
11. **Tests** — the table below, then run the validation profile.
12. **Final sweep.** `git grep` for every removed name (list under Validation
    strategy) must return nothing outside `_specs/` and the out-of-scope docs;
    `pnpm knip` must show no new unused file or export.

## Files to change

App code — edit:

- `components/setting/WalletLinkCard.tsx` — drop balance load and display (AC-8).
- `components/Cart/PaymentMethod.tsx` — drop "rdb" balance, refresh and `setWalletBalance` (AC-9).
- `components/Cart/ShippingAddressContainer.tsx` — drop `order.GetWallet()` (AC-9).
- `services/order.ts` — drop `GetWallet`, `GetWalletBalanceToShow`, old imports (AC-9, AC-10).
- `store/Cart/reducer.ts` — drop `wallet`, `setWalletUser`, `setWalletBalance` (AC-9).
- `utils/orderFunnel.ts` — drop `WALLET_BALANCE_REFRESHED` (AC-9).
- `services/auth.ts` — drop `checkWallet`, wallet store writes, dead wallet update/rollback (AC-3, AC-10).
- `services/home.ts` — drop `walletUser` restore (AC-3).
- `store/auth/reducer.tsx` — drop `userWallet`, `loginSuccessWallet` (AC-5).
- `hooks/useUserData.tsx` — drop `userWallet` (AC-5).
- `components/Home/AuthNavContainer.tsx` — drop the `WALLET_USER` read (AC-4, AC-5).
- `components/Home/UserNavTopSection.tsx` — drop `userWallet` (AC-5).
- `utils/server/finishLogin.ts` — drop the wallet login and its cookies / answer field (AC-1, AC-2).
- `utils/fetch/Endpoints.ts` — drop `LOG_IN_WALLET_ENDPOINT` (AC-10).
- `utils/server/tokenManager.ts` — drop wallet proxy entry, `walletUser`, `sanitizeWalletUser` (AC-5, AC-7, AC-10).
- `utils/authMe.ts` — drop `walletUser` (AC-5).
- `utils/fetchData.ts` — drop the `"wallet"` server type, stale-token entry, case label (AC-7).
- `utils/cookies/cookie-manager.ts` — drop the two cookie names (AC-4).
- `serverRequests/HandleAuthedFetch.ts` — drop them from the lists (AC-4).
- `app/api/auth/clear-tokens/route.ts` — same (AC-4).
- `app/api/auth/expire/route.ts` — same (AC-4).
- `app/api/auth/register-device/route.ts` — same (AC-4).
- `app/api/auth/update-user/route.ts` — same (AC-4).
- `app/api/auth/simulate/route.ts` — drop `walletToken` handling (AC-4).
- `app/api/internal/mobile-error-log/route.ts` — drop `walletToken` (AC-11).
- `public/translations/translations.ar.js`, `translations.tr.js`, `translations.ku.js` — drop three keys (AC-13).
- `.env.example`, `.env.server.example` — drop two lines each (AC-12).

App code — delete:

- `services/wallet/index.ts`, `services/wallet/types.ts`, `services/wallet/reauthFlag.ts` (AC-10).
- `services/RDB/index.ts`, `services/RDB/serverActions.ts` (AC-10).
- `app/api/auth/wallet-token/route.ts` (AC-6).

Docs — edit:

- `CLAUDE.md`, `docs/claude/sessions-and-tokens.md`, `docs/claude/testing-rules.md`, `docs/claude/e2e-known-causes.md` (AC-14).
- `docs/posthog-events.md` — drop `wallet_balance_refreshed` (AC-9).

Tests — delete (their unit is deleted):

- `tests/services/wallet/index.test.ts`, `tests/services/walletReauthFlag.test.ts`,
  `tests/app/api/auth/wallet-token/route.test.ts`.

Tests — edit (named in the Tests table):

- `tests/app/api/auth/login/route.test.ts`
- `tests/app/api/qr-login/routes.test.ts`
- `tests/services/auth.otp.test.ts`
- `tests/services/home.checkLogin.test.ts`
- `tests/services/auth.profile.test.ts`, `tests/services/auth.session.test.ts`, `tests/services/authRefreshSession.test.ts` — drop the `services/wallet` mock line.
- `tests/mocks/authGraph.ts` — drop `makeWalletMock` and `WALLET_USER`.
- `tests/mocks/cookieManager.ts` — drop the two cookie names.
- `tests/utils/cookieManager.test.ts`
- `tests/app/api/auth/clear-tokens/route.test.ts`, `expire/route.test.ts`, `logout/route.test.ts`, `register-device/route.test.ts`, `update-user/route.test.ts`, `simulate/route.test.ts`
- `tests/serverRequests/HandleAuthedFetch.test.ts`
- `tests/app/api/auth/me/route.test.ts`, `tests/app/api/auth/refresh/route.test.ts`, `tests/app/api/proxy/route.test.ts` — drop wallet env stubs.
- `tests/utils/server/tokenManager.test.ts`
- `tests/utils/fetchData.test.ts`
- `tests/store/auth/reducer.test.ts`
- `tests/hooks/useUserData.test.ts`
- `tests/components/Home/AuthNavContainer.test.tsx`, `tests/components/Home/UserNavTopSection.test.tsx`
- `tests/components/setting/WalletLinkCard.test.tsx`
- `tests/components/Cart/PaymentMethod.test.tsx`
- `tests/services/orderClass.test.ts`
- `tests/store/cartReducer.test.ts`
- Browser suite: `tests/e2e/actions/auth.ts`, `tests/e2e/auth.live.spec.ts`,
  `tests/e2e/session-recovery.live.spec.ts`, `tests/e2e/harness/env.ts`,
  `tests/e2e/harness/redact.ts`, `tests/e2e/scenarios/chat.ts`,
  `tests/e2e/scenarios/index.ts`.

Not changed (checked): `next.config.ts` (comment only), `utils/server/httpObservability.mjs`
(`"wallet"` there is the `/settings/wallet` page), `tests/e2e/harness/guard.ts`
(a host name, not a cookie or a call), every file under `services/wallet/core/`
and the `components/DemoApp1/*Wallet*` / `wallet*` files.

## Integration surface

- **Components / shared config touched:** the OTP and QR sign-in routes (through
  `finishLogin.ts`); `/api/auth/me` (through `getCurrentUser`); `/api/proxy`
  (through `ALLOWED_SERVERS` / `getServerBaseUrl` / `getTokenForServer`); the
  client request layer `fetchData` (server type union, `STALE_TOKENS_FOR`, the
  401 `switch`); the cookie name table `COOKIE_NAMES` and `HTTPONLY_COOKIE_NAMES`;
  the logout / expire / clear-tokens / register-device / update-user cookie
  lists; the combined Zustand store (`auth` and `Cart` slices); the settings
  page; the old checkout (`CartProvider` → `OrdersPage`); the translation files;
  the env examples; the PostHog event list; CLAUDE.md and `docs/claude/*`.
- **Who else depends on them:** every sign-in (OTP and QR) and every session
  restore; every proxied call of every service (market, chat, stories,
  comments, elastic, market-dashboard) passes `isAllowedServer`; every 401 in
  the browser runs the `fetchData` switch; every sign-out and expiry runs the
  cookie lists; the **core wallet** reaches its backend through `fetchData`
  with `server: "market"` and the market token, so it shares `fetchData` and
  `/api/proxy` but not the wallet entries removed here; the browser suite's
  sign-in checks read the sign-in answer.
- **Overlapping flows:** `fetchData`'s 401 switch has fall-through cases
  (`chat` → `stories` → `comments` → `wallet`, then the shared `need_auth`
  code). Removing the `case "wallet":` label must leave that shared code in
  place for chat, stories and comments. `STALE_TOKENS_FOR` keys the cleanup per
  service; removing the wallet key must not change the others. The cookie
  lists are shared by logout and expiry; only the two wallet names leave.
- **Ordering / lockstep dependencies:** the cookie names, the store fields and
  `sanitizeWalletUser` are imported in many places, so their removal and every
  caller's change land in one commit — typecheck fails in between. Tests change
  in the same commit as the code they cover. The env-example edits must be
  staged by hunk, so the unrelated local edits stay unstaged.
- **What breaks if this is wrong:** (1) a missed `COOKIE_NAMES.WALLET_*` or store
  field → typecheck error (caught by `tsc`); (2) a removed shared line in the
  `fetchData` 401 switch → chat / stories / comments stop showing the
  re-verify prompt (caught by `tests/utils/fetchData.test.ts` chat/stories/comments
  cases); (3) a wrong `Promise.all` shape in `finishLogin.ts` → chat / stories /
  comments tokens land in the wrong cookies (caught by the login and QR route
  tests, which check each cookie by name); (4) removing a still-used translation
  key → `pnpm lint` i18n error; (5) a core wallet file edited by mistake →
  visible in the diff (AC-15).

## Tests

Searched `tests/` with `git grep` for every old-wallet name (2026-12-09). Each
row extends or edits the existing file for that unit; no new test file is
created.

| AC   | Existing coverage found | Disposition | Test file | Test case / name |
|------|-------------------------|-------------|-----------|------------------|
| AC-1 | `tests/app/api/auth/login/route.test.ts` — cases assert `WALLET_TOKEN` / `WALLET_USER` writes (lines 283, 342, 393, 413, 463, 648) and the wallet API key header (551) | extend | `tests/app/api/auth/login/route.test.ts` | Change the existing cases to drop wallet expectations; add "an OTP sign-in calls chat, stories and comments and never the old wallet service, and its answer has no WalletUser" (no fetch to the wallet address, no `rdb_at` / `WALLET_USER` write, `is_failed` never lists `WALLET`) |
| AC-2 | `tests/app/api/qr-login/routes.test.ts:299` — asserts no call to `WALLET_BACKEND_URL` | extend | `tests/app/api/qr-login/routes.test.ts` | Replace the env-based check with "a QR sign-in answer has no WalletUser field" and keep "calls only chat, stories and comments" |
| AC-3 | `tests/services/auth.otp.test.ts` (5 wallet lines: `checkWallet` called, `userWallet` stored); `tests/services/home.checkLogin.test.ts:142` "signs a verified shopper into the market, chat, stories and wallet" | extend | `tests/services/auth.otp.test.ts`, `tests/services/home.checkLogin.test.ts` | auth.otp: "a sign-in stores market, chat and stories users and makes no wallet call" (replaces the `checkWallet` assertions). checkLogin: rename to "…market, chat and stories" and assert no wallet user is stored |
| AC-4 | cookie lists asserted in `tests/utils/cookieManager.test.ts`, `tests/app/api/auth/{clear-tokens,expire,logout,register-device,update-user,simulate}/route.test.ts`, `tests/serverRequests/HandleAuthedFetch.test.ts` | extend | those files | Drop the wallet names from each expected list; in `tests/utils/cookieManager.test.ts` add "the cookie table has no old wallet token or wallet user name". The grep in Validation strategy proves the rest |
| AC-5 | `tests/utils/server/tokenManager.test.ts:559-595` (`walletUser` in `getCurrentUser`); `tests/store/auth/reducer.test.ts:248` "merges into an existing wallet record"; `tests/hooks/useUserData.test.ts`; `tests/components/Home/{AuthNavContainer,UserNavTopSection}.test.tsx` | extend | those files | tokenManager: "the current user has market, chat and stories parts and no walletUser". reducer: delete the `loginSuccessWallet` case and the `userWallet` expiry expectations. useUserData / nav: drop `userWallet` from the expected shape |
| AC-6 | `tests/app/api/auth/wallet-token/route.test.ts` | existing → deleted with its unit | — | Proof is the file being absent plus the grep for `wallet-token` (Validation strategy) |
| AC-7 | `tests/utils/server/tokenManager.test.ts:154-165, 361-373, 626-646` (wallet allowed, its token, its host); `tests/utils/fetchData.test.ts:1852, 1884, 2189` (wallet server cases) | extend | `tests/utils/server/tokenManager.test.ts`, `tests/utils/fetchData.test.ts` | tokenManager: remove `wallet` rows from "allows %s" / token / host tables, and add `"wallet"` to the "refuses %s" table. fetchData: remove the wallet-server cases; keep the chat / stories / comments 401 cases unchanged (guard for the fall-through) |
| AC-8 | `tests/components/setting/WalletLinkCard.test.tsx` — "the balance" block (lines 51-99) and "tapping the card" block (101-130) | extend | `tests/components/setting/WalletLinkCard.test.tsx` | Delete the "the balance" block; add "shows the icon and label, and no balance, spinner or retry" and "makes no wallet call on mount"; keep "opens the wallet page for a signed-in shopper" and the guest cases |
| AC-9 | `tests/components/Cart/PaymentMethod.test.tsx:74-84, 132-146, 173-211`; `tests/services/orderClass.test.ts:337-377, 1128-1150`; `tests/store/cartReducer.test.ts:527-568, 586, 1305` | extend | `tests/components/Cart/PaymentMethod.test.tsx`, `tests/services/orderClass.test.ts`, `tests/store/cartReducer.test.ts` | PaymentMethod: delete the two refresh cases; change "shows one row for each method" to assert the RDB row shows no `wallet-balance` number; change "copies the right balance" so the RDB pick sets `payment: [{ id: 1, balance: total }]`. orderClass: delete the `GetWallet` / `GetWalletBalanceToShow` cases and the old-wallet mocks; keep both `GetWalletTransactions` cases. cartReducer: delete the `setWalletUser` / `setWalletBalance` cases; change line 586 and 1305 cases to the cash-only form |
| AC-10 | none for "absent" — searched `tests/` | existing (search) | — | Proof is the grep list in Validation strategy returning nothing; `tsc` proves no import is left |
| AC-11 | `tests/app/api/internal/mobile-error-log/` has no wallet assertion (grep) | existing | `tests/app/api/internal/mobile-error-log/*` | Runs unchanged in the unit suite; the grep for `walletToken` proves the removal |
| AC-12 | none — config-only | none — config-only | — | Proof is `git diff` of the two env examples for this ticket showing only the four removed lines |
| AC-13 | i18n lint and parity checks | existing | — | `pnpm lint` and `pnpm lint:i18n-parity` (profile checks) plus the per-key grep in step 8 |
| AC-14 | none — docs-only | none — docs-only | — | Proof is the grep of the four docs for the old wallet login / token |
| AC-15 | `tests/services/wallet/core/*.test.ts`, `tests/components/DemoApp1/screens/WalletLive*.test.tsx`, `tests/components/DemoApp1/{walletLive,useWalletData}.test.*` | existing | those files | Run unchanged in the unit suite; `git diff --stat` shows no core wallet file |
| AC-16 | `tests/e2e/actions/auth.ts:815-838, 903, 984` (`session.wallet`, `missing("WALLET", …)`); cookie lists in `auth.live.spec.ts:79-80`, `session-recovery.live.spec.ts:289-290` | extend | `tests/e2e/actions/auth.ts`, `tests/e2e/auth.live.spec.ts`, `tests/e2e/session-recovery.live.spec.ts`, `tests/e2e/harness/env.ts`, `tests/e2e/harness/redact.ts`, `tests/e2e/scenarios/chat.ts`, `tests/e2e/scenarios/index.ts` | Drop `wallet` from the session shape, the per-backend list and the `expect.soft`; drop the two cookie names from the lists; drop `WALLET_BACKEND_URL` from `BACKEND_ADDRESS_KEYS`, `rdb_at` from the redaction pattern, and the `walletUser` / `WalletUser` fields from the fake answers. Typecheck covers these files; a live run is by hand |
| AC-17 | the validation profile | existing | — | `logic-change` profile + `pnpm lint:i18n-parity` + `pnpm knip` |

## Validation strategy

- Validation profile: `logic-change` (lint, typecheck, unit-tests).
- Profile source: `pre-existing` (`.claude/project-config.yaml`).
- Also run at `/verify`, outside the profile: `pnpm lint:i18n-parity` (AC-13)
  and `pnpm knip` (AC-17, compare to a run on `development` before the change).
  Typecheck runs after `next typegen` (CI note in memory).
- Grep proof (AC-4, AC-6, AC-10, AC-11, AC-14), each must return nothing outside
  `_specs/`, `docs/features/`, `docs/production-readiness/`, `docs/pm-*`,
  `docs/superpowers/`, `docs/posthog-events-mobile.md` and `security-check/`:
  `WALLET_TOKEN`, `WALLET_USER`, `rdb_at`, `WalletUser`, `walletUser`,
  `userWallet`, `loginSuccessWallet`, `checkWallet`, `createWallet`,
  `GetWalletBalance`, `GetWallet\(`, `setWalletUser`, `setWalletBalance`,
  `WALLET_REAUTH_ON_401`, `reauthFlag`, `sanitizeWalletUser`,
  `LOG_IN_WALLET_ENDPOINT`, `WALLET_BACKEND_URL`, `WALLET_PUBLIC_API_KEY`,
  `wallet-token`, `walletToken`, `services/RDB`, `server: "wallet"`,
  `WALLET_BALANCE_REFRESHED`, `wallet_balance_refreshed` (except the mobile doc).
- AC-15: `git diff --stat development` lists no file under `services/wallet/core/`
  and no `components/DemoApp1/*Wallet*` / `wallet*` file.
- A known flaky unit test can fail once in a full run (memory note): a red that
  is not in a file this plan names is re-run alone before it is judged.

## Rollback

- One branch, `ticket/remove-old-wallet-service`, one PR into `development`.
  Rollback is `git revert` of the merge commit. No data, schema or server
  config changes; the old wallet service and its env vars on the servers are not
  touched, so a revert brings the old login back at once.

## Out of scope

- The core wallet (`services/wallet/core/*`, the `/settings/wallet` page and
  its screens) and `order.GetWalletTransactions` (OQ-3).
- Feature, readiness and status-report docs that mention the old wallet or the
  bank widget (`docs/features/C-payments-wallet-banking/*`,
  `docs/production-readiness/*`, `docs/pm-status-report-*`,
  `docs/posthog-events-mobile.md`, `security-check/*`). Not yet ticketed.
- Server env on the Turkish server and Vercel.
- The old checkout's payment logic, and the "RDB Wallet" label itself.
- Removing the simulate route.
