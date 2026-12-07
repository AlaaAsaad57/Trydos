---
ticket: media-paths-without-host
stage: spec
mode: standard
status: complete
owner: developer
updated: 2026-12-07
links:
  clickup:
  github:
---

# Spec — media-paths-without-host

> Define *what* must be true when done. **No implementation details, no file
> names, no code.**

## Feature Name

Media paths without the host

## Business Goal

Saved media must keep working when the media host changes, and no client may
save a link to another site in place of a media file. Today five web flows save
a value that includes the media host. The owner decided on 2026-12-07 that the
web app and the mobile app add the media host themselves when they show a file.
So the web app must save paths without the host and must show both new paths
and old full URLs.

## User Story

> As the Trydos team, I want every uploaded file to be saved as a path without
> the media host, and the host to be added only when a client shows the file, so
> that a change of media host never breaks saved pictures and files, and no
> client can save a link to another site in place of a media file.

## Words used in this spec

- **media base** — the media server address the web app is configured with, with
  no path and no trailing slash (for example `https://new-media.ramaaz.dev`).
- **path** — the part after the media base. It starts with `/` (for example
  `/image/upload/stories/1781.jpg`, `/chat/file/9f2c.jpg`).
- **full URL** — a value that starts with `http://` or `https://`.
- **known media host** — the host of the media base, plus the old media hosts
  `media_server.ramaaz.dev`, `media.ramaaz.dev` and `new-media.ramaaz.dev`.

## Functional Requirements

### Saving (writers)

- **FR-1 Shopper story.** When a shopper adds a story, the stories backend
  receives `file_path` equal to the path the media server returned for the
  upload, with no host. This holds for image and video stories.
- **FR-2 Seller story.** When a seller adds a story from the seller dashboard,
  the stories backend receives `file_path` equal to the path the media server
  returned, with no host. This holds for image and video stories.
- **FR-3 Chat attachment.** When a user sends an image, a video, a voice note or
  a document in chat, the chat backend receives a message file path with no host:
  - the media server's `path` field, when the upload reply has it;
  - otherwise the path (and query, if any) of the reply's `file_path`, but only
    when that URL's host is a known media host;
  - otherwise the upload counts as failed: the user sees the existing upload
    error, and no message is sent.
- **FR-4 Excel import.** When a seller imports an Excel sheet, the core backend
  receives the media key of the uploaded file in a new field `file_key` (for
  example `excel/1781.xlsx`). The existing `file_url` field is still sent, with
  the same value as today, until the core backend confirms it reads `file_key`
  (see OQ-4).
- **FR-5 Become-seller document.** The saved document path comes only from the
  path field of the presigned-URL reply (the fields the app reads today: `path`,
  `file_path`, `key`, at the top level or under `data`). When the reply has none
  of them, the user sees an error, the document is not added, and the presigned
  storage URL is never used as the path.

### Showing (readers)

- **FR-6 Conversion rule.** Wherever the web shows a story file or a chat file:
  - a **path** is shown as media base + path, with exactly one `/` between them;
    any query (`?target=story`, `?target=snapshot`, `download=1`) is kept;
    `/image/upload` is never added a second time;
  - a value with no leading `/` that is not a full URL and not one of the values
    in FR-8 is treated as a path (one `/` is added);
  - a **full URL** is shown unchanged, whatever its host (owner decisions on
    OQ-8 and OQ-9).
- **FR-7 Story surfaces.** FR-6 applies to every place that shows story media:
  the home story ring thumbnail, the story viewer (image and video, including
  the `?target=story` source), the product page story thumbnails, the story row
  in chat, and the seller dashboard story list and story preview.
- **FR-8 Values that are not media references pass through unchanged:** empty
  string, `null`, `undefined`, the literal `"false"`, `data:` values and `blob:`
  values.
- **FR-9 Chat surfaces.** FR-6 applies to every place that shows or uses a chat
  file: image, video, voice and document messages; the media list; the chat info
  media grid; the reply preview; the full-screen viewer and its download; the
  document download link; auto-save to the device; the image of a chat
  notification.
- **FR-10 Download links.** A chat download link adds `download=1` to the full
  URL **after** the media base has been added, never to a bare path.
