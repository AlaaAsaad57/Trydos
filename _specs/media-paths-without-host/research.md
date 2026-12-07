---
ticket: media-paths-without-host
stage: research
mode: standard
status: complete
owner: ai_agent
updated: 2026-12-07
links:
  clickup:
  github:
---

# Research — media-paths-without-host

> Read-only phase. **No implementation is allowed in this command.**

## Goal

Find every place where the web app saves a media value with the host, and every
place that shows those values, so that the app can save paths without the host
and still show both new paths and old full URLs.

## What the media server returns (read from `MediaServing/src`)

| Route | Reply field | Value | Evidence |
|---|---|---|---|
| `POST /gated/upload` | `url` | path: `/image/upload/<folder>/<file>`, `/video/upload/<folder>/<file>`, `/file/upload/<folder>/<file>` (audio) | `src/api/gatedUpload.js:78-82`, `:193` |
| `POST /gated/upload`, folder `customers/profile` | `url` | `/customers/profile/<file>` (no `/image/upload`) | `src/api/gatedUpload.js:80` |
| `POST /gated/upload` (video) | `variants`, `story.variants` | paths with `?target=...` | `src/services/videoPreprocessor.js:401-409`, `src/services/storyVideoService.js:52-59` |
| `POST /gated/upload/bulk` | `url` / `urls` | file names only | `src/api/gatedUpload.js:325-326` |
| `POST /gated/upload/excel` | `key` | `excel/<file>` — no URL in the reply | `src/api/gatedUpload.js` (excel route, `reply.code(201).send({ key, filename, ... })`) |
| `POST /gated/chat/upload_file` | `data.file_path` | full URL from `MEDIA_PUBLIC_BASE_URL` / `PUBLIC_BASE_URL`, else from the `Host` header | `src/api/chat.js:77-84`, `:199` |

The owner said on 2026-12-07 that the media server change is deployed: the chat
reply now also carries `data.path` (`/chat/file/<name>`) and no URL is built from
the `Host` header. This research did not check the deployed server (see OQ-3).

Media hosts that appear in config:

| Host | Where | State on 2026-12-07 |
|---|---|---|
| `new-media.ramaaz.dev` | `MediaServing/.env.server` (`PUBLIC_BASE_URL`, `MEDIA_PUBLIC_BASE_URL`) | `/health` → 200 |
| `media_server.ramaaz.dev` | `MediaServing/.env.production`, `.env.development`; storefront local `.env` line 18; `next.config.ts:223` | `/health` → TLS works, then times out after 10 s. Old records on this host do not load today. |
| `media.ramaaz.dev` | storefront local `.env` line 68 (`NEXT_PUBLIC_BASE_MEDIA_URL`, unused in code); `next.config.ts:224` | not checked |

`next.config.ts:218` sets `images.unoptimized: true`, so the `images.domains`
list does not limit which hosts `next/image` loads. No change to that protected
file is needed for this work.

## Relevant directories and files

### Writers — where a host goes into a saved value

| # | Flow | File and line | What is sent | Backend |
|---|---|---|---|---|
| W1 | Shopper story | `services/story.ts:133-146` | `file_path: NEXT_PUBLIC_MEDIA_SERVER_BASE_URL + response.url` | stories, `POST /api/v1/stories/add_story` |
| W2 | Seller story | `components/SellerDashboard/StoriesTab.tsx:459-474` → `services/sellerDashboard/index.ts:448-477` | `file_path: NEXT_PUBLIC_MEDIA_SERVER_BASE_URL + url` | stories, `POST /api/v1/stories/add-seller-story` |
| W3 | Chat attachment | `components/Chat/chatsFunctions.tsx:645-709` (`uploadFile`, `upload`) → `components/Chat/pages/ConversationContainer.tsx:397-402`, `:751-758` | `content: [{ file_path: path }]` where `path = response.data.file_path` (full URL) | chat, send message |
| W4 | Excel import | `services/sellerDashboard/index.ts:790-807` (`processExcel`); callers `components/SellerDashboard/ExcelUploadTab.tsx:425-432`, `:492` | `file_url: NEXT_PUBLIC_MEDIA_SERVER_BASE_URL + "/file/upload/" + key` | core, `POST /shop/excel/processExcel` |
| W5 | Become-seller document | `components/settings/BecomeSellerModal.tsx:581-593` | `path` falls back to `uploadUrl.split("?")[0]` (the presigned storage URL) when the reply has no path field | core |

