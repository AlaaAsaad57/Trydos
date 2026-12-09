---
ticket: remove-old-wallet-service
stage: implement
mode: standard
status: complete
owner: developer
updated: 2026-12-09
links:
  clickup:
  github:
---

# Implement — remove-old-wallet-service

> Record of what was actually built, following `plan.md`.

Branch: `ticket/remove-old-wallet-service`, cut from `development` at
`f7939d88e`. No commit was made (IM-9). About 80 files changed: 221 lines added,
2210 removed (`git diff --stat HEAD`). That count also includes your own
uncommitted edits in `.gitignore`, `.env.example` and `.env.server.example`.

## Changes made

App code, by plan step:

- **Step 1 — UI reads**
  - `components/setting/WalletLinkCard.tsx` — removed the balance load, the spinner, the "--" mark, the retry button and its tooltip, and the commented `rdb` imports. The icon, the label, the `aria-label`, the dimmed guest look and the tap (wallet page or sign-in) stay.
  - `components/Cart/PaymentMethod.tsx` — removed `refreshWallet`, the refresh button, `walletLoading`, `wallet` / `currency` / `setWalletBalance` from the store read, the `setWalletBalance()` call, the `useState` / `LogError` / `order` imports, and the "Your Balance" label and the `wallet-balance` number in `TryDosWalletInput`. The RDB pick still writes `payment: [{ id: 1, balance: total }]`.
  - `components/Cart/ShippingAddressContainer.tsx` — removed `order.GetWallet()`.
- **Step 2 — order service and Cart store**
  - `services/order.ts` — removed `GetWallet`, `GetWalletBalanceToShow`, the two old-wallet imports, and the imports that became unused (`getCurrency`, `COOKIE_NAMES` / `getCookie`). `GetWalletTransactions` (core wallet) stays.
  - `store/Cart/reducer.ts` — removed `wallet`, `setWalletBalance` and `setWalletUser`.
  - `utils/orderFunnel.ts` — removed `WALLET_BALANCE_REFRESHED`.
  - `docs/posthog-events.md` — removed `wallet_balance_refreshed`.
- **Step 3 — sign-in, client side**
  - `services/auth.ts` — removed the `checkWallet` import and call, `loginSuccessWallet` / `userWallet` in `applySignedIn` and `UpdateProfile`, the commented-out wallet `/users/me` PATCH block, `wallet_done` with its rollback block, and the imports that became unused (`getMediaImageBaseUrl`, and `language` in `UpdateProfile`). Fixed the timeout comment.
  - `services/home.ts` — removed the `walletUser` restore.
  - `store/auth/reducer.tsx` — removed `userWallet` (initial state and the expiry branch) and `loginSuccessWallet`.
  - `hooks/useUserData.tsx`, `components/Home/AuthNavContainer.tsx`, `components/Home/UserNavTopSection.tsx` — removed `userWallet`.
- **Step 4 — sign-in, server side**
  - `utils/server/finishLogin.ts` — removed the wallet `safeServiceLogin` call, so `Promise.all` has three entries in both branches. Also removed:
    - `SKIPPED` (its only use was the wallet slot, as panel finding N-4 said);
    - the `X-merchant-api-key` branch;
    - the `WALLET` failure push;
    - the `WALLET_TOKEN` and `WALLET_USER` writes;
    - `WalletUser` in the answer.

    The doc comments were updated to match.
  - `utils/fetch/Endpoints.ts` — removed `LOG_IN_WALLET_ENDPOINT`.
- **Step 5 — session read and proxy**
  - `utils/server/tokenManager.ts` — removed `"wallet"` from `ProxiedServer` and `ALLOWED_SERVERS`, and removed its base-URL case, its token case, `walletUser` in `getCurrentUser`, and `sanitizeWalletUser` with its export. Fixed two comments.
  - `utils/authMe.ts` — removed `walletUser`.
  - `utils/fetchData.ts` — removed `"wallet"` from `ServerType`, its `STALE_TOKENS_FOR` entry, and the `case "wallet":` label. The shared `need_auth` code now sits under the `comments` case, after its refresh attempt. It still runs for chat and stories by fall-through. Fixed four comments.