- **FR-11 Auto-save.** Auto-save saves each chat file at most once, for a message
  whose file is a path and for a message whose file is a full URL.

### Shared rules

- **FR-12 Known media hosts.** The list of known media hosts lives in one place
  in code. The host of the configured media base is always part of it, even when
  it is not in the fixed list.
- **FR-13 No media base.** When the media base is not configured, a path is shown
  as the path itself. The output never contains `undefined` or `null` as text.

## Non-Functional Requirements

- **NFR-1** No new network request is added to any flow.
- **NFR-2** The conversion is a pure function of the value and the configured
  media base: same input, same output, on the server and in the browser.
- **NFR-3** No change to how a page looks or behaves for records that hold a full
  URL today.

## Constraints

- **C-1** The owner's decision of 2026-12-07 applies: clients add the media host;
  backends store and return the path.
- **C-2** The owner chose on 2026-12-07 to switch all writers on in this work item
  ("Everything, switched on"), before the stories and chat backends and the
  mobile app have confirmed they handle paths (OQ-1, OQ-2, OQ-6). That risk is
  accepted by the owner and recorded here.
- **C-3** Uploads that already save no host do not change: profile picture, shop
  logo and banner, product gallery, product editor images, meta image and video,
  boutique icon and banners, rating and return photos, order report photo.
- **C-4** Every user-visible string is translated. Error messages reuse existing
  translation keys where one already says the same thing.
- **C-5** No protected runtime path is expected to change.
- **C-6** Only the web app changes in this work item. The backends, the media
  server and the mobile app are changed by their owners, guided by
  `docs/media-paths-backend-checks.md` and `docs/media-paths-mobile-app-guide.md`.

## Edge Cases

- The media base has a trailing slash → still exactly one `/` before the path.
- A video story path with a query → the query stays at the end of the full URL.
- A chat optimistic message holds a `data:` value while it uploads → unchanged.
- A voice message holds the literal `"false"` → unchanged.
- The chat upload reply has neither `path` nor `file_path` → the existing upload
  error, as today.
- The chat upload reply has `file_path` on an unknown host and no `path` → the
  upload fails (FR-3); nothing with that host is sent to the chat backend.
- A chat `file_path` on a known media host with a port or `http` → the host is
  still recognised; the path and query are kept.
- An old story or chat record holds a full URL on `media_server.ramaaz.dev`,
  which does not answer today → shown unchanged; it stays broken until the server
  answers or the backends clean the rows (owner decision on OQ-8).
- A forwarded chat message copies the stored value as it is (path stays path,
  full URL stays full URL).

## Research Questions Resolved

| OQ | Answer | Lands in |
|----|--------|----------|
| OQ-1 | Not confirmed by the stories backend. The owner chose on 2026-12-07 to switch W1 and W2 on in this work item anyway. Checks S1–S3 stay with the stories team. | FR-1, FR-2, C-2 |
| OQ-2 | Not confirmed by the chat backend. The owner chose to switch W3 on anyway. Whatever the push payload holds, the notification image follows the conversion rule. | FR-3, FR-9, C-2 |
| OQ-3 | The owner said on 2026-12-07 that the media server returns `data.path`. The web reads `path` first and falls back to the path of `file_path` on a known media host, so it works with or without the deploy. | FR-3, AC-3..AC-5 |
| OQ-4 | The core backend has not named its key field. The web sends `file_key` (the name proposed in check C1) and keeps `file_url` as today. Removing `file_url` waits for the core backend. | FR-4, AC-6, Out of Scope |
| OQ-5 | The presigned-URL reply carries `path` (documented in the e2e seed). The web keeps reading the same path fields and drops only the presigned-URL fallback. | FR-5, AC-7 |
| OQ-6 | Unknown. The owner accepted switching writers on before the mobile app confirms (C-2). The mobile guide asks the mobile developer for the first version that shows paths. | C-2, C-6 |
| OQ-7 | A constant in code, with the current host taken from the configured media base (owner, 2026-12-07). Hosts: `media_server.ramaaz.dev`, `media.ramaaz.dev`, `new-media.ramaaz.dev`. | FR-12, AC-19 |
| OQ-8 | No. Readers keep a stored full URL as it is; they do not move old hosts to the current base (owner, 2026-12-07). | FR-6, AC-9, Edge Cases |
| OQ-9 | Show as today, for now (owner, 2026-12-07). Decide again when the backends send the list of hosts found in the data (check D3). | FR-6, AC-9, Out of Scope |
| OQ-10 | Readers and all writers, switched on (owner, 2026-12-07). W4 is switched on as far as the core backend allows today (FR-4). | FR-1..FR-11, C-2 |