Callers of W1: `components/Home/Stories/AddStoryWidget.tsx:204`, `:268`.

Uploads that already save no host (no change): profile picture
(`services/auth.ts:644-659`, `:919`, `:953`, `:981`), shop logo and banner
(`components/SellerDashboard/ShopInfo.tsx:232-277`), product gallery
(`services/sellerDashboard/index.ts:592-631`), product editor
(`components/SellerDashboard/productEdit/ProductEditor.tsx:455-518`,
`productEdit/helpers.ts:1552`, `:1581`, `:1630`), boutique editor
(`components/SellerDashboard/boutiqueEdit/BoutiqueEditor.tsx:257-310`,
`boutiqueEdit/helpers.ts:303-306`), rating and return photos
(`services/order.ts:54-57`, `:757-798`), order report photo (multipart file,
`services/order.ts:529-541`).

### Readers — stories (story media, not the author's profile photo)

| Id | File and line | How it builds the URL today | Works with a path? |
|---|---|---|---|
| R-S1 | `services/story.ts:237-298` (`configureStory`, `withMediaBase`) | full URL kept; a path gets `MEDIA_SERVER_BASE_URL` (plain base) | **yes** |
| R-S2 | `services/story.ts:303-309` (`getThumb`) → `components/Home/Stories/StoryCard.tsx:25` (from `Story.tsx:27`), `components/Chat/components/StoryChatRow.jsx:35-38` | uses the raw value | no — a path would load from the storefront origin |
| R-S3 | `utils/server/helpers.ts:640-646` (`getThumb`) → `serverRequests/product.tsx:629-632` (product page story thumbnails) | uses the raw value | no |
| R-S4 | `components/SellerDashboard/StoriesTab.tsx:77`, `:98-107` (preview), `:758-786` (list thumbnail) | uses the raw `photo_path` / `full_video_path` | no |
| R-S5 | `components/Home/Stories/StoryViewer.tsx:354`, `:367`; `ImagePreloader.tsx`, `VideoPreloader.tsx` | read `url` produced by R-S1 | yes, through R-S1 |

`StoryElement.tsx:16-45` and `story.photo_path` in `services/story.ts:259`,
`:289` are the **author's** profile photo (`/customers/profile/...`), shown with
`GetImageUrl`. Not in scope.

### Readers — chat message files

Messages enter the client in these places:

| Id | Entry | File and line |
|---|---|---|
| E-C1 | channel messages | `store/chat/actions.tsx:253` (`messages_of_channel`) |
| E-C2 | messages between two ids (search jump) | `store/chat/actions.tsx:354` |
| E-C3 | media list of a channel | `store/chat/actions.tsx:400` (`?message_type=`) |
| E-C4 | channel messages (second loader) | `store/chat/actions.tsx:809` |
| E-C5 | the sender's own message after send, and the optimistic message (`data:` base64) | `components/Chat/pages/ConversationContainer.tsx:386-402`, `:737-758` |
| E-C6 | push message (FCM) | `utils/NotificationHandler.ts:758-762` (`messageImage = messageFiles[0]?.file_path`) |
| E-C7 | forward builds a new message from `message_files[0].file_path` | `components/Chat/chatsFunctions.tsx:349`, `:386`, `:411`, `:450`, `:474`, `:512`, `:537`, `:574` |

Places that use `message_files[0].file_path` as a URL:

| Id | File and line | Use |
|---|---|---|
| R-C1 | `components/Chat/components/messages/Types/ImageMessage.tsx:108-146` | `<img src>`, viewer, `AutoSaveVeil` |
| R-C2 | `components/Chat/components/messages/Types/VideoMessage.tsx:44`, `:180` | `<video src>`, viewer, download |
| R-C3 | `components/Chat/components/messages/Types/AudioMessage.tsx:120-143` | `<audio src>` (also checks the literal `"false"`) |
| R-C4 | `components/Chat/components/messages/Types/FileMessage.tsx:103-112` | `toDownloadUrl()` link, `downloadFile()` |
| R-C5 | `components/Chat/components/MediaContainer.jsx:56-102` | media list: links, `<img>`, `<video>`, download |
| R-C6 | `components/Chat/components/ChatInfo.tsx:333-340` | media grid, preview |
| R-C7 | `components/Chat/components/ReplyMessage.tsx:34` | reply preview `<img>` |
| R-C8 | `components/Chat/autoDownload.ts:253-260` | auto-save; also the key of `wasAutoDownloaded(filePath)` |
| R-C9 | `components/Chat/components/MediaMessagePreview.tsx:118-128` | full-screen viewer download |
| R-C10 | `utils/NotificationHandler.ts:762` | notification image |

