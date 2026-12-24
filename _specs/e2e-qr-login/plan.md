---
ticket: e2e-qr-login
stage: plan
mode: standard
status: complete
owner: developer
updated: 2026-12-24
links:
  clickup:
  github:
---

# Plan — e2e-qr-login

> Decide the approach before changing code. Plan only — no implementation here.

> **In short**
> - What changes: one new browser test file with 4 cases (QR-01 to QR-04), a fake camera, and a few small helper changes. Two app files get a test label.
> - Why: no browser test signs in with a QR code today.
> - What you will see: the 2 approve cases red because of comments, and the 2 deny cases green.
> - Main risk: stories refused Shopper A's QR login on 2026-12-23. The owner says it is fixed (2026-12-24). QR-01 and QR-03 confirm it.
> - Changed on 2026-12-24: three reviewers read this plan twice before the gate. Their fixes are in the steps below.
> - Next: `review`, the gate where you approve this plan or send it back.

## Decision for the owner

**Answered on 2026-12-24: the stories bug is fixed, and the tests must confirm it.**
We have not seen the fix work ourselves yet.

- The bug: `docs/qr-login-tasks.md` (section 2, checked 2026-12-23) says that for
  market user 18081, stories refuses the QR sign-in with
  `409 Stories identity conflict`.
- Why it matters here: `tests/e2e/actions/productComments.ts:189` calls uid 18081 "the
  signed-in shopper", and `tests/e2e/harness/updateAnswer.ts:26` measured the same
  user. The shopper in these tests is Shopper A.
- So the tests use **Shopper A**, the account that had the bug. A pass on stories is
  then real proof of the fix.
- AC-3 (the check that judges every service by name) does not change: a case may be
  red **only** because of comments. If stories still refuses, the work stops at T-1
  and the owner hears it first.

## Approach

**Two real browsers, one real QR picture, real staging.** Only the camera is fake.

```
QR-01 / QR-02, direction A
💻 guest: login ─► QR button ─► code on screen ─► screenshot ─┐
📱 Shopper A: Settings ─► QR icon ─► "Scan a code" ─► fake camera ◄┘
📱 "Log in on this device?" ─► Approve (QR-01) or Deny (QR-02)

QR-03 / QR-04, direction B
💻 Shopper A: Settings ─► QR icon ─► code on screen ─► screenshot ─┐
📱 guest: login ─► QR button ─► "Scan a code" ─► fake camera ◄──────┘
💻 "Log in on this device?" ─► Approve (QR-03) or Deny (QR-04)
```

- **The camera.** A script that runs before the page replaces the browser's camera
  call with a canvas. The canvas is grey until the test puts the screenshot on it.
  The app's own scanner then reads it. Tried in `research.md > F-2`.
- **The other way we rejected:** start Chromium with a video file as its camera. The
  file must exist before the browser starts, but the QR code does not exist yet.
- **The phone** is a normal wide window that calls itself an Android phone. The scan
  button only checks that name (`research.md > F-3`). A small window would also
  change the login screens, which the helpers do not expect.
- **OQ-5, the question the spec left open: a new sign-in, in a new file.** It costs
  one phone code per run. The sign-in tests' own session would cost none. But if a
  QR login kills the first device's session, AUTH-03 (the sign-out test) would then
  go red for a fault that is not its own.

## Steps

T-n = step n of the plan.

1. **T-1 — First real try.** Do T-2 to T-4, then write QR-01 and run it on staging.
   It must show four things:
   - the real scanner page reads the real code;
   - which services accept the QR sign-in for Shopper A;
   - the time from scan to signed in, against the 60 and 30 second limits;
   - the time of the whole QR-01 case. If it is over 110 seconds, tell the owner: the
     5-minute limit for all four cases is then at risk. A run that had to wait for the
     phone-code limit does not count as a measurement.

   Stories must accept it: this confirms the fix of the `409` bug. Stop and ask the
   owner if stories or any other service except comments refuses, or if the app
   itself is wrong.
