# Storefront observability: brief for the ops team

The storefront (`trydos-storefront`) is moving from Vercel to our staging
server, `ramaaz-stg-apps-01` (10.70.10.30). We want its numbers and logs in the
monitoring stack that the other company apps already use. That stack runs on
`ramaaz-stg-monitor-01` (10.70.10.10): Prometheus, Loki and Grafana.

This file has two parts:

1. **Real-user speed metrics (web vitals).** How fast pages load for real
   shoppers.
2. **Request logs.** Which API calls fail for our clients, and what answer
   the clients got.

Each part says what the frontend team builds and what we need from ops.
Section 2 reuses two ops tasks from section 1, so ops does each task once.

---

## 1. Real-user speed metrics (web vitals)

### Why

On Vercel we used **Vercel Speed Insights**. The shopper's browser measures
how fast each page loads and sends the numbers to Vercel. On our own server,
Speed Insights stops working. So we build the same thing ourselves, on
Prometheus and Grafana.

### What the browser measures

Google's 5 standard "web vitals":

| Metric | What it measures | Good | Bad |
|---|---|---|---|
| TTFB | time until the first byte from the server | ≤ 0.8 s | > 1.8 s |
| FCP | time until the first text or image shows | ≤ 1.8 s | > 3 s |
| LCP | time until the biggest element shows | ≤ 2.5 s | > 4 s |
| INP | delay after a tap or click | ≤ 200 ms | > 500 ms |
| CLS | how much the page jumps while it loads (no unit) | ≤ 0.1 | > 0.25 |

Grafana combines them into one **score from 0 to 100**, the same formula as
Vercel. 90–100 is green, 50–89 is orange, 0–49 is red.

### How the data flows

```
shopper's browser
   │  POST /vitals   (small JSON batch, sent in the background)
   ▼
Cloudflare ──► nginx ──► storefront container (server.mjs)
                              │  checks the data, adds country + device
                              ▼
                          GET /metrics   (Prometheus text format)
                              │
                              ▼
                 Prometheus (monitor host) ──► Grafana dashboard
```

### What the frontend team builds (in the repo)

- **A small browser script (about 3 KB).** It uses Google's `web-vitals`
  library. It sends 3 to 5 numbers per visit with `navigator.sendBeacon`.
- **A new address: `POST /vitals`.** `server.mjs` handles it before Next.js,
  next to `/health` and `/metrics`. It always answers `204` with no body.
  - It accepts only the 5 known metrics and sane values.
  - It limits the body to 16 KB and 20 points.
  - It ignores bots.
  - It limits each visitor IP to 40 calls at once, refilled at 20 a second.
    Over the limit it still answers `204` and records nothing. The visitor IP
    is `CF-Connecting-IP` only when nginx got the call from a Cloudflare edge.
  - It adds the **country** from the `cf-ipcountry` header and the **device**
    (mobile / desktop) from the User-Agent.
  - It stores **no personal data**: no IP, no cookie, no user id, no URL. The
    rate limit keeps recent IPs in memory only (at most 10,000), never in a
    metric or a log.
- **New histograms on the existing `/metrics`:**
  - `web_vital_*{country, device}`: for the score by country and device
  - `web_vital_route_*{route, device}`: for the score by page
  - Total: about **11,000 series**. This number stays the same at any
    traffic level, because the labels have fixed values.
- **A Grafana dashboard** as a JSON file in the repo:
  `observability/grafana/speed-insights.json`. Views: overall score over time,
  score by country (table and world map), mobile vs desktop, score by page.
- **New settings in `.env.server`:**
  - `NEXT_PUBLIC_SPEED_METRICS_ENDPOINT=/vitals`
  - `NEXT_PUBLIC_SPEED_METRICS_SAMPLE_RATE=1`: the share of visits that send
    data (1 = all, 0.5 = half)

Full design: `docs/superpowers/specs/2026-11-29-speed-insights-design.md`.
A plain-language version: `docs/speed-insights-explained.md`.

### What we need from ops

**Ops task A: let Prometheus read the storefront's `/metrics`.**

We checked the servers on 2026-11-29. Nothing scrapes the storefront today.
The container port listens on `127.0.0.1:3000` only, and Prometheus runs on a
different host. Please pick one option:

