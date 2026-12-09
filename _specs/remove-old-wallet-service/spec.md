---
ticket: remove-old-wallet-service
stage: spec
mode: standard
status: complete
owner: developer
updated: 2026-12-09
links:
  clickup:
  github:
---

# Spec — remove-old-wallet-service

> Define *what* must be true when done. **No implementation details, no file
> names, no code.**

## Feature Name

Remove the old wallet service — its login at sign-in and its unused code.

## Business Goal

The web app still signs every shopper in to an old, separate wallet service that
the product no longer uses. The new real wallet on the core backend replaced it
on 2026-12-07. On staging the old login fails on every sign-in today, so it adds
one failing backend call and one error report per sign-in, keeps an extra token
cookie in the browser, and shows two balances that cannot load. Removing it makes
sign-in lighter and quieter, removes a token the app does not need, and leaves
only the wallet that is live in the code.

## User Story

> As the Trydos team, I want the old wallet service code and its login at
> sign-in removed, so that sign-in no longer depends on a service the app does
> not use, no unused wallet cookie or token route stays in the app, and the code
> holds only the wallet that is live.

## Functional Requirements

- **FR-1 — No old wallet login at OTP sign-in.** An OTP sign-in signs in to the
  core/gateway backend, chat, stories and comments as before, and makes **no**
  call to the old wallet service. It sets no old wallet token cookie and no old
  wallet user cookie. The sign-in answer carries no wallet user, and its list of
  failed sub-services never names the wallet.
- **FR-2 — QR sign-in unchanged.** QR sign-in already skips the old wallet. Its
  answer also carries no wallet user field.
- **FR-3 — No old wallet call after sign-in.** After a sign-in, and when a page
  load restores a signed-in session, the browser makes no "check or create old
  wallet" call and stores no old wallet user in the app state.
- **FR-4 — Old wallet cookies are gone everywhere.** No part of the app reads,
  sets, renews or purges the old wallet token cookie (`rdb_at`) or the old
  wallet user cookie (`WALLET_USER`). Their names are removed from every cookie
  list, the purge lists included (owner decision, OQ-6).
- **FR-5 — Session read carries no wallet user.** The "who am I" session answer,
  the top navigation and the app store hold no old wallet user. Chat, stories
  and the market user behave as before.
- **FR-6 — The raw wallet token route is gone.** The route that handed the raw
  old wallet token to the removed bank widget no longer exists; a request to it
  gets "not found".
- **FR-7 — The request proxy no longer reaches the old wallet backend.** A proxy
  request that names the old wallet as its server is refused the same way as any
  unknown server. Every other server (market, market-dashboard, chat, stories,
  comments, elastic) behaves as before.
- **FR-8 — Settings wallet card keeps its link, loses its balance.** The wallet
  card on the settings page still shows its icon and its label. A tap still
  opens the wallet page for a signed-in shopper and opens sign-in for a guest. It
  shows **no** balance, no loading spinner, no error mark and no retry button,
  and it makes no wallet call (owner decision, OQ-1).
- **FR-9 — Old checkout "rdb" payment row keeps working, loses its balance.** The
  old checkout still shows the "rdb" payment row, and selecting it works as
  before. The row shows no balance number and no refresh action. Opening the
  checkout makes no old wallet call (owner decision, OQ-2).
- **FR-10 — Old wallet code is gone.** The old wallet Server Actions, their types,
  the always-off "re-verify on wallet 401" switch, the commented-out profile
  update to the old wallet (with its rollback), the old wallet sign-in endpoint
  constant, the old wallet data cleaner, and the commented-out bridge to the
  removed bank widget package are removed. Nothing in the app code or the tests
  refers to any of them.
- **FR-11 — Error log carries no wallet token.** The mobile error log no longer
  reads or sends an old wallet token.
- **FR-12 — Env examples drop the old wallet settings.** The two example env files
  no longer list the old wallet backend address or its merchant API key. Other
  lines in those files are not touched.
- **FR-13 — Unused translation keys are removed.** Every translation key that only
  the removed UI used is removed from the Arabic, Turkish and Kurdish files. The
  three files stay key-parallel. A key that any other screen still uses stays.
- **FR-14 — Session docs match the code.** The project instructions and the
  sessions-and-tokens guide no longer describe an old wallet login or an old
  wallet token. Where they list the backends a test may name, `wallet` refers to
  the core wallet only or is removed.