2. **T-2 — Settings of the test app.** `childEnv()` in `tests/e2e/harness/server.ts`
   sets two things. Write the unit checks first and see them red.
   - `NEXT_PUBLIC_QR_LOGIN_ENABLED` is `"true"`, so the QR buttons show.
   - `REQ_LOG` and `REQ_LOG_BODY` are `"0"`, always. They turn on the app's request log,
     which prints phone numbers and QR links that `redact()` never sees. This PC's
     `.env.development` has both on (lines 56 and 57). An empty value is not enough,
     because the suite then takes the value from that file.
3. **T-3 — Test labels.** Add `data-pw="qr-code-card"` to the box around the code in
   the login screen and in the Settings sheet. No visible change. The tests use the
   box because the picture's own label holds the QR link, and Playwright prints the
   element it finds in a failure.
   The box is also there while the code loads, with a spinner in it. So the helper
   first counts the `svg` pictures in the box, until there is one. A count never
   prints the label. Then it takes the picture.
4. **T-4 — Helpers.**
   - **The fake camera:** `installFakeCamera(context)` and
     `showToCamera(page, picture)`. The canvas is 640 × 480, because the scanner reads
     every pixel of every frame. It is painted again 10 times a second, so a camera
     that starts late still gets a picture. The code is scaled to fit, with a white
     edge around it.
   - `newLiveContext` and `openSignedInSession` also accept a `userAgent`.
   - A saved-session name for this file, `qrLogin`.
   - **The guest is ready:** wait until the browser holds both guest passes (up to 45
     seconds, as the suite does today), with its own message. Then remember the
     guest's id with `whoAmIWhenReady`, because the id can come a moment after the
     passes. Without a pass, the QR screen stops on "Something went wrong" and
     never tries again.
   - **Still a guest:** the app must answer with an account id, it must be the **same**
     guest id, and the phone must not be verified. No answer is a failure. Today
     `signedInSession` says "not verified" when it could not read anything, so that
     flag alone would pass by accident.
   - **`recordSignInOutcome`** also listens to the two QR sign-in answers. It matches
     their paths exactly and looks at the status before it reads anything. It skips a
     401, because the app then renews the guest's pass and asks again. For any other
     refusal it keeps the status number, never the body, and the failure shows it.
     The `/api/auth/login` part does not change. The rules at the top of that file get
     the two new paths.
   - **What the QR calls answered:** a small recorder keeps the path and the status
     number of each `/api/qr-login/` answer, with no body and no query. A failure
     shows them. 404 or 410 means "expired". A second new code on the same screen
     means the same. **Only the scanned code counts.** In direction B the phone's login
     screen has its own unused code, and it can expire behind the scanner. So direction A
     looks at `create`, `status`, `scan/scanned`, `scan/approve`, `scan/deny` and
     `complete`. Direction B looks at `device/*`, `scan/claim`, `scan/status` and
     `scan/complete`. The screens often say only "Something went wrong", or make a new
     code without a word.
   - **The shop's own label:** `proveSignInLanded` names COMMENTS when the *shop*
     sign-in is missing. It gets its own message, so a red comments line can never
     hide a shop fault.
   - **Hide QR links:** `redact()` also masks `trydos://qr/…`, and `containsSecret()`
     finds it.
   - **Playwright's own messages** do not pass through `redact()`. They can print a typed
     phone number or code, or the element that blocks a click. So the sign-in and the QR
     actions catch an error and throw a new one: a fixed sentence plus
     `redact(error)`. RECOV-01 already does this for its sign-in.
   - **QR actions:** open the code, open the scanner, take the picture, scan, approve,
     deny. Each one checks its own result. They find elements only by `data-pw`, and
     never use "Open in app", because its address holds the QR link. In Settings on the
     phone, wait until the code is drawn before the tap on "Scan a code": the button
     moves down when the code appears.
