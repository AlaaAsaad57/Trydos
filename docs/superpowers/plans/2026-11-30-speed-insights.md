# Speed insights on our own server — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. (This account allows no subagents, so subagent-driven development is not an option.) Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Real shoppers' browsers send their 5 web vitals to our own server. Prometheus stores them, and a Grafana dashboard shows the overall score, the score by country, the score by device and the score by page (route).

**Architecture:** A small client component uses the `web-vitals` library and sends batches with `sendBeacon` to `POST /vitals`. `server.mjs` handles `/vitals` before Next.js, in the same way as `/health` and `/metrics`. It calls a handler module with no Next.js imports. The handler checks the batch, adds country (from `cf-ipcountry`) and device (from the User-Agent), works out the route from the path with the existing `normalizeRoute()`, and records each value in two histogram groups: one by country × device, one by route × device. These histograms appear on the existing `/metrics`. A Grafana dashboard JSON in the repo calculates the score in PromQL.

**Tech Stack:** `web-vitals` 6.2.3, `prom-client` 15.1.3 (already installed), Node `http` in `server.mjs`, Vitest, Grafana dashboard JSON.

**Spec:** `docs/superpowers/specs/2026-11-29-speed-insights-design.md`, **narrowed by the owner on 2026-11-30**. Where this plan and the spec differ, this plan wins:

| Spec says | This plan does | Why |
|---|---|---|
| One histogram group with labels `route`, `device`, `navigation` | **Two groups:** `web_vital_*{country, device}` and `web_vital_route_*{route, device}`. No `navigation` label. | Owner chose two groups on 2026-11-30. One group with route × country × device would be about 200,000 series; two groups are about 11,000. |
| Raw points to Loki (5.5), path / selector / map tables from Loki | No Loki at all | Prometheus covers the goal. Loki keeps only 7 days. |
| `web-vitals/attribution` build | Plain `web-vitals` build | No selector tables, so the attribution data is not needed. The plain build is also smaller. |
| `storefront_build_info{version}` gauge | Not built | Not needed for the goal |
| Country map from Loki | Country table and Geomap from Prometheus | Same view, with no Loki |
| Route table from Prometheus, path table from Loki | Route table from Prometheus only | No Loki |

## Global Constraints

- No change to protected paths: `proxy.ts`, `next.config.ts`, `instrumentation*.ts`, `sentry.*.config.ts`, `.github/workflows/**`.
- The handler module must not import from `next`, `next/*` or `proxy.ts`.
- Do not name anything after a technology. Use "speed metrics" and "web vital".
- The feature adds no user-visible text, so no translation keys are needed.
- Times arrive from the browser in milliseconds. Histograms store seconds (value / 1000). CLS has no unit.
- Histogram bucket edges, copied from spec 5.4 (they must include both score points):
  - `web_vital_ttfb_seconds`: 0.1, 0.2, 0.4, 0.6, 0.8, 1, 1.4, 1.8, 2.5, 4, 6, 10
  - `web_vital_fcp_seconds`: 0.4, 0.8, 1.2, 1.5, 1.8, 2.2, 2.6, 3, 4, 6, 10, 20
  - `web_vital_lcp_seconds`: 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 8, 10, 20
  - `web_vital_inp_seconds`: 0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.75, 1, 2, 5
  - `web_vital_cls`: 0.01, 0.05, 0.1, 0.15, 0.2, 0.25, 0.4, 0.6, 1, 2
  - The route group uses the same buckets, with names `web_vital_route_ttfb_seconds`, `web_vital_route_fcp_seconds`, `web_vital_route_lcp_seconds`, `web_vital_route_inp_seconds` and `web_vital_route_cls`.
- The route label may only hold `/:locale…` page templates from `normalizeRoute()` or `__unmatched__`. Never a value from the client.
- Input limits: body at most 16 KB (16384 bytes). At most 20 points per batch. Metric names `TTFB`, `FCP`, `LCP`, `INP`, `CLS` only. Time values must be finite and 0–60000 ms. CLS must be finite and 0–10.
- `/vitals` always answers `204` with no body, even for bad input.
- Never store the IP address, cookies, the path or the query string. The handler reads only the body, `user-agent` and `cf-ipcountry`.
- Commit only when the owner asks. Stay on the current branch (`development`). Never use `git add -A`.
- Tests follow `docs/claude/testing-rules.md`. Every assertion has a plain message, and there is no count-only assertion.

## Review Focus