- **FR-15 — The new core wallet is unchanged.** The core backend wallet
  (balances, statement, cash-in, cash-out, bank link, PIN, devices) and its
  wallet page behave exactly as before. Its code is not edited.
- **FR-16 — The browser suite no longer expects a wallet sign-in.** The browser
  suite's "signed-in shopper" checks stop asserting the old wallet sign-in. Their
  other checks (market, chat, stories, comments) stay.

## Non-Functional Requirements

- **NFR-1 — No new behaviour.** This is a removal. No new screen, no new call, no
  new balance source.
- **NFR-2 — The project checks pass.** Lint, typecheck, i18n parity and the unit
  suite pass after the change.
- **NFR-3 — No new unused exports.** The unused-code report (`knip`) lists no new
  unused file or export caused by this change.
- **NFR-4 — Fewer error reports.** A sign-in no longer produces a "login
  sub-service failure" report because of the wallet.

## Constraints

- **Scope is the old wallet service only** (owner, 2026-12-09). The new real
  wallet on the core backend stays as it is (owner, repeated 2026-12-09: "the new
  wallet from core should keep").
- No protected runtime path changes, unless `plan` proves one is needed and lists
  it.
- The tester-only simulate route is known and slated for removal (CLAUDE.md). Its
  old wallet cookie lines are removed with the cookie name (FR-4); nothing new is
  built on it.
- The two example env files hold uncommitted local edits that are not part of
  this ticket. Only the old wallet lines change; the other edits are not staged
  or committed by this work.
- Every user-visible string follows the i18n rules (CLAUDE.md).
- Plain English in all artifacts and text.

## Edge Cases

- **A shopper signed in before the change** still has the old `rdb_at` and
  `WALLET_USER` cookies. The app ignores them. They are no longer purged on
  sign-out, so they stay until they expire on their own (the token cookie after
  at most 48 h, the user cookie after at most 1 year). Owner accepted this (OQ-6).
- **A sign-in answer from an old browser tab** that still expects a wallet user
  field: the client must not break when the field is absent.
- **A guest** opens the settings page: the wallet card is dimmed and a tap opens
  sign-in, as before (FR-8).
- **The old checkout with the "rdb" row selected**: the order payment data is
  built the same way as before; only the shown balance is gone (FR-9).
- **A proxy request with `server=wallet`** from an old cached page script: it is
  refused, not forwarded (FR-7).

## Research Questions Resolved

| OQ   | Answer | Lands in |
|------|--------|----------|
| OQ-1 | **No balance, keep the link.** The settings wallet card keeps its icon, label and link; balance, spinner, error mark and retry go. Owner chose this on 2026-12-09. | FR-8, AC-8 |
| OQ-2 | **Row without balance.** The old checkout "rdb" row stays and stays selectable; the balance and its refresh go, and so does the call that loaded it. Owner chose this on 2026-12-09. | FR-9, AC-9 |
| OQ-3 | **Keep it.** The unused transactions read calls the **core** wallet, and the owner said the core wallet stays; the owner did not pick it in the "extra dead code" question. | Out of Scope |
| OQ-4 | **Remove.** The commented-out bridge to the removed bank widget package, and the commented imports of it in the settings wallet card, are removed. Owner picked this on 2026-12-09. | FR-10, AC-10 |
| OQ-5 | **Remove only the two old wallet lines** from each example env file; do not touch, stage or commit the other local edits in those files. Default chosen at spec (smallest change; no owner choice needed). | FR-12, AC-12, Constraints |
| OQ-6 | **Remove everywhere**, the purge lists included. Old browsers keep the stale cookies until they expire. Owner chose this on 2026-12-09. | FR-4, AC-4, Edge Cases |
| OQ-7 | **Remove** the old wallet as a server type in the client request layer and as a proxied server. Its only callers are commented-out code. Default chosen at spec: it follows from "old wallet service only" and closes a proxy path to an unused backend. | FR-7, AC-7 |
| OQ-8 | **Update the project instructions and the sessions-and-tokens guide** (read every session; they describe the login). The feature docs under the payments/wallet folder are **not** changed here. Default chosen at spec. | FR-14, AC-14; feature docs in Out of Scope |
| OQ-9 | **Remove** translation keys used only by the removed UI, in all three files, key-parallel. Owner picked this on 2026-12-09. | FR-13, AC-13 |

## Open Questions

- None. Every `OQ-n` from research is answered above.

## Acceptance Criteria Mapping

| ID    | Acceptance criterion | Maps to requirement |
|-------|----------------------|---------------------|
| AC-1  | An OTP sign-in calls chat, stories and comments and **not** the old wallet service; it sets no `rdb_at` and no `WALLET_USER` cookie; its answer has no wallet user field, and a failed sub-service list never contains the wallet. Proven by the sign-in route unit tests. | FR-1, NFR-4 |
| AC-2  | A QR sign-in answer has no wallet user field and calls no old wallet service. Proven by the QR login unit tests. | FR-2 |
| AC-3  | After a successful sign-in, and after a page load that restores a signed-in session, the client calls no old wallet action and the store holds no old wallet user. Proven by the auth service and session-restore unit tests. | FR-3 |
| AC-4  | A search of the app code and the tests for the old wallet token cookie (`rdb_at` / its constant) and the old wallet user cookie (`WALLET_USER`) finds nothing. The sign-out, expire, clear-tokens, register-device and update-user unit tests pass without them. | FR-4 |
| AC-5  | The session answer and the top navigation data carry chat, stories and market user and no wallet user; the store has no old wallet user state. Proven by the session-read, nav and store unit tests. | FR-5 |
| AC-6  | The raw wallet token route does not exist in the app tree, and nothing refers to its path. Proven by a search; its unit test is removed with it. | FR-6 |
| AC-7  | A proxy request naming the old wallet as its server is refused as an unknown server; requests to the other servers behave as before. Proven by the proxy / token-manager unit tests. | FR-7 |
| AC-8  | The settings wallet card renders its icon and label, shows no balance, spinner, error mark or retry, makes no wallet call, opens the wallet page on tap for a signed-in shopper, and opens sign-in for a guest. Proven by the card's unit test. | FR-8 |
| AC-9  | The old checkout "rdb" row renders without a balance number or refresh, selecting it sets the same payment data as before, and opening the checkout makes no old wallet call. Proven by the order service and cart store unit tests, and a search that finds no remaining caller of the removed balance load. | FR-9 |
| AC-10 | A search of the app code and the tests finds none of: the old wallet Server Actions, their types, the "re-verify on wallet 401" switch, the old wallet sign-in endpoint constant, the old wallet data cleaner, the commented profile update to the old wallet, the commented bank-widget bridge, or the old wallet backend env names. | FR-10 |
| AC-11 | The mobile error log route sends no wallet token. Proven by a search and, if the route has a unit test, by that test. | FR-11 |
| AC-12 | The two example env files no longer list the old wallet backend address or merchant API key, and the diff of those files for this ticket touches only those lines. | FR-12 |
| AC-13 | No translation key that only the removed UI used remains in the ar/tr/ku files; keys still used elsewhere remain; `pnpm lint:i18n-parity` and `pnpm lint` pass. | FR-13, NFR-2 |
| AC-14 | The project instructions and the sessions-and-tokens guide no longer describe an old wallet login or token. | FR-14 |
| AC-15 | No file of the core wallet (its service and its wallet page and screens) is in the change set, and its existing unit tests pass unchanged. | FR-15 |
| AC-16 | The browser suite's signed-in checks no longer assert the wallet sign-in, and keep the market, chat, stories and comments checks. Proven by reading the diff and by the browser suite's typecheck; a live run is by hand. | FR-16 |
| AC-17 | Lint, typecheck, i18n parity and the full unit suite pass, and the unused-code report shows no new unused file or export from this change. | NFR-2, NFR-3 |

## Out of Scope

- The **new real wallet on the core backend** and its wallet page — not edited
  (owner).
- The unused core wallet **transactions read** (OQ-3) — it belongs to the core
  wallet, which stays.
- The **feature docs** for payments and wallet, and the production-readiness
  and status-report docs that mention the old wallet or the bank widget (OQ-8).
  Not ticketed yet.
- **Server env** on the Turkish server and on Vercel (the old wallet address and
  key) — an ops step outside the repo.
- The **payment logic** of the old checkout (how an order is paid with "rdb") —
  only the shown balance goes.
- Removing the tester-only **simulate route** itself.
