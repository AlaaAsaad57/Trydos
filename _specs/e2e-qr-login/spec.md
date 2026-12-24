---
ticket: e2e-qr-login
stage: spec
mode: standard
status: complete
owner: developer
updated: 2026-12-24
links:
  clickup:
  github:
---

# Spec — e2e-qr-login

> Define *what* must be true when done. **No implementation details, no file
> names, no code.**

> **In short**
> - What changes: browser tests that sign in with a QR code on real staging: approve and deny, in both directions, plus "the first device stays signed in".
> - Why: no browser test does this today, so a broken QR login would go unseen.
> - What you will see: a nightly run that names the broken step and the service behind it.
> - Main risk: the two approve cases stay red until the comments service adds QR sign-in.
> - Next: `plan` picks the files, the helpers and the order of work.

## Feature Name

Browser tests for the QR login.

## Business Goal

You open the shop on a computer and scan its code with your signed-in phone. You
tap Approve, and the computer is signed in. If that breaks tonight, nobody knows.
The unit tests use no real service.

Research already found one break. On 2026-12-24, core, chat and stories knew QR
sign-in on staging. Comments answered 404 (`research.md > F-1`). No test run
told us that.

These tests make the nightly run tell us, by name.

## User Story

> As the owner, I want browser tests that sign in with a QR code the way a
> shopper does, so that a test run tells me when the QR login breaks, and which
> part broke.

## Functional Requirements

FR-n = the n-th thing the work must do. "Computer" and "phone" are two separate
browsers in one test. Direction A signs in the computer. Direction B signs in the
phone.

- **FR-1 — Direction A, approved.** A signed-out computer shows a code. A
  signed-in phone scans it, sees the approve question, and approves. The computer
  is then signed in to the phone's account.
- **FR-2 — Direction B, approved.** A signed-in computer shows a code. A
  signed-out phone scans it. The computer shows the approve question and approves.
  The phone is then signed in to the computer's account.
- **FR-3 — Every service is judged by name.** After each approval, the test checks
  the new device on the shop, chat, stories and comments, one by one. One missing
  service does not hide the others. Example today: the run says "comments did not
  land", and still reports chat and stories.
- **FR-4 — Denied, in both directions.** The user taps Deny. Both devices say so,
  and the waiting device is still a guest.
- **FR-5 — The first device stays signed in.** After an approval, the device that
  approved still works as the same account. This is also true after its
  short-lived pass (60 seconds) is renewed. Without the renewal, a session that
  the login had killed could still look alive for up to a minute.
- **FR-6 — Nothing signs in before the approval.** After the scan and before the
  tap, the waiting device is still a guest.
- **FR-7 — The scan is real.** The scanning browser reads the picture that the
  other browser shows. The test never hands it the link as text.
- **FR-8 — The test app shows the QR buttons by itself.** Nobody has to change a
  setting on a computer or on GitHub. The deployed app does not change.
- **FR-9 — The notes tell the truth.** The coverage list names the new tests. It no
  longer says QR login is a mock. The QR task list says which services have QR
  sign-in on staging, with the date.

## Non-Functional Requirements

NFR-n = a rule about speed, safety or size.

- **NFR-1 — A clear failure.** Every check says in plain words what should be true.
  Each step that calls a service names it. A step that waits for a code says if
  the code expired, so a slow staging does not look like a broken app.
- **NFR-2 — Nothing secret in the output.** No token, secret, phone code, phone
  number or QR link in a message or a log. No trace is recorded.
- **NFR-3 — Short.** All new cases together add 5 minutes or less to the nightly
  run. (The lane used 46.1 of 85 minutes on 2026-12-24.)
- **NFR-4 — Clean after itself.** The next tests find their saved session still
  working. The newly signed-in device is signed out or thrown away.

## Constraints

- Real staging services. No faked answer in these cases.
- Only the existing test accounts, Shopper A and Shopper B. No new accounts.
- These cases never run at the same time as other tests on the same account.
- No retry of a failed case. This is the suite's rule.
- The app is opened as Syria / English.
- No protected file changes: page entry, build settings, error reporting, GitHub
  workflows.
- If a test shows a fault in the app itself, stop and ask the owner. This ticket
  only covers tests, test labels and notes.

