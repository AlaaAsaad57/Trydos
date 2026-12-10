# Real-user speed metrics on our own server — design

Date: 2026-11-29
Status: draft, waiting for owner approval

## 1. Why we build this

The storefront is moving off Vercel to our own server (Docker, `server.mjs`,
behind nginx and Cloudflare). Today the app uses Vercel Speed Insights
(`<SpeedInsights />` in `app/(client)/[lang]/layout.tsx:282`). The team pays
for Speed Insights Plus (see `vercel-usage.txt`). When the app leaves Vercel,
that component stops working, and we lose all browser-side speed data.

We need a replacement that runs on our own server and shows the same things
the Vercel dashboard shows.

## 2. Goals, non-goals, anti-goals

### Goals

- **Same data as Vercel Speed Insights Plus.** Real users' browsers measure
  TTFB, FCP, LCP, INP and CLS and send them to us.
- **Same views as the Vercel dashboard:**
  - Real Experience Score (RES), 0–100, over time
  - each metric over time at P75, with P90 / P95 / P99 available
  - colours: 0–49 red, 50–89 orange, 90–100 green
  - filters: time range (24 h, 7 d, 30 d), environment, device
    (mobile / desktop), navigation type (all / hard / soft)
  - a table by route and a table by path, sorted by number of data points
  - a table by HTML element (selector) for LCP, INP and CLS
  - a world map by country
- **Built only on tools that already run on the server:** Prometheus, Loki,
  Grafana, and the existing `/metrics` endpoint in `server.mjs`.
- **Ready to scale to millions of users without a rewrite** (see section 7).

### Non-goals

- A dashboard page inside the app. Grafana is the dashboard.
- Lab tests (Lighthouse, Virtual Experience Score). Vercel gets those from
  third-party checks, not from Speed Insights itself.
- Server-side request timing. `httpObservability.mjs` already does that.

### Anti-goals (a failure even if it works)

- Page rendering gets slower because the server is busy with beacons.
- Personal data (IP, user id, phone, search text, order id) ends up in Loki
  or Prometheus.
- Anyone on the internet can create new Prometheus series by sending made-up
  route names.
- A new service we must run and back up (Redis, ClickHouse, Postgres) only
  for this feature, at today's volume.

## 3. What Vercel does (the target we copy)

Read from the `@vercel/speed-insights` 1.3.1 package, the script it loads, and
Vercel's docs.

**Browser**

- Uses Google's `web-vitals` library with attribution.
- Sends a batch: first when both TTFB and FCP are known, then 30 s after the
  next value, and at once when the page is hidden (`visibilitychange`,
  `pagehide`). 3 to 5 data points per visit.
- Each data point: `id`, metric name, value (CLS cut to 4 decimals, others
  rounded to whole ms), route template, path, navigation type, attribution
  (LCP: element; CLS: largest shift element; INP: element and event type).
- Each batch: network type (`navigator.connection.effectiveType`).
- Sample rate setting, 0 to 1 (our app uses 1).
- Soft navigations (client-side route changes) are measured in Chromium only,
  with no TTFB.

**Server**: adds country (from IP), device (from User-Agent), environment.

**Score**: each metric's P75 is mapped to 0–100 on a log-normal curve, where
the first value scores 90 and the second scores 50:

| Metric | Score 90 | Score 50 | RES weight |
|---|---|---|---|
| FCP | 1.8 s | 3 s | 15% |
| LCP | 2.5 s | 4 s | 30% |
| INP | 200 ms | 500 ms | 30% |
| CLS | 0.1 | 0.25 | 25% |
| TTFB | 0.8 s | 1.8 s | not in RES |

RES is the weighted average of the four scores.

## 4. Approaches we considered