- **Step 6 — cookies**
  - `utils/cookies/cookie-manager.ts` — removed `WALLET_USER` and `WALLET_TOKEN` from the name table and from the HttpOnly list.
  - Removed the two names from the lists in `serverRequests/HandleAuthedFetch.ts`, `app/api/auth/clear-tokens/route.ts`, `app/api/auth/expire/route.ts`, `app/api/auth/register-device/route.ts` and `app/api/auth/update-user/route.ts`.
  - Removed the `walletToken` handling from `app/api/auth/simulate/route.ts` and `app/api/internal/mobile-error-log/route.ts`.
  - Fixed the comments that listed the wallet.
- **Step 7 — deleted**
  - `services/wallet/index.ts`, `services/wallet/types.ts`, `services/wallet/reauthFlag.ts`
  - `services/RDB/index.ts`, `services/RDB/serverActions.ts`
  - `app/api/auth/wallet-token/route.ts`

  `services/wallet/core/` is untouched.
- **Step 8 — translations**
  - `public/translations/translations.{ar,tr,ku}.js` — removed `"Your Balance"`, `"Failed to load wallet balance"` and `"Retry fetching wallet balance"`, 3 lines per file.
  - Before the removal, a grep found no caller of these keys. Longer keys such as `"Your Balance is insufficient"` stay.
- **Step 9 — env examples**
  - `.env.example` — removed `WALLET_BACKEND_URL`, `WALLET_PUBLIC_API_KEY` and `WALLET_SECRET_KEY`. The third one is a deviation, see below.
  - `.env.server.example` — removed `WALLET_BACKEND_URL` and `WALLET_PUBLIC_API_KEY`.
- **Step 10 — docs**
  - `CLAUDE.md` — removed "Wallet has no refresh.", `RDB/` from the services list, "wallet" from the backend list, and "wallet" from the simulate note.
  - `docs/claude/sessions-and-tokens.md` — removed the wallet row.
  - `docs/claude/testing-rules.md` — rules 3 and 4 no longer name the wallet.
  - `docs/claude/e2e-known-causes.md` — removed the AUTH-01 "wallet backend 502" row.

## Changes prepared (uncommitted)

All of the above, plus the test files below. They are on the working tree of
`ticket/remove-old-wallet-service`. **Delivery rule (panel S-1):**
- Commit by explicit path. Never use `git add -A` or the publish helper while your local edits exist.
- In `.env.example` and `.env.server.example`, your own `COMMENT_PRODUCTS_BACKEND_URL` lines sit **in the same diff block** as the removed wallet lines. So split that block by hand when you stage it (`git add -p`, then `e`), and check `git diff --cached` before the commit.
- Do not stage `.gitignore`.

## Deviations from plan

1. **`utils/serverErrorReporter.ts` was edited, and the plan did not list it.** It read `COOKIE_NAMES.WALLET_TOKEN` and sent `walletToken` in every server error log. Without this edit the app does not compile after Step 6, so it is a forced follow-on of FR-4 / FR-11 and not new scope. Research missed it because its grep listed `walletToken` only in `mobile-error-log`.
2. **`WALLET_SECRET_KEY` was also removed from `.env.example`.** It sat next to the two planned lines, belongs to the same old wallet, and no code reads it (`.env.server.example` already lists it as "no app code reads it"). FR-12's intent is "drop the old wallet settings".
3. **`useUserData` makes fewer `/api/auth/me` calls.** It used to refetch whenever `userWallet` was empty, and on staging that was almost always, because the wallet login failed. Now it refetches only when the market, chat or stories record is missing. This follows directly from FR-5. It is a small saving, not a change a user can see.
4. **Not changed: `app/simulateUser/page.tsx`.** The tester-only page still sends a `walletToken` field, and the simulate route now ignores it. CLAUDE.md says not to build on that route, and the plan did not list the page, so it was left alone.
5. **`tests/components/Cart/ShippingAddressContainer.test.tsx` was edited, and the plan did not list it.** It asserted that the shipping step calls `order.GetWallet()`, the call Step 1 removes. So the plan's own Step 1 made it fail. Research missed it, because the file names only `GetWallet:` (a mock key) and the grep looked for `GetWallet(`. The change: the `GetWallet` mock was removed, and the case is now "loads the saved addresses and the country list…". It is a forced follow-on of AC-9 and adds no new behaviour.
6. **`knip` could not run.** The `knip` binary is not installed in this repo (`'knip' is not recognized`). Instead, I checked by hand each export the change could leave without a caller:
   - `getCurrency` in `utils/tinyUtils.tsx` — still used by `components/Cart/CartProvider.tsx`;
   - `getMediaImageBaseUrl` — 4 other callers;
   - `ORDER_EVENTS` — still used.

