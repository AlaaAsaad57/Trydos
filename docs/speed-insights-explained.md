# How Fast Is Trydos, Really? Measuring Speed on Our Own Server

> **In one sentence:** when we leave Vercel, we lose the screen that tells us
> how fast Trydos feels to real shoppers. This document explains how we will
> build our own version, step by step, with no expert knowledge needed.

---

## Why you should care

A shopper in Damascus taps a product. The photo takes 5 seconds to appear.
They leave. We never find out why, because nobody told us the page was slow.

Today, **Vercel Speed Insights** tells us. It shows a score from 0 to 100,
which pages are slow, and which countries suffer most. Our team pays for the
Plus version of it.

**The problem:** Speed Insights only works while the app runs on Vercel. The
day we move to our own server, the score stops, and we can no longer see how fast the shop is for real people.

**The plan:** build the same score on our own server, using tools the
company already runs.

---

## Part 1 — What exactly do we measure?

Every time a real person opens a page, their browser can measure five
numbers. Google defined them, and every serious website tracks them.

| Name | The question it answers | Good | Bad |
|---|---|---|---|
| **TTFB** — Time to First Byte | How long until our server starts to answer? | under 0.8 s | over 1.8 s |
| **FCP** — First Contentful Paint | How long until the shopper sees *anything*? | under 1.8 s | over 3 s |
| **LCP** — Largest Contentful Paint | How long until the main thing (usually the big product photo) is visible? | under 2.5 s | over 4 s |
| **INP** — Interaction to Next Paint | After a tap, how long until the screen reacts? | under 0.2 s | over 0.5 s |
| **CLS** — Cumulative Layout Shift | How much does the page jump around while loading? | under 0.1 | over 0.25 |

### From five numbers to one score

Vercel turns four of these numbers into **one score from 0 to 100**:

| Metric | Weight in the score |
|---|---|
| LCP | 30% |
| INP | 30% |
| CLS | 25% |
| FCP | 15% |

TTFB is shown on its own, but it does not count in the score.

The colours are simple:

- 🟢 **90–100** — good
- 🟠 **50–89** — needs work
- 🔴 **0–49** — poor

We will compute **exactly the same score**, with the same weights and the
same colours. So the numbers you know from Vercel stay comparable.

### Why "P75" and not the average?

Averages hide slow visits. If 9 shoppers wait 1 second and 1 shopper waits 20
seconds, the average says "3 seconds". That one shopper is invisible.

**P75** means: *75% of visits were faster than this number.* It is the
standard Google and Vercel both use. If our LCP P75 is 2.4 s, three out of
four shoppers saw the main photo within 2.4 seconds.

---

## Part 2 — Meet the tools

Three tools are involved. Your company already runs all of them on a
central monitoring server. We are not installing anything new.

### 📊 Prometheus — the database for numbers

Prometheus stores **numbers over time**. Think of rows like:
*"10:00 — 310 fast visits, 70 slow visits"*.

What makes it special:

- **It collects the numbers itself.** Every 15 to 60 seconds, Prometheus
  calls one web address on our app, `/metrics`. Our app answers with its
  current numbers as plain text. This call is named a **scrape**.
- **It counts in buckets.** Our app does not keep every single
  measurement. It only counts how many visits fall into each range:

  ```
  LCP under 1.0 s   →  120 visits
  LCP under 2.5 s   →  310 visits
  LCP under 4.0 s   →  380 visits
  all visits        →  400 visits
  ```

  From these counts, Prometheus calculates P75, and from P75, we get the
  score. Here, 310 of 400 visits (77%) were under 2.5 s, so P75 is just
  under 2.5 s, which is green.

- **Labels split the counts into groups.** Each count carries tags, such as
  `country="SY"` and `device="mobile"`. That is how we get a score *per
  country* and *per device* with no extra work.
- **The size never explodes.** Whether 1,000 or 10 million people visit,
  Prometheus stores the same number of counters. Only the numbers inside
  get bigger. This is why it suits a fast-growing shop.
- **Retention** is how many days Prometheus keeps old data. The default is
  15 days. For a 30-day view, we need 31.

### 📈 Grafana — the screen you actually look at

Grafana is a website that reads from Prometheus and draws charts, tables
and maps. It can also **email the team** when something goes wrong, for
example: *"LCP has been above 4 seconds for 30 minutes."*

The company already runs Grafana. We only add one new dashboard to it.

### 📜 Loki — the database for text logs (we skip it, for now)

Loki stores **log lines**: text messages the app writes, such as
*"request to /products took 300 ms"*. It is great for searching what
happened, line by line.

We first planned to use Loki for very detailed tables: which exact page
and which exact HTML element was slow. You chose a simpler goal (the
overall score, per country, per device), and Prometheus covers all of it.
**So this feature does not need Loki.**

