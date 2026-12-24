---
ticket: e2e-qr-login
stage: research
mode: standard
status: complete
owner: ai_agent
updated: 2026-12-24
links:
  clickup:
  github:
---

# Research — e2e-qr-login

> Read-only phase. **No implementation is allowed in this command.**

> **In short**
> - What changes: nothing yet. This doc says what a QR login browser test can really prove.
> - Why: no browser test signs in with a QR code today (AUTH-x69 in the coverage list).
> - What you will see: both directions can be tested with 2 browsers and a fake camera that reads the real QR picture.
> - Main risk: the comments service on staging has no QR sign-in, so a test that checks every service would be red today.
> - Next: `spec` decides which cases are in, and what to do about comments.

## Goal

Find out if Playwright can sign in with a QR code against real staging, in both
directions, and what stands in the way.

## Findings

### F-1 — Three of the four services know QR sign-in. Comments does not.

On 2026-12-24 we asked each staging service with a made-up token or session id.
Nobody was signed in. We also asked each one for a path that cannot exist, to see
what "no such path" looks like.

| Service | Path | Answer | Meaning |
|---|---|---|---|
| core (signed-in shoppers) | `/qr-login/web/<id>/status`, `/qr-login/app/<id>/status` | 404 "The session was not found." | path exists |
| chat | `/api/v1/users/login_by_qr` | 400 Bad Request | path exists |
| stories | `/api/v1/users/login_by_qr` | 422 Unprocessable Entity | path exists |
| comments | `/public_comment/auth/exchange_qr_token` | 404 "Not Found" | **path missing** |

- The made-up comments path gives the same 404. The normal phone-code path,
  `/public_comment/auth/exchange_token`, answers 400, so the service itself is up.
- We tried 4 other likely names on comments. All gave 404.
- Added at `plan`, 2026-12-24: `docs/qr-login-tasks.md` (section 2) records a stories
  bug. For market user 18081, stories refuses the QR sign-in with 409. See `plan.md >
  Decision for the owner`.
- These calls prove that the paths exist. They do not prove that a full QR login
  works on staging. Only a real login can prove that.

What it means: after a QR login today, the shopper should be signed in to the
shop, chat and stories, but not to comments. `utils/server/finishLogin.ts` lets
the login go on and lists the failure as `COMMENTS` in `is_failed`.

### F-2 — A fake camera can read our real QR picture

The scanner (`components/Login/QrScannerModal.tsx`) takes camera pictures and
reads them with `jsQR`, a QR reader library. A test computer has no camera.

We tried this in headless Chromium, with the app's own `CustomQRCode` drawing:

```
browser 1: draws the QR ─► screenshot
                              │
browser 2: camera replaced by a canvas ◄─┘ ─► jsQR reads it
```

| QR | Before the picture | After the picture |
|---|---|---|
| direction A, 232 px | nothing read | the exact link |
| direction B, 220 px | nothing read | the exact link |

- Both runs together took under 2 seconds.
- The canvas can start empty and get the picture later. So one browser can open
  before the other one has a code.
- We copied the reading loop into the trial. The real app page was not opened.
- The app allows the camera for its own pages: `next.config.ts:115`.

### F-3 — The scan button needs a phone name, not a small window

"Scan a code" shows only when the browser calls itself a phone
(`isTouchPhone`, `services/qrLogin/index.ts`). That check reads the user agent
(the name a browser sends), never the screen size. No e2e test uses a phone user
agent today.

### F-4 — The buttons are off in the test build

The QR buttons need `NEXT_PUBLIC_QR_LOGIN_ENABLED="true"` when the app is built.

- `.env.development`, the file the suite reads, does not have it on this PC. On
  GitHub that file comes from a secret, so we cannot read it.
- `childEnv()` in `tests/e2e/harness/server.ts` already sets other values for the
  test build only, so there is a place for it.
- `.env.server` on this PC sets it to `true`. We did not read the live server.

### F-5 — The suite's sign-in checks fit, with one gap

- `proveSignInLanded` (`tests/e2e/actions/auth.ts`) already judges the shop,
  chat, stories and comments one by one, and names the one that is missing.
- It gets the app's own failure list from `recordSignInOutcome`
  (`tests/e2e/harness/session.ts`), which only listens to `/api/auth/login`. QR
  login answers on `/api/qr-login/complete` and `/api/qr-login/scan/complete`.

### F-6 — One signed-in browser is enough to start

One side of every QR login is already signed in. Playwright can open a saved
session for it, so a QR case needs no phone code of its own.

- `auth.live.spec.ts` saves Shopper A's session in AUTH-01 and deletes it after
  AUTH-03, which signs out.
- Refresh tokens work once. So a case must save the session again when it ends
  (`handOnSession`).
- The other side ends signed in as the same shopper. A case should sign that
  side out or throw it away.

### F-7 — There is room in the nightly run