- **Option 1 (our preference):** Grafana Alloy on the app host scrapes
  `http://127.0.0.1:3000/metrics` and uses remote write to send the data to
  the central Prometheus. Prometheus needs the remote-write receiver turned
  on. Port 3000 stays private.
- **Option 2:** bind the port to the private address `10.70.10.30`. Allow only
  the monitor host in the firewall. Add a scrape target on the monitor host.

After you choose, tell us. We will update `docs/server-deploy.md` and
`observability/prometheus/targets/trydos-storefront.json` to match.

**Ops task B: keep Prometheus data for 31 days.**

The dashboard has a 30-day view, like Vercel. The Prometheus default
retention is 15 days. This setting is shared by every project on the monitor
host, so it needs your agreement.

**Ops task C: nginx settings for `/vitals`.**

- Pass `POST /vitals` to the storefront, like every other path.
- No `limit_req` is needed: the app limits `/vitals` per visitor IP itself
  (`utils/server/speedMetrics.mjs`). A `limit_req` on `$binary_remote_addr`
  would be wrong here: behind Cloudflare that is the edge IP, so many real
  visitors would share one limit.
- Keep `/metrics` blocked from the internet (`deny all`), as in
  `docs/server-deploy.md`.

**Ops task D: give the dashboard a home.**

Tell us which Grafana folder to use and who can see it. We give you the JSON
file to import.

---

## 2. Request logs: which client API calls fail, and what they got back

### Why

Every API call from the shopper's browser goes through one address in our
app: **`/api/proxy`**. The proxy adds the shopper's token and forwards the call
to the right backend: market (core or gateway), chat, stories, comments,
wallet or search.

When a client says "it failed", we need to answer three questions:

- Which backend endpoint failed?
- What did the client send, and what answer did they get?
- Is it one shopper, or everybody?

Today we cannot answer these questions on our own server, because the logs
do not reach Loki.

### What already exists in the code

- **One JSON log line for every backend call** (`reqLogger/index.ts`). Fields:

  | Field | Example |
  |---|---|
  | `target_service` | `market`, `chat`, `wallet` … |
  | `backend` | `core` or `gateway` (market only) |
  | `http_method`, `path` | `POST`, `/cart/add` |
  | `status_code` | `500` |
  | `duration_ms` | `812` |
  | `user_id` | `422`, or `-` for a guest |
  | `request_id` | joins all lines of one request |
  | `error_message` | when the call never reached the backend |
  | `request_body`, `response_body` | **only when the call failed** (status ≥ 400) |

- **Secrets are removed before the line is written.** Tokens, passwords,
  one-time codes and IP addresses become `[redacted]`.
- **One access log line for every incoming request** (`server.mjs`), with the
  same `request_id`.
- **`X-Request-ID` header on every response.** A client or a mobile developer
  can give us this ID, and we find the exact request in Grafana.
- `level` is `error` for status ≥ 500 or a network error, `warn` for 4xx, and
  `info` for the rest.

Example line (shortened):

```json
{"timestamp":"2026-11-30T10:15:02.120Z","level":"error","message":"backend request completed",
 "service":"trydos-storefront","env":"staging","target_service":"market","backend":"core",
 "http_method":"POST","path":"/cart/add","status_code":500,"duration_ms":812,
 "user_id":"422","request_id":"6f1c…","response_body":{"message":"…"}}
```

### What the frontend team does

1. **Turn the logs on.** Set these values in `.env.server` and restart the
   container:

   ```
   APP_ENV=staging
   LOG_FORMAT=json
   REQ_LOG=1
   ```

   We keep `REQ_LOG_BODY` off. With it off, bodies are logged only for failed
   calls. Logging every body would fill Loki with personal data.

2. **Add backend-call metrics to `/metrics`.** Today Prometheus sees every
   proxy call as one route, `/api/proxy`. So it cannot show which backend
   endpoint fails. We will add:

   - `backend_requests_total{target_service, backend, path, status}`
   - `backend_request_duration_seconds{target_service, backend, path, status}`

   `path` is a **template** (`/product/:id`), never the raw path. So the
   number of series has a fixed upper limit. We will measure that number and
   send it to you before release.

3. **A Grafana "Requests" dashboard** as a JSON file in the repo. Filters at
   the top: service, backend, status, path, user id. Panels:
   - error rate per backend and per endpoint (Prometheus)
   - p95 latency per backend (Prometheus)
   - table of the endpoints that fail most (Loki)
   - log panel with the failed calls and their response bodies (Loki)