| | A. Loki only + Grafana | **B. Prometheus + Loki + Grafana (chosen)** | C. Own dashboard page |
|---|---|---|---|
| Storage | raw lines in Loki | summary in Prometheus, raw lines in Loki | raw lines in Loki |
| RES score | not possible (LogQL has no `exp` / `ln`) | yes, in PromQL, within about 1 point | yes, exact |
| Fast charts at scale | no, every chart scans raw lines | yes, from Prometheus | depends on the store |
| Build work | small | medium | large (charts, map, admin login) |
| New tools to run | none | none | a second dashboard tool |

Also dropped:

- **Redis**: no percentiles over time.
- **ClickHouse**: the best store for raw points, but a new service. Kept as
  the planned upgrade for the raw store (section 7).

**The owner chose B** with four safeguards from the first version:

1. a raw sample rate for Loki
2. a separate sink module for raw points
3. endpoint code with no Next.js imports
4. input checks and personal-data rules

## 5. The design

### 5.1 Overview

```
browser (web-vitals/attribution)
   │  POST /vitals   (sendBeacon, JSON batch)
   ▼
nginx ──► server.mjs ──► vitals handler (no Next.js imports)
                           │ validate, enrich, clean
                           ├──► Prometheus histograms ──► GET /metrics ──► Prometheus
                           └──► raw sink (1 in N) ──► stdout JSON line ──► Alloy/Promtail ──► Loki
                                                                         Grafana reads both
```

### 5.2 Browser part

- A new client component, mounted once in `app/(client)/[lang]/layout.tsx`
  next to (and instead of) `<SpeedInsights />`.
- Uses the `web-vitals` npm package, attribution build
  (`web-vitals/attribution`). This is a new dependency of about 3–4 KB gzipped.
  We do not use Next's `useReportWebVitals`, because it gives no attribution.
- Collects TTFB, FCP, LCP, INP, CLS with the same send moments as Vercel
  (section 3).
- Sends with `navigator.sendBeacon`, and falls back to
  `fetch(..., { keepalive: true })`.
- Sends: metric, value, `id`, navigation type, path (no query string, no
  hash), attribution selector (cut to 200 characters), INP event type,
  network type.
- **It does not send a route.** The server works out the route from the path
  (section 5.3). So a client cannot invent route names.
- A browser sample rate from `NEXT_PUBLIC_SPEED_METRICS_SAMPLE_RATE`
  (default `1`). The choice is made once per page load, as Vercel does.
- Does nothing in development, so local `next dev` sends nothing.

**Which component runs where.** During the move, the app runs on both Vercel
and our server. A public env value, `NEXT_PUBLIC_SPEED_METRICS_ENDPOINT`,
chooses:

- set (our server): mount our component, which posts to that path (`/vitals`)
- not set (Vercel): keep `<SpeedInsights />` as today

After the move is complete, remove `<SpeedInsights />` and the
`@vercel/speed-insights` package.

**Soft navigations come in step 2.** Vercel's soft-navigation measuring uses
an experimental Chrome feature. Step 1 measures full page loads. INP and CLS
still cover the whole visit, including later in-app page changes. Before step
2, check how stable the Chrome feature and the `web-vitals` soft-navigation
build are. Until then, the "navigation type" filter shows only "hard".

### 5.3 Endpoint

- `POST /vitals`, handled in `server.mjs` **before** Next.js, like `/health`
  and `/metrics`. So `proxy.ts` never sees it, and it shares the same
  `prom-client` registry as `/metrics`. A Next.js route handler could get its
  own bundled copy of `prom-client`, and its numbers would never reach
  `/metrics`.
- The handler logic lives in its own `.mjs` module under `utils/server/`,
  with **no Next.js imports**. `server.mjs` only calls it. So the handler can
  later move to its own small container with no code change (section 7).
- Answers `204` with no body. Bad input also gets `204`, with nothing stored
  and no error detail, so the endpoint tells an attacker nothing. A counter
  (`speed_metrics_rejected_total{reason}`) records what was dropped.

**Checks (drop the point or the batch if any fails)**