5. **T-5 — The four cases**, each with named steps:
   - **Time limits:** 240 seconds for QR-01, 180 for QR-03, 150 for QR-02 and QR-04. The
     default is 120. A similar test, RECOV-01, took about 72 seconds with one browser.
     T-1 replaces these numbers with measured ones.
   - **Every page opens as Syria** (`country: "sy"`). The helper's default is Iraq.
   - **QR-01** first deletes an old saved session. Then it signs in Shopper A once. It
     saves the session as soon as the app says the phone is verified
     (`requireSignedInShopper`), before any QR check. So a failed phone code never saves a
     guest as Shopper A. QR-02 to QR-04 open the saved session.
   - **The saved session must work.** The QR sheet in Settings asks core for a code as
     soon as it opens. Judge the first answer that is **not** a 401, because a saved pass is
     often older than 60 seconds and the app renews it. If the last answer is still 401 or
     403, or the QR button is missing because the app sees a guest, the message is "core no
     longer accepts Shopper A's saved session". Any other bad answer shows its number.
   - **Order on screen:** open the waiting guest's login first, then the scanner, then
     the code. The scanner then waits only a few seconds.
   - **Before the tap,** each case checks that the approve question is on screen, that
     its warning is there, and that the waiting device is still the same guest.
   - **After the approval, first wait** for the new device's sign-in answer, up to 45
     seconds. Then read its session, and only then judge. A read that is too early would
     show a guest.
   - The approve cases use `proveSignInLanded`. It judges the shop, chat, stories and
     comments one by one, and keeps going when one is missing.
   - **Stories and chat need one more check:** the app must not list them as failed. The app
     can store data from a refused answer (`utils/server/finishLogin.ts:352-374`), and the
     helper only sees that data exists. This check is the real proof of the stories fix.
   - **Then the first device.** Go to the home page and wait until no renewal is
     running. Break the short-lived pass, and **only then** take a snapshot. Open the
     cart. Three things must be true: a service answers 200, **both** passes are new
     since the snapshot, and the account is the same. A snapshot from before the break
     would always say "changed".
   - The deny cases check "still a guest" only after the waiting device says it was
     denied. In QR-02 the computer shows the same button for "declined" and for an error.
     So the test finds it by `data-pw` and then reads its text: "Login was declined on
     your phone".
   - **Saving at the end** happens in `test.afterEach`, not in the case itself, because a
     case that runs out of time may skip its own last lines. `shopper.live.spec.ts`
     works this way. The hook saves Shopper A's session and closes both windows, also when
     the save fails. It does not close an open QR sheet first: `handOnSession` leaves the
     page, and that removes the sheet. The new device's session is never saved.
   - The "signed in" and "denied" lines stay for only 1.5 seconds. So the test starts
     to watch for them before it taps, and waits for the watchers and the tap together. It watches
     with `locator.waitFor`, which looks more often than `expect`.
6. **T-6 — Add the file to the account lane**, the list of tests that share one
   account and run one at a time.
7. **T-7 — Fix the notes** (AC-9): the coverage list, the scenario list and the QR
   task list, and the test README.
8. **T-8 — Full check.** See "Validation strategy".

## Files to change

New:

- `tests/e2e/qrLogin.live.spec.ts` — QR-01 to QR-04.
- `tests/e2e/actions/qrLogin.ts` — the QR actions.
- `tests/e2e/harness/fakeCamera.ts` — the fake camera.

Changed, test tools:

- `tests/e2e/selectors.ts` — a `qrLogin` group with the locators.
- `tests/e2e/harness/liveSession.ts` — `userAgent`, and the saved-session name.
- `tests/e2e/harness/session.ts` — listen to the two QR sign-in answers, and record
  the status of the QR calls.
- `tests/e2e/actions/auth.ts` — the shop's own message, and the status of a refused
  sign-in.
- `tests/e2e/harness/redact.ts` — mask and find QR links.
- `tests/e2e/harness/server.ts` — turn the QR buttons on, and the request log off.
- `tests/e2e/laneConfig.ts` — add the new file to the account lane.
- `tests/harness/server.test.ts` — the unit checks for the switch and the request log.
- `tests/harness/qaHarness.test.ts` — the unit check for hiding QR links.

