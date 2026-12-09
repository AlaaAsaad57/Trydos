---
ticket: remove-old-wallet-service
stage: review
mode: standard
status: complete
owner: developer
updated: 2026-12-09
links:
  clickup:
  github:
---

# Review — remove-old-wallet-service

> Review gate — run by the ticket owner themselves (self-review). A comprehension
> check at the gate is the integrity control. Evaluates the spec and plan before
> any implementation.

## Review Scope

`spec.md` (FR-1..FR-16, NFR-1..NFR-4, AC-1..AC-17, the OQ table) and `plan.md`
(Approach, Steps 1-12, Files to change, Integration surface, Tests, Validation
strategy, Rollback). Context read: `research.md`, and the repo files the plan
names, plus `git status` on 2026-12-09.

**How the panel ran.** The `advisory_panel` capability asks for three read-only
subagents (senior, security, performance). This account does not allow agents
(owner's global rule), so the same agent that wrote the plan ran the three
lenses itself, one after the other, from the lens instructions in
`agents/senior-reviewer.md`, `security-reviewer.md` and `performance-reviewer.md`.
That makes the panel less independent than designed. Read the findings with that
in mind.

## Plan Summary

Remove the old wallet service from the outside in: the two balance displays
(settings card, old checkout "rdb" row), then the client calls and store state,
then the server-side wallet login in `finishLogin.ts`, the proxy entry, the two
cookies, and last the files nothing imports. The core wallet is not touched.
About 30 app files and 30 test files change; 6 app files and 3 test files are
deleted; 4 instruction docs and the PostHog event list are updated. One commit,
one PR into `development`; rollback is a revert.

## Risks

- A missed reference to a removed cookie name or store field — `tsc` catches it.
- The `fetchData` 401 switch has fall-through cases; removing the `wallet` label
  must keep the shared `need_auth` code for chat, stories and comments.
- Unrelated local edits and untracked files sit in the working tree (see panel
  finding S-1).

## Assumptions

- Nothing reads the old wallet data except the places research listed (grep on
  2026-12-09).
- The store field `balance` in the Cart slice has no reader (grep: only the two
  setters write it), so not setting it on the "rdb" pick changes nothing a user
  sees.
- The server env vars for the old wallet can stay on the servers; the app no
  longer reads them.

## Open Questions

- none

## Panel Findings (advisory)

| ID | Lens | Severity | Finding | Ref (AC-n / step / file) | Owner's disposition |
|----|------|----------|---------|--------------------------|---------------------|
| S-1 | security | major | Delivery can publish files that are not part of this ticket. The working tree holds an uncommitted `.gitignore` edit that hides local docs with S3 keys, uncommitted edits in both env examples, and untracked files (`tools/`, `trydos-wallet-app-integration*.md`, …). The `/wf:publish-pr` helper runs `git add -A`. The plan only says "stage the env hunks with `git add -p`" (Step 9) and does not say how delivery avoids the helper. | `plan.md > Steps 9`, `Integration surface > Ordering`, `Rollback`; AC-12 | **mitigate** — delivery never uses the `/wf:publish-pr` helper's `git add -A` while these local edits exist: commit with explicit paths, stage the env files by hunk (`git add -p`), check `git diff --cached` before the commit, then push and open the PR by hand. `/implement` commits nothing. |
| P-1 | performance | info | Sign-in loses one parallel backend call that had a 10 s cap (`LOGIN_TIMEOUT_MS`). When the old wallet host hangs instead of answering 404, every OTP sign-in waits up to 10 s; after the change it cannot. Settings and checkout also stop calling the old wallet. | `plan.md > Step 4`; FR-1, NFR-4 | accept — a benefit, no action. |
| N-1 | senior | minor | Step 10 removes the AUTH-01 row ("wallet backend 502") from `docs/claude/e2e-known-causes.md` before any live run shows AUTH-01 green. If AUTH-01 is still red for another reason, the doc loses its only hint. | `plan.md > Step 10`; AC-14 | dismiss — the plan removes the cause; if AUTH-01 is still red, the browser suite names the backend in its own message (testing rule 3). |
| N-2 | senior | minor | The AC-12 proof says "`git diff` of the two env examples shows only the four removed lines". With unrelated uncommitted edits in the same files, the working-tree diff will show those too. The proof must read the committed diff (or `git diff --cached`), not the working tree. | `plan.md > Tests AC-12`, `Validation strategy` | **mitigate** — `/verify` proves AC-12 from `git diff --cached` / the commit diff, not the working tree. |
| N-3 | security | minor | With "remove everywhere" (OQ-6), the app can no longer purge an old `WALLET_USER` cookie. It is HttpOnly and holds the old wallet profile (names, phone) and can live up to 1 year in a browser that signed in before the change. The owner chose this; noted so it is a known trade-off. | `spec.md > Edge Cases`, OQ-6; FR-4 | accept — the owner chose "remove everywhere" (OQ-6). |
| N-4 | senior | info | `SKIPPED` in `finishLogin.ts` has one use (the QR wallet slot, line 200), so Step 4's "if nothing else uses them" resolves to: remove it. | `plan.md > Step 4` | accept — remove `SKIPPED` with the wallet slot. |
| N-5 | senior | info | After Step 1 the Cart store field `balance` is written only by `setCodUser`, and nothing reads it. The plan leaves it (correct for scope); it may be dead code for a later clean-up. | `plan.md > Step 2`; FR-9 | accept — out of scope; no action here. |
| S-2 | security | info | The change shrinks the attack surface: the raw-token route goes, the proxy stops forwarding to an unused backend, and the mobile error log stops carrying a raw wallet token. | FR-6, FR-7, FR-11 | accept — a benefit, no action. |

## Decision

`APPROVED`

- Rationale: the plan meets every `AC-n` with the smallest removal, keeps the
  core wallet untouched, names every file and test, and its rollback is a single
  revert. The one `major` finding (S-1) is about delivery, not the code, and is
  closed by the mitigation in its row. The owner told the agent to continue to
  implementation on 2026-12-09.

## Approvals

- Approver (owner): developer (owner instruction "continue", 2026-12-09)

## ADR reference

- ADR: none

## Required Follow-up Actions

- S-1: no `git add -A` and no publish helper while the local `.gitignore`,
  `.env.example` and `.env.server.example` edits and the untracked files exist.
  Commit by explicit path, env files by hunk, check `git diff --cached`.
- N-2: `/verify` reads the AC-12 proof from the staged / committed diff.