## Tests written

| AC   | Test file | Test case | Disposition carried out |
|------|-----------|-----------|-------------------------|
| AC-1 | `tests/app/api/auth/login/route.test.ts` | new case "calls chat, stories and comments and never the old wallet service" (no call to `/auth/phone/login-with-id-token`, chat / stories / comments each called by name, no `rdb_at` / `WALLET_USER` write, no `WalletUser`). Wallet expectations removed from 8 cases; the timeout case now uses comments; the wallet-profile case was removed. | extend |
| AC-2 | `tests/app/api/qr-login/routes.test.ts` | "calls no old wallet service and answers with no WalletUser field" (replaces the env-based check) | extend |
| AC-3 | `tests/services/auth.otp.test.ts` | "writes the market, chat and stories records, each marked verified, and no wallet record (AC-5)" | extend |
| AC-3 | `tests/services/home.checkLogin.test.ts` | "signs a verified shopper into the market, chat and stories, and keeps no old wallet user" | extend |
| AC-3 | `tests/services/{auth.profile,auth.session,authRefreshSession}.test.ts`, `tests/mocks/authGraph.ts` | removed the `services/wallet` mock and `makeWalletMock` | extend |
| AC-4 | `tests/utils/cookieManager.test.ts` | new case "has no old wallet token or old wallet user cookie in the table"; wallet names removed from `mustBeHidden` | extend |
| AC-4 | `tests/mocks/cookieManager.ts`; `tests/app/api/auth/{clear-tokens,expire,logout,register-device,update-user,simulate}/route.test.ts`; `tests/serverRequests/HandleAuthedFetch.test.ts` | removed the wallet names from the expected lists. Clear-tokens now uses `CHAT_REFRESH_TOKEN` / `STORIES_TOKEN`, and update-user uses `USER_STORIES` / `USER_DATA`, where the wallet names stood in. | extend |
| AC-4 | `tests/app/api/auth/{me,refresh}/route.test.ts`, `tests/app/api/proxy/route.test.ts` | removed the wallet env stubs. Refresh keeps `"wallet"` in its "not eligible" list, which is still true. | extend |
| AC-5 | `tests/utils/server/tokenManager.test.ts` | "gathers every profile…" now asserts no `walletUser`; the `sanitizeWalletUser` cases were removed | extend |
| AC-5 | `tests/store/auth/reducer.test.ts`, `tests/hooks/useUserData.test.ts`, `tests/components/Home/{AuthNavContainer,UserNavTopSection}.test.tsx` | removed `userWallet` / `loginSuccessWallet`. AuthNavContainer asserts that no `userWallet` reaches the nav. | extend |
| AC-6 | `tests/app/api/auth/wallet-token/route.test.ts` | deleted with its route | existing → deleted |
| AC-7 | `tests/utils/server/tokenManager.test.ts` | `"wallet"` added to the "refuses %s" table; wallet rows removed from the allow, token and host tables | extend |
| AC-7 | `tests/utils/fetchData.test.ts` | removed "wallet 401 need_auth succeeds" and the wallet clear-tokens row. The cleanup-failure case now runs on comments. The chat / stories / comments 401 cases are unchanged (the fall-through guard). | extend |
| AC-8 | `tests/components/setting/WalletLinkCard.test.tsx` | "shows the icon and label, and no balance, spinner or retry"; "makes no wallet call when it opens"; tap cases kept | extend |
| AC-9 | `tests/components/Cart/PaymentMethod.test.tsx` | the row test asserts no `wallet-balance` and no `refresh-wallet`; the RDB pick asserts `[{ id: 1, balance: 100 }]`; the two refresh cases were removed | extend |
| AC-9 | `tests/services/orderClass.test.ts` | removed the `GetWallet` / `GetWalletBalanceToShow` cases and the old-wallet mock; both `GetWalletTransactions` cases kept | extend |
| AC-9 | `tests/components/Cart/ShippingAddressContainer.test.tsx` | the `GetWallet` mock removed; the case is now "loads the saved addresses and the country list, and keeps the list for the session" (deviation 5) | extend (not declared in plan) |
| AC-9 | `tests/store/cartReducer.test.ts` | removed the `setWalletUser` / `setWalletBalance` cases and the collision case. The setter case is now cash-only. | extend |
| AC-10 | — | grep sweep (Validation below) | existing (search) |
| AC-11 | `tests/app/api/internal/mobile-error-log/*` | runs unchanged in the full suite | existing |
| AC-12 | — | diff of the env examples (to be read from the staged diff, panel N-2) | none — config-only |
| AC-13 | — | `pnpm lint:i18n-parity` and the key grep | existing |
| AC-14 | — | grep of the four docs | none — docs-only |
| AC-15 | core wallet tests | run unchanged in the full suite | existing |
| AC-16 | `tests/e2e/actions/auth.ts`, `tests/e2e/auth.live.spec.ts`, `tests/e2e/session-recovery.live.spec.ts`, `tests/e2e/harness/env.ts`, `tests/e2e/harness/redact.ts`, `tests/e2e/scenarios/chat.ts`, `tests/e2e/scenarios/index.ts` | removed `wallet` from the session shape, the leg list and the `expect.soft`, plus the two cookie names, `WALLET_BACKEND_URL`, `rdb_at` from the redaction pattern, and the `walletUser` / `WalletUser` fakes | extend |
| AC-17 | — | the validation profile | existing |

