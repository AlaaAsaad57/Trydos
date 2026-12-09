---
ticket: remove-old-wallet-service
title: Remove the old wallet service - its login at sign-in and its unused code
workflow:
  type: development
  version: 2
  current_stage: verify
  capabilities: []
status: completed
owner: developer
created_at: 2026-12-09
updated_at: 2026-12-09
links:
  clickup: ""
  github: ""
---

# Ticket Record — remove-old-wallet-service

> **This file is the single canonical owner of the ticket's workflow state.**
> Its lifecycle position lives in exactly one field: `workflow.current_stage`
> (ADR-018). Stage artifacts (`intake.md` … `verify.md`) never own workflow
> state; their local `status` describes only their own progress.
>
> **Do not hand-edit `workflow.current_stage`, `status`, or `active_blocker_id`
> outside a transition.** They are written only by the step that records an
> outcome, following `rules/lifecycle-protocol.md` §H and §J — one edit, plus one
> appended history entry.

## Field reference

See the `wf` plugin template `templates/ticket.md` for the full field table and
the status semantics.

## State History

```yaml
- to_stage: intake
  event: ticket-created
  result: passed
  by: developer
  timestamp: 2026-12-09
- from_stage: intake
  to_stage: research
  event: intake-completed
  result: passed
  by: developer
  timestamp: 2026-12-09
- from_stage: research
  to_stage: spec
  event: research-completed
  result: passed
  by: developer
  timestamp: 2026-12-09
- from_stage: spec
  to_stage: plan
  event: spec-validated
  result: passed
  by: developer
  timestamp: 2026-12-09
- from_stage: plan
  to_stage: review
  event: plan-validated
  result: passed
  by: developer
  timestamp: 2026-12-09
- from_stage: review
  to_stage: implement
  event: review-approved
  result: passed
  by: developer
  timestamp: 2026-12-09
- from_stage: implement
  to_stage: verify
  event: implementation-completed
  result: passed
  by: developer
  timestamp: 2026-12-09
- stage: verify
  event: verify-passed
  result: passed
  from_status: active
  to_status: completed
  by: developer
  timestamp: 2026-12-09
```
