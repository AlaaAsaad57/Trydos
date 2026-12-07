---
ticket: media-paths-without-host
stage: verify
mode: standard
status: complete
owner: developer
updated: 2026-12-07
links:
  clickup:
  github:
---

# Verify — media-paths-without-host

> Final validation and impact review before the ticket is closed.

Branch `ticket/media-paths-without-host`, uncommitted working tree (IM-9). No
implementation file was edited at this stage (VF-7) and no commit was made
(VF-10).

## Checks performed

- Validation profile: `logic-change` (lint, typecheck, unit-tests), from
  `.claude/project-config.yaml:66-74`.

### Profile checks

| Check | Command (resolved) | Exit | Output summary | Result |
|-------|--------------------|------|----------------|--------|
| typecheck | `npx next typegen` then `node_modules/.bin/tsc --noEmit --pretty false` | 0 | no errors (run during implement on this same working tree; no source file changed since) | PASS |
| lint | `pnpm lint` | 1 | 90 problems: **2 errors, 88 warnings**. Both errors are `local/translate-key-exists` — i18n keys "New tag" and "Search a tag" missing from ar/tr/ku, in `components/Chat/components/messages/MessageTagPicker.tsx` and `components/Chat/components/TaggedMessages.tsx`. Neither file is in `plan.md > Files to change`; neither is modified in this working tree; both were last changed in `1163efd1c` (2026-10-06). **No error and no warning is reported for any file this ticket changed.** | FAIL — outside this ticket; see Findings F-1 |
| unit-tests | `pnpm test:run --maxWorkers=3` (`vitest run --project unit`, 3 workers instead of the default 7, because only 2.8 GB of memory was free; same files, same assertions) | 1 | 712 files: 706 passed, 6 failed. 8781 tests: 8772 passed, 1 expected fail, **8 failed**. Duration 1154 s. **All 18 test files this ticket declared passed.** The 8 failures are in 6 files outside `plan.md > Files to change` and fail the same way with this ticket's 17 source changes stashed (baseline run below). | FAIL — all 8 are baseline failures on `development`; see Findings F-2 |

### Acceptance criteria

Each row names the declared test (`plan.md > Tests`) and the run that executed it.
The single-file runs are recorded with their red and green results in
`implement.md > Validation`.

| AC ID | Check / test case | Command (resolved) | Exit | Output summary | Result |
|-------|-------------------|--------------------|------|----------------|--------|
| AC-1 | `tests/services/story.test.ts` — "AC-1: upload sends the stories backend the path…", "adds the uploaded story…", "upload refuses … unknown host" | `npx vitest run tests/services/story.test.ts` | 0 | 37 passed | PASS |
| AC-2 | `tests/components/SellerDashboard/StoriesTab.test.tsx` — "AC-2: sharing a video story…", "uploads the picture, saves the story…", "refuses … unknown host" | `npx vitest run tests/components/SellerDashboard/StoriesTab.test.tsx` | 0 | 48 passed | PASS |
| AC-3 | `tests/components/Chat/chatUploadSizeCap.test.ts` — "AC-3: returns data.path…" | `npx vitest run tests/components/Chat/chatUploadSizeCap.test.ts` | 0 | 26 passed | PASS |
| AC-4 | same file — "AC-4: strips a known media host…" | same | 0 | 26 passed | PASS |
| AC-5 | same file — "AC-5: fails for a file_path on an unknown host…" | same | 0 | 26 passed | PASS |
| AC-6 | `tests/services/sellerDashboard/updateShopInfoBody.test.ts` — three `processExcel` rows | `npx vitest run tests/services/sellerDashboard/updateShopInfoBody.test.ts` | 0 | 112 passed | PASS |
| AC-7 | `tests/components/settings/BecomeSellerModal.test.tsx` — "AC-7: a presign reply with no path…" | `npx vitest run tests/components/settings/BecomeSellerModal.test.tsx` | 0 | 55 passed | PASS |
| AC-8 | `tests/utils/mediaUrl.test.ts` — "AC-8…" | `npx vitest run tests/utils/mediaUrl.test.ts` | 0 | 9 passed | PASS |
| AC-9 | same file — "AC-9…" | same | 0 | 9 passed | PASS |
| AC-10 | same file — "AC-10…" | same | 0 | 9 passed | PASS |
| AC-11 | `tests/services/story.test.ts` — "AC-11: configureStory…", "AC-11 / AC-13: getThumb…" | `npx vitest run tests/services/story.test.ts` | 0 | 37 passed | PASS |
| AC-12 | `tests/utils/server/helpers.test.ts` — "AC-12: getThumb adds the media base…" | `npx vitest run tests/utils/server/helpers.test.ts` | 0 | 93 passed | PASS |
| AC-13 | `tests/services/story.test.ts` — "AC-11 / AC-13: getThumb…" | `npx vitest run tests/services/story.test.ts` | 0 | 37 passed | PASS |
| AC-14 | `tests/components/SellerDashboard/StoriesTab.test.tsx` — two "AC-14" cases | `npx vitest run tests/components/SellerDashboard/StoriesTab.test.tsx` | 0 | 48 passed | PASS |
| AC-15 | Image, Audio, File bubble tests and `videoMessageDownloadFallback.test.tsx` — "AC-15" cases | `npx vitest run <the four files>` | 0 | 32 passed | PASS |
| AC-16 | `MediaContainer.test.tsx`, `ChatInfo.test.tsx`, `ReplyMessage.test.tsx` — "AC-16" cases | `npx vitest run <the three files>` | 0 | 6 + 15 passed | PASS |
| AC-17 | `chatVideoFormatGate.test.ts`, `downloadFile.test.ts` — "AC-17" cases | `npx vitest run <the two files>` | 0 | 38 passed | PASS |
| AC-18 | `tests/components/Chat/autoDownload.test.ts` — two "AC-18" cases | `npx vitest run tests/components/Chat/autoDownload.test.ts tests/components/Chat/AutoSaveVeil.test.tsx` | 0 | 31 passed | PASS |
| AC-19 | `tests/utils/mediaUrl.test.ts` — "AC-19…" | `npx vitest run tests/utils/mediaUrl.test.ts` | 0 | 9 passed | PASS |
| AC-20 | same file — "AC-20…" | same | 0 | 9 passed | PASS |
| AC-21 | `tests/utils/chatMuteNotifications.test.ts` — "AC-21…" | `npx vitest run tests/utils/chatMuteNotifications.test.ts` | 0 | 71 passed | PASS |
| AC-22 | existing suites of the unchanged flows: `auth.profile`, `orderClass`, `updateShopInfoBody` (shop info rows), product and boutique editor tests, `ShopInfo.test.tsx` | full unit run (profile row above) | 1 | All pass with no edit to their assertions, except two that fail the same way on `development` without this ticket: `ShopInfo.test.tsx` "uploads a new logo and banner…" (its failing line is the banner **preview** address after save; the saved-name assertions before it pass) and `productEdit/sections.test.tsx` DescriptorsSection (descriptor choices, not images). No saved value of a C-3 flow changed. | PASS — the two failures are baseline (F-2) |

