---
ticket: remove-old-wallet-service
stage: intake
mode: standard
status: complete
owner: developer
updated: 2026-12-09
links:
  clickup:
  github:
---

# Intake — remove-old-wallet-service

> First stage. Qualify the request only. **No technical planning allowed.**

## Ticket Reference

- Slug: `remove-old-wallet-service`
- No ClickUp ticket was given.
- Source: the owner's request in the conversation of 2026-12-09:
  "we need to remove the unused wallet code, functions, the wallet login also,
  use the workflow".

## Ticket Summary

The web app holds two wallet systems. The **old wallet** talks to a separate
wallet service: it logs in to that service at sign-in and keeps its own cookies
and store state. The **new real wallet** (`services/wallet/core/*`, on the core
backend) replaced it and went live on `development` on 2026-12-07. The owner
wants the old wallet removed: its login at sign-in and every piece of its code
that nothing uses any more. The new real wallet stays as it is.

## Ticket Metadata

- id / slug: `remove-old-wallet-service`
- title: Remove the old wallet service - its login at sign-in and its unused code
- owner: developer
- created: 2026-12-09
- links: none yet

## The request (first look, not a plan)

What a first read of the tree shows. `research` checks each item and finds the
full list.

- **Old wallet login at sign-in:** `services/auth.ts` reads
  `response.WalletUser`, calls `checkWallet` and `loginSuccessWallet`, and keeps
  a disabled wallet profile update (`server: "wallet"`) with its rollback.
- **Old wallet cookies:** `WALLET_TOKEN` and `WALLET_USER`, named in the cookie
  lists of `HandleAuthedFetch.ts`, `app/api/auth/clear-tokens`, `expire`,
  `register-device`, `update-user` and `simulate`.
- **Old wallet service code:** `services/wallet/index.ts` (Server Actions with
  their own `fetchServerData`), `services/wallet/types.ts`, and
  `services/wallet/reauthFlag.ts` (used by `services/order.ts`).
- **Old wallet token route:** `app/api/auth/wallet-token/route.ts`, which hands
  the raw wallet token to "the RDB widget".
- **Old wallet user state:** `userWallet` in `hooks/useUserData.tsx` and the auth
  store.
- Their unit tests under `tests/` (for example
  `tests/app/api/auth/wallet-token/route.test.ts`,
  `tests/services/wallet/index.test.ts`, `tests/services/walletReauthFlag.test.ts`).

## Owner decisions so far

- 2026-12-09: scope is the **old wallet service only**. Remove its login at
  sign-in (`WalletUser`, `WALLET_TOKEN` / `WALLET_USER`), `services/wallet/index.ts`,
  `/api/auth/wallet-token`, and any old-wallet code with no caller. **Keep the new
  real wallet** (`services/wallet/core/*` and the screens that use it) unchanged.
  The owner chose this option when asked.
- 2026-12-09: start this work item while
  `chat-reminders-tags-archive-unread-edit` is still open at `verify`. The owner
  chose this when asked.
- 2026-12-09: run it as a `_specs/` work item ("use the workflow").

## User Story

> As the Trydos team, I want the old wallet service code and its login at
> sign-in removed, so that sign-in no longer depends on a service the app does
> not use, no unused wallet cookie or token route stays in the app, and the code
> holds only the wallet that is live.

## Acceptance Criteria Presence Check

- Present? no
- Notes: The request names the target (old wallet service, its login, unused
  code) and what must stay (the new real wallet). No `AC-n` exist yet. `spec`
  writes them after `research` finds the full list and proves each item has no
  live caller.

## Test Cases Presence Check

- Present? no
- Notes: The unit suite has tests for some of the old wallet code. `research`
  lists them; `plan` decides for each one: remove it with its code, or change it.

## Workflow Type Check

- Is the goal to *understand* something that already exists? no — the owner
  wants code removed.
- Is the goal to *choose between options*? no — the owner already chose the
  scope (old wallet service only).
- Does a command reproduce behaviour contradicting a *sourced* expectation? no —
  this is a clean-up, not an incident.
- Is the change to make already known, leaving only building it? yes — remove
  the old wallet service code; `research` finds its exact edges.

**How the type was resolved** (CU-7):

| | |
|---|---|
| Resolved type | `development` |
| Source | `argument` |
| ClickUp field said | — |
| Argument said | `development` |

## Missing Information

- The full, proven list of old-wallet code with no live caller (for `research`).
- Whether any live flow still reads the old wallet data: for example the RDB
  payment screens (`services/rdbPayment.ts`, `components/Cart/RdbPayment*.tsx`),
  `services/order.ts` (`WALLET_REAUTH_ON_401`), and the `rdb` package that
  `/api/auth/wallet-token` serves (for `research`).
- Whether the core backend still sends `WalletUser` in the sign-in answer, and
  whether removing the read changes anything a user can see (for `research`).

None of these block intake. They are the questions `research` must answer.

## Readiness Status

`READY`

- Justification: the owner gave the goal and the scope, and chose what stays.
  The open items above are discovery work for `research`, not missing
  requirements.
