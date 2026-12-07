---
ticket: media-paths-without-host
stage: implement
mode: standard
status: complete
owner: developer
updated: 2026-12-07
links:
  clickup:
  github:
---

# Implement — media-paths-without-host

> Record of what was actually built, following `plan.md`.

Branch: `ticket/media-paths-without-host`, created from `development` at
`1dcad6f6c` (equal to `origin/development` at the time). No commit was made
(IM-9).

## Changes made

Every file below is listed under `plan.md > Files to change`. No other source
file was edited.

- `utils/mediaUrl.ts` — new `KNOWN_MEDIA_HOSTS`, `isKnownMediaHost`,
  `toMediaUrl`, `toMediaPath` (plan Step 1). The three existing functions are
  unchanged.
- `services/story.ts` — W1: `upload` sends `file_path: toMediaPath(response.url)`
  and throws "Media server upload failed" when that is `null`. `configureStory`'s
  local `withMediaBase` now calls `toMediaUrl`. `getThumb` calls `toMediaUrl`
  first (Step 2).
- `components/SellerDashboard/StoriesTab.tsx` — W2: `handleShareStory` saves
  `toMediaPath(url)` and throws when it is `null` (the existing "Upload Failed Try
  Again" toast). Story preview (`mediaUrl`) and list thumbnail (`thumb`) use
  `toMediaUrl` (Step 3).
- `components/Chat/chatsFunctions.tsx` — W3: `upload` returns
  `toMediaPath(data.path) ?? toMediaPath(data.file_path)`; otherwise the existing
  error (Step 4).
- `services/sellerDashboard/index.ts` — W4: `processExcel` adds `file_key`;
  `file_url` unchanged (Step 5).
- `components/settings/BecomeSellerModal.tsx` — W5: the
  `uploadUrl.split("?")[0]` fallback is removed; no path field → "Failed to upload
  document" and the document is not added (Step 6).
- `utils/server/helpers.ts` — product page `getThumb` calls `toMediaUrl` first
  (Step 7).
- `components/Chat/components/messages/Types/ImageMessage.tsx` — `fileUrl =
  toMediaUrl(...)` for `src`, both `setImg` calls and `AutoSaveVeil` (Step 8).
- `components/Chat/components/messages/Types/VideoMessage.tsx` — `filePath` is
  `toMediaUrl(...)`; the menu's `setVid` uses it (Step 8).
- `components/Chat/components/messages/Types/AudioMessage.tsx` — `key`, `<audio
  src>` and `<source src>` use `toMediaUrl(...)`; the `"false"` check stays on the
  raw value (Step 8).
- `components/Chat/components/MediaContainer.jsx` — all 8 uses of
  `image.message_files[0]?.file_path` wrapped with `toMediaUrl` (Step 9).
- `components/Chat/components/ChatInfo.tsx` — grid `src` and `setPreviewImg` use
  `toMediaUrl` (Step 9).
- `components/Chat/components/ReplyMessage.tsx` — reply preview `src` uses
  `toMediaUrl` (Step 9).
- `components/Chat/videoSupport.ts` — `toDownloadUrl` converts first, then adds
  `download=1` (Step 10).
- `components/Chat/downloadFile.ts` — `downloadFile` converts its argument first
  (Step 10).
- `components/Chat/autoDownload.ts` — `newFilesOf` pushes `toMediaUrl(file_path)`,
  so the remembered key, the queue and the blur key are the full URL (Step 11).
- `utils/NotificationHandler.ts` — notification image is
  `toMediaUrl(file_path || url)` (Step 12).

## Changes prepared (uncommitted)

All of the above, plus the 18 test files under **Tests written**. The working
tree also holds changes that are **not** part of this work item and were there
before the branch was cut: `.env.example`, `.env.server.example`, `.gitignore`,
and untracked `tools/` and `trydos-wallet-app-integration.md`. They must not be
published with this ticket.

## Deviations from plan

- **IM-3, clean base.** `development` was not clean when the branch was cut
  (the three tracked files above, owned by the user). None is in the plan's file
  list; implement makes no commit, so they were carried along untouched. Recorded,
  not fixed.
- **Existing assertions that described the old behaviour were updated** (each is
  in a file the plan lists, and each asserted the exact value this ticket
  changes):
  - `tests/services/story.test.ts` "adds the uploaded story to the stories backend
    and closes the upload": expected `file_path` `${MEDIA}/v/1.mp4` → `/v/1.mp4`
    (AC-1).
  - `tests/components/SellerDashboard/StoriesTab.test.tsx` "uploads the picture,
    saves the story with its link and product…": expected `file_path`
    `https://example.com/stories/new.png` → `/stories/new.png` (AC-2).
  - `tests/services/sellerDashboard/updateShopInfoBody.test.ts`: the three
    `processExcel` rows now expect `file_key` next to the unchanged `file_url`
    (AC-6).
  - `tests/components/settings/BecomeSellerModal.test.tsx` "reads the stored path
    from every answer shape": the row whose reply had no path field (expected
    `https://example.com/f`, the presigned-URL fallback) was removed; that reply is
    now the AC-7 case.
  - `tests/utils/chatMuteNotifications.test.ts` "a %s with a file shows '%s' and
    the file picture": the picture for `message_files[0].url = "f.png"` is now
    `https://example.com/f.png` (FR-6: a value with no host gets the media base).
