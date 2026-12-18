# Easy ticket docs and a chat that explains — design (2026-12-18)

## Why
The owner finds the `wf` ticket docs clear but hard to read. The owner also
finds my chat answers hard to follow. The B1 word rules did not fix this. The
real problem: I write as if the owner already knows the code, the ids
(`AC-3`, `OQ-2`) and the `wf` steps.

Goal: the owner **understands** the work and **enjoys** following it.
The owner's rule: "assume I do not know what you know".

## Goals
- Every ticket doc (`research.md`, `spec.md`, `plan.md`, `implement.md`,
  `verify.md`, `review.md`) is easy to read for someone who does not know the code.
- Every chat answer explains: the point first, then what each term means, why,
  and a real example.
- After each `wf` stage, the chat gives a short tour of the new doc.

## Not goals
- No new plugin. my-wf is dropped.
- No change to how the gates work: the same stages, ids, headings, hook and rules.
- The technical content keeps its full depth. Only the way of saying it changes.

## Must not happen
- A fact is lost from a doc.
- A gate or a later stage cannot find a section, because its heading changed.
- A doc gets much longer. Limits: the "In short" box has 5 lines at most, and
  a whole doc grows by about 10–20% at most. (In Test 1, the my-wf reel added
  about 10%: 16,640 → 18,341 words.) The reel replaces hard text; it does not
  sit on top of it.

## Approaches (the owner picked A + C)
- **A. Write every section like a good reel writer** — picked. Headings stay. The
  text under each heading is written as a short reel: hook → real case → facts →
  payoff. (The owner's idea: "a good reel scripter writes the text in the same shape".)
- **B. Story on top, `wf` text below** (my-wf) — dropped. The owner said the bottom part stays hard.
- **C. Chat teaches after each stage** — picked, together with A. Without A, the docs stay hard.

Known limits of A, and how we handle them:
- `wf` picks the order of the sections, not the reader. Some sections are lists
  by nature (`Acceptance Criteria Mapping`, `Files to change`). There, the writer
  adds a hook line and a real example per row, and keeps the list.
- A good story can bend the truth. So the truth rules from my-wf stay (see place 2).

## What changes, in 4 places

### 1. Global CLAUDE.md (`C:\Users\DELL\.claude\CLAUDE.md`) — how I talk in chat
A new section, "Explain as if I do not know":
- Lead with the point: what happened, or what I need from you.
- The first time a term, id, file or code idea appears, say what it is in one plain line.
- Say why it matters.
- Give one small, real example when a rule or a change is abstract.
- After a `wf` stage: a tour of 5 lines or fewer (what the doc says, the one
  thing to look at, what comes next), then offer to go deeper.
- Before sending, check: could the owner follow this without the code open?

### 2. Repo rule — `docs/claude/ticket-docs-writing.md` (new) + one "Read" line in the project `CLAUDE.md`
How every `_specs/<ticket>/` doc is written. The main rule: **write each
section like a good reel writer, in the `wf` shape.**

- **"In short" box** at the top, 5 lines at most: what changes, why, what the
  shopper or the owner will see, the main risk, and what comes next.
- **Each section is a short reel:**
  1. **Hook:** one line that makes the reader care.
  2. **Real case:** a real shopper, a real search, real staging data. No made-up case.
  3. **Facts:** short and exact, in a small table when there are numbers.
  4. **Payoff:** one line that says what this means.
- **List sections stay lists** (`Acceptance Criteria Mapping`, `Files to change`,
  `Tests` …). They get a hook line, and each row gets a real example
  (for example, "You type 'red evening dress' → you see 'Soirée gown, red'").
- **Every id is explained the first time it appears**: `AC-n`, `OQ-n`, `FR-n`,
  `BLK-n`, and stage names.
- **Tables explain their columns.** Abbreviations are written out.
- **A small text picture** when there is a flow (screens, requests, steps).
- **Keep every `wf` heading, its level and its order, every id, and every fact.**
- **Truth rules** (taken from my-wf `plugins/my-wf/style/reel-style.md`, section 3,
  which passed acceptance Test 1 with 0 facts lost in 5 docs):
  every fact has a source; nothing new is invented; no real case → say so in
  one line; no joke inside a number or about people.
- **Also taken from my-wf `reel-style.md`:** the real-case rules, the picture
  rules (pictures inside a ``` fence), and the humour limits.
- **Not taken:** the split into a story part and a "📚 Full details" part.
  The reel style now goes inside every section.
- Examples: the `Business Goal` of `listing-search-by-meaning` as a good
  example (old text vs reel text), and one bad example (a story that loses a fact).

### 3. My copy of `wf` (`~/.claude/plugins/cache/ramaaz-workflows/wf/3.8.0/`)
The next `wf` update deletes these edits. The owner accepts that. Most of the
rule lives in the repo file (place 2), so not much is lost.
- `templates/` (research, spec, plan, implement, verify, review): add the
  "In short" box, and under each heading a short placeholder for the reel
  steps (hook → real case → facts → payoff), or a hook line for a list section.
- `workflows/development/prompts/` (all 7): add two lines. (1) Follow
  `docs/claude/ticket-docs-writing.md` when the repo has it. (2) End the stage
  with the 5-line chat tour.
- Comprehension questions use plain words. Their rules for difficulty stay the same.
- **Never touch** `hooks/notify_gate.py`, `hooks/hooks.json` or
  `workflow-config.yaml`. **Never run the hook.**
- My call: only the `development` workflow. Hotfix, study and research still
  follow the repo rule through CLAUDE.md.

### 4. Switch the plugins back
In `.claude/settings.local.json`: `wf@ramaaz-workflows` on, and
`my-wf@my-wf-local` off. The my-wf folder stays on disk. Restart after the switch.

## How we check it works
I rewrite one finished doc in the new reel style: `spec.md` of
`listing-search-by-meaning`. The output goes to a scratch folder, not to `_specs/`.
The owner reads it.
- **Pass:** the owner says it is easy to read and can explain the change in their own words.
- A checker agent then compares the old doc and the new doc: no fact may be lost.
- Then the next real ticket uses the new style.

## Left to the builder
The exact words of the rules, and the good and bad examples.
