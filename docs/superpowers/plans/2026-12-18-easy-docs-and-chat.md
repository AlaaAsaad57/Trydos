# Easy ticket docs and a chat that explains — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ticket docs read like a good reel in the `wf` shape, and the chat explains every term, with a short tour after each `wf` stage.

**Architecture:** The main rule lives in one repo file (`docs/claude/ticket-docs-writing.md`). The project CLAUDE.md points to that file, and my local `wf` copy points to it too. The global CLAUDE.md holds the chat rules. Then the plugins switch back (wf on, my-wf off). There is no app code and no unit test. Each task is checked with a command and an expected output.

**Tech Stack:** Markdown, the `wf` 3.8.0 plugin copy, Python 3 (one existing script), Git Bash.

**Spec:** `docs/superpowers/specs/2026-12-18-easy-docs-and-chat-design.md`

## Global Constraints

- Every text is plain B1 English (global CLAUDE.md rules).
- Keep every `wf` heading, its level and its order, every id, and every fact.
- The "In short" box has 5 lines at most. A whole doc grows by about 10–20% at most.
- **Never touch** `hooks/notify_gate.py`, `hooks/hooks.json` or `workflow-config.yaml` in the `wf` copy. **Never run the hook**, and never write a `comprehension.md` as a test.
- Never edit `docs/claude/workflow-governance.md` (a copy of the `wf` text).
- Never write to `_specs/` during this work. The acceptance rewrite goes to a scratch folder.
- Commit in the Trydos repo **only after the owner says so**, with explicit paths (never `git add -A`). The branch stays `development`.
- `wf` copy path: `C:/Users/DELL/.claude/plugins/cache/ramaaz-workflows/wf/3.8.0/` (called `WF` below).

## Review Focus

1. **A gate or stage cannot find a section** because a template heading changed → Task 3 Step 3 compares the heading lists before and after.
2. **A hook file changed by mistake** → Task 3 Step 3 and Task 4 Step 3 compare SHA-256 hashes against the backup.
3. **Both plugins on, so the hook fires twice** → Task 5 Step 2 checks that only `wf` is `true`.
4. **The reel loses or invents a fact** → Task 6 Step 2 (checker agent).
5. **A plain-words comprehension question gives away its answer** → Task 4 keeps the falsifier and the difficulty rules word for word. Only one line about words is added.

---

### Task 1: The repo rule file and its "Read" line

**Files:**
- Create: `docs/claude/ticket-docs-writing.md`
- Modify: `CLAUDE.md` (add one line after line 166, the workflow-governance "Read" line)

**Interfaces:**
- Produces: the path `docs/claude/ticket-docs-writing.md` and its section names. Tasks 3 and 4 point to them.

- [ ] **Step 1: Write `docs/claude/ticket-docs-writing.md`** with these sections, in this order:
  1. `## Who reads this` — the owner does not know the code, the ids or the `wf` steps. Write for that reader.
  2. `## The "In short" box` — at the top of every doc, 5 lines at most: what changes, why, what the shopper or the owner will see, the main risk, and what comes next.
  3. `## Each section is a short reel` — hook → real case → facts → payoff, with one line about each step.
  4. `## List sections stay lists` — a hook line, plus a real example on each row. The sections this covers: `Acceptance Criteria Mapping`, `Files to change`, `Tests`, `Steps`.
  5. `## Explain every id once` — `AC-n`, `OQ-n`, `FR-n`, `NFR-n`, `BLK-n`, `T-n`, and stage names, each with a one-line meaning.
  6. `## Tables and pictures` — tables explain their columns, abbreviations are written out, and a picture goes inside a ``` fence when there is a flow.
  7. `## Keep the wf shape` — every heading, level and order, every id, and every fact. Never change a heading that another doc points to (`evidence_ref`).
  8. `## The truth rules` — copy them from my-wf `C:/Users/DELL/Desktop/workspace/my-wf/plugins/my-wf/style/reel-style.md` section 3. Change "Part 2" to "the doc", because there is no Part 2 now.
  9. `## Real case, pictures and humour` — copy the useful rules from the same file, sections 2 and 5. Leave out everything about Part 1, Part 2 and the 🎬 scene headings.
  10. `## Size` — a doc grows by 10–20% at most. The reel replaces hard text. It never sits on top of it.
  11. `## One good and one bad example` — good: the `Business Goal` of `_specs/listing-search-by-meaning/spec.md`, old text vs reel text (use the reel text from the design talk on 2026-12-18). Bad: a story that drops "58 of 64".
  12. `## After each stage, in chat` — the 5-line tour (what the doc says, the one thing to look at, what comes next), then an offer to go deeper.

- [ ] **Step 2: Add the "Read" line to `CLAUDE.md`** right after line 166:
  `**Read `docs/claude/ticket-docs-writing.md` before you write or change any `_specs/<ticket>/` doc.** It says how to write each section as a short reel in the `wf` shape, and how to explain the work in chat after each stage.`

- [ ] **Step 3: Check**
  Run: `grep -c '^## ' docs/claude/ticket-docs-writing.md; grep -n 'ticket-docs-writing' CLAUDE.md`
  Expected: `12`, and one `CLAUDE.md` line.
  Run: `grep -n 'Part 2\|📚\|🎬' docs/claude/ticket-docs-writing.md`
  Expected: no output.

### Task 2: Chat rules in the global CLAUDE.md

**Files:**
- Modify: `C:/Users/DELL/.claude/CLAUDE.md` (a new section after "What this rule does not change"; this file is not in git)