Last night's account lane (the tests that share one account, run one at a time)
took 46.1 minutes. Its limit is 85 (`playwright.config.ts`). It ended with 107
passed and 2 failed, in `orderRating` and `profile`. AUTH-01 to AUTH-03 passed.

### F-8 — Waiting for codes to expire is slow

A code lives 60 seconds, and the screen stops after 3 codes. So the full wait is
about 3 minutes, and one test may last 2 minutes (`playwright.config.ts`). The
unit tests already cover the 3-code limit with a fake clock.

## Relevant directories

- `app/api/qr-login/` — our 13 server routes for QR login.
- `components/Login/` — the scanner, the approve sheet and the sheet in Settings.
- `components/Login/Enhanced/screens/` — the login screens, with the QR screen.
- `components/setting/profile/` — the QR button in Settings.
- `tests/e2e/` — the browser suite.

**Test layout and names.** Browser tests are `tests/e2e/<topic>.live.spec.ts`
(real staging) or `<topic>.scripted.spec.ts` (fake answers), run by Playwright.
Shared steps are in `tests/e2e/actions/`, tools in `tests/e2e/harness/`, and
locators in `tests/e2e/selectors.ts`. Case titles start with an id, such as
`AUTH-01`. Unit tests mirror the source path as `tests/**/*.test.ts(x)`, run by
Vitest. No expected-failure marker is in use for a broken backend: such a case
stays red.

**Hooks already in the app** (`data-pw`): `scan-qr-code`, `settings-qr`,
`qr-scan-a-code`, `qr-approve`, `qr-deny`, `qr-device-sheet`, `qr-scan-sheet`,
`qr-scan-waiting`, `qr-scan-approved`, `qr-scan-denied`, `qr-scan-failed`,
`qr-device-approved`, `qr-device-denied`, `qr-show-new-code`. The QR picture has
no hook of its own.

## Relevant config files

- `tests/e2e/laneConfig.ts` — every new test file must be added to one lane.
- `tests/e2e/harness/server.ts` — the values for the test build.
- `playwright.config.ts` — no retries, no trace for live tests.
- `.github/workflows/e2e-lane.yml` — writes the env file on GitHub. Protected
  path; F-4 shows a way that does not touch it.

## Possibly affected services

- core — makes the QR sessions, the approval and the new tokens.
- chat, stories, comments — each signs the new device in with `qr_id_token`.
- The app itself needs no change from what we found.

## Test / validation commands available

- `pnpm e2e:health` — is staging answering?
- `pnpm e2e:build` — build the app for the suite.
- `E2E_LANE=account npx tsx tests/e2e/cli.ts run "<file>[.]spec[.]ts"` — one file.
- `gh workflow run E2E --ref <branch>` — the suite on GitHub.
- `pnpm test:run`, `pnpm lint` — unit tests and lint.

## Risks and unknowns

- **Comments has no QR sign-in** — certain today. A check for it is red until
  that team ships the path.
- **This PC points at old servers** — certain. The core, chat and stories
  addresses in `.env.development` did not answer (timeout or 522). A local run
  needs the current addresses and the tunnel to the staging server.
- **Time limits** — a scan and an approval must fit in 60 seconds, and collecting
  in 30 seconds after that. The screens ask every 2 seconds. Not measured on
  staging yet.
- **One shared account** — a QR login may end Shopper A's other sessions. The
  docs say the first device stays signed in. Not proved on staging yet.
- **Recordings** — a live video shows the QR code. The code is useless after 60
  seconds and holds no token, and the recordings are encrypted before upload.

## Open questions

| ID   | Question | Why it matters |
|------|----------|----------------|
| OQ-1 | Comments has no QR sign-in on staging. Should the test check it and stay red, or leave it out until it ships? | It decides if the nightly run is red from day one. |
| OQ-2 | Which cases are in: approve in both directions, deny in both directions, "first device stays signed in", a code already used, expiry? | It sets the size of the work and the minutes added each night. |
| OQ-3 | Should expiry and the 3-code limit stay with the unit tests? | Real waiting costs about 3 minutes and passes the 2-minute limit of one test. |
| OQ-4 | Should the test scan the real QR picture with the fake camera, or read the link from the server's answer? | Only the picture proves that the drawn code can be scanned. |
| OQ-5 | Which signed-in session starts the login: AUTH-01's saved one, or a new sign-in in a new file? | A new sign-in spends one more phone code. Sharing ties the cases to AUTH-01. |
| OQ-6 | Does the test build switch the QR buttons on by itself (in `childEnv()`), or do we change the GitHub secret? | Without the switch there is no button to press. |
| OQ-7 | AUTH-x69 still says "The service is still a mock", and `docs/qr-login-tasks.md` (section 3) says chat and stories are not built. Do we fix both here? | Out-of-date notes send the next reader the wrong way. |

## Notes

- No code was changed during research.
- No observability runtime configs were modified.
- The staging calls in F-1 used made-up ids and tokens. The trial scripts for F-1
  and F-2 lived outside the repository and are deleted.
