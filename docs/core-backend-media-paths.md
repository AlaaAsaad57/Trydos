# Core backend — media paths: what to do

Date: 2026-12-07
Web change: PR #152 (`media-paths-without-host`)
Full background for all teams: `docs/media-paths-backend-checks.md`

## 1. Summary

- **Nothing is required before the web change is deployed.** The core backend
  keeps working exactly as it does today.
- There are **four small tasks** below. Tasks 1 and 2 close a security hole
  (SSRF) in the Excel import. Tasks 3 and 4 protect the become-seller documents.
- When a task is done, fill in the table in section 6 and send it to the web
  team.

## 2. What changed in the web app

Only two web flows send upload data to the core backend.

### Excel import — `POST /shop/excel/processExcel`

Before:

```json
{ "file_url": "https://new-mediav3.ramaaz.dev/file/upload/excel/1781.xlsx" }
```

Now (one new field, the old one is still sent):

```json
{
  "file_key": "excel/1781.xlsx",
  "file_url": "https://new-mediav3.ramaaz.dev/file/upload/excel/1781.xlsx"
}
```

`expected_category_id` and `confirm_category` are sent as before.

### Become-seller document — `POST /shop/uploads/presigned-url`

Your reply today: `{ "upload_url": "...", "path": "docs/id.png" }`.

- Before: the web saved `path`. If the reply had **no** path field, the web
  saved the storage URL (with its host) as the document path.
- Now: the web saves only `path` (or `file_path` / `key`). If none is in the
  reply, the user sees "Failed to upload document" and nothing is saved.

## 3. The problem we want to fix

In the Excel import, the **browser** tells the core backend which URL to
download. Anyone can send their own request with any `file_url`:

```json
{ "file_url": "http://169.254.169.254/latest/meta-data/" }
```

If the core backend downloads whatever it is given, a user can make the server
call internal addresses or other sites. This attack is called **SSRF**
(server-side request forgery). The fix: the server decides the address itself,
and the browser only names the file.

## 4. Tasks

### Task 1 — Excel import reads `file_key` (main task)

1. Add a setting for the media server address, for example
   `MEDIA_SERVER_BASE_URL=https://new-mediav3.ramaaz.dev` (staging today). No
   trailing slash.
2. In `POST /shop/excel/processExcel`, read `file_key`.
3. Check `file_key` before using it. Accept it only when it matches:

   ```
   ^excel/[A-Za-z0-9._-]+\.(xlsx|xls|xlsm|xlsb)$
   ```

   This refuses `..`, a leading `/`, a full URL, and any folder other than
   `excel/`. On a bad value, answer `422` with a field error on `file_key`.
4. Build the download URL yourself and download from it:

   ```
   {MEDIA_SERVER_BASE_URL}/file/upload/{file_key}
   ```

   The media server serves the stored file on this route (`GET /file/upload/*`).
5. Keep accepting `file_url` for now, so the deploy order does not matter. When
   `file_key` is present, **use `file_key` and ignore `file_url`.**
6. Tell the web team. The web then stops sending `file_url`, and you can remove
   it in a later release.

### Task 2 — while `file_url` is still accepted, check it

Until `file_url` is removed, download it only when **all** of these are true:

- the scheme is `https`;
- the host is exactly the host of `MEDIA_SERVER_BASE_URL`;
- the path starts with `/file/upload/excel/`.

Also **do not follow redirects** on this download. A redirect can send the
request to another address after the check passed.

Anything else: answer `422`, and make no outgoing request.

### Task 3 — presigned-URL reply always names the path

`POST /shop/uploads/presigned-url` must **always** return the stored path in
one field, `data.path` (for example `docs/id.png`). Please confirm the field name
in section 6. If the reply ever has no path, the web now refuses the upload.

### Task 4 — become-seller request refuses a full URL as a document path

When the become-seller request is submitted (`POST /shop/vendor-requests`, field
`documents[].path`), refuse a path that starts with `http://`, `https://` or
`//`. Accept only the path that task 3 returned. On a bad value, answer `422`.

## 5. How to test (staging)

| Test | Request | Expected |
|---|---|---|
| Task 1, good key | Upload a sheet in the seller dashboard, or call `processExcel` with `file_key: "excel/<real file>.xlsx"` and no `file_url` | import starts as today |
| Task 1, bad key | `file_key: "../.env"`, `"/excel/a.xlsx"`, `"product/a.xlsx"`, `"https://x.example/a.xlsx"` | `422`, no download |
| Task 1, both fields | `file_key` good, `file_url: "https://other.example/a.xlsx"` | import uses `file_key`; no request to `other.example` |
| Task 2 | only `file_url: "http://169.254.169.254/"`, then `"https://other.example/excel.xlsx"` | `422`, no outgoing request |
| Task 2, redirect | `file_url` on the media host that answers with a redirect | no redirect is followed; error |
| Task 3 | call `presigned-url` with `{ "mime_type": "image/png" }` | reply has `data.path` |
| Task 4 | submit a become-seller request with `documents: [{ "type": "passport", "path": "https://x.example/a.png" }]` | `422` |

## 6. Answers we need back

| Task | Done / not needed / problem | Notes |
|---|---|---|
| 1 | | Setting name for the media address: |
| 2 | | |
| 3 | | Path field name in the reply: |
| 4 | | |
| — | | Staging date when tasks 1–2 are live: |

When task 1 is live, the web team removes `file_url` from the app, and you can
then remove it from the endpoint.