- **Red-first order for three units.** For `toDownloadUrl`, `downloadFile` and
  `autoDownload`, the source edit was written before its test. The new cases were
  then run against the original source (`git stash` of those files only) and seen
  red, then green with the change restored. Recorded under **Validation**.
- **Test placement for AC-21.** The first draft put the case in its own
  `describe` at the end of `tests/utils/chatMuteNotifications.test.ts`; in the
  full-file run an earlier case left state that stopped the toast. It now lives in
  the existing "foreground handler — chat message pushes" group, which seeds its
  own store. Same file, as the plan declares.

## Tests written

| AC | Test file | Test case | Disposition carried out |
|----|-----------|-----------|-------------------------|
| AC-1 | `tests/services/story.test.ts` | "AC-1: upload sends the stories backend the path the media server returned, with no host"; also "upload refuses to save a story whose media address is on an unknown host" | extend |
| AC-2 | `tests/components/SellerDashboard/StoriesTab.test.tsx` | "AC-2: sharing a video story saves the media server path, with no host"; picture case in "uploads the picture, saves the story…"; "refuses to save a story whose media address is on an unknown host" | extend |
| AC-3 | `tests/components/Chat/chatUploadSizeCap.test.ts` | "AC-3: returns data.path when the media server sends it" | extend |
| AC-4 | `tests/components/Chat/chatUploadSizeCap.test.ts` | "AC-4: strips a known media host from file_path and keeps the query" | extend |
| AC-5 | `tests/components/Chat/chatUploadSizeCap.test.ts` | "AC-5: fails for a file_path on an unknown host, so no message is sent with it" | extend |
| AC-6 | `tests/services/sellerDashboard/updateShopInfoBody.test.ts` | rows "processExcel", "processExcel sends the expected category only when it is given", "processExcel sends confirm_category when asked to" | extend |
| AC-7 | `tests/components/settings/BecomeSellerModal.test.tsx` | "AC-7: a presign reply with no path shows an error and adds no document" | extend |
| AC-8 | `tests/utils/mediaUrl.test.ts` | "AC-8: adds the plain media base to a path, once, and keeps the query" | extend |
| AC-9 | `tests/utils/mediaUrl.test.ts` | "AC-9: leaves a full URL unchanged, on a known media host and on any other host" | extend |
| AC-10 | `tests/utils/mediaUrl.test.ts` | "AC-10: leaves empty, null, undefined, 'false', data: and blob: values unchanged" | extend |
| AC-11 | `tests/services/story.test.ts` | "AC-11: configureStory builds image and video slides from a path"; "AC-11 / AC-13: getThumb adds the media base to a path, and keeps a full URL" | extend |
| AC-12 | `tests/utils/server/helpers.test.ts` | "AC-12: getThumb adds the media base to a story path" | extend |
| AC-13 | `tests/services/story.test.ts` | "AC-11 / AC-13: getThumb adds the media base to a path, and keeps a full URL" (the chat story row calls `StoryService.getThumb`) | extend |
| AC-14 | `tests/components/SellerDashboard/StoriesTab.test.tsx` | "AC-14: the story list and the preview load a path story from the media base"; "AC-14: an old story saved with a full URL is shown as it is stored" | extend |
| AC-15 | `ImageMessage.test.tsx`, `AudioMessage.test.tsx`, `FileMessage.test.tsx`, `tests/components/Chat/videoMessageDownloadFallback.test.tsx` | "AC-15: loads a photo saved as a path…"; "AC-15: plays a voice note saved as a path…"; "AC-15: shows no player for the voice marker 'false'"; "AC-15: links a document saved as a path…"; "AC-15: plays a video saved as a path…" | extend |
| AC-16 | `MediaContainer.test.tsx`, `ChatInfo.test.tsx`, `ReplyMessage.test.tsx` | "AC-16: photos, videos and files use the media base"; "AC-16: the grid and the preview use the media base"; "AC-16: shows a replied photo saved as a path from the media base" | extend |
| AC-17 | `tests/components/Chat/chatVideoFormatGate.test.ts`, `tests/components/Chat/downloadFile.test.ts` | "AC-17: puts the media base before a path, then download=1"; "AC-17: fetches a file saved as a path from the media base, and falls back to media base + path" | extend |
| AC-18 | `tests/components/Chat/autoDownload.test.ts` | "AC-18: a path file is saved once as media base + path"; "AC-18: blurs a missed path file under its full address" | extend |
| AC-19 | `tests/utils/mediaUrl.test.ts` | "AC-19: include the three media hosts and the configured host" | extend |
| AC-20 | `tests/utils/mediaUrl.test.ts` | "AC-20: with no media base it returns the path, never 'undefined' or 'null'" | extend |
| AC-21 | `tests/utils/chatMuteNotifications.test.ts` | "AC-21: a chat push with a path file shows the image from the media base" | extend |
| AC-22 | existing suites (`auth.profile`, `orderClass`, `updateShopInfoBody` shop info rows, product and boutique editor tests) | full unit run, no edit to their assertions | existing |