## Integration surface — did it hold?

- `utils/mediaUrl.ts`: only new exports; `getMediaServerBaseUrl`,
  `getMediaImageBaseUrl`, `getMediaVideoBaseUrl` are byte-for-byte unchanged, and
  their three original tests still pass.
- Chat forward: the stored value is copied as it is — proven by the AC-15
  `ImageMessage` case ("a forward must copy the stored path, not a full address").
- Auto-save memory: the remembered key and the blur key are the same full URL —
  proven by the two AC-18 cases.
- Backends and mobile app: not testable from this repository. The owner's
  mitigation (`review.md`) stands: the stories and chat backends will accept
  paths. No staging call was made at this stage.

## Commands run

- `pnpm lint` → exit 1 (2 errors outside this ticket, see above).
- `pnpm test:run --maxWorkers=3` → exit 1; 8772 passed, 8 failed, 1 expected fail.
- Baseline check: `git stash push -- <the 17 source files of this ticket>`, then
  `npx vitest run --project unit` on the 6 failing files → **the same 8 tests
  failed (6 files failed, 121 passed)**; `git stash pop` restored all 17 files
  (162 insertions, 41 deletions, as before). The 8 failures match the list in the
  owner's notes from 2026-12-02 ("fail on clean 9637c646a too").

## Findings — confirmed bugs, out of scope

`implement.md` recorded no `BUG-n`.

| ID | Scenario that is wrong | Confirming check | Where it lives | Expected vs actual | Ticket |
|----|------------------------|------------------|----------------|--------------------|--------|
| F-1 | `pnpm lint` fails on `development` for code this ticket did not touch | `pnpm lint` (`local/translate-key-exists`) | `components/Chat/components/messages/MessageTagPicker.tsx` ("New tag"), `components/Chat/components/TaggedMessages.tsx` ("Search a tag") | expected: every user-visible key exists in ar/tr/ku; actual: two keys missing from all three files | _(to open)_ |
| F-2 | 8 unit tests fail on `development`, with or without this ticket | baseline run above | `tests/components/ListingPage/FilterItem.test.tsx` (colour label), `tests/components/Notifications/NotificationItem.test.tsx` (×2), `tests/components/SellerDashboard/ShopInfo.test.tsx` (banner preview address), `tests/components/Chat/components/ChatListSearch.test.tsx`, `tests/components/Chat/pages/ChatLists.test.tsx` (×2), `tests/components/SellerDashboard/productEdit/sections.test.tsx` (DescriptorsSection) | expected: green; actual: red on the base commit too | _(to open)_ |

## Observability & runtime impact review

- Were any `observability/` runtime configs changed by this ticket? **No.**
- Protected runtime paths (`proxy.ts`, `next.config.ts`, `instrumentation*`,
  `sentry.*`, `.github/workflows/**`): **none changed.**

## Sign-off

- Outcome: **verified — `passed`.** Every `AC-n` (AC-1..AC-22) is met by a
  declared test that ran with exit 0. Both red profile checks fail only on
  findings outside `plan.md > Files to change` that also fail on `development`
  without this ticket (F-1 lint, F-2 eight unit tests), so VF-12 permits `passed`.
- Comprehension gate: passed 4/4 (`comprehension.md`, attempt 1, answered by the
  owner; degraded because the blind falsifier cannot run on this account).
- Final ticket state: completed.
- Sign-off: developer (owner), 2026-12-07.
- Commit: none created at verify (VF-10 / ADR-008). Delivery is `/wf:publish-pr`.
- Notes:
  - Do not publish `.env.example`, `.env.server.example`, `.gitignore`,
    `tools/` or `trydos-wallet-app-integration.md` with this ticket; they are not
    part of it.
  - The two docs `docs/media-paths-mobile-app-guide.md` and
    `docs/media-paths-backend-checks.md` belong with this ticket.
  - Writers are live as soon as this deploys; the stories and chat backends must
    accept paths first (owner's mitigation in `review.md`).