---

## Part 3 — The journey of one measurement

```
 THE SHOPPER'S PHONE             OUR APP (storefront)              CENTRAL MONITORING SERVER
 ───────────────────             ────────────────────              ─────────────────────────

 1. Measures the 5 numbers
    while the page loads
            │
            ▼
 2. Sends them quietly      ──►  3. Checks they are real
    (the shopper notices         4. Adds country + device
    nothing)                     5. Adds +1 to the right bucket
                                            │
                                            ▼
                                 6. Shows all counts on   ◄────  7. Prometheus calls /metrics
                                    /metrics                        every 15–60 s and saves
                                                                    the counts
                                                                           │
                                                                           ▼
                                                                 8. Grafana draws the score,
                                                                    the country map, the
                                                                    mobile vs desktop view
```

---

## Part 4 — What our team builds

All of this lives in our repository. Five pieces:

1. **A tiny browser part (3–4 KB).** It measures the five numbers on each
   visit and sends them to our server, the same moments Vercel does. It
   uses Google's free `web-vitals` library, the same code Vercel's own
   script is built on.

2. **A receiving address: `POST /vitals`.** For each measurement, our
   server:
   - **checks it is real.** It accepts only known metrics and sensible
     values, keeps requests small, and ignores bots. Anyone on the internet
     can call this address, so we never accept data without checks.
   - **adds the country.** Cloudflare already tells us where the visitor
     is.
   - **adds the device.** Mobile or desktop, read from the browser's name.
   - **counts it** in the right bucket.
   - **stores nothing personal.** No IP address, no user id, no search
     words.

3. **New numbers on `/metrics`.** That address already exists in our app.
   We only add the new counts to it.

4. **A Grafana dashboard**, saved as a file in the repo, with three views:
   - 🏆 the overall score and the five vitals over time (24 h, 7 d, 30 d)
   - 🌍 the score per country, as a table and a world map
   - 📱 the score on mobile vs desktop

5. **Unit tests** for the checks, the counting and the score formula, so a
   future change cannot quietly break the numbers.

**During the move:** the Vercel copy of the app keeps using Speed
Insights. Our own server uses the new system. So there is no day without speed data.

---

## Part 5 — What the ops team must do

Only **two tasks**. You can forward this section as it is.

### Task 1 — Let Prometheus reach our `/metrics`

**The problem today:** our app's port listens only on `127.0.0.1`, which
means *"this machine only"*. Prometheus lives on another machine
(`ramaaz-stg-monitor-01`), so its call never arrives.

**Pick one fix:**

- **Option A:** the Grafana Alloy agent, which already runs on the app
  server (`ramaaz-stg-apps-01`), calls `http://127.0.0.1:3000/metrics`
  locally and forwards the numbers to the central Prometheus.
- **Option B:** open the port to the monitoring machine only (with a
  firewall rule), and add our app to Prometheus's list of addresses to
  call.

> 💡 **Bonus:** this also fixes a problem we already have. We checked the
> server on 2026-11-29: the server metrics our app *already* produces reach
> nobody today. Task 1 makes them work as well.

### Task 2 — Keep 31 days of data

Raise Prometheus retention from **15 days** (the default) to **31 days**,
so the dashboard can show a 30-day view, like Vercel.

This one setting applies to every project on that server, so the ops team
must agree to it.

---

## Part 6 — Will it survive millions of shoppers?

Yes. Here is what happens at **1 million visitors a day**:

| Question | Answer |
|---|---|
| How many measurements? | about 20 million a day |
| How busy is our receiving address? | about 90 requests per second on average, about 450 at the evening peak |
| Does Prometheus get bigger? | **No.** About 4,000 counters, whether we have 1,000 visitors or 10 million |
| Does the shopper feel it? | No. The browser sends in the background, after the page is ready |
| What if the load ever gets too high? | Two safety switches: measure only a share of visits (for example 50%), or move the receiving address to its own small server. No rewrite needed |

---

## Quick glossary

| Word | Meaning |
|---|---|
| **Web vitals** | The five speed numbers a browser can measure |
| **P75** | The value that 75% of visits were faster than |
| **Score** | One number from 0 to 100, built from four vitals |
| **Prometheus** | A database that stores numbers over time and collects them itself |
| **Scrape** | Prometheus calling `/metrics` to collect our numbers |
| **Bucket** | A counter for "how many visits fell in this range" |
| **Label** | A tag on a counter, such as country or device |
| **Retention** | How many days old data is kept |
| **Grafana** | The website that draws charts from Prometheus and sends alerts |
| **Loki** | A database for text logs. This feature does not need it |
| **Ops** | The team that runs the company servers |

---

**Next step:** once the ops team confirms Task 1, we write the
step-by-step build plan and start building.