- Method is `POST`, and the body is at most 16 KB.
- At most 20 points per batch.
- Metric is one of `TTFB`, `FCP`, `LCP`, `INP`, `CLS`.
- Value is a finite number: times from 0 to 60,000 ms, CLS from 0 to 10.
- Navigation type is one of a fixed list.
- The User-Agent is not a known bot. Use a small list in the handler module.
  Do not import from `proxy.ts`, which is a protected file.
- The route is worked out with the existing `normalizeRoute()` in
  `utils/server/httpObservability.mjs`. If it returns `null` or
  `__unmatched__`, keep the point but use the route `__unmatched__`. So the
  route label can only hold values from that function. The builder checks
  that `normalizeRoute()` knows every page that exists in
  `app/(client)/[lang]/` today. A missing page is added to that function
  as part of this work, not left as `__unmatched__`.

**Enrichment on the server**

- **country**: the `cf-ipcountry` header. `proxy.ts` uses the same header.
  Unknown or missing → `XX`.
- **device**: `mobile` if the User-Agent matches a mobile pattern
  (`Mobi|Android|iPhone|iPod`), else `desktop`.
- **environment**: the same env label `httpObservability.mjs` uses
  (`APP_ENV`, and so on).
- **version**: `NEXT_PUBLIC_APP_VERSION` if set.

**Personal-data rules**

- Never store the IP address, cookies, user id or the query string.
- Paths under `/:locale/settings/...` and
  `/:locale/sellerProfile/sellerDashboard/...` hold order ids and seller ids.
  For those, store the route template as the path, not the real path.
- Selectors are cut to 200 characters.

### 5.4 Prometheus part

One histogram per metric, because each metric needs its own buckets:

| Metric name | Unit | Bucket edges (must include the two score points) |
|---|---|---|
| `web_vital_ttfb_seconds` | s | 0.1, 0.2, 0.4, 0.6, **0.8**, 1, 1.4, **1.8**, 2.5, 4, 6, 10 |
| `web_vital_fcp_seconds` | s | 0.4, 0.8, 1.2, 1.5, **1.8**, 2.2, 2.6, **3**, 4, 6, 10, 20 |
| `web_vital_lcp_seconds` | s | 0.5, 1, 1.5, 2, **2.5**, 3, 3.5, **4**, 5, 6, 8, 10, 20 |
| `web_vital_inp_seconds` | s | 0.05, 0.1, 0.15, **0.2**, 0.3, 0.4, **0.5**, 0.75, 1, 2, 5 |
| `web_vital_cls` | none | 0.01, 0.05, **0.1**, 0.15, 0.2, **0.25**, 0.4, 0.6, 1, 2 |

- The browser sends milliseconds. The handler divides by 1,000 before it
  records a time histogram (Prometheus base unit is seconds). Loki keeps the
  value in milliseconds, as the browser sent it, with the unit in the field
  name (`value_ms`, or `value` for CLS).
- Labels: `route`, `device`, `navigation`. **Not** country, path, selector or
  version, because those have too many values.
- The environment already comes from the Prometheus target labels
  (`observability/prometheus/targets/trydos-storefront.json`).
- Deploy version: a separate gauge, `storefront_build_info{version} 1`. Grafana
  uses it to draw deploy markers on charts. This avoids a new set of series
  for each deploy.
- Bucket edges on the score points make the colour (green, orange, red)
  exact. The P75 number is estimated inside a bucket.
- Native histograms are not an option: `prom-client` 15.1.3 (the app's
  metrics library) cannot expose them, whatever the server's Prometheus
  supports. We use classic histograms.
- About 8,000 series in total, the same at any traffic level.

**RES in PromQL.** The score of a P75 value `x` uses the log-normal curve,
with the normal function replaced by the standard logistic estimate
(error under 1 point):

```
m     = ln(score-50 value)
sigma = (ln(score-50 value) - ln(score-90 value)) / 1.2816
score = 100 / (1 + exp(1.702 * (ln(x) - m) / sigma))
RES   = 0.15*FCP + 0.30*LCP + 0.30*INP + 0.25*CLS   (each a score)
```

