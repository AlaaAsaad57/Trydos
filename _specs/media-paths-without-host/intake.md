---
ticket: media-paths-without-host
stage: intake
mode: standard
status: complete
owner: developer
updated: 2026-12-07
links:
  clickup:
  github:
---

# Intake — media-paths-without-host

> First stage. Qualify the request only. **No technical planning allowed.**

## Ticket Reference

- Slug: `media-paths-without-host`
- No ClickUp ticket was given.
- Source: the owner's request in the conversation of 2026-12-07, after a
  read-only audit of every image and file upload in the web app.
- Companion documents written for other teams (not workflow artifacts):
  - `docs/media-paths-mobile-app-guide.md` — for the mobile app developer.
  - `docs/media-paths-backend-checks.md` — checks for the stories, chat and core
    backends and for the media server.

## Ticket Summary

Five upload flows in the web app save a full media URL, including the host, on a
backend. The owner decided that the web app and the mobile app add the media host
themselves when they show a file, so the web app must save paths without the
host, and every screen that shows those files must accept both a path and an old
full URL.

## Ticket Metadata

- id / slug: `media-paths-without-host`
- title: Save uploaded media as paths without the host, and add the host only
  when showing a file
- owner: developer
- created: 2026-12-07
- links: none yet

## The request (as found by the audit)

The five flows that save a full URL with the host:

| # | Flow | Where the host is added | Saved on |
|---|---|---|---|
| 1 | Shopper story | `services/story.ts:137-138` (`NEXT_PUBLIC_MEDIA_SERVER_BASE_URL + response.url`) | stories backend, `add_story` → `file_path` |
| 2 | Seller story | `components/SellerDashboard/StoriesTab.tsx:461` | stories backend, `add-seller-story` → `file_path` |
| 3 | Chat attachments | the media server returns a full URL (`MediaServing/src/api/chat.js:199`); the app passes it on (`components/Chat/chatsFunctions.tsx:703-706`) | chat backend, `message_content[].file_path` |
| 4 | Excel import (a file, not an image) | `services/sellerDashboard/index.ts:801` | core backend, `processExcel` → `file_url` |
| 5 | Become-seller document | fallback `uploadUrl.split("?")[0]` in `components/settings/BecomeSellerModal.tsx:588` | core backend, document `path` |

Owner decisions so far:

- 2026-12-07: "the web and app will add the host". Backends store and return the
  path; clients build the full URL when they show a file.
- 2026-12-07: run it as a `_specs/` work item.
- 2026-12-07: start this work item while `chat-reminders-tags-archive-unread-edit`
  is still open at `verify`. The owner chose this when asked.
- 2026-12-07: the two companion documents are written in plain English.

## User Story

> As the Trydos team, I want every uploaded file to be saved as a path without
> the media host, and the host to be added only when a client shows the file, so
> that a change of media host never breaks saved pictures and files, and no
> client can save a link to another site in place of a media file.

## Acceptance Criteria Presence Check

- Present? no
- Notes: The request names the five flows and the target behaviour, but no
  `AC-n` exist yet. `spec` writes them. The audit gives enough facts to make them
  testable (exact files, endpoints and fields).

## Test Cases Presence Check

- Present? no
- Notes: The repository rules ask for unit tests that fail first and then pass
  (`docs/claude/testing-rules.md`). `plan` declares them.

## Workflow Type Check

- Is the goal to *understand* something that already exists? **No.** The audit
  is done; the request is to change the code.
- Is the goal to *choose between options*? **No.** The owner already chose:
  clients add the host.
- Does a command reproduce behaviour contradicting a *sourced* expectation?
  **No.** Saving a full URL is how the code was written, not an incident with a
  sourced expected behaviour. Deciding the new behaviour is this workflow's job.
- Is the change to make already known, leaving only building it? **Yes** for the
  web app side. Some parts depend on other teams (see Missing Information).

**How the type was resolved** (CU-7):

| | |
|---|---|
| Resolved type | `development` |
| Source | `argument` |
| ClickUp field said | — |
| Argument said | `development` |

## Missing Information

These do not block research. They decide which parts can ship in this work item
and which must wait:

- **Stories backend:** does `add_story` / `add-seller-story` accept a path, and
  how are `photo_path` and `full_video_path` built from it? (checks S1, S2 in
  `docs/media-paths-backend-checks.md`)
- **Chat backend:** does sending a message accept a path? (check H1)
- **Media server:** when will the chat upload return `data.path`? (check M1)
- **Core backend:** the name of the new Excel key field (check C1), and the name
  of the path field in the presigned-URL reply (check C3).
- **Mobile app:** the first app version that can show a path. The web writers
  must not send paths before that version is in use, or older apps cannot show
  stories and chat files saved by the web.

## Readiness Status

`READY`

- Justification: the owner gave the request and the decision on 2026-12-07; the
  audit names every file, endpoint and field involved. The open items above are
  facts for `research` to record as open questions. They limit what can ship,
  not what can be investigated.
