---
ticket: listing-search-by-meaning
stage: review
mode: standard
status: complete
owner: reviewer
updated: 2026-12-13
links:
  clickup:
  github:
---

# Review — listing-search-by-meaning

> Review gate — run by the ticket owner themselves (self-review). A comprehension
> check at the gate is the integrity control. Evaluates the spec and plan before
> any implementation.

## Review Scope

- **Round 2.** Round 1 ended `CHANGES_REQUESTED` on 2026-12-13. The owner
  accepted 4 major findings (probe the kNN in a snapshot, a limit on the
  embedding path, fewer serial calls, remember a failed vector step) and chose
  a per-caller limit, not a global cap. Gate record:
  `comprehension-review-1.md`. The follow-ups are mapped in
  `plan.md > Review follow-ups addressed`.
- `spec.md` (FR-1..FR-16, NFR-1..NFR-4, AC-1..AC-21, OQ-1..OQ-16).
- `plan.md` revision 2 (Approach, OQ-9 and OQ-16 answers, Review follow-ups
  addressed, Steps 1–11, Files to change, Integration surface, Tests,
  Validation strategy, Rollback, Out of scope).

Validation (Step 1) passed: PL-1..PL-5, PL-10 (every round 1 follow-up is
mapped), PL-11, PL-12 (OQ-9 and OQ-16 answered), PL-13 (one Tests row per
AC-1..AC-21; every test file is under Files to change; profile `full` runs
`unit-tests`), PL-14 (coverage searched per row; every `extend` file exists).

## Plan Summary

The shared listing function gets search by meaning for every listing with a
text of 2+ characters. The snapshot open, the analyser and the vector step
start together. The vector step has a 1.5 s deadline, one shared Gemini call per
text, a 60 s memory of failed calls, and (listing only) a limit of 20 new texts
per client address per minute. One kNN of k 200 builds the id list. The words
clause becomes "words OR id list", with a fixed score of 0 for meaning-only
products in the relevance order. The photo pick runs beside the price-histogram
request. Any failure gives today's words search. Two client files change so
that later web pages send the shopper's own text.

## Risks

- A refused query shape breaks every text search until a revert. The step 1
  probe and the step 7 speed check guard this.
- A wrong client address read puts every shopper in one limit bucket.
- See the Panel Findings for the rest.

## Assumptions

- Staging Elasticsearch accepts the OQ-9 shape and a kNN inside a snapshot
  (step 1).
- nginx on the staging server writes the real client address into
  `X-Real-IP`.
- The mobile team gets the OQ-16 note before the change reaches staging.

## Open Questions

- What the current mobile app sends as `search_text` on page 2+ (OQ-16; outside
  this repository).

## Panel Findings (advisory)

> Findings from the advisory review panel (senior / security / performance) —
> read-only lenses over `plan.md` + `spec.md` (ADR-010 / RP-1).
>
> **This section is written before the comprehension gate runs (RP-4).** The gate
> examines the owner on these findings, so they have to be readable first; the
> **Decision** and **Approvals** sections below are filled in afterwards. That is
> also why a failed gate leaves this table populated and the decision empty — it
> is what the owner re-reads before the re-run (CG-7).
>
> **Advisory only:** these inform the owner; they never block the decision (RP-2).
> Record each finding, and its disposition once the decision is made. If the panel
> is disabled or returned nothing material, write "none".

The three lenses ran as separate read-only subagents over revision 2. None of
them read this file or the round 1 gate record.

