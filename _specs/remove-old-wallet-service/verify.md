---
ticket: remove-old-wallet-service
stage: verify
mode: standard
status: complete
owner: developer
updated: 2026-12-09
links:
  clickup:
  github:
---

# Verify — remove-old-wallet-service

> Final validation and impact review before the ticket is closed.

## Checks performed

- Validation profile: `logic-change` (lint, typecheck, unit-tests), from
  `.claude/project-config.yaml` (pre-existing). Extra checks from the plan:
  `pnpm lint:i18n-parity`, the grep sweep, and `knip` (could not run — not
  installed; see `implement.md` deviation 6).
- Branch `ticket/remove-old-wallet-service`, working tree, 2026-12-09. No commit.

| AC ID | Check / test case | Command (resolved) | Exit | Output summary | Result |
|-------|-------------------|--------------------|------|----------------|--------|
| AC-1 | `tests/app/api/auth/login/route.test.ts` › "calls chat, stories and comments and never the old wallet service" + the updated cookie / failure cases | declared-tests run (below) | 0 | 39 files, 884 tests passed | pass |
| AC-2 | `tests/app/api/qr-login/routes.test.ts` › "calls no old wallet service and answers with no WalletUser field" | declared-tests run | 0 | passed | pass |
| AC-3 | `tests/services/auth.otp.test.ts` › "writes the market, chat and stories records … and no wallet record"; `tests/services/home.checkLogin.test.ts` › "… keeps no old wallet user" | declared-tests run | 0 | passed | pass |
| AC-4 | `tests/utils/cookieManager.test.ts` › "has no old wallet token or old wallet user cookie in the table"; cookie-list cases in clear-tokens / expire / logout / register-device / update-user / simulate / HandleAuthedFetch | declared-tests run + grep sweep | 0 | passed; grep finds the names only in the absence checks | pass |
| AC-5 | `tokenManager.test.ts` › "gathers every profile …" (no `walletUser`); auth reducer, `useUserData`, AuthNavContainer, UserNavTopSection | declared-tests run | 0 | passed | pass |
| AC-6 | route folder absent + `git grep wallet-token` in app code | `ls app/api/auth/wallet-token`; `git grep -n wallet-token -- app components services utils hooks store serverRequests` | — | "No such file or directory"; 0 matches | pass |
| AC-7 | `tokenManager.test.ts` › "refuses %s" with `wallet`; `fetchData.test.ts` chat / stories / comments 401 cases and the comments cleanup case | declared-tests run | 0 | passed | pass |
| AC-8 | `WalletLinkCard.test.tsx` › "shows the icon and label, and no balance, spinner or retry", "makes no wallet call when it opens", tap cases | declared-tests run | 0 | 10 passed | pass |
| AC-9 | `PaymentMethod.test.tsx` (no `wallet-balance` / `refresh-wallet`; RDB pick = `[{ id: 1, balance: 100 }]`), `orderClass.test.ts`, `cartReducer.test.ts`, `ShippingAddressContainer.test.tsx` | declared-tests run | 0 | passed | pass |
| AC-10 | grep sweep for the removed names (list in `plan.md > Validation strategy`) | `git grep -n -E "<names>"` outside `_specs/`, `docs/`, `security-check/` | — | app code: 0, except the tester-only `app/simulateUser/page.tsx` field (deviation 4); tests: absence checks only | pass |
| AC-11 | `mobile-error-log` route and its tests | declared-tests run (`tests/app/api/internal`) + grep `walletToken` | 0 | passed; no `walletToken` in the route | pass |
| AC-12 | removed lines of the env examples | `git diff -U0 HEAD -- .env.example .env.server.example` | — | removed: exactly the `WALLET_*` lines (5). The `+` lines are the owner's own `COMMENT_PRODUCTS_BACKEND_URL` edits, already in the tree before this ticket. Per panel N-2, the final proof is the staged diff at delivery: those `+` lines must **not** be staged. | pass (delivery check open) |
| AC-13 | i18n parity and lint i18n rule | `pnpm lint:i18n-parity`; `pnpm lint` | 0 / 1 | parity "3066 keys present in all three files". Lint exit 1 from 3 old errors in untouched files (below); no error from the removed keys. | pass |
| AC-14 | grep the four docs for "wallet" | `grep -n -i wallet CLAUDE.md docs/claude/{sessions-and-tokens,testing-rules,e2e-known-causes}.md` | — | 1 match: `CLAUDE.md:75` lists `wallet/`, which is the core wallet folder that stays. No old login or token is described. | pass |
| AC-15 | core wallet files not changed; core wallet tests | `git status --short services/wallet components/DemoApp1`; declared-tests run incl. `tests/services/wallet/core`, `walletLive`, `useWalletData`, `WalletLive*` | 0 | only the 3 old files deleted; no `core/` or DemoApp1 file changed; tests passed | pass |
| AC-16 | browser suite files compile; wallet leg gone | `tsc --noEmit` (covers `tests/e2e`) + diff read | 0 | `session.wallet`, `missing("WALLET", …)` and the cookie names removed. A live run is by hand (not run). | pass (live run not done) |
| AC-17 | profile checks | `tsc --noEmit --pretty false` (after `next typegen`); `pnpm lint`; `pnpm test:run` | 0 / 1 / 1 | typecheck clean; lint and the full suite red only from the old baseline below | pass (baseline red, unchanged) |