1. **Forged `cf-ipcountry`.** A client that reaches nginx directly (not through Cloudflare) can send any header. Expected: only `^[A-Z]{2}$` is kept, and anything else becomes `XX`, so the country label has at most 676 values. Pinned in Task 1 (`country label accepts only two capital letters`).
2. **Body sent as a string with the wrong content type**, or as an empty body. `sendBeacon` with a Blob sets `application/json`, but a fetch fallback or another client may not. Expected: the handler ignores the content type and parses the text. An empty or non-JSON body is counted as `bad_json` and gets `204`. Pinned in Task 1.
3. **A huge or never-ending body.** Expected: the handler stops reading after 16 KB, stores nothing and does not hold memory. Pinned in Task 1 (`readLimitedBody` tests).
4. **One bad point inside a good batch.** Expected: only that point is dropped and counted. The other points are still recorded. Pinned in Task 1.
5. **A path that `normalizeRoute()` turns into a client-built value.** Its `/api/...` branch copies the path segments into the result, so a client could send `/api/a1`, `/api/a2`, … and create new route series. Expected: any result that is not `/:locale` or does not start with `/:locale/` becomes `__unmatched__`. A missing path, a path that is not a string, or a path over 512 characters also becomes `__unmatched__`. Pinned in Task 1 (`route label only holds storefront page templates`).
6. **Page hidden before TTFB and FCP have both arrived** (a fast tab switch). Expected: the browser still sends what it has on `visibilitychange` → hidden. Pinned in Task 2 (`flush sends whatever is queued`).

---

### Task 1: The `/vitals` handler and its histograms (server side)

**Files:**
- Create: `utils/server/speedMetrics.mjs`
- Modify: `utils/server/httpObservability.mjs:50` (add `"/vitals"` to `PROBE_PATHS`) and `:85-98` (add `"/vitals"` to `STATIC_SPECIAL_PATHS`)
- Modify: `server.mjs` (new branch after the `/metrics` branch, before `res.on("finish")`)
- Test: `tests/utils/server/speedMetrics.test.ts`

**Interfaces:**
- Produces, all exported from `utils/server/speedMetrics.mjs`:
  - `SPEED_METRICS_MAX_BODY_BYTES = 16384`, `SPEED_METRICS_MAX_POINTS = 20`
  - `recordSpeedBatch({ body: string, headers: Record<string, string | string[] | undefined> }): void`. It parses, checks and records the batch, and never throws.
  - `readLimitedBody(req: Readable & { headers }, maxBytes: number): Promise<string | null>`. It resolves `null` when `content-length` or the streamed size is over `maxBytes`, and then calls `req.destroy()` if the stream is still open.
  - `handleSpeedMetricsRequest(req, res): Promise<void>`. It reads the body, calls `recordSpeedBatch`, and answers `204` with `Cache-Control: no-store`. If the body is too large, it counts `body_too_large` and answers `204` only if the socket is still writable. It never throws.
  - Request body shape (Task 2 sends this): `{"path":"/sy-en/products/abc","metrics":[{"name":"LCP","value":1234.5}, ...]}`
- Prometheus names: the 5 histograms `web_vital_*` with labels `["country", "device"]`, and the 5 histograms `web_vital_route_*` with labels `["route", "device"]`. Each accepted point is recorded once in each group. Also the counter `speed_metrics_rejected_total{reason}`, where `reason` is one of `body_too_large`, `bad_json`, `too_many_points`, `bot`, `bad_metric`, `bad_value`. Register them on `client.register`, the same registry that `/metrics` serves. Use the `globalThis` guard pattern from `getOrCreateMetrics()` in `httpObservability.mjs`.

Rules that the signatures do not decide:
- country = `cf-ipcountry` in upper case if it matches `^[A-Z]{2}$` and is not `XX`; otherwise `XX`.
- route = `normalizeRoute(path, 200)` from `httpObservability.mjs`. Keep it only if it equals `/:locale` or starts with `/:locale/`. Anything else (`null`, `/`, `/api/...`, special paths, a bad or missing path) → `__unmatched__`. Every page under `app/(client)/[lang]/` already has a template (checked 2026-11-30).
- device = `mobile` if the User-Agent matches `/Mobi|Android|iPhone|iPod/i`; otherwise `desktop`.
- bot = the User-Agent is missing or empty, or matches `/bot|crawl|spider|slurp|lighthouse|headless|preview|facebookexternalhit/i`. A bot batch increments `bot` once and records nothing.
- `bad_json`, `too_many_points` and `bot` are counted once per batch. `bad_metric` and `bad_value` are counted once per dropped point.

