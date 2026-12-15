# Benchmark

A local, reproducible measurement of how Vantage performs with a realistic ledger. These are
the numbers from one run on one machine, not guarantees.

## How to run it

```sh
npm run db:up
npm run benchmark
```

`npm run benchmark` builds the app, starts it with `next start` on `127.0.0.1:4311` against
the **test** database (which it empties first), and runs `tests/benchmark/benchmark.spec.ts`:

1. Signs in as the test owner and imports a deterministic synthetic statement of 10 000
   rows covering two years (fixed seed, fabricated merchants) through the real preview
   and commit endpoints.
2. Times each case over HTTP from the same machine, measuring until the whole response
   body has arrived. Most cases run 3 untimed warm-up requests, then 30 timed ones; the
   two exports run 1 warm-up and 5 timed.
3. Writes `benchmark-results/latest.json` (not committed) and prints the table below.

## Machine

| Item       | Value                                                     |
| ---------- | --------------------------------------------------------- |
| CPU        | 13th Gen Intel Core i5-1335U (10 cores, 12 threads)       |
| Memory     | 8 GiB                                                     |
| OS         | Windows 11 (10.0.26300), x64                              |
| Node.js    | 24.18.0                                                   |
| PostgreSQL | 16.16 in Docker 29.10.1 (Linux containers on WSL 2)       |
| App        | Production build (`next build`, `next start`), one worker |

The laptop was on mains power with other applications running. A `next dev` server
was running idle on port 4310 at the same time.

## Results (run of 15 December 2026)

| Case                                 | Runs | p50 ms | p95 ms | Max ms |
| ------------------------------------ | ---: | -----: | -----: | -----: |
| Import preview, 10 000 rows          |    5 |    287 |    333 |    333 |
| Import commit, 10 000 rows           |    1 |  7 039 |  7 039 |  7 039 |
| Month summary with 6-month trend     |   30 |     63 |    131 |    150 |
| Transactions, first page of 50       |   30 |     28 |     55 |    106 |
| Transactions, month filter           |   30 |     26 |     33 |     47 |
| Transactions, text search            |   30 |     33 |     40 |     42 |
| Budgets for a month                  |   30 |     37 |     62 |     63 |
| Forecast, 90 days                    |   30 |    153 |    194 |    217 |
| Overview page (server-rendered HTML) |   30 |    207 |    342 |    358 |
| Transactions page (server-rendered)  |   30 |     49 |     80 |    110 |
| Export, everything as JSON (5.1 MB)  |    5 |    807 |  4 515 |  4 515 |
| Export, transactions as CSV (1.3 MB) |    5 |    291 |    479 |    479 |

With five runs, p95 is the slowest run.

## Reading the numbers

- Everyday screens and API reads with 10 000 transactions answer within about 0.35 s at
  p95 on this laptop. The overview is the slowest page because it computes the month
  summary, budgets and a 30-day projection on every request.
- A 10 000-row import commits in about 7 s. It runs in one database transaction that
  fingerprints, de-duplicates, categorises and inserts every row and its split, so it
  either completes or leaves nothing behind. Typical monthly statements are a few hundred
  rows.
- The JSON export builds the whole archive in memory before sending it. One of the five
  timed runs took 4.5 s while the others took under 1 s, so its p95 is not stable on this
  machine; the size is the main cost. Streaming the export is a possible later
  improvement and is not needed at this scale.
- Numbers on another machine will differ. Run the benchmark there instead of comparing
  across hardware.