Changed, app (a test label only):

- `components/Login/Enhanced/screens/QrLoginScreen.tsx`
- `components/Login/QrDeviceSheet.tsx`

Changed, notes:

- `docs/testing/e2e-coverage-matrix.md` — AUTH-x69, PROF-x4 and the totals.
- `docs/testing/E2E_SCENARIOS.md` — the four new cases.
- `tests/e2e/README.md` — the list of saved sessions, and the number of phone codes a full
  run spends (one more).
- `docs/qr-login-tasks.md` — the status list at the top and section 3 still say
  chat, stories and comments are not built. Section 2 gets the dated state of each
  service. Its open stories bug is marked fixed only after QR-01 and QR-03 pass on
  stories.

No protected file is in this list.

## Integration surface

- **Components / shared config touched:** the test app's settings
  (`childEnv()`), the shared helpers `newLiveContext`, `openSignedInSession` and
  `recordSignInOutcome`, the lane list, and two QR screens (label only).
- **Who else depends on them:** every browser test uses the test app and the context
  helpers. AUTH-01, the QA seed (the setup that runs before every account-lane test)
  and both stories sign-ins use `recordSignInOutcome`. AUTH-01 also uses
  `proveSignInLanded`.
- **Overlapping flows:** with the switch on, the first login screen and the Settings
  card show a QR button in **every** browser test. The login and profile tests open
  those screens. The request log is off in every browser run too: to read it while you
  look for a fault, run the app by hand. The design test opens `/loginDemo`, which does not read the switch.
  Shopper A is shared with the other account-lane files, so this file never runs
  beside them.
- **Ordering / lockstep dependencies:** the switch must be there when the app is
  built, so an old build shows no button. The new test file and its lane entry go in
  together: a test file in no lane stops the whole run.
- **What breaks if this is wrong:** a wrong change to `recordSignInOutcome` would make
  AUTH-01 say "the sign-in answer was never seen". A QR login that ends other
  sessions would make later Shopper A tests ask to sign in again. QR-01 and QR-03
  check for that by name.

## Tests

One row for each AC (a numbered check from the spec). We searched `tests/e2e/`,
`tests/harness/` and the QR unit tests. The unit tests use fake answers, so they do
not prove a login on staging.

| AC   | Existing coverage found | Disposition | Test file | Test case / name |
|------|-------------------------|-------------|-----------|------------------|
| AC-1 | none — searched `tests/e2e` for QR | new | `tests/e2e/qrLogin.live.spec.ts` | QR-01 a signed-in phone approves a computer, and the computer is signed in |
| AC-2 | none — searched `tests/e2e` for QR | new | `tests/e2e/qrLogin.live.spec.ts` | QR-03 a signed-in computer approves a phone, and the phone is signed in |
| AC-3 | AUTH-01 judges each service, for a phone-code login only | new | `tests/e2e/qrLogin.live.spec.ts` | QR-01 and QR-03, step "every service signed the new device in" |
| AC-4 | none in a browser | new | `tests/e2e/qrLogin.live.spec.ts` | QR-02 a phone denies a computer, and the computer stays a guest |
| AC-5 | none in a browser | new | `tests/e2e/qrLogin.live.spec.ts` | QR-04 a computer denies a phone, and the phone stays a guest |
| AC-6 | `QrScannerModal.test.tsx` uses a fake reader | new | `tests/e2e/qrLogin.live.spec.ts` | QR-01 and QR-03, step "the scanner waits, then reads the code on the other screen" |
| AC-7 | `session-recovery.live.spec.ts` renews a pass, with no QR login before it | new | `tests/e2e/qrLogin.live.spec.ts` | QR-01 and QR-03, step "the first device is still signed in after its pass is renewed" |
| AC-8 | `server.test.ts` checks `childEnv()`, not this value | extend | `tests/harness/server.test.ts` | "shows the QR login buttons" |
| AC-9 | — | none — notes only, read at `verify` | — | — |
| AC-10 | none in a browser | new | `tests/e2e/qrLogin.live.spec.ts` | all four cases, step "the question and its warning are on screen, and nobody is signed in yet" |
| AC-11 | `qaHarness.test.ts` tests `redact()`, with no QR link | extend | `tests/harness/qaHarness.test.ts` | "masks and finds a QR login link", and in `tests/harness/server.test.ts` "keeps the request log off". `verify` also searches the run's output and reads every message |
| AC-12 | — | none — `verify` reads the times and the later cases from the full lane run | — | — |