- [ ] **Step 1: Write the failing tests** in `tests/utils/server/speedMetrics.test.ts`. Call `getMetricsRegistry().resetMetrics()` in `beforeEach`. Read values with `await register.getSingleMetricAsString(name)` and assert on exact lines, for example `web_vital_lcp_seconds_count{country="SY",device="mobile"} 1`. Use a mobile Chrome UA string and a desktop Chrome UA string as constants. Tests:
  - `records each metric in its own histogram in seconds, labelled by country and device`: one batch with all 5 metrics (TTFB 300, FCP 1200, LCP 2100, INP 150, CLS 0.05), `cf-ipcountry: SY`, mobile UA. Expect `_count{country="SY",device="mobile"} 1` on each of the 5 histograms. Expect `web_vital_lcp_seconds_sum{...} 2.1` and `web_vital_cls_sum{...} 0.05`.
  - `country label accepts only two capital letters`: `sy` → `SY`; `T1`, `XX`, `USA`, `"S Y"` and a missing header → `XX`.
  - `records the route group by route and device`: the same batch with `path: "/sy-en/products/nike-9912"` → `web_vital_route_lcp_seconds_count{route="/:locale/products/:productId",device="mobile"} 1`.
  - `route label only holds storefront page templates`: paths `/api/a1`, `/`, `/simulateUser`, `"x".repeat(600)`, `5` (a number) and a missing path all give `route="__unmatched__"`. The path `/sy-en/settings/orders/55123` gives `/:locale/settings/orders/:id`.
  - `device is desktop unless the user agent looks like a phone`: the desktop UA gives `desktop`.
  - `drops a bot batch and counts it once`: Googlebot UA → no `web_vital_lcp_seconds_count` line with a value above 0, and `speed_metrics_rejected_total{reason="bot"} 1`. Also an empty UA → `bot`.
  - `counts a body that is not JSON as bad_json`: `""`, `"not json"`, `"[]"` and `"{\"metrics\":5}"` each add 1 to `bad_json`, and record nothing.
  - `drops a batch with more than 20 points`: 21 LCP points → nothing recorded, and `too_many_points 1`.
  - `drops only the bad point and keeps the rest`: points `LCP 2000`, `FID 10` (→ `bad_metric`), `LCP -1`, `LCP 60001`, `CLS 11`, `INP "200"` (a string), `INP null` (→ `bad_value` ×5). Expect LCP `_count` = 1, `bad_metric 1` and `bad_value 5`.
  - `readLimitedBody returns the text of a small body`: a `Readable.from([Buffer.from('{"a":1}')])` with `headers: {}` → `'{"a":1}'`.
  - `readLimitedBody gives up on a body over the limit`: a stream of 20 KB with no `content-length` → `null`. Also a stream with header `content-length: "999999"` → `null`.

- [ ] **Step 2: Run the tests and see them fail**
  Run: `pnpm vitest run tests/utils/server/speedMetrics.test.ts`
  Expected: FAIL, because the module `utils/server/speedMetrics.mjs` does not exist.

- [ ] **Step 3: Implement `utils/server/speedMetrics.mjs`** with the interfaces and rules above. Add `"/vitals"` to `PROBE_PATHS` and `STATIC_SPECIAL_PATHS` in `httpObservability.mjs`. Then the access log for each beacon is at `debug` level (450 lines/s at peak would flood the logs), and `http_requests_total{route="/vitals"}` shows the beacon volume.

- [ ] **Step 4: Run the tests and see them pass**
  Run: `pnpm vitest run tests/utils/server/speedMetrics.test.ts tests/utils/server/httpObservability.test.ts`
  Expected: PASS, and the old httpObservability tests still pass.

- [ ] **Step 5: Wire `server.mjs`.** After the `/metrics` branch, add: `if (method === "POST" && pathOnly === "/vitals") { await handleSpeedMetricsRequest(req, res); recordHttpMetric(...status 204...); logHttpResponse(...route "/vitals"...); return; }`. Copy the duration code from the `/health` branch. A `GET /vitals` still falls through to Next.js, which answers 404.

- [ ] **Step 6: Check the wiring by hand (no file left in the repo).** Write a throwaway script in `%TEMP%`, not in the repo. The script starts a bare `http.createServer` that calls `handleSpeedMetricsRequest`, posts one batch with `curl`, and then prints `register.metrics()`.
  Expected: `curl` shows `HTTP/1.1 204`, and the output holds `web_vital_lcp_seconds_count{country="SY",device="mobile"} 1`. Delete the script afterwards.