`x` is `histogram_quantile(0.75, sum by (le) (rate(<metric>_bucket[$__range])))`,
with the dashboard filters added. The builder may move these into Prometheus
recording rules if panels are slow.

### 5.5 Loki part (raw points)

- For each accepted point, if a random number is below `SPEED_METRICS_RAW_SAMPLE_RATE`
  (server env, default `1`), the raw sink writes one JSON line to stdout:
  `event: "web_vital"`, metric, value, route, path, selector, inp event type,
  navigation, device, country, network type, environment, version,
  `sample_rate`.
- The existing log shipper sends it to Loki with the existing container labels
  (`service`, `stack`, `env`, `role`). **Add no new Loki labels.** Grafana
  filters with `| json | event="web_vital"`.
- All raw writes go through **one sink module** with one function
  (`writeRawPoint(point)`). Moving the raw store to ClickHouse later changes
  only that module.
- Tables built from Loki show counts × `1 / sample_rate`, so counts stay right
  when sampling is on.

### 5.6 Grafana dashboard

- Stored in the repo as JSON under `observability/grafana/`, imported into
  the server's Grafana.
- Variables: environment, device, navigation, route, time range.
- Panels:
  1. RES over time, with deploy markers (Prometheus)
  2. one panel per metric: P75 over time, P90 / P95 / P99 as extra series,
     coloured by score (Prometheus)
  3. route table: route, P75, score, data points (Prometheus)
  4. path table: path, P75, data points (Loki, `quantile_over_time ... | unwrap value`)
  5. selector table for LCP, INP, CLS (Loki)
  6. world map, Geomap panel, P75 and data points per country (Loki)
- Alerts (optional, same alert email group as the server metrics): for
  example, LCP P75 over 4 s for 30 minutes on a route with enough traffic.

### 5.7 Server and docs changes

- `docs/server-deploy.md`: add the `/vitals` notes:
  - nginx passes it to the app
  - add an nginx `limit_req` rule for `/vitals` (per IP)
  - list the two new env values
- `.env.example`: add `NEXT_PUBLIC_SPEED_METRICS_ENDPOINT`,
  `NEXT_PUBLIC_SPEED_METRICS_SAMPLE_RATE` and `SPEED_METRICS_RAW_SAMPLE_RATE`.

### 5.8 Tests

Unit suite (`tests/`, Vitest), following `docs/claude/testing-rules.md`:

- the handler drops each kind of bad input (one test per check), and stores
  nothing for it
- route comes only from `normalizeRoute()`, never from the body
- private paths are stored as the route template
- country and device enrichment, including missing headers
- each metric lands in its own histogram with the right labels
- the raw sink is called for 1 in N points (seeded random)
- the RES formula in a small helper gives 90 at the score-90 value and 50 at
  the score-50 value (± 1)

No browser (e2e) test. Staging is not the place to check speed numbers.

## 6. Constraints

- `proxy.ts`, `next.config.ts`, `instrumentation*.ts` are protected paths.
  **This design changes none of them.**
- `server.mjs` only runs in Docker. Vercel ignores it, so `/vitals` does not
  exist on Vercel. The env switch in 5.2 handles that.
- No user-visible text is added, so no translation keys are needed.
- Do not name new things after a technology (repo rule). Names in this doc
  use "speed metrics" and "web vital".

## 7. Scale plan (millions of users)

Estimate at 1M users a day: about 20M points a day, about 450 requests/s at
peak, about 7 GB of raw text a day.

| Risk | What breaks | Built in from day one | Later step |
|---|---|---|---|
| Loki raw volume | 30-day path / element / country tables time out | raw sample rate, single sink module | move the raw sink to ClickHouse |
| Endpoint inside the render process | beacons take CPU from page rendering | handler has no Next.js imports | run it as its own container, change one nginx `location` |
| Fake or flooding data | fake numbers, full disk | checks, route only from server, nginx rate limit | Cloudflare rule for `/vitals` |
| Several app containers | Prometheus target file has one address | none | service discovery for all storefront metrics |