## Commands run

- Declared tests, all 39 files the plan names + the core wallet tests:
  `npx vitest run tests/app/api/auth tests/app/api/qr-login/routes.test.ts tests/app/api/proxy/route.test.ts tests/app/api/internal tests/services/auth.otp.test.ts … tests/utils/serverErrorReporter.test.ts`
  ```
  Test Files  39 passed (39)
       Tests  884 passed (884)
  exit: 0
  ```
- `node_modules/.bin/tsc --noEmit --pretty false` (after `npx next typegen`)
  ```
  exit 0 (no output)
  ```
- `pnpm lint:i18n-parity`
  ```
  ✓ i18n parity OK — 3066 keys present in all three files.  exit 0
  ```
- `pnpm lint`
  ```
  ✖ 90 problems (3 errors, 87 warnings)  exit 1
  errors: TaggedMessages.tsx:142 "Search a tag" missing; MessageTagPicker.tsx:88 "New tag" missing;
          tests/components/DemoApp1/walletLive.test.tsx:92 reassigns an outer variable
  ```
  All three are older than this change: the two keys are missing at `HEAD`, and
  none of the three files differs from `HEAD`.
- `pnpm test:run` (full suite, 807 s)
  ```
  Test Files  7 failed | 709 passed (716)
       Tests  9 failed | 8837 passed | 1 expected fail (8847)
      Errors  1 error
  ```
  - 1 failure was this ticket's: `ShippingAddressContainer.test.tsx`. It was fixed during implement (deviation 5), and it now passes in the declared-tests run above.
  - 8 failures are the known old list (NotificationItem ×2, ShopInfo, productEdit/sections, FilterItem colour, ChatListSearch, ChatLists ×2). They failed on clean `9637c646a` too, and they fail the same way when run alone on this branch.
  - The 1 error is the jsdom `IntersectionObserver` gap in `ListingHeaderCollapse.tsx`.
  - None of these files is in the change set.

## Integration surface — did it hold?

- **`fetchData` 401 fall-through:** the chat, stories and comments 401 cases and their `clear-tokens` scope cases pass unchanged. The shared `need_auth` code still runs for all three.
- **`finishLogin` `Promise.all` shape:** the login and QR route tests check each cookie by name (chat, stories, comments, market). They all pass, so no token landed in the wrong cookie.
- **Proxy allow-list:** `wallet` is refused, and the other six servers are still allowed (tokenManager tests).
- **Cookie lists:** logout, expire, clear-tokens, register-device and update-user tests pass without the two names.
- **Core wallet:** it shares `fetchData` and `/api/proxy` with `server: "market"`, and its tests pass unchanged.
- **Missed by the plan:** `utils/serverErrorReporter.ts` also read the wallet cookie. It is fixed, and recorded as `implement.md` deviation 1.

## Findings — confirmed bugs, out of scope

none — no `BUG-n` was raised in implement. The old lint errors and the 8 old
unit failures are a baseline from before this ticket, not findings of it.

## Observability & runtime impact review

- Were any `observability/` runtime configs changed by this ticket? no.
- Runtime effect: each OTP sign-in makes one backend call fewer. A dead old wallet host no longer adds up to 10 s or a Sentry "login sub-service failure". Server error logs no longer carry a wallet token.

## Sign-off

- Outcome: verified
- Final ticket state: completed
- Sign-off: developer (owner instruction "continue", 2026-12-09)
- Commit: none created at verify (VF-10).
- Notes for delivery (panel S-1, N-2):
  - Commit by explicit path. Do not use `git add -A` or the publish helper.
  - Stage the env files by hunk and leave out the `COMMENT_PRODUCTS_BACKEND_URL` lines.
  - Do not stage `.gitignore`.
  - A live browser run (AUTH-01) is still to do by hand.