`components/Chat/components/messages/RepliedMessage/*` show fixed icons only
(`/icons/...`), not the file.

### Existing helpers

- `utils/mediaUrl.ts` — `getMediaServerBaseUrl()` (plain base),
  `getMediaImageBaseUrl()` (base + `/image/upload`), `getMediaVideoBaseUrl()`.
- `utils/tinyUtils.tsx:328-351` and `utils/server/helpers.ts:33-61` —
  `GetImageUrl`. Two copies (see memory note "duplicate helper copies"). Both
  return any value containing `http` unchanged, and add **`getMediaImageBaseUrl()`**
  to a path. A story path such as `/image/upload/stories/x.jpg` passed to
  `GetImageUrl` becomes `<base>/image/upload/image/upload/stories/x.jpg`, which
  does not load. So `GetImageUrl` cannot be reused for stories or chat.
- `services/story.ts:237-244` `withMediaBase` — the correct rule for stories,
  local to `configureStory`.
- `components/Chat/videoSupport.ts:125-128` `toDownloadUrl` — appends
  `download=1`; works on any full URL.

## Relevant config files

- `.env.example:64`, `.env.server.example:90` — `NEXT_PUBLIC_MEDIA_SERVER_BASE_URL`
  (the only media base the app reads).
- `next.config.ts:217-233` — image hosts; not limiting (`unoptimized: true`).
  Protected path; not expected to change.
- `.claude/project-config.yaml` — `validation_profiles` (`ui-change`,
  `logic-change`, …).

## Possibly affected services

- **stories backend** — receives W1, W2; returns `photo_path` / `full_video_path`
  that R-S2..R-S4 show.
- **chat backend** — receives W3; returns message files to E-C1..E-C4; sends push
  (E-C6).
- **core backend** — receives W4, W5.
- **media server** — source of `data.path` for W3.
- **mobile app** — reads the same stories and chat records. A web writer change
  is visible to every mobile version in use.

## Test / validation commands available

- `pnpm test:run` — Vitest unit suite (`tests/`).
- `pnpm lint` — ESLint (also fails on translation keys missing from ar/tr/ku).
- `pnpm lint:i18n-parity` — translation key parity.
- `npx next typegen` then `node_modules/.bin/tsc --noEmit` — typecheck.
- `pnpm knip` — unused files and exports.
- `pnpm test:e2e:live` — browser suite against staging (by hand / Friday CI).

## Test layout and naming convention

- Unit tests live under `tests/`, mirroring the source path:
  `components/Chat/autoDownload.ts` → `tests/components/Chat/autoDownload.test.ts`;
  `services/sellerDashboard/index.ts` → `tests/services/sellerDashboard/*.test.ts`.
- Files are named `<name>.test.ts` or `<name>.test.tsx`. Runner: Vitest with
  `jsdom` (`vitest.config.mts:83`). Expected-failure marker: `it.fails(...)`
  (example: `tests/components/Orders/ChangeAddressWidget.test.tsx:189`).
- Every assertion carries a message; one assertion per step
  (`docs/claude/testing-rules.md`).
- Browser tests: `tests/e2e/*.live.spec.ts` (Playwright, staging).

Existing unit tests near this change:

| Area | Test files |
|---|---|
| W4 body | `tests/services/sellerDashboard/updateShopInfoBody.test.ts:180-181` — asserts `file_url: "https://example.com/file/upload/k.xlsx"` today |
| W4 caller | `tests/components/SellerDashboard/ExcelUploadTab.test.tsx` |
| W5 | `tests/components/settings/BecomeSellerModal.test.tsx` (presign replies at `:69`) |
| W3 | `tests/components/Chat/chatUploadSizeCap.test.ts`, `tests/components/Chat/pages/ConversationContainer.test.tsx` |
| W2, R-S4 | `tests/components/SellerDashboard/StoriesTab.test.tsx` |
| R-S2 | `tests/components/Home/Stories/Story.test.tsx`, `tests/components/Chat/components/StoryChatRow.test.tsx` |
| R-S3 | `tests/components/products/ProductStories.test.tsx`, `tests/components/Server/product/ProductStoriesWrapper.test.tsx` |
| chat readers | `tests/components/Chat/components/messages/Types/ImageMessage.test.tsx`, `tests/components/Chat/components/ReplyMessage.test.tsx`, `tests/components/Chat/autoDownload.test.ts`, `tests/components/Chat/AutoSaveVeil.test.tsx` |

