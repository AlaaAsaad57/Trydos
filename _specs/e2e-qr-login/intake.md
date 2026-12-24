---
ticket: e2e-qr-login
stage: intake
mode: standard
status: complete
owner: developer
updated: 2026-12-24
links:
  clickup:
  github:
---

# Intake — e2e-qr-login

> First stage. Qualify the request only. **No technical planning allowed.**

> **In short**
> - What changes: new Playwright browser tests for the QR login.
> - Why: no browser test signs anyone in with a QR code today. The coverage list marks it ❌ (row AUTH-x69).
> - What you will see: a test run that says which part of the QR login broke, and on which backend.
> - Main risk: we have not checked yet that every backend answers QR login on staging.
> - Next: `research` checks staging and the test tools, and finds what can really be tested.

## Ticket Reference

- Slug: `e2e-qr-login`
- No ClickUp ticket was given for the tests. The backend feature has its own
  ticket, linked at the top of `docs/qr-login-backend-guide.md`.
- Source: the owner's request on 2026-12-24: use `wf` to write e2e tests for the
  QR login with Playwright.

## Ticket Summary

You can sign in without typing a phone code: one device shows a QR code, and the
other device scans it. No browser test proves that this works.

The app has two directions:

```
A: signed-out browser shows a QR ─► signed-in phone scans + approves ─► the BROWSER is signed in
B: signed-in browser shows a QR  ─► signed-out phone scans it
                                    signed-in browser approves       ─► the PHONE is signed in
```

The phone app has no scanner yet, by the status in `docs/qr-login-tasks.md`. Until
it does, a phone **browser** can do the scanning
(`components/Login/QrScanFlow.tsx`). So both sides of the login are web pages
today, and that is what makes a Playwright test worth trying.

What exists today:

| What | State | Source |
|---|---|---|
| Unit tests | 9 files, with no real backend | `tests/**/qr*`, `tests/components/Login/Qr*` |
| Browser tests that sign in with a QR | none | AUTH-x69 in `docs/testing/e2e-coverage-matrix.md` |
| Real server routes | built | `app/api/qr-login/**` |

AUTH-x69 also says "The service is still a mock". That note is out of date:
`services/qrLogin/index.ts` calls the real routes now.

## Ticket Metadata

- id / slug: `e2e-qr-login`
- title: Playwright browser tests for the QR login
- owner: developer
- created: 2026-12-24
- links: none

## User Story

> As the owner, I want browser tests that sign in with a QR code the way a
> shopper does, so that a test run tells me when the QR login breaks, and which
> part broke.

## Acceptance Criteria Presence Check

- Present? no.
- Notes: the request gives the goal, not the checks. `spec` writes them as `AC-n`
  (AC-n = a numbered check that proves the work is done). The expected behaviour
  is already written in `docs/qr-login-flows.md` and `docs/qr-login-tasks.md`.

## Test Cases Presence Check

- Present? no.
- Notes: the docs above describe these cases. `spec` decides which ones are in:
  - direction A, approved: the browser is signed in;
  - direction B, approved: the phone is signed in;
  - denied, in each direction;
  - the code expires (it lives 60 seconds), and the screen stops after 3 codes;
  - a second device uses a code that is already taken;
  - the first device stays signed in after the login.

## Workflow Type Check

- Is the goal to *understand* something that already exists? no — the goal is
  new tests.
- Is the goal to *choose between options*? no.
- Does a command reproduce behaviour contradicting a *sourced* expectation? no —
  no fault is known. This is new test coverage.
- Is the change to make already known, leaving only building it? yes.

**How the type was resolved** (CU-7):

| | |
|---|---|
| Resolved type | `development` |
| Source | `argument` |
| ClickUp field said | — |
| Argument said | `development` (set by the agent from the owner's request to write tests with `wf`; the owner did not type the word) |

## Missing Information

For `research` (none of these block intake):

- **Is QR login live on staging?** It needs 4 backends: core, chat, stories and
  comments. Git shows path fixes for chat (`c89c2a049`, 2026-12-20) and stories
  (`f8435c6eb`, 2026-12-23). For comments we have no such proof yet.
- **The on/off switch.** The QR buttons show only when
  `NEXT_PUBLIC_QR_LOGIN_ENABLED` is `"true"`. On this PC `.env.server` sets it,
  but `.env`, `.env.local` and `.env.production` do not. Which value does the
  app have when the browser suite builds it, here and on GitHub?
- **The camera.** The scanner reads a live camera picture. Can Playwright feed it
  the QR code that the other browser shows?
- **The accounts.** Which test shopper approves, and does a new login end that
  shopper's other sessions? Other tests share these accounts.
- **Time.** A code lives 60 seconds, and collecting the tokens must happen within
  30 seconds of the approval. Is staging fast enough for that?

For the owner (does not block intake):

- Older tickets still say `status: active`, for example
  `chat-reminders-tags-archive-unread-edit` (waiting at `verify` since
  2026-09-27) and `next-16-3-upgrade`. The rule is one open ticket at a time, so
  they may need closing.

## Readiness Status

`READY`

- Justification: the goal is clear, the feature exists in the code, and its
  expected behaviour is written down. The open points are discovery work for
  `research`.
