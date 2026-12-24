---
ticket: e2e-qr-login
stage: review
mode: standard
status: complete
owner: reviewer
updated: 2026-12-24
links:
  clickup:
  github:
---

# Review — e2e-qr-login

> Review gate — run by the ticket owner themselves (self-review). A comprehension
> check at the gate is the integrity control.

> **In short**
> - Three reviewers read the final plan and spec: 1 major, 5 minor and 4 info findings.
> - The one to look at first is **FND-1**: the plan never checks that the new device is signed in to the **same** account.
> - Decision: **APPROVED** by the owner on 2026-12-24. FND-1 and the five minor findings are deferred.
> - Next: `implement`.

## Review Scope

`spec.md` and `plan.md`, with `research.md` as background, checked against the code the
plan names. Nothing was run on staging.

The plan passes the required checks (PL-1 to PL-5 and PL-11 to PL-14). The one open
question, OQ-5, is answered in the plan's Approach.

Three reviewers also read earlier versions twice before this gate. Those rounds are not
part of this record.

## Plan Summary

- Four browser cases on real staging: approve and deny, in both directions.
- Two browsers. One shows a real QR code, and the other reads its picture through a fake
  camera.
- After an approval, the shop, chat, stories and comments are each judged by name. The
  first device must also stay signed in.
- Comments stays red until that service has QR sign-in. Stories must pass for Shopper A,
  the account that had the `409` bug.
- Two app files get a test label. The rest is test tools and notes.

## Risks

- The two approve cases are red every night until comments is fixed. The owner accepted
  this.
- The stories fix has not been seen working yet. T-1 (the first real run) shows it.
- The four cases may take close to the 5-minute limit (FND-7).
- A possible app fault in QR-03: a late guest renewal could overwrite the new login. It
  is not proven. The plan says stop and ask.

## Assumptions

- Staging answers, and the test build shows the QR buttons.
- GitHub stores the test phone numbers in the same form as this PC. On this PC, the
  number the test types is exactly the saved one, so the masking works. We cannot read
  the GitHub value (FND-3).

## Open Questions

- none

## Panel Findings (advisory)

> Written before the comprehension gate runs (RP-4). These findings inform the owner and
> never block the decision (RP-2). Dispositions: `FIX_NOW` (fix before the work starts),
> `DEFER` (valid, for later) or `DISMISS` (not needed, with a reason).

| ID | Lens | Severity | Finding | Ref (AC-n / step / file) | Status | Owner's disposition | Notes / Rationale |
|---|---|---|---|---|---|---|---|
| FND-1 | senior | major | No step compares the new device's account with the approving device's account. A QR login that lands on the **wrong** verified account would pass. `proveSignInLanded` checks a verified phone, chat, stories and comments, but never the account id. | AC-1, AC-2 / T-5 / `tests/e2e/actions/auth.ts:972-989` | OPEN | DEFER | Suggested fix: read the approving device's account id before the tap. After the approval, the new device's id must exist and be equal. Confirmed in the plan text. |
| FND-2 | senior | minor | AC-6 says the scanner reads nothing before it gets the picture. The plan has only a step title for this, and does not say what proves it. | AC-6 / T-5 | OPEN | DEFER | Suggested fix: before the picture is shown, the scanner is still open and the recorder has seen no `scan/scanned` (direction A) or `scan/claim` (direction B). |
| FND-3 | security | minor | `redact()` hides only the exact saved phone number. The same number with spaces or a `+` would reach the public log in a failure message. | AC-11 / T-4 / `tests/e2e/harness/redact.ts:121-123` | OPEN | DEFER | Suggested fix: match the digits with optional spaces, `+` and dashes between them, and add a unit case. Checked on this PC: the typed form equals the saved form, so the severity stays minor. |
| FND-4 | security | minor | The helper that sends the phone code takes the first number in any error, prints it as a waiting time and waits that long. A phone number in that error would be printed. | AC-11 / T-4 / `tests/e2e/actions/auth.ts:600-605` | OPEN | DEFER | The code path is confirmed. Nobody has seen such an error. The problem exists today. Suggested fix: accept only 1 to 3 digits. |
| FND-5 | security | info | The plan's claim about the request log is right, and switching it off is enough. The two `"0"` values must come after `...process.env`. | AC-11 / T-2 | OPEN | none asked (info) | A detail for the implement stage. |
| FND-6 | security | info | The QR link mask should hide everything after `trydos://qr/` up to a space or a quote, so a shortened link is hidden too. | AC-11 / T-4 | OPEN | none asked (info) | A detail for the implement stage. |
| FND-7 | performance | minor | The 5-minute limit has almost no margin. The reviewer estimates about 295 of 300 seconds. The plan does not say what to do if the final total is over. | AC-12 / T-1, Validation strategy | OPEN | DEFER | The times are estimates. Suggested fix: add up the four times after T-5. Over 300 seconds, stop and ask the owner before the GitHub run. |
| FND-8 | performance | minor | A wait for the phone-code limit can make the final time look too long. The plan leaves such a run out for T-1, but not for the final measurement. | AC-12 / Validation strategy | OPEN | DEFER | Suggested fix: use the same rule in both places. |
| FND-9 | performance | info | The helper that waits for a pass renewal does not watch the QR calls. A few milliseconds are not covered. | AC-7 / T-5 / `tests/e2e/harness/renewalGate.ts:34` | OPEN | none asked (info) | No change needed now. If a session is lost here, look at this first. |
| FND-10 | performance | info | The scanner reads every frame, so it keeps one processor core busy while it waits. | T-4, T-5 / `components/Login/QrScannerModal.tsx:52-79` | OPEN | none asked (info) | The plan already keeps the picture small and opens the scanner late. T-1 measures the scan time. |

## Decision

`APPROVED`

- Rationale: the owner chose `approved` on 2026-12-24, after passing the comprehension
  check (2/2, a short set; see `comprehension.md`). The plan stands as written.
- FND-1 (major): `DEFER`. The owner left it for later work and gave no further reason.
- FND-2, FND-3, FND-4, FND-7 and FND-8 (minor): `DEFER`, chosen for all five together.
- **Still true after the deferral:** the spec did not change. AC-1 and AC-2 still ask for
  the same account on both devices, and `verify` checks them.

## Approvals

- Approver (owner): the ticket owner, self-approval, 2026-12-24.

## ADR reference

- ADR: none

## Required Follow-up Actions

- none