4. **Alert rules** (optional): for example, "market 5xx rate above 5% for 5
   minutes". They go to the same alert channel as the other server alerts.

### What we need from ops

**Ops task E: ship the storefront logs to Loki.**

We checked on 2026-11-29. Alloy's target list
(`/var/lib/alloy/data/targets.json`) has containers from the `host`,
`inventory` and `social` Docker runtimes only. The storefront runs in
**rootless Docker** under the `frontenddev` user. Its log files are in that
user's Docker folder, `~frontenddev/.local/share/docker/containers/`. So
Loki has no storefront logs today.

Please add that folder to Alloy, with these labels:

```
service=trydos-storefront
project=trydos-storefront
environment=staging
server=ramaaz-stg-apps-01
```

Please also parse the Docker `json-file` wrapper, so Loki gets our JSON line
as the log line. Please do **not** turn `path`, `user_id` or `request_id`
into Loki labels. They have too many values, and Loki gets slow. Grafana
reads them with `| json`.

**Ops task A (same as section 1)** also makes the new backend-call metrics
reach Prometheus. No extra work is needed.

**Ops task F: nginx access log in JSON, with the same request ID.**

nginx sees things the app cannot see: calls that nginx itself rejects (rate
limit, 502, timeout) and the real client IP. Please:

- Generate one ID per request and pass it to the app. Then the nginx line and
  the app lines share one `request_id`:

  ```nginx
  proxy_set_header X-Request-ID $request_id;
  ```

- Write the storefront access log as JSON, and ship it to Loki with the same
  labels and an extra `source=nginx` label:

  ```nginx
  log_format storefront_json escape=json
    '{"time":"$time_iso8601","request_id":"$request_id",'
    '"client_ip":"$remote_addr","method":"$request_method",'
    '"path":"$uri","status":$status,"bytes":$body_bytes_sent,'
    '"duration_s":$request_time,"upstream_s":"$upstream_response_time",'
    '"user_agent":"$http_user_agent","country":"$http_cf_ipcountry"}';
  access_log /var/log/nginx/trydos-storefront.access.log storefront_json;
  ```

  `$uri` has no query string. So search words and ids in the query do not
  reach the log.

**Ops task G: retention and access for request logs.**

- Loki keeps 7 days today (`retention_period: 1w`). 7 days is enough for
  request logs. Please do not raise it for this data only.
- A failed response body can hold a shopper's name, address or phone number.
  Please limit the Loki data source in Grafana to the developers and ops who
  need it.
- Volume: the Loki ingestion limit is 4 MB/s (`ingestion_rate_mb: 4`). Most
  lines are about 0.5 KB. A failed call with bodies can be up to about 30 KB.
  Staging traffic stays far below the limit. We will check the real volume
  in the first week and tell you.

### How we will use it (for reference)

Example LogQL queries for the Grafana Explore page. Alloy labels the app lines
`container="trydos-storefront"` (`service="storefront"`), and the nginx lines
`job="nginx"`, `service="trydos-storefront"`:

```logql
# Every failed backend call, with the answer the client got
{container="trydos-storefront"} | json | message="backend request completed" | status_code >= 400

# Which endpoints fail most in the last hour
sum by (target_service, path, status_code) (
  count_over_time({container="trydos-storefront"} | json | message="backend request completed" | status_code >= 400 [1h])
)

# All failed calls for one shopper
{container="trydos-storefront"} | json | user_id="422" | status_code >= 400

# Every line of one request (nginx + app)
{service=~"storefront|trydos-storefront"} |= "<request_id>"
```

---

## Summary of ops tasks

| Task | Part | What | Who decides |
|---|---|---|---|
| A | 1 and 2 | Prometheus reads the storefront's `/metrics` (Alloy remote write, or a private port) | ops |
| B | 1 | Prometheus retention 31 days | ops (shared setting) |
| C | 1 | nginx: pass `/vitals`, keep `/metrics` blocked (the app rate limits `/vitals`) | ops |
| D | 1 and 2 | Grafana folder and access for the 2 dashboards | ops + frontend |
| E | 2 | Alloy ships the `frontenddev` rootless Docker logs to Loki | ops |
| F | 2 | nginx: JSON access log + `X-Request-ID $request_id` | ops |
| G | 2 | Loki access limited; volume check after one week | ops + frontend |

Questions go to the frontend team.
