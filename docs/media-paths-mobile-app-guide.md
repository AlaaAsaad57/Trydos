# Media paths without the host — guide for the mobile app developer

Date: 2026-12-07
Work item (web): `_specs/media-paths-without-host/`
Backend side: `docs/media-paths-backend-checks.md`

## 1. The decision

From now on, **no client saves a full media URL on a backend.**

- When a client **saves** an uploaded file on a backend, it sends a **path without
  the host** (for example `/image/upload/stories/1781.jpg`), never
  `https://media.example.com/image/upload/stories/1781.jpg`.
- When a client **shows** a file, the client adds the media host itself.
- The web app and the mobile app both follow this rule. The backends only store
  and return the path.

### Why

Today some records hold the media host inside the saved value. When the media
host changes (new domain, CDN, new server), every one of those records points at
the old host, and the picture or file stops loading. A path without the host
keeps working, because each client adds the host it is configured with today.

There is also a security reason. The chat upload builds its URL from the request's
`Host` header when the media server has no public URL configured. A client can set
that header, so a client could make the server save a URL that points to another
site. Paths without a host remove this problem.

## 2. Words used in this guide

| Word | Meaning | Example |
|------|---------|---------|
| media base | The media server address, with no path and no trailing slash. The web app reads it from `NEXT_PUBLIC_MEDIA_SERVER_BASE_URL`. Use your app's own config value. | `https://media.example.com` |
| path | The part after the media base. It always starts with `/`. | `/image/upload/stories/1781.jpg` |
| file name | The last part only, with no folder. | `1781.jpg` |
| full URL | media base + path. Only built in memory, to show the file. Never sent to a backend. | `https://media.example.com/image/upload/stories/1781.jpg` |

## 3. What the media server returns today

| Upload endpoint | Field you read | What it holds today |
|---|---|---|
| `POST /gated/upload` (any folder except `customers/profile`) | `url` | path, for example `/image/upload/stories/1781.jpg` or `/video/upload/stories/1781.mp4` |
| `POST /gated/upload` with folder `customers/profile` | `url` | `/customers/profile/1781.jpg` (no `/image/upload` in front — see section 6) |
| `POST /gated/upload?story=true` (video story) | `url`, `variants`, `story.variants` | paths: `/video/upload/stories/1781.mp4`, `...?target=snapshot`, `...?target=story` |
| `POST /gated/upload/bulk` | `url` or `urls` | file names only, for example `1781.jpg` |
| `POST /gated/upload/excel` | `key` | `excel/1781.xlsx` (no host, no URL in the reply) |
| `POST /gated/chat/upload_file` | `data.file_path` | **full URL**, for example `https://media.example.com/chat/file/9f2c.jpg` |

**Coming change on the media server** (see `docs/media-paths-backend-checks.md`,
section M): the chat upload will also return a new field, `data.path`
(for example `/chat/file/9f2c.jpg`). `data.file_path` stays as it is for a while,
so the current mobile app keeps working. Move to `data.path` when it is there.

## 4. What to change when you SAVE

| Feature | Endpoint you call after the upload | Field | Send today (wrong) | Send after the change |
|---|---|---|---|---|
| Shopper story | stories backend `POST /api/v1/stories/add_story` | `file_path` | media base + `url` | `url` as returned, for example `/image/upload/stories/1781.jpg` |
| Seller story | stories backend `POST /api/v1/stories/add-seller-story` | `file_path` | media base + `url` | `url` as returned |
| Chat message with a file (image, video, voice, document) | chat backend, the send-message call | `message_content[].file_path` | `data.file_path` (full URL) | `data.path`. Until the media server sends `data.path`, remove the host from `data.file_path` (section 7). |
| Seller Excel import | core backend `POST /shop/excel/processExcel` | `file_url` | media base + `/file/upload/` + `key` | the new field the core backend adds for the key (see backend doc, check C1). Until then, keep the current value. |
| Become seller document | core backend, after `POST /shop/uploads/presigned-url` | document `path` | the presigned URL without its query, when the reply has no path | only `data.path` / `data.file_path` / `data.key` from the reply. If none is there, show an error. Never send the presigned URL. |