Also added in `tests/utils/mediaUrl.test.ts`: "toMediaPath — keeps a path, strips
a known media host, and refuses an unknown host" (supports AC-3..AC-5).

## Findings — confirmed bugs, out of scope

none

## Validation run during implementation

Red-then-green, per file (single-file `npx vitest run <file>`):

| Test file | Red (new cases failing before the code) | Green |
|---|---|---|
| `tests/utils/mediaUrl.test.ts` | 6 failed / 3 passed | 9 passed |
| `tests/services/story.test.ts` | 4 failed / 33 passed | 37 passed |
| `tests/components/SellerDashboard/StoriesTab.test.tsx` | 4 failed / 44 passed | 48 passed |
| `tests/components/Chat/chatUploadSizeCap.test.ts` | 3 failed / 23 passed | 26 passed |
| `tests/services/sellerDashboard/updateShopInfoBody.test.ts` | 3 failed / 109 passed | 112 passed |
| `tests/components/settings/BecomeSellerModal.test.tsx` | 1 failed / 54 passed | 55 passed |
| `tests/utils/server/helpers.test.ts` (AC-12) | 1 failed | 93 passed |
| 4 bubble files (Image, Audio, File, Video) | 4 failed / 28 passed | 32 passed |
| `tests/components/Chat/components/MediaContainer.test.tsx` | 1 failed / 5 passed | 6 passed |
| `ChatInfo.test.tsx` + `ReplyMessage.test.tsx` | 2 failed / 13 passed | 15 passed |
| `chatVideoFormatGate` + `downloadFile` (AC-17, run against stashed original source) | 2 failed | 38 passed |
| `tests/components/Chat/autoDownload.test.ts` (AC-18, run against stashed original source) | 2 failed | 31 passed (with `AutoSaveVeil.test.tsx`) |
| `tests/utils/chatMuteNotifications.test.ts` (AC-21, run against stashed original source) | 1 failed | 71 passed |

Profile `logic-change` (lint, typecheck, unit-tests), one background run:

- typecheck — `npx next typegen` then `node_modules/.bin/tsc --noEmit --pretty false`
  → **exit 0, no errors**.
- lint — `pnpm lint` → **not completed**. Claude Code stopped the run during lint
  because the machine was critically low on memory (other projects were building
  on the same PC). No result either way.
- unit-tests — `pnpm test:run` → **not run** (same stop). Only the single-file
  runs in the table above have run. `/wf:verify` runs the full profile.
