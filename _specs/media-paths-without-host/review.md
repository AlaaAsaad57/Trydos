---
ticket: media-paths-without-host
stage: review
mode: standard
status: complete
owner: developer
updated: 2026-12-07
links:
  clickup:
  github:
---

# Review — media-paths-without-host

> Review gate — run by the ticket owner themselves (self-review). A comprehension
> check at the gate is the integrity control. Evaluates the spec and plan before
> any implementation.

## Review Scope

`spec.md` (FR-1..FR-13, NFR-1..NFR-3, C-1..C-6, AC-1..AC-22) and `plan.md`
(Approach, Spec interpretation, Steps 1–13, Files to change, Integration surface,
Tests, Validation strategy, Rollback), with `research.md` for context.

Step 1 validation (PL-1..PL-5, PL-11..PL-14): passed. Integration surface is
explicit; no `OQ-n` is open (spec answers OQ-1..OQ-10, nothing deferred); the
Tests table has one row per `AC-n` (AC-1..AC-22); every named test file is under
Files to change; every row is `extend` on an existing test file or `existing`.

## Plan Summary

Two pure helpers in `utils/mediaUrl.ts`: `toMediaPath` for writers (a path stays,
a known media host is stripped, an unknown host fails) and `toMediaUrl` for
readers (a path gets the plain media base; full URLs and non-media values pass
through). Writers W1–W3 send paths; W4 adds `file_key` and keeps `file_url`; W5
drops the presigned-URL fallback. Readers convert only where a value becomes a
`src`, `href` or download, so the stored value (and a forwarded copy) stays as the
backend sent it.

## Risks

- Writers ship before the stories and chat backends and the mobile app confirm
  they handle paths (spec C-2, owner decision).
- A reader left unconverted shows a 404 for new records on that one surface.

## Assumptions

- The media server returns a path in `url` for `/gated/upload` (research table).
- The owner's statement that the media server now returns `data.path` holds; the
  plan works without it (fallback to `file_path`).

## Open Questions

- none

## Panel Findings (advisory)

> Findings from the advisory review panel (senior / security / performance) —
> read-only lenses over `plan.md` + `spec.md` (ADR-010 / RP-1).
>
> **How the panel ran here.** This account forbids subagents (account owner's
> rule, user CLAUDE.md: "single agent only"). The three lenses were therefore
> applied one after the other by the agent that wrote the plan, using each lens's
> checklist (`agents/senior-reviewer.md`, `security-reviewer.md`,
> `performance-reviewer.md`). They are not independent of the author. Weigh them
> with that in mind.
>
> **This section is written before the comprehension gate runs (RP-4).**
> **Advisory only:** these inform the owner; they never block the decision (RP-2).

| Lens | Severity | Finding | Ref (AC-n / step / file) | Owner's disposition |
|------|----------|---------|--------------------------|---------------------|
| senior | major | Writers W1–W3 go live before checks S1, S2 and H1 are answered. If the stories backend refuses a path or builds `full_video_path` from the host, or the chat backend refuses a path, story and chat uploads break for every web user as soon as this deploys. Suggested action: before deploying, make one manual `add_story` call and one chat send with a path on staging and read the stored row back. | spec C-2; plan Integration surface > Ordering; plan Steps 2–4 | **mitigate** — the owner confirms (2026-12-07) that the stories and chat backends will accept paths, or will be changed to accept them, as `docs/media-paths-backend-checks.md` asks. |
| senior | minor | Forwarding an **old** chat message copies its stored full URL into the new message, so the host is still written to the chat backend for forwards of old messages. The spec accepts this (Edge Cases: "A forwarded chat message copies the stored value as it is"). Suggested action: none in this ticket; the backend clean-up (check D1) removes the old full URLs. | spec Edge Cases; research E-C7 | |
| senior | info | `toMediaUrl` returns a value starting with `//` unchanged. No AC asks for this; it stops a protocol-relative URL from becoming `<base>//host/...`. Small, but it is behaviour beyond the ACs. | plan Step 1 | |
| security | minor | `processExcel` still sends `file_url`, so the core backend keeps downloading a URL the browser chose (SSRF exposure) until check C1/C2 ships. This ticket does not make it worse. Suggested action: track C2 with the core team. | FR-4; AC-6; Out of Scope | |
| security | minor | Readers show a stored full URL on **any** host (owner decision on OQ-9), so a link to another site that is already saved keeps loading. New writes cannot add one (`toMediaPath` refuses unknown hosts). Suggested action: decide again after check D3. | FR-6; AC-9; spec OQ-9 | |
| security | info | `toMediaPath` refuses a value starting with `//` and any full URL on an unknown host, so the web can no longer save a foreign link in story or chat records. | plan Step 1; FR-3; AC-5 | |
| performance | info | No material performance concerns. `toMediaUrl` is a few string checks per render; `toMediaPath` parses one URL per upload; no new request (NFR-1). | plan Steps 1, 8–12 | |

## Decision

`APPROVED`

- Rationale: the owner passed the comprehension gate 4/4 (`comprehension.md`,
  attempt 1) and approved the plan on 2026-12-07. The one `major` finding is
  mitigated by the owner's confirmation that the stories and chat backends will
  accept paths. Minor and info findings are noted; none changes the plan.
- Gate note: the blind falsifier (CG-8) did not run, because this account forbids
  subagents; `comprehension.md > degraded` records it.

## Approvals

> Single self-approval by the ticket owner (no distinct reviewer, no second approver).

- Approver (owner): developer, 2026-12-07

## ADR reference

- ADR: none

## Required Follow-up Actions

- Stories and chat backend owners carry out checks S1–S6 and H1–H5 in
  `docs/media-paths-backend-checks.md` (owner's mitigation of the major finding).
- Core backend: check C1 (`file_key`) and C2 (host check on `file_url`); then a
  later change removes `file_url` from `processExcel`.
- Backends: check D3 (list of hosts in the data) before deciding again on
  unknown hosts (OQ-9).