**Do not change your app before its backend is ready.** The stories and chat
backends must first accept a path without a host (backend doc, checks S1 and H1).
The backend team will confirm. Until then, keep sending what you send today.

Already correct, no change needed (the web app sends these today, check that the
mobile app does the same):

| Feature | Field | Value |
|---|---|---|
| Profile picture | core `POST /customer/update-profile` → `image` | file name only |
| Profile picture | chat and stories user update → `photo_path` | `/customers/profile/<file name>` |
| Shop logo and banner | core `PUT /shop/info` → `image`, `banner` | file name only |
| Product images, meta image, video | core product update | file names only |
| Product gallery | core `POST /shop/products/images` → `images[].url` | `/product/<file name>` |
| Boutique icon and banners | core boutique update → `icon`, `file_path` | file name only |
| Rating and return photos | core order calls | file name only |

## 5. What to change when you SHOW

Every place that shows a story or a chat file must accept **two forms**, because
old records keep their full URL and new records hold a path:

1. **The value starts with `/`** → show `media base + value`.
2. **The value starts with `http://` or `https://`** → this is an old record.
   - If the host is a known media host (the current one, or an old one in your
     app's list), show it. You may replace an old media host with the current
     media base.
   - If the host is not a known media host, do not load it. Show the "file
     not available" state instead.
3. **Anything else** (empty, `"false"`, a file name with no `/`) → handle it the
   way your app handles a missing file today.

Places in the web app that needed this, so you can find the same places in the
mobile app:

- story ring thumbnail and story viewer (image and video, including
  `?target=story` and `?target=snapshot`)
- seller dashboard story list and story preview
- product page story thumbnails
- chat: image, video, voice and document messages; the reply preview; the media
  list in chat info; download and auto-save

## 6. Which media base to use

Be careful here — this is the easiest place to make a mistake.

- **Stories and chat paths already start with their type** (`/image/upload/...`,
  `/video/upload/...`, `/chat/file/...`). Add only the **plain media base**:
  `https://media.example.com` + `/image/upload/stories/1781.jpg`.
- Do **not** use an "image base" that already ends in `/image/upload` for these
  paths. That gives `.../image/upload/image/upload/stories/1781.jpg`, which does
  not load. (The web app has this trap: its `GetImageUrl` helper adds
  `/image/upload`.)
- Profile pictures (`/customers/profile/<file>`) and the other core fields in
  the table above keep working the way your app shows them today. This change
  does not touch them.

## 7. Removing the host from a value

Until the media server returns `data.path` for chat, take the path from the full
URL like this:

1. Parse the value as a URL.
2. Check the host is a known media host. If not, stop and report an upload error.
3. Use the URL's path, plus its query if it has one (`?target=...`).

Example: `https://media.example.com/chat/file/9f2c.jpg` → `/chat/file/9f2c.jpg`.

Never use a plain "find and replace" on a fixed host string. The host can come
with a port, with `http` instead of `https`, or from an old domain.

## 8. Order of work

| Step | Who | What |
|---|---|---|
| 1 | web and mobile | Readers accept both forms (section 5). Safe to ship alone. |
| 2 | media server | Add `data.path` to the chat upload; stop building URLs from the `Host` header. |
| 3 | stories, chat, core backends | Accept paths without a host; core accepts the Excel key. |
| 4 | web and mobile | Writers send paths only (section 4). |
| 5 | backends | One-time update that removes the host from old rows. |

Step 1 must be live in the mobile app **before** step 4 ships on the web. A story
or chat message saved by the web with a path must still show in an older mobile
app. If an older mobile app version cannot show a path, tell the web team: step 4
on the web then waits until most users have updated.

## 9. Checklist for the mobile app

- [ ] List every place that saves a story `file_path` or a chat `file_path`.
- [ ] List every place that shows a story or a chat file.
- [ ] Readers accept a path and a full URL (section 5), with tests for both.
- [ ] Readers use the plain media base for stories and chat (section 6).
- [ ] Writers send a path only, after the backend team confirms (section 4).
- [ ] Become-seller document: never send the presigned URL as the path.
- [ ] Tell the web team the first app version that can show paths.
