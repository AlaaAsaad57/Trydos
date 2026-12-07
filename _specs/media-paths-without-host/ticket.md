---
ticket: media-paths-without-host
title: Save uploaded media as paths without the host, and add the host only when showing a file
workflow:
  type: development
  version: 2
  current_stage: verify
  capabilities: []
status: completed
owner: developer
created_at: 2026-12-07
updated_at: 2026-12-07
links:
  clickup: ""
  github: "https://github.com/AlaaAsaad57/Trydos/pull/152"
---

# Ticket Record — media-paths-without-host

> **Keep the front matter free of commentary.** The runtime parses it with a
> standard-library YAML subset reader — it does drop a trailing ` # ...` comment
> correctly, but this file is machine-owned and every field is documented in the
> reference table below. Annotate there, not in the front matter.

> **This file is the single canonical owner of the ticket's workflow state.**
> Its lifecycle position lives in exactly one field: `workflow.current_stage`
> (ADR-018). Stage artifacts (`intake.md` … `verify.md`) never own workflow
> state; their local `status` describes only their own progress. See ADR-003
> (ticket state ownership) in the `wf` plugin's `docs/adr/`.
>
> **Do not hand-edit `workflow.current_stage`, `status`, or `active_blocker_id`
> outside a transition.** They are written only by the step that records an outcome,
> following `rules/lifecycle-protocol.md` §H and §J — one edit, plus one appended
> history entry. Editing them any other way leaves a ticket whose state and history
> disagree, and since 3.0.0 nothing prevents that (ADR-023).

## Field reference

| Field | Required | Purpose | Allowed values |
|-------|----------|---------|----------------|
| `ticket` | yes | Canonical id/slug; ties artifacts + branch together. | slug `^[A-Za-z0-9][A-Za-z0-9._-]*$` |
| `title` | yes | Human-readable summary. | free text |
| `workflow.type` | yes | Which workflow this item runs. Chosen once at `/wf:start`; never changes. | `development` \| `study` \| `research` \| `hotfix` |
| `workflow.version` | yes | Ticket schema version. New tickets are `2`; legacy tickets keep `1` and are normalized in memory, never rewritten on disk (ADR-016). | `1` \| `2` |
| `workflow.current_stage` | yes | **Authoritative** lifecycle position: the stage currently active or due to execute next. There are no pseudo-stages — completion and cancellation live in `status`. | any stage id from the ticket's `workflows/<type>/workflow.yaml` |
| `workflow.capabilities` | no | Owner-selected capabilities engaged for **this work item**. A tag here does nothing unless a stage of this workflow also declares it and `capabilities/<tag>/` exists; an empty list is the default and reproduces pre-v4 behaviour exactly. It selects **no stage and no transition** — a capability changes how a stage works, never which stage runs next. | list of capability ids, e.g. `[tdd]` |
| `status` | yes | Orthogonal health and terminal status. | `active` \| `blocked` \| `completed` \| `cancelled` |
| `active_blocker_id` | when blocked | Identity of the blocker halting progress. Set with `status: blocked`; cleared on resume. A resume must present a `ResolutionSignal` carrying this exact id. | e.g. `BLK-ACCESS-01` |
| `owner` | yes | Accountable owner. | `em` \| `developer` \| `ai_agent` \| name |
| `created_at` | yes | Creation date. | `YYYY-MM-DD` |
| `updated_at` | yes | Last transition; bumped on every stage or status change. | `YYYY-MM-DD` |
| `links` | no | Optional delivery links (metadata only; never workflow state). `github` is set by `/publish-pr`. | `{clickup, github}` URLs (may be empty) |

## State History

```yaml
- to_stage: intake
  event: ticket-created
  result: passed
  by: developer
  timestamp: 2026-12-07

- from_stage: intake
  to_stage: research
  event: intake-completed
  result: passed
  by: ai_agent
  timestamp: 2026-12-07
  note: "Owner request and decision of 2026-12-07. Companion docs: docs/media-paths-mobile-app-guide.md, docs/media-paths-backend-checks.md."

- from_stage: research
  to_stage: spec
  event: research-completed
  result: passed
  by: ai_agent
  timestamp: 2026-12-07
  note: "5 writers (W1-W5), story readers R-S1..R-S5, chat entries E-C1..E-C7 and readers R-C1..R-C10 mapped. OQ-1..OQ-10 open."

- from_stage: spec
  to_stage: plan
  event: spec-completed
  result: passed
  by: ai_agent
  timestamp: 2026-12-07
  note: "AC-1..AC-22. OQ-1..OQ-10 resolved; owner decisions of 2026-12-07: everything switched on, keep stored full URLs, show other hosts as today, host list as a code constant. W4 keeps file_url until core reads file_key."

- from_stage: plan
  to_stage: review
  event: plan-completed
  result: passed
  by: ai_agent
  timestamp: 2026-12-07
  note: "toMediaUrl / toMediaPath in utils/mediaUrl.ts; 17 source files, 18 test files (all extend); profile logic-change (pre-existing)."

- from_stage: review
  to_stage: implement
  event: review-approved
  result: approved
  by: developer
  timestamp: 2026-12-07
  note: "Gate passed 4/4 (comprehension.md attempt 1, actor owner). Degraded: blind falsifier not run (account forbids subagents). Major panel finding mitigated: owner confirms backends will accept paths."

- from_stage: implement
  to_stage: verify
  event: implementation-completed
  result: passed
  by: ai_agent
  timestamp: 2026-12-07
  note: "Branch ticket/media-paths-without-host, no commit. 17 source files, 18 test files (all extend), every new case seen red then green. Typecheck exit 0; lint and full unit run stopped by a low-memory reap, not run yet."

- stage: verify
  event: verify-passed
  result: passed
  from_status: active
  to_status: completed
  by: developer
  timestamp: 2026-12-07
  note: "AC-1..AC-22 met by declared tests (exit 0). Gate 4/4 (comprehension.md attempt 1, actor owner, degraded: no blind falsifier). Lint (2 errors) and unit suite (8 failures) fail only on baseline findings F-1/F-2 outside Files to change, proven with a stash run."
```
