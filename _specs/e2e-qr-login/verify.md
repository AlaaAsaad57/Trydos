---
ticket: e2e-qr-login
stage: verify
mode: standard
status: complete
owner: developer
updated: 2026-12-24
links:
  clickup:
  github:
---

# Verify — e2e-qr-login

> **In short**
> - ✅ All 12 checks of the spec are met.
> - 🔴 QR-01 and QR-03 stay red on the comments line only. AC-3 allows this, because comments has no QR sign-in on staging.
> - ✅ The full run on GitHub shows that the new tests do not break the tests after them: all 56 passed.
> - ⚠️ Lint and the full unit suite are red for older faults. None is in a file of this ticket.
> - 👉 Next: the pull request against `development`.

## Checks performed

- Validation profile: `logic-change` (lint, typecheck, unit tests), plus the two browser runs that `plan.md > Validation strategy` names.
- **CI run** = GitHub run 51567220498, commit `bf1cec9bf`, branch `ticket/e2e-qr-login`. It ended with `failure`, because of three red cases: QR-01, QR-03 and PROF-07.

| AC ID | Check / test case | Command | Exit | Output summary | Result |
|---|---|---|---|---|---|
| AC-1 | QR-01 | CI run | 1 | The computer got the phone's account, with a verified number. Red on the comments line only | met |
| AC-2 | QR-03 | CI run | 1 | The phone got the computer's account, with a verified number. Red on the comments line only | met |
| AC-3 | QR-01 and QR-03, step "every service signed the new device in" | CI run | 1 | "the comments sign-in did not land (the app reported COMMENTS)". Shop, chat and stories passed | met: red only because comments has no QR sign-in |
| AC-4 | QR-02 | CI run | 1 (the case passed) | Both devices said no; the computer stayed the same guest | met |
| AC-5 | QR-04 | CI run | 1 (the case passed) | Both devices said no; the phone stayed the same guest | met |
| AC-6 | all four cases, step "the scanner waits, then reads the code on the other screen" | CI run | 1 (the step passed) | The scanner reported no code before the picture, and read it after | met |
| AC-7 | QR-01 and QR-03, step "the first device is still signed in after its pass is renewed" | CI run | 1 (the step passed) | The pass was renewed; same account as before | met |
| AC-8 | "shows the QR login buttons" | `npx vitest run tests/harness/server.test.ts tests/harness/qaHarness.test.ts` | 0 | 22 passed. No settings file or workflow changed | met |
| AC-9 | read `docs/testing/e2e-coverage-matrix.md` and `docs/qr-login-tasks.md` | — | — | The new cases are named, "mock" is gone, and each service has its state with a date | met |
| AC-10 | all four cases, step "the question and its warning are on screen, and nobody is signed in yet" | CI run | 1 (the step passed) | The waiting device was still the same guest before the tap | met |
| AC-11 | "masks and finds a QR login link", "keeps the request log off", and a search of the output | the same `vitest` command; search of three local runs and the CI log | 0 | 22 passed. No token, QR link, request log line or test phone number. Phone codes were searched in the local runs | met |
| AC-12 | times, and the tests after the new file | CI run | — | The four cases took 95 s together (limit 300 s). All 56 tests after them passed | met |

## Commands run

| Command | Exit | Result |
|---|---|---|
| `npx vitest run tests/harness/server.test.ts tests/harness/qaHarness.test.ts` | 0 | 22 passed |
| `tsc --noEmit` | 0 | no errors |
| `pnpm lint` | 1 | 3 errors, 88 warnings. No error is in a file of this ticket |
| `npx vitest run` | 1 | 9,220 passed, 8 failed |
| `gh workflow run test-e2e.yml --ref ticket/e2e-qr-login` | failure | account lane: 110 passed, 3 failed. Solo lane: 104 passed, 1 skipped |

**A correction to `implement.md`.** It says that lint has no errors. That was true only for the folders of this ticket. The whole project has 3 errors.

## Why a red case can pass this stage

The stage rule VF-11 says that a declared test that fails makes the stage fail. QR-01 and QR-03 are red, so this needs a reason:

- AC-3, approved in the spec, says that a case red **only** for the missing comments sign-in meets the check.
- `plan.md > Validation strategy` names this exact result as the good one.
- The fault is in the comments service, not in a file of this ticket.
- No expected-failure marker is used, because the owner chose to keep the fault visible.

When comments ships QR sign-in, both cases must turn green with no change to the tests.

## Findings — confirmed bugs, out of scope

`implement.md` holds no `BUG-n`. These older faults were seen in this stage. None is in a file of this ticket, and none is fixed here.

| What | Where | Known since |
|---|---|---|
| PROF-07: the address form never offers a region | `tests/e2e/profile.live.spec.ts` | Red with the same message the night before (run 51496141762). It ran before the QR cases |
| 8 unit tests fail | `FilterItem`, `NotificationItem` (2), `ShopInfo`, `ChatListSearch`, `ChatLists` (2), `sections` | The same 8 fail without this ticket's app changes |
| "Search a tag" and "New tag" have no Arabic, Turkish or Kurdish text | `TaggedMessages.tsx`, `MessageTagPicker.tsx` | October 2026 |
| A lint error in a demo wallet test | `walletLive.test.tsx` | 2026-12-02 |

## Did the integration surface hold?

- **The shared sign-in recorder:** AUTH-01, the QA seed and the stories sign-ins passed.
- **QR buttons in every browser test:** the login cases passed. In the profile cases, only PROF-07 is red.
- **The lane list:** the new file ran in the account lane. The lane took 52 of its 85 minutes.

## Observability & runtime impact review

- Were any `observability/` runtime configs changed by this ticket? No.
- No protected file was changed. The app got two test labels.

## Sign-off

- Outcome: verified
- Final ticket state: verified
- Sign-off: developer
- Commit: this stage made no commit after the checks. The branch was committed and pushed **before** the CI run, because that run needs the branch on GitHub. The owner agreed to the commit, the push and the run on 2026-12-24.