## Validation strategy

- Validation profile: `logic-change` (lint, types and unit tests).
- Profile source: `pre-existing`.
- **The profile does not run browser tests**, because they need staging. So `verify`
  also runs, and records the exit code of:
  1. the new file alone, on this PC through the tunnel to the staging server:
     `E2E_LANE=account npx tsx tests/e2e/cli.ts run "qrLogin[.]live[.]spec[.]ts"`.
     This PC's `.env.development` has old addresses, so the run gets the current ones
     from its environment. No settings file changes;
  2. the whole suite on GitHub, on the ticket branch, with the owner's yes for the
     push: `gh workflow run E2E --ref ticket/e2e-qr-login`.
- **What a good result looks like:** QR-02 and QR-04 pass. QR-01 and QR-03 are red
  only on the comments line. The stories line passes, and so does every other step. Because of these two, the run itself ends with a failure
  code, so `verify` reads each failed line, not only the code.
- **Compare with last night:** `orderRating` and `profile` each had 1 failure before
  this work (run 51496141762). A new red in another file needs an answer.
- **Time:** the four cases together take 5 minutes or less.
- **Secrets:** the local run comes first, with its two red cases. Search its output for
  QR links (`trydos://`), phone codes, tokens, and the test phone numbers, also when
  written with spaces, `+` or dashes. Use the suite's own `containsSecret()` too. Print
  only "found" or "not found". **The output must be clean before the push and the
  GitHub run**, because those logs are public the moment they are written.
- **Local addresses:** pass only the backend, search and Redis values the run needs, never
  the whole server settings file. T-2 keeps the request log off here and on GitHub alike,
  so a clean local run says something about the GitHub run too.

## Risks

| Risk | What we do |
|---|---|
| The nightly run is red every night until comments is fixed | The owner accepted this. The failure names the service. |
| The stories fix does not cover Shopper A | T-1 shows it on the first run. Then the work stops and the owner decides. |
| Staging is slow and a code expires during a test | The scanner is open before the picture is taken, so the scan starts at once. The failure shows what the QR calls answered, and says "expired" for 404 and 410. |
| The four cases take more than 5 minutes | One reviewer estimates 4 to 5 minutes, not measured. T-1 measures QR-01 before the other cases are written. |
| Too many calls to staging in a minute | Each QR path allows 60 a minute. A normal case asks for about 15 seconds. The recorded status numbers would show a 429. |
| A possible app fault, not proven: while the phone signs in (QR-03), the screen behind the scanner can still renew the **guest** pass. If that answer lands last, it could overwrite the new login | If `scan/complete` answers 200 but the phone is still a guest, and a renewal ran at the same time, stop and ask the owner. Do not change the app in this ticket. |
| One more sign-in for Shopper A each night | One phone code per run. Every other case opens the saved session. |
| A red QR-01 before its sign-in finishes | The other three say that QR-01 never signed in. They do not blame the QR login. |
| Each approve case leaves a session on staging that nobody uses | The window is closed and the session is never saved. The shop's refresh token lives 2 days. The chat and stories ones may live about 30 days (`utils/server/finishLogin.ts`). |

## Rollback

- Revert the pull request. The app loses two test labels, and shoppers see no change.
- To stop only the nightly red, remove the new file and its lane entry together.

## Out of scope

- Fixing comments or stories. Those teams own their services.
- Expired codes, used codes, the phone app, and moving the guest's bag.
- Turning QR login on or off for real shoppers.
- Updating the old addresses in this PC's `.env.development`.