## Edge Cases

- **A code expires during a test.** The screen makes a new one by itself. The test
  must scan the code that is on screen now, or fail and say the code expired.
- **The scanner opens before a code is ready.** It must wait, not fail.
- **Opening the phone's scanner in direction A** also makes a code on the phone.
  The test must scan the computer's code, not that one.
- **A fresh guest.** The start flow (country choice) can cover the page. The test
  must pass it first.
- **Staging is down.** The suite's own staging check reports that, as today.

## Research Questions Resolved

OQ-n = the n-th open question from research. The owner was offered the answers to
OQ-1 and OQ-2 in chat on 2026-12-24, and then ran this stage. They can still
change them before the review gate.

| OQ   | Answer | Lands in |
|------|--------|----------|
| OQ-1 | Check comments, and let the case stay red until the service has QR sign-in. A fault in a service must stay visible. | FR-3, AC-3 |
| OQ-2 | In: approve and deny in both directions, and "the first device stays signed in". Out: a code already used, and expiry. | FR-1 to FR-5, Out of Scope |
| OQ-3 | Yes, expiry and the 3-code limit stay with the unit tests, which cover both. | Out of Scope |
| OQ-4 | Scan the real picture. Only that proves the drawn code can be read. | FR-7, AC-6 |
| OQ-5 | **Deferred to plan.** It depends on how the test files share a session. Limit: at most one extra phone code per run. | Open Questions |
| OQ-6 | The test app switches the buttons on by itself. | FR-8, AC-8 |
| OQ-7 | Yes, fix both notes here. | FR-9, AC-9 |

## Open Questions

- **OQ-5** — Which signed-in session starts the login: the one the sign-in tests
  already save, or a new sign-in? `plan` answers this.

## Acceptance Criteria Mapping

AC-n = a numbered check that proves the work is done.

| ID    | Acceptance criterion | Maps to requirement |
|-------|----------------------|---------------------|
| AC-1  | Direction A: the phone scans the computer's code and approves. The app then names the same account on the computer as on the phone, with a verified phone number. | FR-1 |
| AC-2  | Direction B: the phone scans the computer's code and the computer approves. The app then names the same account on the phone as on the computer, with a verified phone number. | FR-2 |
| AC-3  | In AC-1 and AC-2, the shop, chat, stories and comments are each judged with their own message. When one is missing, the run names it and still reports the other three. A case that is red **only** because comments has no QR sign-in on staging meets this check. | FR-3 |
| AC-4  | Direction A denied: the phone says the sign-in was denied, the computer says the login was declined, and the computer is still a guest. | FR-4 |
| AC-5  | Direction B denied: both devices say the sign-in was denied, and the phone is still a guest. | FR-4 |
| AC-6  | The scanner reads nothing until it gets the other browser's picture. With the picture, it reads that browser's code and moves on. | FR-7 |
| AC-7  | After each approval, the approving device renews its pass, a service accepts a signed-in request from it, and the app names the same account as before. | FR-5 |
| AC-8  | The app built by the test suite shows the QR buttons with no change to a settings file or a GitHub secret. The deploy settings are unchanged. | FR-8 |
| AC-9  | The coverage list names the new cases and no longer calls QR login a mock. The QR task list gives the state of each service on staging, with a date. | FR-9 |
| AC-10 | After the scan and before the tap, the waiting device is still a guest. The approve question is on screen, with its warning. | FR-6 |
| AC-11 | No message or log holds a token, a secret, a phone code, a phone number or a QR link. | NFR-1, NFR-2 |
| AC-12 | The new cases take 5 minutes or less together, and the tests that run after them still open their saved sessions. | NFR-3, NFR-4 |

## Out of Scope

- **Adding QR sign-in to the comments service.** That is another team's work.
- **A code already used by another device.** Unit tests cover the message.
- **Expiry and the 3-code limit.** Unit tests cover both. The real wait is about 3
  minutes.
- **The phone app** and the "Open in app" button. The app has no scanner yet, and a
  browser test cannot open it.
- **Moving the guest's bag** to the account after the login.
- **Other browsers and languages.** The suite runs in Chromium, in English.
- **Turning QR login on or off** for real shoppers.
