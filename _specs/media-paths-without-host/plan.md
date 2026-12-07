---
ticket: media-paths-without-host
stage: plan
mode: standard
status: complete
owner: developer
updated: 2026-12-07
links:
  clickup:
  github:
---

# Plan — media-paths-without-host

> Decide the approach before changing code. Plan only — no implementation here.

## Approach

Add two small pure helpers to the existing media URL module: `toMediaUrl` turns a
saved value into something the browser can load (path → plain media base + path;
full URL, `data:`, `blob:`, `"false"` and empty values unchanged), and
`toMediaPath` turns an upload reply value into a path without the host (only for
a path, or a full URL on a known media host). Writers call `toMediaPath` before
they send; readers call `toMediaUrl` at the point where a value becomes a `src`,
`href` or download, and nowhere else.

**Why convert at the point of use, not when messages enter the store.**
Converting chat messages when they are loaded would put full URLs back into the
store, and the forward flow copies `message_files[0].file_path` from the store
into a new message — so the host would be written to the chat backend again
(research E-C7). Converting at the point of use keeps the stored value as the
backend sent it. `toMediaUrl` returns a full URL unchanged, so calling it twice
(for example in a bubble and again in `downloadFile`) is safe.

**Why not reuse `GetImageUrl`.** It adds `getMediaImageBaseUrl()`, which already
ends in `/image/upload`, so a story path would get `/image/upload` twice
(research, "Existing helpers").

## Spec interpretation (for the review gate)

- **FR-3, a `file_path` that is already a path.** FR-3 lists `path`, then "the
  path of `file_path` on a known media host", then failure. A reply whose
  `file_path` is already a path (no host) holds no host, so it meets the goal of
  FR-3 and is sent as it is. The existing chat upload tests reply this way
  (`tests/components/Chat/chatUploadSizeCap.test.ts:86`, `:200`). Only a full URL
  on an unknown host fails (AC-5).
- **FR-1 / FR-2 guard.** The media server returns a path today. If it ever
  returns a full URL, the writers apply the same `toMediaPath` rule as chat: a
  known media host is stripped; an unknown host fails the upload with the
  existing error. This keeps one rule for all writers.

## Steps

Tests first (each new case is run and seen red before the code changes, as
`docs/claude/testing-rules.md` asks), then the code:

1. **Helpers** — in `utils/mediaUrl.ts` add:
   - `KNOWN_MEDIA_HOSTS = ["media_server.ramaaz.dev", "media.ramaaz.dev", "new-media.ramaaz.dev"]`;
   - `isKnownMediaHost(hostname)` — case-insensitive; also true for the host of
     `getMediaServerBaseUrl()`; the port is ignored;
   - `toMediaUrl(value)` — returns `value` unchanged when it is not a non-empty
     string, is `"false"`, starts with `data:` / `blob:`, starts with `http://` /
     `https://`, or starts with `//`; otherwise returns
     `getMediaServerBaseUrl() + ("/" + value without leading slashes)`. With no
     base configured it returns the path alone (FR-13);
   - `toMediaPath(value)` — a value that starts with a single `/` is returned as
     it is; a full URL whose host is a known media host returns
     `pathname + search`; anything else returns `null`.
2. **W1 shopper story** — `services/story.ts` `upload`: send
   `file_path: toMediaPath(response.url)`; when that is `null`, throw the
   existing "Media server upload failed". Replace the local `withMediaBase`
   in `configureStory` with `toMediaUrl` (same behaviour, one rule). In
   `getThumb`, call `toMediaUrl(url)` first, then add the snapshot query or the
   thumbnail transform as today.
3. **W2 seller story** — `components/SellerDashboard/StoriesTab.tsx`
   `handleShareStory`: `filePath = toMediaPath(url)`; `null` → throw, which shows
   the existing "Upload Failed Try Again". In the story preview (`mediaUrl`, line
   77) and the list thumbnail (`thumb`, line 758) wrap the value with
   `toMediaUrl`.