| Lens | Severity | Finding | Ref (AC-n / step / file) | Owner's disposition |
|------|----------|---------|--------------------------|---------------------|
| security | major | The per-caller limit is the only cost control on Gemini, but the overlay is a second open path to the same Gemini call, with no limit. `GetSearchData` in `serverRequests/Search.tsx` is a public `"use server"` action, and the caller sets `semantic=true`. Any client can spend Gemini quota through it with new texts that are never counted. Action: record that the owner accepts this gap, or count the overlay's new-text calls in the listing's limiter bucket (no overlay result changes). | plan step 3 "Per-caller limit"; Integration surface; Out of scope | accept — count the overlay's new-text Gemini calls in the listing's limiter bucket (goes against plan > Out of scope; see follow-up 1) |
| performance | major | The meaning kNN returns 200 hits with a `_source` filter. Elasticsearch still loads and decompresses the full stored source of each hit, and each product holds many 768-number vectors (one has 512 duplicate rows). This hits every listing request with a text. Action: ask for no source and read `_id`, as `buildNoiseFloorQuery` already does (or `docvalue_fields: ["id"]`); check in the step 1 probe that `_id` equals the product id. | plan step 3 `buildMeaningListQuery`; AC-4 | accept — `_source: false`, read `_id`; step 1 probe checks `_id` equals the product id |
| performance | major | The kNN starts only after the analyser answers, but it does not need the analyser: the vector comes from the raw text and the filter holds the visibility rules only. On a new multi-word text the analyser can take up to 6 s (`DEFAULT_ANALYZE_TIMEOUT_MS`). Step 6 also does not match the Approach. Action: start the kNN as soon as the snapshot and the vector are ready, and await it together with the analyser. | plan step 6 "Order of calls"; Approach | accept — start the kNN when the snapshot and the vector are ready, beside the analyser |
| performance | major | Grid-only later pages (`noFilters: true`, for example `GetProducts`) do not send the request that step 6 pairs with the photo pick. So on those pages the photo pick is one more serial round trip: Redis vector read → kNN → listing → photo pick, 3 more serial calls than today. That puts the per-page speed target of NFR-1 at risk. Action: in step 7 measure page 2 through the real `noFilters` path; if over target, remove the extra round trip (one option: a boost-0 nested `knn` on `color_image_vectors` with `inner_hits` in the main query, probed first). | plan step 6 "Photo"; step 7; NFR-1; AC-12 | accept — step 7 measures page 2 through the real `noFilters` path; over target → stop and return to plan |
| senior | minor | The reopen rule is unclear. With `allowReopen: true` by default, `runListingSearch`'s own retry reopens and re-runs the listing with the old id list. It cannot re-run the kNN, so AC-15 fails, and inline code that also catches can open two snapshots. Action: on the text path always pass `allowReopen: false` and reopen only inline (or keep the text-path retry fully inline). | plan step 6 "Reopen rule"; `elasticSearch.ts:192-208`; AC-15 | |
| senior | minor | "Wraps the vector step" cannot work: the limit must run between the Redis miss and the Gemini call, inside the step. Action: the shared step takes one optional gate argument (`allowNewCall?: () => Promise<boolean>`); the listing passes the limiter, the overlay passes nothing. | plan step 3 "Per-caller limit" | |
| senior | minor | The Approach and step 6 disagree on what the kNN waits for (same as the performance major on the analyser). | plan Approach; step 6; `analyzeSearchText.ts:38` | |
| senior | minor | `spec.md` Constraints and Out of Scope still say "No per-minute cap on the text embedding", and the plan adds a per-caller per-minute limit. A verifier who checks against the spec sees a conflict. Action: write the owner's answer of 2026-12-13 into the spec (OQ-8 row and Constraint). | spec Constraints, Out of Scope, OQ-8; plan Out of scope | |
| senior | minor | The overlay gets more change than FR-16 allows. Action: record that the owner accepts these overlay changes, or keep the extra parts for the listing only. | spec FR-16; plan step 3, Integration surface | |
| senior | minor | The module-level map (calls in flight, 60 s failure times) has no clean-up rule; during an outage every new text adds an entry. Action: delete the in-flight entry when the call settles, and a failure entry when it is read after its 60 s. | plan step 3 "Vector step" | |
| senior | minor | Some failure logs have no limit: a limit hit, a deadline timeout and a kNN error do not go through the 60 s memory, so one abusive caller or a slow Gemini sends one Sentry event per request. Action: do not log a limit hit, or log it once per window. | plan "Minor and info findings"; step 6 "Logs"; FR-12 | |
| senior | minor | The known-limit text misses the opposite case, which the late-vector save makes common: page 1 times out (words only), page 2 finds the vector and adds meaning-only products. Under a non-relevance sort, products before the page-1 cursor are skipped, and the page-1 total and facets differ. Action: widen it to "the meaning list can turn on or off between pages of one search". | plan step 10 known limit; step 3; NFR-2 | |
| security | minor | The limit key trusts request headers. If a request reaches the container without nginx writing `X-Real-IP`, a client can set the other headers and get a new bucket on every call. Action: confirm on the Turkish server that nginx always overwrites `X-Real-IP` and the storefront port is not public; write it in `verify.md`. | plan steps 4, 6 | |
| security | minor | Random texts grow Redis: each new text stores a 24 h vector. Action: check Redis `maxmemory` and the eviction policy on staging, so vector keys cannot push out limiter or OTP keys. | plan step 3; Integration surface | |
| security | minor | The module-level map has no stated clean-up (same as the senior minor). Action: delete entries when they settle or expire, or cap the size; add one unit case. | plan step 3 | |
| security | minor | The `/wf:publish-pr` helper runs `git add -A`, and the tree holds unrelated uncommitted edits. Action: commit listed files by path before publish; park the other edits (check `git status` after stashing `.gitignore`); any `observability/**` path in the PR is a hard stop. | plan Out of scope | |
| security | minor | No kill switch, and the `id` clause sits in the main query. Accepted by decision 2. Action: write down the revert command and the deploy time before merge; watch the "Search failed" rate in Sentry after the deploy. | plan "What breaks"; Rollback; spec Constraints | |
| security | minor | A `headers()` read inside a `"use cache"` or prerender scope can be swallowed by the step 6 catch, so a cached scope can cache a result made without meaning search. Action: read headers only when `search_text` is set, and re-throw Next's internal dynamic-usage errors. | plan step 6 "Vector"; Integration surface | |
| performance | minor | The OQ-9 scoring form runs "every condition except the words clause" twice per candidate (in `filter` and in the words branch). Action: in step 7 record the main query `took` for the relevance sort with and without the id list. | plan OQ-9; step 5 | |
| performance | minor | A filter click (grid + panel) and a facet "load more" each read the same vector from Redis (about 15 KB) and run their own kNN; the in-flight map joins only the Gemini call. Action: let it also join a Redis read already running for the same text. | plan step 3; step 7 | |
| performance | minor | The 60 s failure map has no delete rule (same as above). Action: delete expired entries on read and cap the map, for example at 10 000 entries. | plan step 3 | |
| performance | minor | `fixedWindowRateLimit` makes 2–3 serial Redis calls (INCR, EXPIRE, TTL) inside the 1.5 s deadline before each new Gemini call. Action: measure the new-text case with the limiter in step 7; if large, a one-call helper (MULTI or Lua), leaving the shared helper as it is. | plan step 3; FR-13 | |
| performance | minor | The XFF staging task is still open. A wrong address puts all shoppers in one bucket, and search by meaning stops site-wide after 20 new texts in a minute. Action: confirm on staging that 2 clients get 2 different bucket keys. | plan step 4; Integration surface | |
| performance | minor | Until the app ships the OQ-16 note, its page 2+ sends `isAnalyzed.name`, a new text: one more Gemini call and limiter count per multi-word mobile search. Action: include these in the quota estimate; send the note early. | plan Integration surface > Ordering; OQ-16 | |
| security | info | Elasticsearch parse errors and analyser errors can quote the query text, so a message-only log can still hold the words (NFR-3). Action: for Elasticsearch errors log the status and type only. | plan step 6 "Logs"; NFR-3, AC-16 | |
| security | info | The text and limiter keys are unsalted hashes; anyone with Redis access can test common words. Keep it (the overlay key works the same way; AC-3) and note it in the decisions doc. | plan step 3; NFR-3 | |
| security | info | The probe and speed scripts will hold staging credentials. Read them from env at run time; delete only that folder afterwards, never all of `%TEMP%`. | plan steps 1, 7 | |
| security | info | A forged `pit_id` costs at most one new snapshot per request; a looping client still opens one per call. Covered by the step 7 count; add an nginx rate rule if the count rises. | plan step 6; step 7 | |
| senior | info | `fixedWindowRateLimit` round trips sit inside the deadline (same as the performance minor). Report the new-text numbers with the limiter included. | plan step 3; AC-21 | |
| senior | info | The OQ-9 scoring form is heavier for the relevance sort. Keep it; compare relevance-sort and price-sort timings in step 7. | plan OQ-9 | |
| senior | info | The mobile note must go out before the **merge**, not before "the deploy", because every push to `development` deploys staging. | plan Integration surface > Ordering | |
| performance | info | The 200-id list and the vector are copied into several request bodies. No action; step 7 covers the request size. | plan steps 5, 6 | |
| performance | info | Every page, sort change and panel request runs one kNN; its cost grows with the catalogue and the duplicate vector rows. Measure again when the catalogue grows. | spec FR-11; plan step 6 | |