## Open Questions

- None deferred to `/plan`.

## Acceptance Criteria Mapping

| ID | Acceptance criterion | Maps to requirement |
|----|----------------------|---------------------|
| AC-1 | A shopper story save sends the stories backend `file_path` exactly equal to the media server's returned path, for an image and for a video; the value contains no `://`. | FR-1 |
| AC-2 | A seller story save sends the stories backend `file_path` exactly equal to the media server's returned path, for an image and for a video; the value contains no `://`. | FR-2 |
| AC-3 | A chat upload whose reply has `data.path` sends a message whose file path equals `data.path`. | FR-3 |
| AC-4 | A chat upload whose reply has no `data.path` and a `data.file_path` on a known media host sends the path and query of that URL, with no host. | FR-3 |
| AC-5 | A chat upload whose reply has no `data.path` and a `data.file_path` on an unknown host shows the upload error and sends no message. | FR-3 |
| AC-6 | An Excel import sends the core backend `file_key` equal to the uploaded key, and `file_url` with the same value as before this change. This holds for the first call and for the call after the seller confirms a category mismatch. | FR-4 |
| AC-7 | A become-seller document upload whose reply has a path adds a document with that path. A reply with no path field shows an error, adds no document, and the presigned URL appears in no saved document. | FR-5 |
| AC-8 | The conversion turns a path into media base + path with one `/` between them, keeps any query, and never produces `/image/upload/image/upload`; a value without a leading `/` gets one. | FR-6 |
| AC-9 | The conversion returns a full URL unchanged, for a known media host and for any other host. | FR-6 |
| AC-10 | The conversion returns empty string, `null`, `undefined`, `"false"`, `data:` and `blob:` values unchanged. | FR-8 |
| AC-11 | The home story ring thumbnail and the story viewer show a path record from the media base, and a full URL record unchanged, for an image and a video story. | FR-7 |
| AC-12 | The product page story thumbnails show a path record from the media base, and a full URL record unchanged. | FR-7 |
| AC-13 | The story row in chat shows a path record from the media base, and a full URL record unchanged. | FR-7 |
| AC-14 | The seller dashboard story list and story preview show a path record from the media base, and a full URL record unchanged, for an image and a video story. | FR-7 |
| AC-15 | Image, video, voice and document chat messages show or link a path record from the media base, and a full URL record unchanged. | FR-9 |
| AC-16 | The chat media list, the chat info media grid, the reply preview and the full-screen viewer use the media base for a path record, and a full URL record unchanged. | FR-9 |
| AC-17 | Every chat download link for a path record is media base + path + `download=1`, never a bare path with `download=1`. | FR-10 |
| AC-18 | Auto-save of a message whose file is a path saves the media base + path once, and a second pass over the same message saves nothing. | FR-11 |
| AC-19 | The known media hosts include `media_server.ramaaz.dev`, `media.ramaaz.dev`, `new-media.ramaaz.dev`, and the host of the configured media base when it is another host. | FR-12 |
| AC-20 | With no media base configured, a path is returned as the path; the output never contains the text `undefined` or `null`. | FR-13 |
| AC-21 | The chat notification image for a path record is media base + path. | FR-9 |
| AC-22 | The saved values of the flows in C-3 are unchanged (their existing tests pass without edits to what they assert). | C-3 |

## Out of Scope

- Removing `file_url` from the Excel import. It waits for the core backend to
  read `file_key` (check C1 in `docs/media-paths-backend-checks.md`).
- Replacing old media hosts in stored full URLs, on read or in the database.
- Refusing full URLs on unknown hosts. To be decided after the backends send the
  hosts found in their data (check D3).
- Changes to the stories, chat and core backends, the media server and the mobile
  app (C-6).
- The author's profile photo on stories and in chat, which already uses a path
  (`/customers/profile/...`).
- Product, shop, boutique, profile and order images (C-3).
