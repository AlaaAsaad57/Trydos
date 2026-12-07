# Media paths without the host — backend and media server checks

Date: 2026-12-07
Work item (web): `_specs/media-paths-without-host/`
Mobile side: `docs/media-paths-mobile-app-guide.md`

## 1. The decision

- Clients (web and mobile) will **save media as a path without the host**, for
  example `/image/upload/stories/1781.jpg` or `/chat/file/9f2c.jpg`.
- Clients **add the media host themselves** when they show a file.
- Backends **store the path and return it as stored**. A backend does not add the
  host to its answers for these fields.
- When a backend needs a full URL for its own work (download a file, send a push
  with an image, build a share link), it builds the URL from **its own config**,
  never from a host saved in a record.

## 2. Why

1. **Host changes.** Records that hold the host break when the media domain
   changes. Paths keep working.
2. **Security — saved links to other sites.** Today the stories and chat backends
   save whatever URL the client sends. A client can save a link to any site, and
   other users then load it.
3. **Security — server-side requests (SSRF).** The core backend downloads the
   Excel file from a URL the browser sends. If it does not check the host, a
   user can make the core backend request any address, including internal ones.
4. **Security — `Host` header.** The media server builds full URLs from the
   request's `Host` header when its public URL is not configured. A client
   controls that header.

## 3. Where full URLs are saved today

| # | Feature | Who adds the host | Saved on | Endpoint and field |
|---|---|---|---|---|
| 1 | Shopper story | web app | stories | `POST /api/v1/stories/add_story` → `file_path` |
| 2 | Seller story | web app | stories | `POST /api/v1/stories/add-seller-story` → `file_path` |
| 3 | Chat file (image, video, voice, document) | **media server** (`/gated/chat/upload_file` returns a full URL) | chat | send message → `message_content[].file_path` |
| 4 | Excel import | web app | core (only reads it, downloads the file) | `POST /shop/excel/processExcel` → `file_url` |
| 5 | Become-seller document | web app, only as a fallback | core | the document `path`, when the presigned-URL reply has no path field |

Every other upload already saves a file name or a path with no host (profile
picture, shop logo and banner, product images, boutique icon and banners, rating
and return photos). No change is requested for those.

---

## S. Stories backend

| Id | Check | How to confirm | Fix if it fails |
|---|---|---|---|
| S1 | `add_story` and `add-seller-story` accept a `file_path` with no host, for example `/image/upload/stories/1781.jpg` and `/video/upload/stories/1781.mp4`. | Call both endpoints on staging with a path. Expect success, and the story row holds the path exactly. | Remove any "must be a URL" rule on `file_path`. |
| S2 | The values the backend builds from `file_path` (`photo_path`, `full_video_path`, any thumbnail or variant) are correct for a path. | Read the story back (`users_stories`, `seller-stories`, `product_stories`). For an image, `photo_path` is the same path. For a video, `full_video_path` is the same path, with no host added and no part lost. | Change any code that cuts or joins the value by host (for example looks for `http`, or splits on the domain). |
| S3 | Read answers return the stored value as stored. New rows: a path. Old rows: the old full URL, until clean-up D1. | Same reads as S2, on one old row and one new row. | Do not add the host on read. |
| S4 | Nothing on the server needs the full URL from the record (push notifications, share links, admin pages, reports, deleting the media file). | Search the code for every use of `file_path`, `photo_path`, `full_video_path`. | Build the URL from a config value, for example `MEDIA_BASE_URL` + path. |
| S5 | `file_path` is checked before it is saved. | Send `https://other-site.example/x.jpg`. Expect `422`. | Accept a path that starts with `/image/upload/stories/` or `/video/upload/stories/`. During the move, also accept a full URL **only** on a known media host. Refuse everything else. |
| S6 | Deleting a story still works for a path and for an old full URL. | Delete one old and one new story on staging. | Same as S4. |

## H. Chat backend

| Id | Check | How to confirm | Fix if it fails |
|---|---|---|---|
| H1 | Sending a message accepts `message_content[].file_path` with no host, for example `/chat/file/9f2c.jpg`. | Send an image, a video, a voice note and a document with a path. Expect success. | Remove any "must be a URL" rule. |
| H2 | Reads return the stored value as stored: the message list, search, the media list, the last message in the channel list, a forwarded message. | Read each one for an old and a new message. | Do not add the host on read. |
| H3 | Push notifications, socket events and anything else the server builds with a file link use a config value for the host. | Send a picture to a user with the app closed; look at the push payload. | Build the URL from config + path. Note: the web app adds the host to the value it receives, so a push that sends the path is fine for the web. Check with the mobile developer what the push must hold. |
| H4 | `file_path` is checked before it is saved. | Send `https://other-site.example/x.jpg`. Expect `422`. | Accept a path that starts with `/chat/file/`. During the move, also accept a full URL **only** on a known media host. |
| H5 | The profile `photo_path` in `PUT /api/v1/users/{id}` (already sent as `/customers/profile/<file>`) keeps working. | No change expected; confirm only. | — |