## Decision

`APPROVED`

- Rationale: The owner approved plan revision 2 after a passing gate (3/3,
  degraded: the integration question could not be administered;
  `comprehension.md`). The owner also accepted all four `major` findings.
  Before recording, the owner was told that these accepts change what
  `plan.md` says, and that Major 1 (a limit on the overlay) goes against
  `plan.md > Out of scope` and has no declared test. The owner confirmed
  `APPROVED` with that known.

## Approvals

> Single self-approval by the ticket owner (no distinct reviewer, no second approver).

- Approver (owner): developer — decision `APPROVED`, 2026-12-13.

## ADR reference

> Optional — record an ADR only if the decision is notable; otherwise "none".

- ADR: none

## Required Follow-up Actions

1. **Major 1 — limit on the overlay: plan conflict.** `plan.md > Out of
   scope` says "A per-caller limit on the overlay (FR-16)", and `plan.md >
   Tests` declares no test for it. Implement may not add it under the approved
   plan (IM-4; hard stop "a test is needed that plan > Tests does not
   declare"). Implement records `blocked` with a blocker id when it reaches
   this item, so a plan revision can declare it.
2. **Major 2 — `_source`.** Step 3 says `_source: ["id"]`; the owner accepted
   `_source: false` with `_id`. Implement checks with the owner whether this
   counts as inside the approved plan before it departs from the step 3 text,
   and adds the `_id` check to the step 1 probe only with that answer.
3. **Major 3 — kNN beside the analyser.** The plan's Approach already says
   "only the kNN waits for the snapshot and the vector". Implement follows the
   Approach, and `implement.md` records where step 6's text differed.
4. **Major 4 — grid-only page 2.** Step 7 measures page 2 through the real
   `noFilters` path (`GetProducts`). A number over +300 ms p50 stops the work
   and returns to the owner.
5. **Minor findings.** No owner decision was taken on them. Those that fix a
   plan gap without changing a declared file or test (the reopen flag on the
   text path, the limiter as a gate argument inside the vector step, the map
   clean-up rule, no log on a limit hit, the wider known-limit text) are
   recorded in `implement.md` where implement applies them. The spec wording
   about "no per-minute cap" stays as it is; `spec.md` is not edited.