Deleted test files (their unit is gone): `tests/services/wallet/index.test.ts`,
`tests/services/walletReauthFlag.test.ts`,
`tests/app/api/auth/wallet-token/route.test.ts`.

Some names still appear in the tests, and only in **absence checks**:
`rdb_at`, `WALLET_USER`, `WalletUser`, `walletUser`, `userWallet`. These are the
AC-1 / AC-2 / AC-3 / AC-4 / AC-5 assertions themselves. The AC-4 / AC-10 grep
treats them as expected.

## Findings — confirmed bugs, out of scope

none

## Validation run during implementation

- `node_modules/.bin/tsc --noEmit --pretty false` (after `npx next typegen`) — exit 0, the whole repo with tests.
- `pnpm lint:i18n-parity` — exit 0, "3066 keys present in all three files".
- `pnpm lint` — exit 1, with **3 errors, all from before this change and in files it does not touch**:
  - `components/Chat/components/TaggedMessages.tsx:142` — key "Search a tag" missing;
  - `components/Chat/components/messages/MessageTagPicker.tsx:88` — key "New tag" missing;
  - `tests/components/DemoApp1/walletLive.test.tsx:92` — reassigns a variable.

  Both keys are also missing at `HEAD` (`git show HEAD:…translations.ar.js` → 0 matches), and none of the three files differs from `HEAD`. The change adds no lint error.
- Each changed test file was run on its own: all passed.
- Grep sweep: no removed name is left in app code. The exceptions are the tester-only `app/simulateUser/page.tsx` field (deviation 4) and docs outside scope (`docs/features/`, `docs/production-readiness/`, `docs/testing/summaries/`, older plans).
- `pnpm test:run` (full unit suite, 807 s) — first run: 716 files, **9 failed tests in 7 files**, 8837 passed, 1 expected fail, plus 1 unhandled error.
  - **1 failure was caused by this change:** `tests/components/Cart/ShippingAddressContainer.test.tsx` "loads the wallet, …" (deviation 5). It was fixed and re-run alone: 8/8 pass.
  - **8 failures are known and old**, and this change does not cause them. They are the exact list kept in project notes as failing on a clean `9637c646a`: NotificationItem ×2, ShopInfo, productEdit/sections, FilterItem colour, ChatListSearch, ChatLists ×2. Run alone on this branch they fail the same way (6 files, 8 failed, 130 passed), and none of those tests or their components is in the change set.
  - **The unhandled error** is the known jsdom gap: `IntersectionObserver is not defined` in `components/Listing/ListingHeaderCollapse.tsx`, raised while `tests/components/global/NavigationLoaderGate.test.tsx` ran. It is not in the change set.