## C. Core backend

| Id | Check | How to confirm | Fix if it fails |
|---|---|---|---|
| C1 | `POST /shop/excel/processExcel` accepts the media **key** instead of a URL, for example `file_key: "excel/1781.xlsx"`. | Upload a sheet on staging, call with `file_key`. | Add `file_key`. Build the download URL from config: `<media base>/file/upload/<file_key>`. Refuse a key with `..`, a leading `/`, or a folder other than `excel/`. Tell the web team the field name. |
| C2 | Until C1 ships: `file_url` is only downloaded when its host is the media host. | Call with `file_url: "http://169.254.169.254/"` and with another site. Expect `422`, and no outgoing request. | Check the host against an allow list before the download. Do not follow redirects. After C1, remove `file_url`. |
| C3 | `POST /shop/uploads/presigned-url` always returns the stored path or key of the document, and names the field. | Call it on staging and read the reply. | Always return one field, for example `data.path`. The web app will stop using the presigned URL as a fallback. |
| C4 | The become-seller request refuses a document `path` that is a full URL. | Send a full URL as the path. Expect `422`. | Accept only the path or key that C3 returns. |

## M. Media server

| Id | Check | Where | Fix |
|---|---|---|---|
| M1 | The chat upload returns a path. | `src/api/chat.js` line 199 (`file_path: publicUrl(...)`) | Add `data.path: "/chat/file/<name>"`. **Keep** `data.file_path` as it is for now, because mobile app versions already in use read it. Remove it only after the mobile team agrees. |
| M2 | No URL is ever built from the request's `Host` header. | `publicUrl` in `src/api/chat.js` line 77; `buildAbsoluteUrl` in `src/api/files.js` line 133 (old `/upload/excel` route) | Read `MEDIA_PUBLIC_BASE_URL` / `PUBLIC_BASE_URL` only. If neither is set, the server refuses to start. Staging (the Turkish server) sets both to `https://new-mediav3.ramaaz.dev` since 2026-12-07. Older chat records hold `https://new-media.ramaaz.dev` (the old India server, closing) or `https://media_server.ramaaz.dev`, so saved chat URLs can hold any of the three hosts. |
| M3 | Every upload reply has the same fields. Today: `/gated/upload` returns a path in `url` and the full storage key (with `originals/`) in `key`; `/gated/upload/bulk` returns only file names; `/gated/upload/excel` returns `key` only; the chat upload returns a full URL. | `src/api/gatedUpload.js` (lines 78-82, 193, 325), `src/api/chat.js` | Optional for this round. Add a `path` field to every reply. Do not change or remove the old fields; clients read them. |
| M4 | The profile upload is a special case: `url` is `/customers/profile/<file>` with no `/image/upload` in front. | `deliveryUrl` in `src/api/gatedUpload.js` line 80 (and the old route in `src/api/upload.js` line 124) | Write it down only. Clients depend on it; do not change it in this round. |
| M5 | Old media domains keep serving files until clean-up D1 is done. | DNS and nginx | Keep each old domain as an alias of the current one. |

## D. Clean-up of old rows (after clients send paths)

| Id | Step |
|---|---|
| D1 | Take a backup. Then, for stories (`file_path`, `photo_path`, `full_video_path`) and chat message files (`file_path`), remove a **known media host** from the start of the value, so it becomes a path. Run it once with a count only, grouped by host, and share the counts before the real run. |
| D2 | Do **not** change rows whose host is not a known media host. List them and send the list to the web team. They may be links to other sites saved on purpose. |
| D3 | Give the web team the list of every media host that appears in the data. Clients use it to show old rows until D1 is done. |

## 4. Order of work

| Step | Who | What |
|---|---|---|
| 1 | web and mobile | Readers accept a path and a full URL. |
| 2 | media server | M1, M2. |
| 3 | stories, chat, core | S1–S6, H1–H5, C1–C4. |
| 4 | web and mobile | Writers send paths only. |
| 5 | backends | D1–D3. |

## 5. Answers we need back

Please fill in this table and send it to the web team.

| Id | Done / not needed / problem | Notes (field names, staging date, hosts found) |
|---|---|---|
| S1 | | |
| S2 | | |
| S3 | | |
| S4 | | |
| S5 | | |
| S6 | | |
| H1 | | |
| H2 | | |
| H3 | | |
| H4 | | |
| H5 | | |
| C1 | | name of the key field: |
| C2 | | |
| C3 | | name of the path field: |
| C4 | | |
| M1 | | |
| M2 | | are `MEDIA_PUBLIC_BASE_URL` / `PUBLIC_BASE_URL` set on staging? |
| M3 | | |
| M5 | | |
| D1–D3 | | list of media hosts in the data: |
