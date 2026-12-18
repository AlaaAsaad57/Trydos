# How to write ticket docs — short reels in the `wf` shape

This file covers every doc under `_specs/<ticket>/` (`intake.md`, `research.md`,
`spec.md`, `plan.md`, `review.md`, `implement.md`, `verify.md`,
`comprehension.md`). It also says how to explain the work in chat after each
stage.

**The main rule: write each section like a good reel writer, in the `wf` shape.**
The `wf` headings stay. The text under them must be easy and nice to read.

## Who reads this

The owner reads every doc. Write for a reader who:

- does not know the code, the file names or the backends;
- does not know the ids (`AC-3`, `OQ-2`) or the `wf` stage words;
- reads B1 English (see the global CLAUDE.md rules).

So the doc explains itself. A reader with no code open must understand what
changes, why, and how we know it works.

The engineering depth stays the same. Only the way of saying it changes.

## The "In short" box

Every doc starts with this box, right after the title and its `>` note.
It has 5 lines at most:

```markdown
> **In short**
> - What changes: <one line>
> - Why: <one line, with the real case>
> - What you will see: <one line: what the shopper or the owner sees after the change>
> - Main risk: <one line>
> - Next: <the next stage, and what it decides>
```

Fill it in last, when the doc is done. It must match the doc below it.

## Each section is a short reel

Every prose section has four steps, in this order:

1. **Hook** — one line that makes the reader care. Usually a real problem.
2. **Real case** — a real shopper, a real search, real staging data. Never a made-up case.
3. **Facts** — short and exact. Put numbers in a small table.
4. **Payoff** — one line that says what this means for the shopper or the owner.

A short section can join steps. For example, the hook and the real case can be
one line. But the order stays the same, and the facts are never cut.

Between sections, one short line can lead to the next one, for example "So why
does the search miss them?". A line like that is not a fact.

## List sections stay lists

Some sections are lists by nature. Do not turn them into a story:
`Acceptance Criteria Mapping`, `Functional Requirements`, `Files to change`,
`Steps`, `Tests`, `Validation strategy`, `Task commits`, and the coverage tables in
`verify.md`.

In a list section:

- Start with one hook line: what this list is for, in plain words.
- Each row gets a real example of what it means. The example uses real data
  or simply shows the rule at work. It never invents a product or a number.
  For example: `AC-2 — no search text means no search by meaning. Example: you
  open the dresses page without searching → the page works exactly as today.`
- Keep every row, every id and every value.

## Explain every id once

The first time an id or a `wf` word appears in a doc, say what it means in a
few words. After that, use the id alone.

| Id or word | Say it like this the first time |
|---|---|
| `AC-n` | "AC-3, the 3rd check that proves the work is done" |
| `OQ-n` | "OQ-2, the 2nd open question from research" |
| `FR-n` / `NFR-n` | "FR-4, the 4th thing the feature must do" / "NFR-1, a rule about speed, safety or size" |
| `BLK-n` | "BLK-1, the 1st point where the work stopped to ask the owner" |
| `T-n` | "T-2, the 2nd step of the plan" |
| Stage names | "the review gate, where the owner approves the plan" |
| Backend names | "the core backend, which serves signed-in shoppers" |

The same goes for a code idea. Example: "a debounce — the search waits a short time
after the last key before it asks the server".

## Tables and pictures

- **A table explains its columns** when the names are not plain words. One line
  under the table is enough.
- **Write abbreviations out** the first time: "Elasticsearch (ES)".
- **Draw a small text picture when there is a flow**: screens, requests, or steps
  in order. Put each picture inside a ``` fence. Outside a fence, GitHub joins
  the lines, so the picture breaks.
- A picture never breaks a stage rule. For example, `spec.md` names no files and
  no code, so its picture shows behaviour, not files.

Example of a flow picture:

```
you type "فستان احمر"
   │
   ├─ words search ──────► 1 product
   │
   └─ search by meaning ─► 8 products