- [ ] **Step 1: Add `## Explain as if I do not know`** with these rules:
  - Lead with the point: what happened, or what I need from you.
  - The first time a term, id, file or code idea appears, say what it is in one plain line.
  - Say why it matters.
  - Give one small, real example when a rule or a change is abstract.
  - After a `wf` stage: a tour of 5 lines or fewer, then an offer to go deeper.
  - Before you send, check: could the owner follow this without the code open?

- [ ] **Step 2: Check**
  Run: `grep -n '^## Explain as if I do not know' /c/Users/DELL/.claude/CLAUDE.md`
  Expected: one line.

### Task 3: wf copy — backup and templates

**Files:**
- Create: `C:/Users/DELL/.claude/backups/wf-3.8.0-2026-12-18/` (a full copy of `WF`)
- Modify: `WF/templates/{research,spec,plan,implement,verify,review}.md`

- [ ] **Step 1: Back up and record the hook hashes**
  Run: `cp -r "$WF" /c/Users/DELL/.claude/backups/wf-3.8.0-2026-12-18 && cd "$WF" && sha256sum hooks/notify_gate.py hooks/hooks.json workflow-config.yaml`
  Expected: three hashes. Write them in this plan under this step.

- [ ] **Step 2: Edit the 6 templates.** In each one:
  - Right after the `# <Doc> — <ticket>` title and its `>` note, add:
    ```
    > **In short** (5 lines at most — see docs/claude/ticket-docs-writing.md)
    > - What changes: <…>
    > - Why: <…>
    > - What you will see: <…>
    > - Main risk: <…>
    > - Next: <…>
    ```
  - Under each `##` heading of a prose section, put this line before the existing placeholder: `<hook → real case → facts → payoff>`.
  - Under each `##` heading of a list section (`Acceptance Criteria Mapping`, `Files to change`, `Tests`, `Steps`), put this line before the existing placeholder: `<hook line; a real example on each row>`.
  - Keep all other text, front matter, headings and tables exactly as they are.

- [ ] **Step 3: Check that the headings and hooks did not change**
  Run, for each of the 6 templates: `diff <(grep '^#' $BK/templates/X.md) <(grep '^#' $WF/templates/X.md)`
  Expected: no output (`BK` = the backup folder).
  Run: `sha256sum` on the three hook files again.
  Expected: the same hashes as in Step 1.

### Task 4: wf copy — the 7 development prompts

**Files:**
- Modify: `WF/workflows/development/prompts/{intake,research,spec,plan,implement,review,verify}.md`

- [ ] **Step 1: Add the same block at the end of each prompt:**
  ```
  ## Writing style (local addition)
  - When the repo has `docs/claude/ticket-docs-writing.md`, write every doc this
    stage creates or changes by that file. Keep every `wf` heading, id and fact.
  - End the stage in chat with the 5-line tour from that file, then offer to go deeper.
  ```

- [ ] **Step 2: In `review.md` and `verify.md` only, add one more line to that block:**
  `- Write the comprehension questions and options in plain B1 words. Every rule about how hard they are, the falsifier, and the option rules stay as they are.`

- [ ] **Step 3: Check**
  Run: `grep -c 'Writing style (local addition)' $WF/workflows/development/prompts/*.md`
  Expected: `1` for each of the 7 files.
  Run: `diff -r $BK $WF --brief`
  Expected: only the 6 templates and the 7 prompts are listed.
  Run: `sha256sum` on the three hook files.
  Expected: the same hashes as in Task 3 Step 1.

### Task 5: Switch the plugins back

**Files:**
- Modify: `C:/Users/DELL/Desktop/workspace/TrydosApp/trydos/.claude/settings.local.json` (via the existing script)

- [ ] **Step 1: Switch**
  Run:
  ```bash
  S="C:/Users/DELL/Desktop/workspace/TrydosApp/trydos/.claude/settings.local.json"
  P="C:/Users/DELL/Desktop/workspace/my-wf/plugins/my-wf/scripts/set_plugin_enabled.py"
  python "$P" "$S" "wf@ramaaz-workflows" true
  python "$P" "$S" "my-wf@my-wf-local" false
  ```
  Expected: `wf@ramaaz-workflows = true` and `my-wf@my-wf-local = false`.

- [ ] **Step 2: Check that only one workflow plugin is on**
  Run: `grep -n 'wf@\|mw@' "$S"`
  Expected: `wf@ramaaz-workflows: true`; `mw@…` and `my-wf@…` are `false`.

- [ ] **Step 3: Tell the owner to restart Claude Code.** After the restart, `/wf:status` appears and `/my-wf:*` does not.

### Task 6: Acceptance — one real doc in the new style

**Files:**
- Create: `C:/Users/DELL/Desktop/workspace/my-wf-scratch/easy-docs/spec.md`

- [ ] **Step 1: Rewrite** `_specs/listing-search-by-meaning/spec.md` by `docs/claude/ticket-docs-writing.md`. Write it **only** to the scratch path above.

- [ ] **Step 2: Fact check by a fresh agent.** Give it the old file and the new file. It lists:
  (a) every `AC-n`, `OQ-n`, `FR-n`, number and decision that is missing in the new file;
  (b) every fact in the new file that has no source in the old file;
  (c) the headings that differ;
  (d) the word count of both files.
  **Pass:** (a), (b) and (c) are empty, and the new file is at most 20% longer. On a fail, fix the rule file (Task 1), then repeat Steps 1–2.

- [ ] **Step 3: The owner reads the new `spec.md`.**
  **Pass:** the owner says it is easy to read, and explains the change in their own words. On a fail, write down what was hard, fix the rule file, and repeat.

- [ ] **Step 4: Ask the owner about the commit.** The Trydos files are the design, this plan, `docs/claude/ticket-docs-writing.md` and `CLAUDE.md`. Suggested message: `docs(workflow): write ticket docs as short reels and explain them in chat`.