**When to act (suggested signals):**

- Loki: raw lines go above 5M a day, or the 7-day path table takes over 10 s.
  Then lower the raw sample rate first, and plan ClickHouse next.
- Endpoint: `/vitals` rises above about 10% of the app's CPU. Then move it to
  its own container.

## 8. What the staging server really has (checked 2026-11-29, read-only)

Checked over SSH as `frontenddev` on `ramaaz-stg-apps-01` (10.70.10.30).

- The storefront runs in **rootless Docker** under `frontenddev`
  (`~/.local/share/docker`). The other company apps run in other Docker
  runtimes on the same host.
- Prometheus, Loki and Grafana run on a separate host,
  `ramaaz-stg-monitor-01` (10.70.10.10). That Prometheus scrapes
  `node_exporter` on 10.70.10.30:9100.
- Grafana Alloy on the app host **only ships logs**. Its parts are
  `discovery.file` → `loki.source.file` → `loki.process` → `loki.write`.
  It has no metrics scrape and no remote write.
- Loki is version 3.7.0. Its settings: `retention_period: 1w`,
  `max_query_lookback: 1w`, `max_query_length: 30d1h`, `ingestion_rate_mb: 4`.

**What this means**

1. **Storefront logs do not reach Loki today.** Alloy's target list
   (`/var/lib/alloy/data/targets.json`) holds containers from the `host`,
   `inventory` and `social` runtimes only. `trydos-storefront` is not in
   it, and Loki has no `trydos-storefront` service.
2. **Nothing scrapes the storefront's `/metrics` today.**
   `docker-compose.yml` binds port 3000 to `127.0.0.1`, so the Prometheus
   on the monitor host cannot reach it. Alloy does not scrape it either. The
   target file `observability/prometheus/targets/trydos-storefront.json`
   (`host.docker.internal:3000`) only works if Prometheus runs on the same
   host, and it does not.
3. **Loki keeps 7 days.** So the path, element and country tables can show
   24 h and 7 d, but not 30 d.
4. Prometheus retention is still unknown. Port 9090 on the monitor host does
   not answer from the app host.

These four facts also affect the server metrics that already exist
(`http_request_duration_seconds` and the structured logs). They are not
specific to this feature.

## 9. Ops prerequisites (outside this repo)

The code in this design can be built and unit-tested without these. But no
data reaches Grafana until ops does items 1 and 2.

1. **Ship storefront logs.** Add the `frontenddev` rootless Docker log
   folder to Alloy's targets, with labels `service=trydos-storefront`,
   `project=trydos-storefront`, `environment=staging`,
   `server=ramaaz-stg-apps-01`.
2. **Scrape storefront metrics.** One of:
   - (a) Alloy on the app host scrapes `127.0.0.1:3000/metrics` and remote
     writes to the central Prometheus. This needs the remote-write receiver
     on Prometheus. Port 3000 stays private.
   - (b) Bind the metrics port to the private address 10.70.10.30 and add a
     scrape target on the monitor host. The firewall must allow only the
     monitor host.
   Ops chooses. After that, fix `docs/server-deploy.md` and the target file
   in this repo to match.
3. **Retention for 30-day views.** Loki: 31 days instead of 7. Prometheus:
   at least 31 days (its default is 15). Both are shared settings.

## 10. Open items for the owner or ops

1. The 30-day view depends on ops item 3. Until then, the Loki tables are
   limited to 7 days.
2. **Grafana access.** Who can see the dashboard, and where it is imported.

## 11. Left to the builder

- File and function names inside `utils/server/` and the client component.
- The exact bot list and mobile pattern.
- Grafana panel layout and colours.
- Whether RES is computed in panels or in recording rules.