### Task 2: The browser part

**Files:**
- Modify: `package.json` (add `"web-vitals": "6.2.3"`, an exact version like `prom-client`) and the lockfile through `pnpm add web-vitals@6.2.3 --save-exact`
- Create: `utils/speedMetricsClient.ts`
- Create: `components/SpeedMetricsReporter.tsx`
- Modify: `app/(client)/[lang]/layout.tsx:8` and `:213`
- Modify: `.env.server.example` (the `# ---------- Site ----------` block)
- Test: `tests/utils/speedMetricsClient.test.ts`

**Interfaces:**
- Consumes: the body shape from Task 1, `{"metrics":[{"name","value"}]}`.
- Produces, from `utils/speedMetricsClient.ts`:
  - `type SpeedPoint = { name: "TTFB" | "FCP" | "LCP" | "INP" | "CLS"; value: number }`
  - `createSpeedQueue(path: string, send: (body: string) => void): { add(point: SpeedPoint): void; flush(): void }`. `add` queues the point. The first time both `TTFB` and `FCP` are in the queue, `add` flushes at once (the early send, like Vercel). `flush` sends `JSON.stringify({ path, metrics: [...] })` and empties the queue. It does nothing when the queue is empty.
  - `startSpeedMetrics(endpoint: string, sampleRate: number): void`. If `Math.random() >= sampleRate`, it does nothing. Otherwise it creates the queue with `location.pathname` (read once, at start, so every value is counted under the page where the visit started) and a sender that uses `navigator.sendBeacon(endpoint, new Blob([body], { type: "application/json" }))`, and falls back to `fetch(endpoint, { method: "POST", body, keepalive: true })` when `sendBeacon` is missing or returns `false`. It calls `onTTFB`, `onFCP`, `onLCP`, `onINP` and `onCLS` with `add`. Values are rounded: CLS to 4 decimals, the others to whole ms. **After** those calls, it adds `visibilitychange` (when `document.visibilityState === "hidden"`) and `pagehide` listeners that call `flush`. web-vitals reports LCP, INP and CLS from its own `visibilitychange` listener, so that listener must be registered first. Otherwise those 3 values miss the final send.
- `components/SpeedMetricsReporter.tsx`: a `"use client"` component that returns `null`. It runs `startSpeedMetrics` once per page load, in a `useEffect` with a module-level `started` flag (React strict mode runs effects twice in dev). It skips when `process.env.NODE_ENV !== "production"`. It reads `process.env.NEXT_PUBLIC_SPEED_METRICS_ENDPOINT` and `Number(process.env.NEXT_PUBLIC_SPEED_METRICS_SAMPLE_RATE ?? "1")`. A sample rate that is not a number from 0 to 1 counts as `1`.
- `layout.tsx`: `{process.env.NEXT_PUBLIC_SPEED_METRICS_ENDPOINT ? <SpeedMetricsReporter /> : <SpeedInsights />}`. So the Vercel copy keeps Speed Insights.
- `.env.server.example`: two commented lines marked `[build]`: `# NEXT_PUBLIC_SPEED_METRICS_ENDPOINT=/vitals` and `# NEXT_PUBLIC_SPEED_METRICS_SAMPLE_RATE=1`. Each gets one plain comment line that says what it does.

- [ ] **Step 1: Write the failing tests** in `tests/utils/speedMetricsClient.test.ts`, with `send = vi.fn()`:
  - `sends TTFB and FCP together as soon as both are known`: add TTFB 300 → `send` not called. Add FCP 900 → `send` called once with `{"path":"/sy-en","metrics":[{"name":"TTFB","value":300},{"name":"FCP","value":900}]}` (queue created with path `/sy-en`) (compare the parsed JSON).
  - `keeps later points until flush`: after the early send, add LCP 2100 → `send` not called again. `flush()` → called with only the LCP point.
  - `flush sends whatever is queued`: add LCP 2100 only, then `flush()` → sends that one point, even though TTFB and FCP never came.
  - `flush with an empty queue sends nothing`.
  - `does not send early a second time`: after the early send, add TTFB again (a bfcache restore) → `send` not called until `flush()`.

- [ ] **Step 2: Run the tests and see them fail**
  Run: `pnpm vitest run tests/utils/speedMetricsClient.test.ts`
  Expected: FAIL, because the module does not exist.

