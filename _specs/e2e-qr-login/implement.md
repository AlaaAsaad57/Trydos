---
ticket: e2e-qr-login
stage: implement
mode: standard
status: complete
owner: developer
updated: 2026-12-24
links:
  clickup: ""
  github: ""
---

# Implement — e2e-qr-login

> **In short**
> - 📱💻 Four browser cases now sign a second device in with a real QR code on staging, in both directions.
> - ✅ QR-02 and QR-04 (the "deny" cases) pass.
> - 🔴 QR-01 and QR-03 (the "approve" cases) are red on **one line only**: comments has no QR sign-in on staging. The owner chose to leave it red.
> - 📖 Stories accepts Shopper A in both directions. The `409` bug from 2026-12-23 is gone.
> - ⏱️ The four cases take 107 to 114 seconds together. The limit is 5 minutes.
> - ⚠️ The full unit suite is not green: 8 older tests fail, with or without this change (see the last section).
> - 👉 Not proved yet: the full account lane on GitHub, with the new file in it. `verify` needs that run for AC-12.

## Changes made

**New test files**

- `tests/e2e/qrLogin.live.spec.ts` — QR-01 to QR-04. Shopper A's session is handed on after every case; the new device's session is never saved.
- `tests/e2e/actions/qrLogin.ts` — the steps of a QR login. Every click goes through `safely`, which throws a new error with secrets hidden.
- `tests/e2e/harness/fakeCamera.ts` — a camera that shows the picture the test gives it. The app's own scanner reads it.

**Changed test tools**

- `tests/e2e/harness/server.ts` — the test app shows the QR buttons, and its request log is off.
- `tests/e2e/harness/redact.ts` — QR links are hidden, and found by the secret check.
- `tests/e2e/harness/session.ts` — reads the answer of the two QR sign-in routes; records the status of the QR calls, and says when a code expired.
- `tests/e2e/harness/liveSession.ts` — a `userAgent` option, and the saved session `qr-login.json`.
- `tests/e2e/actions/auth.ts` — the shop has its own failure message (it named comments before); a refused sign-in gives its status.
- `tests/e2e/selectors.ts` — the `qrLogin` locators.
- `tests/e2e/laneConfig.ts` — the new file is in the account lane.
- `tests/harness/server.test.ts`, `tests/harness/qaHarness.test.ts` — three unit checks.

**App: one test label each, no change in behaviour**

- `components/Login/Enhanced/screens/QrLoginScreen.tsx`, `components/Login/QrDeviceSheet.tsx` — `data-pw="qr-code-card"`.

**Notes**

- `docs/testing/e2e-coverage-matrix.md` — AUTH-x69 and PROF-x4 are covered; new totals; the wrong-label note is removed, because the label is fixed.
- `docs/testing/E2E_SCENARIOS.md` — a QR login section with the four cases.
- `tests/e2e/README.md` — the new saved session; eighteen phone codes per full run.
- `docs/qr-login-tasks.md` — the state of each service on staging on 2026-12-24.

## Changes prepared (uncommitted)

All files above, and `_specs/e2e-qr-login/`. No commit and no push was made.

## Deviations from plan

- **Same-account check (FND-1).** The review put FND-1 off. AC-1 and AC-2 ask for the same check, so QR-01 and QR-03 compare the account on both devices.
- **Time limits.** Only QR-01 sets its own limit, 150 seconds. The other three keep the suite's 120 seconds, because they take 14 to 31 seconds.

## Tests written

| AC | Test file | Test case | Disposition carried out |
|----|-----------|-----------|-------------------------|
| AC-1 | `tests/e2e/qrLogin.live.spec.ts` | QR-01 | new |
| AC-2 | `tests/e2e/qrLogin.live.spec.ts` | QR-03 | new |
| AC-3 | `tests/e2e/qrLogin.live.spec.ts` | QR-01 and QR-03, step "every service signed the new device in" | new — red on comments only, which AC-3 allows |
| AC-4 | `tests/e2e/qrLogin.live.spec.ts` | QR-02 | new |
| AC-5 | `tests/e2e/qrLogin.live.spec.ts` | QR-04 | new |
| AC-6 | `tests/e2e/qrLogin.live.spec.ts` | all four cases, step "the scanner waits, then reads the code on the other screen" | new |
| AC-7 | `tests/e2e/qrLogin.live.spec.ts` | QR-01 and QR-03, step "the first device is still signed in after its pass is renewed" | new |
| AC-8 | `tests/harness/server.test.ts` | "shows the QR login buttons" | extend — seen red first |
| AC-9 | — | none — notes only | none, as declared |
| AC-10 | `tests/e2e/qrLogin.live.spec.ts` | all four cases, step "the question and its warning are on screen, and nobody is signed in yet" | new |
| AC-11 | `tests/harness/qaHarness.test.ts`, `tests/harness/server.test.ts` | "masks and finds a QR login link", "keeps the request log off" | extend — seen red first |
| AC-12 | — | none — `verify` reads the full lane run | none, as declared |

## Findings — confirmed bugs, out of scope

None in the app. Comments has no QR sign-in on staging yet: its path answers `404`. That is
missing work in the comments service, already known, and QR-01 and QR-03 stay red for it.

## Validation run during implementation

All browser runs were on this PC, through a tunnel to staging.

| Run | QR-01 | QR-02 | QR-03 | QR-04 |
|---|---|---|---|---|
| 1 (QR-01 only) | 🔴 comments only, 54.0 s | — | — | — |
| 2 | 🔴 comments only, 51.9 s | ✅ 16.9 s | 🔴 comments only, 31.0 s | ✅ 14.0 s |
| 3 (final code) | 🔴 comments only, 50.5 s | ✅ 16.2 s | 🔴 comments only, 26.2 s | ✅ 13.9 s |

- **Secrets:** the output of all three runs was searched for tokens, QR links, request log lines, both test phone numbers and both codes. None was found.
- **Unit checks:** the three new ones failed before the change (3 failed, 19 passed), and pass after it.
- **Types and lint:** no errors.
- **Full unit suite:** 9,218 passed, 9 failed, and one error outside a test.
  - Eight of the nine fail every time. The same eight fail with both app labels taken out, so this work did not cause them. They are in `FilterItem`, `NotificationItem` (2), `ShopInfo`, `ChatListSearch`, `ChatLists` (2) and `sections` (product editor). They are not fixed here.
  - The ninth, in `RdbPhoneInput`, failed only in the full run. It passed twice when run with the other failed files.
  - The error outside a test came up in the full run, near the test "still runs the overlay scroll handling when the navigation says nothing (AC-11)". Its cause was not looked into.