```

## Keep the wf shape

- Keep every `wf` heading, its level and its order. Stages, gates and later
  docs find sections by their heading.
- Keep every id, every value and every fact.
- **Never change a heading that another doc points to.** `ticket.md` points to
  sections by heading text, for example
  `evidence_ref: implement.md > Blocker — BLK-001`. If the heading changes, the
  pointer leads to nothing.
- Add the "In short" box and the reel text. Never add a separate "story" part
  on top and a "full details" part below. The reel goes inside each section.

## The truth rules

A good story can bend the truth. These rules stop that.

1. **Every fact has a real source:** `file:line`, an `AC-n`, a staging run, a
   research note (`research.md > F-6`), a named section of an earlier doc of
   this ticket, or the owner's answer. If you cannot name one, delete the fact.
2. **No real case, no invented case.** If there is no real data yet, say so in
   one line ("No staging data yet; research will measure it"). Never make up a
   shopper, a search or a number.
3. **Numbers stay exact.** Never round a number or make it bigger for the
   story. "58 of 64" stays "58 of 64".
   Do not add detail either: "1 product instead of 8" never becomes "1 dress
   instead of 8 red dresses".
4. **A picture, a hook or a short intro never makes a rule wider.** If the
   source says "with the default order, words matches come first", the picture
   says that too, not only "words matches first". An example's result must
   match the real result: do not use a search that shows an empty page today as
   an example of "nothing looks broken".
4. **One edit, the whole section.** When a later stage changes a fact (for
   example, a plan revision after `CHANGES_REQUESTED`), fix the hook, the case
   and the payoff in the same edit, and the "In short" box too.
5. **Check before the stage ends.** Read each section once: does every fact
   have a source, and does the "In short" box match the doc?

**What counts as a fact.** A number, a name (a file, a function, a product, a
shopper's text), a result ("shows 1 product") and a claim about behaviour ("the
page falls back to the words search"). A linking line such as "So why?" is not
a fact.

## Real case, pictures and humour

- **Tell the case once, then link to it.** The full real case lives in the first
  doc that has it (usually `intake.md` or `research.md`). Later docs give it in
  one line plus a link. A later doc tells it again only when its stage learned
  something new, for example real staging numbers.
- **The real case comes from real data:** research, staging, logs or the owner.
- **Humour:** at most one light line per section. Never inside a fact, a number
  or code, and never about people.
  - ✓ "Same product, different letters → no match. The dress is in the shop;
    the search just cannot spell." (a light line next to the fact)
  - ✗ "The search found about 1.5 dresses." (a joke inside a number)
  - ✗ "Whoever wrote the words search had a bad day." (a joke about people)

## Size

- A doc grows by 10–20% at most, compared with the plain `wf` text.
- The reel **replaces** hard text. It never sits on top of it. If a section says
  the same thing twice (once as a story, once as a dry paragraph), cut one.
- Short sentences beat long ones. One idea per sentence.

## One good and one bad example

**Old text** (`_specs/listing-search-by-meaning/spec.md`, `## Business Goal`):

> Shoppers often use words that differ from the product text. Arabic spelling
> (أ/ا, ة/ه, "ال") also breaks the words search. On staging, search by meaning
> found 58 of 64 right products, and the words search found 43. "مدفأة" gave an
> empty page, and "فستان احمر" gave 1 product instead of 8. Search by meaning on
> the listing pages lets shoppers find these products. The page must never fail
> because of it.

**✓ Good — the same section as a short reel.** Same heading, same facts:

```markdown
## Business Goal

A shopper types "فستان احمر" (red dress). The shop has 8 red dresses.
The page shows 1.

The words search compares letters. Arabic can spell the same word in more
than one way (أ or ا, ة or ه, with or without "ال"). So the right products
stay hidden. "مدفأة" (heater) even gave an empty page.

Search by meaning compares what the words mean. We tried both on staging:

| Search            | Right products found |
|-------------------|----------------------|
| words search      | 43 of 64             |
| search by meaning | 58 of 64             |

So shoppers find what they asked for, even with a different spelling.
One rule is above all others: the page must never fail because of it.

Source: docs/search-by-meaning-decisions.md (decisions 1–15, 2026-12-13).
```

Why it is good: the hook is a real search. The case comes before the numbers.
The numbers sit in a table. The last lines say what it means. No fact is lost.

**✗ Bad — a story that loses facts:**

```markdown
## Business Goal

Shoppers can't find stuff! Search by meaning fixes it and finds way more
products. 🎉
```

Why it is bad: "58 of 64" and "43" are gone. "Way more" is not a number. The
real searches are gone. The "never fail" rule is gone. Nobody can check it.

## After each stage, in chat

When a stage ends, explain the new doc in chat. Use 5 lines or fewer:

1. What the doc says, in one line.
2. The real case, in one line.
3. The one thing the owner should look at, and why.
4. What comes next (the next stage, or the gate and what it decides).
5. An offer: "Want me to walk you through any part?"

Explain every id and every term in the tour too, as in the section
"Explain every id once". When the owner asks to go deeper, take one section at
a time, with its real example.