No unit test covers `services/story.ts` `upload` (W1) or `utils/mediaUrl.ts`.

## Risks and unknowns

- **Writers before readers break other clients.** If the web saves a path
  before the mobile app can show one, mobile users see broken stories and chat
  files. Impact high; likelihood high unless the order is kept.
- **Writers before backends break the save.** If the stories or chat backend
  refuses a path, or builds `full_video_path` from the host, uploads fail.
  Unknown until checks S1–S2 and H1 are answered.
- **`GetImageUrl` doubles `/image/upload`.** Reusing it for stories or chat
  breaks every image. Likelihood medium (it is the helper people reach for).
- **Values that are not media URLs must pass through.** The chat uses `data:`
  base64 for optimistic messages (E-C5) and the literal `"false"` (R-C3). A
  reader helper that changes them breaks the sending state.
- **Auto-save key changes.** `wasAutoDownloaded(filePath)` (R-C8) keys on the
  value. If the reader turns a path into a URL before this check, or the stored
  form changes, a file may be saved a second time once. Impact low.
- **Old host is down.** `media_server.ramaaz.dev` does not answer today, so old
  records on it fail with or without this change, unless readers move known old
  hosts to the current base or the server answers again (backend doc check M5).
- **Rejecting unknown hosts can hide real old content.** `next.config.ts`
  lists older hosts (`res.cloudinary.com`, `trydos.s3.ap-south-1.amazonaws.com`,
  `s3.ap-south-1.amazonaws.com`). Old story rows may use them. Unknown until the
  backends list the hosts in their data (check D3).

## Open questions

| ID | Question | Why it matters |
|----|----------|----------------|
| OQ-1 | Do `add_story` and `add-seller-story` accept a `file_path` with no host, and do the story reads return `photo_path` / `full_video_path` exactly as stored? (backend checks S1–S3) | Decides whether W1 and W2 can change in this work item. |
| OQ-2 | Does the chat backend accept a message `file_path` with no host, and what does the push payload hold for a file? (H1, H3) | Decides whether W3 can change, and what E-C6 receives. |
| OQ-3 | Does the deployed media server return `data.path` on `/gated/chat/upload_file`? The owner said it is deployed; nobody checked staging. | W3 can read `data.path`, or must take the path out of `data.file_path`. The plan should work in both cases. |
| OQ-4 | What is the name of the new Excel key field on `processExcel` (C1), and when does the core backend ship it? | W4 cannot change until the core backend accepts a key. Sending only a key to today's backend breaks the import. |
| OQ-5 | Does `POST /shop/uploads/presigned-url` always return the path? The e2e seed documents `{ upload_url, path }` (`tests/e2e/harness/qaSeed.ts:211`). | If it always does, W5 is a safe app-only change: drop the fallback and show an error when `path` is missing. |
| OQ-6 | From which mobile app version can the app show a story or chat path, and when is that version in use? | The web writers W1–W3 must not ship before it. |
| OQ-7 | Which hosts count as media hosts for readers: `new-media.ramaaz.dev`, `media_server.ramaaz.dev`, `media.ramaaz.dev`, and any found in the data (D3)? Where is the list kept — a code constant or an env value? | Readers need the list to rewrite old hosts and to decide what to refuse. |
| OQ-8 | Should readers replace a known old media host with the current base? | It would make old records on the dead host `media_server.ramaaz.dev` load again from the web, before any data clean-up. |
| OQ-9 | What should a reader do with a full URL on an unknown host: show it as today, or refuse it? | Refusing is safer but can hide real old content on Cloudinary or S3 hosts. |
| OQ-10 | Scope of this work item: readers only, or readers plus the writers whose backend is ready, with the rest recorded as follow-up? | Only one `_specs/` item may be active; work that waits on other teams must be parked in a committed doc, not a second ticket. |

## Notes

- No code was changed during research.
- No observability runtime configs were modified.
- Companion documents for other teams: `docs/media-paths-mobile-app-guide.md`,
  `docs/media-paths-backend-checks.md`.