4. **W3 chat attachment** — `components/Chat/chatsFunctions.tsx` `upload`:
   `stored = toMediaPath(response.data?.path) ?? toMediaPath(response.data?.file_path)`.
   Return `{ path: stored, name }` when `code === 200` and `stored` is set;
   otherwise throw the existing error (`response.message` or "Failed to Upload
   file").
5. **W4 Excel** — `services/sellerDashboard/index.ts` `processExcel`: add
   `file_key: url` to the body (the argument is the media key). `file_url` stays
   exactly as today.
6. **W5 become-seller** — `components/settings/BecomeSellerModal.tsx`: remove the
   `uploadUrl.split("?")[0]` fallback. When no path field is present, show the
   existing "Failed to upload document" message and return without adding the
   document.
7. **Product page story thumbnails** — `utils/server/helpers.ts` `getThumb`:
   call `toMediaUrl(url)` first.
8. **Chat bubbles** —
   - `ImageMessage.tsx`: `const fileUrl = toMediaUrl(message_files?.[0]?.file_path)`;
     use it for `src`, `setImg` (both places) and `AutoSaveVeil`.
   - `VideoMessage.tsx`: `filePath` (line 44) becomes
     `toMediaUrl(message_files?.[0]?.file_path)`; line 180 uses `filePath`.
   - `AudioMessage.tsx`: the existence and `"false"` checks stay on the raw value;
     `key`, `<audio src>` and `<source src>` use `toMediaUrl(...)`.
   - `FileMessage.tsx`: no source change — its link and download go through
     `toDownloadUrl` and `downloadFile`, which convert (step 10).
9. **Chat lists and previews** — `MediaContainer.jsx` (links, `src`,
   `onOpenImage`, `onOpenVideo`, download), `ChatInfo.tsx` (grid `src` and
   `setPreviewImg`), `ReplyMessage.tsx` (`src`): wrap the value with
   `toMediaUrl`. `MediaMessagePreview.tsx` needs no change: every caller now
   hands it a converted value, and its download goes through step 10.
10. **Downloads** — `components/Chat/videoSupport.ts` `toDownloadUrl`: convert
    first, then add `download=1`. `components/Chat/downloadFile.ts`
    `downloadFile`: convert the argument first, so the fetch and the fallback
    link both use the full URL.
11. **Auto-save** — `components/Chat/autoDownload.ts` `newFilesOf`: push
    `toMediaUrl(file.file_path)`, so the remembered key, the queue and the
    `AutoSaveVeil` value (step 8) are the same full URL.
12. **Notification image** — `utils/NotificationHandler.ts` line 762:
    `messageImage = toMediaUrl(messageFiles[0]?.file_path || messageFiles[0]?.url)`.
13. Run the `logic-change` profile (lint, typecheck, unit tests).

## Files to change

Source:

- `utils/mediaUrl.ts` — add `KNOWN_MEDIA_HOSTS`, `isKnownMediaHost`,
  `toMediaUrl`, `toMediaPath` (FR-6, FR-8, FR-12, FR-13).
- `services/story.ts` — W1 writer; `configureStory` and `getThumb` readers
  (FR-1, FR-7).
- `components/SellerDashboard/StoriesTab.tsx` — W2 writer; preview and list
  thumbnail readers (FR-2, FR-7).
- `components/Chat/chatsFunctions.tsx` — W3 writer (FR-3).
- `services/sellerDashboard/index.ts` — W4, add `file_key` (FR-4).
- `components/settings/BecomeSellerModal.tsx` — W5, drop the fallback (FR-5).
- `utils/server/helpers.ts` — product page `getThumb` (FR-7).
- `components/Chat/components/messages/Types/ImageMessage.tsx` — reader (FR-9).
- `components/Chat/components/messages/Types/VideoMessage.tsx` — reader (FR-9).
- `components/Chat/components/messages/Types/AudioMessage.tsx` — reader (FR-9).
- `components/Chat/components/MediaContainer.jsx` — reader (FR-9).
- `components/Chat/components/ChatInfo.tsx` — reader (FR-9).
- `components/Chat/components/ReplyMessage.tsx` — reader (FR-9).
- `components/Chat/videoSupport.ts` — `toDownloadUrl` converts first (FR-10).
- `components/Chat/downloadFile.ts` — `downloadFile` converts first (FR-10).
- `components/Chat/autoDownload.ts` — auto-save key (FR-11).
- `utils/NotificationHandler.ts` — notification image (FR-9).

Tests (all `extend` — each unit already has a test file):

- `tests/utils/mediaUrl.test.ts`
- `tests/services/story.test.ts`
- `tests/components/SellerDashboard/StoriesTab.test.tsx`
- `tests/components/Chat/chatUploadSizeCap.test.ts`
- `tests/services/sellerDashboard/updateShopInfoBody.test.ts`
- `tests/components/settings/BecomeSellerModal.test.tsx`
- `tests/utils/server/helpers.test.ts`
- `tests/components/Chat/components/messages/Types/ImageMessage.test.tsx`
- `tests/components/Chat/components/messages/Types/AudioMessage.test.tsx`
- `tests/components/Chat/components/messages/Types/FileMessage.test.tsx`
- `tests/components/Chat/videoMessageDownloadFallback.test.tsx`
- `tests/components/Chat/components/MediaContainer.test.tsx`
- `tests/components/Chat/components/ChatInfo.test.tsx`
- `tests/components/Chat/components/ReplyMessage.test.tsx`
- `tests/components/Chat/chatVideoFormatGate.test.ts`
- `tests/components/Chat/downloadFile.test.ts`
- `tests/components/Chat/autoDownload.test.ts`
- `tests/utils/chatMuteNotifications.test.ts`

No change: `StoryCard.tsx`, `StoryChatRow.jsx` (they call `StoryService.getThumb`),
`MediaMessagePreview.tsx`, `FileMessage.tsx` (see steps 8–10), `next.config.ts`
(`images.unoptimized: true`), and every protected runtime path.

## Integration surface

- **Components / shared config touched:** `utils/mediaUrl.ts` is imported by
  `GetImageUrl` (both copies), `ShareAvatar`, `UploadImageComponent`, the product
  editor helpers and the AI autofill route. Only new exports are added; the three
  existing functions do not change. `NEXT_PUBLIC_MEDIA_SERVER_BASE_URL` is read as
  today; no new env value.
- **Who else depends on them:** the **stories backend** (`add_story`,
  `add-seller-story` now receive a path); the **chat backend** (message
  `file_path` is now a path; forwards copy it); the **core backend**
  (`processExcel` gets an extra `file_key`; become-seller never gets a presigned
  URL as a path); the **mobile app**, which reads the same story and chat records.
- **Overlapping flows:** chat forward (copies the stored value, so it now copies a
  path — correct); auto-save memory (keys are full URLs before and after, because
  the reader converts before remembering); story viewer preloaders (read the URL
  `configureStory` builds, unchanged form).
- **Ordering / lockstep dependencies:** readers and writers ship together (owner
  decision, spec C-2). The safe order would be: backends accept paths (checks S1,
  S2, H1) and a mobile version that shows paths, then the web writers. The owner
  accepted shipping before those confirmations.
- **What breaks if this is wrong:**
  - stories backend refuses a path → a story upload shows "Upload Failed Try
    Again"; seller story shows the same;
  - stories backend builds `full_video_path` by host → a new video story does not
    play;
  - chat backend refuses a path → sending a file fails with the upload error;
  - an older mobile app → web-saved stories and chat files show as broken images
    on the phone;
  - a reader left unconverted → that one surface loads the file from the
    storefront origin (404), only for new records.

## Tests

| AC | Existing coverage found | Disposition | Test file | Test case / name |
|----|-------------------------|-------------|-----------|------------------|
| AC-1 | `tests/services/story.test.ts` "StoryService upload to the media server" covers the media upload only, not the `add_story` body | extend | `tests/services/story.test.ts` | "upload sends the stories backend the path the media server returned, with no host" (image and video) |
| AC-2 | `tests/components/SellerDashboard/StoriesTab.test.tsx:844-863` checks the upload is called, not the saved `file_path` | extend | `tests/components/SellerDashboard/StoriesTab.test.tsx` | "sharing a story saves the media server path, with no host" (image and video) |
| AC-3 | `tests/components/Chat/chatUploadSizeCap.test.ts` "upload — when the media server refuses" — no `data.path` case | extend | `tests/components/Chat/chatUploadSizeCap.test.ts` | "upload returns data.path when the media server sends it" |
| AC-4 | none — searched `tests/components/Chat/` | extend | `tests/components/Chat/chatUploadSizeCap.test.ts` | "upload strips a known media host from file_path and keeps the query" (also `http`, and a host with a port) |
| AC-5 | none — searched `tests/components/Chat/` | extend | `tests/components/Chat/chatUploadSizeCap.test.ts` | "upload fails for a file_path on an unknown host" |
| AC-6 | `tests/services/sellerDashboard/updateShopInfoBody.test.ts:180-181` assert the body without `file_key` | extend | `tests/services/sellerDashboard/updateShopInfoBody.test.ts` | rows "processExcel …" now expect `file_key` next to the unchanged `file_url`; new row for `confirmCategory` |
| AC-7 | `tests/components/settings/BecomeSellerModal.test.tsx:363` "uploads a document, lists it by its label…" covers the reply with `path` | extend | `tests/components/settings/BecomeSellerModal.test.tsx` | "a presign reply with no path shows an error and adds no document" |
| AC-8 | `tests/utils/mediaUrl.test.ts` covers the three base helpers only | extend | `tests/utils/mediaUrl.test.ts` | "toMediaUrl adds the plain media base to a path, once, and keeps the query" |
| AC-9 | none | extend | `tests/utils/mediaUrl.test.ts` | "toMediaUrl leaves a full URL on any host unchanged" |
| AC-10 | none | extend | `tests/utils/mediaUrl.test.ts` | "toMediaUrl leaves empty, null, undefined, 'false', data: and blob: values unchanged" |
| AC-11 | `tests/services/story.test.ts:566`, `:626` use full URLs only | extend | `tests/services/story.test.ts` | "configureStory builds image and video slides from a path" and "getThumb adds the media base to a path" |
| AC-12 | `tests/utils/server/helpers.test.ts:688` uses a full URL only | extend | `tests/utils/server/helpers.test.ts` | "getThumb adds the media base to a story path" |
| AC-13 | `tests/components/Chat/components/StoryChatRow.test.tsx` mocks `getThumb`; the row passes the stored value to `StoryService.getThumb` | extend | `tests/services/story.test.ts` | covered by the AC-11 `getThumb` path case (the unit that converts) |
| AC-14 | `tests/components/SellerDashboard/StoriesTab.test.tsx:64`, `:137` use full URLs only | extend | `tests/components/SellerDashboard/StoriesTab.test.tsx` | "the story list and the preview load a path story from the media base" (image and video) |
| AC-15 | `ImageMessage.test.tsx:46`, `ReplyMessage.test.tsx:35`, `AudioMessage.test.tsx`, `FileMessage.test.tsx`, `videoMessageDownloadFallback.test.tsx` use full URLs only | extend | the four bubble test files listed under Files to change | "<type> message loads a path file from the media base" in each |
| AC-16 | `MediaContainer.test.tsx`, `ChatInfo.test.tsx`, `ReplyMessage.test.tsx` use full URLs only | extend | `tests/components/Chat/components/MediaContainer.test.tsx`, `ChatInfo.test.tsx`, `ReplyMessage.test.tsx` | "a path file is shown from the media base" in each |
| AC-17 | `tests/components/Chat/chatVideoFormatGate.test.ts` (`toDownloadUrl`), `tests/components/Chat/downloadFile.test.ts` use full URLs only | extend | both files | "toDownloadUrl puts the media base before a path, then download=1"; "downloadFile fetches media base + path" |
| AC-18 | `tests/components/Chat/autoDownload.test.ts:67-83` use full URLs only | extend | `tests/components/Chat/autoDownload.test.ts` | "a path file is saved once as media base + path" |
| AC-19 | none | extend | `tests/utils/mediaUrl.test.ts` | "known media hosts include the three hosts and the configured host" |
| AC-20 | `tests/utils/mediaUrl.test.ts:47` covers the base helpers with no env | extend | `tests/utils/mediaUrl.test.ts` | "toMediaUrl with no media base returns the path, never 'undefined'" |
| AC-21 | `tests/utils/chatMuteNotifications.test.ts` drives `foregroundNotificationHandler` but never checks the image | extend | `tests/utils/chatMuteNotifications.test.ts` | "a chat push with a path file shows the image from the media base" |
| AC-22 | `tests/services/auth.profile.test.ts`, `tests/services/orderClass.test.ts`, `tests/services/sellerDashboard/updateShopInfoBody.test.ts` (shop info rows), the product and boutique editor tests | existing | — | the full unit run passes with no edit to those assertions |

## Validation strategy

- Validation profile: `logic-change` (lint, typecheck, unit-tests).
- Profile source: `pre-existing` (`.claude/project-config.yaml:66-74`).
- No new translation keys: the errors reuse "Media server upload failed",
  "Upload Failed Try Again", "Failed to Upload file" and "Failed to upload
  document", which already exist. So `i18n-parity` is not required; it may be run
  as an extra check.
- Each new test case is run alone and seen red before its code change, then
  green after. `implement.md` records the red run and the green run.
- The full unit run is known to show one random failure now and then (memory note
  "unit suite flaky tests"); a single failure outside the declared files is proven
  by running that file alone.

## Rollback

- Revert the commit(s) of this work item.
- **If writers already saved paths on staging,** revert only the writer lines
  (steps 2–6, writer parts) and keep the readers. Records saved as paths need the
  readers to show them; reverting the readers would break those records on the
  web.

## Out of scope

- Removing `file_url` from `processExcel` (waits for core check C1).
- Replacing old media hosts in stored full URLs, and refusing unknown hosts.
- Backend, media server and mobile app changes.
- Profile, shop, product, boutique and order image flows.