- [ ] **Step 3: Install the library and implement** `utils/speedMetricsClient.ts`, the component, the layout switch and the env lines, as described above.

- [ ] **Step 4: Run the tests and see them pass**
  Run: `pnpm vitest run tests/utils/speedMetricsClient.test.ts`
  Expected: PASS.

- [ ] **Step 5: Run the project checks**
  Run: `pnpm lint` and `pnpm next typegen && pnpm tsc --noEmit`
  Expected: no new errors in the files this plan touched. `pnpm knip` must not report `web-vitals` or the new files as unused.

### Task 3: The Grafana dashboard

**Files:**
- Create: `observability/grafana/speed-insights.json`

**Interfaces:**
- Consumes: the metric and label names from Task 1.
- Template variables: `datasource` (type `datasource`, query `prometheus`), `country` (`label_values(web_vital_fcp_seconds_count, country)`, multi, include All), and `device` (`label_values(web_vital_fcp_seconds_count, device)`, multi, include All). Route panels read `web_vital_route_*` and use only `{device=~"$device"}`, because the route group has no country label. Every panel uses datasource `{"type":"prometheus","uid":"${datasource}"}` and the filter `{country=~"$country",device=~"$device"}`.

PromQL, decided here because no test can pin it. P75 of metric `M`:

```
histogram_quantile(0.75, sum by (le) (rate(M_bucket{country=~"$country",device=~"$device"}[$__rate_interval])))
```

Use `[$__rate_interval]` for time series and `increase(...[$__range])` for the stat and table panels. The score of a P75 value `x` is `100 / (1 + (x / score50) ^ k)`. This is the spec's logistic formula, simplified. Its result is 89.86 at the score-90 point and 50.00 at the score-50 point. The values for `k` were checked on 2026-11-30:

| Metric | score50 | k |
|---|---|---|
| TTFB | 1.8 | 2.690 |
| FCP | 3 | 4.270 |
| LCP | 4 | 4.641 |
| INP | 0.5 | 2.381 |
| CLS | 0.25 | 2.381 |

RES = `0.15*score(FCP) + 0.30*score(LCP) + 0.30*score(INP) + 0.25*score(CLS)`. For the per-country and per-device versions, change `sum by (le)` to `sum by (le, country)` or `sum by (le, device)`. PromQL then matches the four scores on that label.

Panels:
1. **Overview row:** an RES stat with thresholds (0 red, 50 orange, 90 green), 5 P75 stats (TTFB, FCP and LCP in s, INP in ms as `x*1000`, CLS with no unit) with thresholds at each metric's score points, and a data-points stat (`sum(increase(web_vital_fcp_seconds_count[$__range]))`).
2. **Over time:** an RES time series, and one time series per metric with P75, plus P90 / P95 / P99 as extra queries.
3. **By country:** a table with country, RES, LCP / INP / CLS P75 and data points, sorted by data points. Next to it, a Geomap with location mode `lookup` on the `country` field (gazetteer "Countries", ISO 3166 two-letter codes), coloured by RES.
4. **By route:** a table with route, RES, the 5 P75s and data points, sorted by data points (like Vercel's route table). It uses `sum by (le, route)` on the `web_vital_route_*` group.
5. **By device:** a bar gauge of RES by device, and a table with device, RES, the 5 P75s and data points.

- [ ] **Step 1: Write the dashboard JSON** (schemaVersion 39, `uid: "trydos-speed-insights"`, title `Trydos — Speed insights`, default time range `now-7d`).
- [ ] **Step 2: Check that the JSON is valid**
  Run: `node -e "JSON.parse(require('fs').readFileSync('observability/grafana/speed-insights.json','utf8'))"`
  Expected: no output and exit code 0.
- [ ] **Step 3: Check one score expression by hand.** In a Node one-liner (not saved), use 4 s as LCP P75 and expect 50 from `100/(1+(4/4)**4.641)`. Use 2.5 s and expect about 90.

### Task 4: Final check

- [ ] **Step 1:** Run `pnpm test:run`. Expected: all green. One unrelated random failure is known (see memory "unit suite flaky tests"). If one appears, run that file alone to prove it is flaky.
- [ ] **Step 2:** Run `git status` and confirm that only the files listed in Tasks 1–3, plus the lockfile, changed.
- [ ] **Step 3:** Report to the owner. Do not commit until the owner asks.

Out of this plan (next step, after the owner asks): the ops Markdown file, and the correction of `docs/server-deploy.md` lines 211–227.
