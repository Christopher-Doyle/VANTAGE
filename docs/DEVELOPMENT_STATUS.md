# Development status

Last updated 2026-12-15. Current milestone: **M11, release of 1.0.0**.

Status vocabulary: _implemented_ means code exists; _tested_ means automated tests
pass; _verified_ means it was exercised end to end in the running app.

## Environment

| Tool           | Version                                   |
| -------------- | ----------------------------------------- |
| OS             | Windows 11 Home (build 26300)             |
| Node.js        | 24.18.0                                   |
| npm            | 11.16.0                                   |
| Git            | 2.56.1.windows.2                          |
| Docker Engine  | 29.10.1                                   |
| Docker Compose | v5.8.1                                    |
| psql           | not installed (PostgreSQL runs in Docker) |
| GitHub CLI     | not installed                             |

## Milestones

| #   | Milestone                                  | State       |
| --- | ------------------------------------------ | ----------- |
| M0  | Foundations, toolchain, CI skeleton        | done        |
| M1  | Design system and app shell                | done        |
| M2  | Schema, migrations, seed, health endpoints | done        |
| M3  | Authentication and demo session            | done        |
| M4  | Domain logic                               | done        |
| M5  | CSV import                                 | done        |
| M6  | Transactions and categorisation rules      | done        |
| M7  | Budgets and overview                       | done        |
| M8  | Forecast                                   | done        |
| M9  | Export, deletion, privacy                  | done        |
| M10 | End-to-end, accessibility, security review | done        |
| M11 | Documentation and release                  | in progress |

## What works

Verified end to end in the running app with demo data and in the automated browser tests:

- Owner first-run setup, sign-in and sign-out; the synthetic demo entry with its badge on
  every screen size.
- CSV import in five steps with automatic column mapping, live sample values, inline row
  errors, duplicate review and an idempotent, all-or-nothing commit. Confirmed mappings are
  remembered per file layout.
- The transactions ledger with search, money in/out/transfer and category filters, cursor
  paging and a categorise drawer that recategorises or splits with a live remaining meter
  and conflict recovery.
- Categorisation rules in Settings: add, edit, pause, reorder, delete and apply to existing
  transactions without touching manual choices or splits.
- The overview: net cash flow for the month against the month before, how far the
  imported data goes, six months of money in and out with a table view, spending ranked
  by category, the budgets most at risk and a list of what needs attention.
- Budgets for every expense category: set, change, copy last month and remove, with
  carry-over of unspent money, warning at 80% and conflict recovery. The demo shows the
  same screens read-only.
- The forecast: a 30, 60 or 90-day fan chart labelled as a projection, scenario sliders
  for money in, all spending and single categories, every assumption with its source,
  recurring items on their due dates, saved runs for the owner, and designed screens for
  no history and under 30 days. The overview shows the next 30 days as a mini fan chart.
- Settings: a summary of each account, export of everything as JSON or CSV (the demo may
  export its own synthetic data), the privacy facts, and owner-only deletion of all data
  behind a typed phrase and the password.
- Hardening from the security review: Host allow-list with a 421 refusal, a throttle that
  counts attempts under a lock, formula neutralising inside CSV cells, a demo database that
  can never be the owner database, and pruning of old activity.
- Accessibility: axe reports no serious or critical issues on every screen, in both themes,
  at desktop and phone sizes; the import works by keyboard alone.

## Test results

Last full run on 2026-12-15:

| Suite                  | Command                      | Result                                                                              |
| ---------------------- | ---------------------------- | ----------------------------------------------------------------------------------- |
| Unit and property      | `npm test`                   | 190 passed, 0 failed (24 files)                                                     |
| Integration (Postgres) | `npm run test:integration`   | 75 passed, 0 failed (auth, import, transactions, rules, budgets, forecasts, data)   |
| End to end with axe    | `npm run test:e2e`           | 98 passed, 0 failed (the 75 integration tests plus 23 in-browser)                   |
| Clean clone            | fresh `git clone` + `npm ci` | format, lint, typecheck, unit tests, `npm audit` (0 vulnerabilities) and build pass |

Benchmark figures for 10 000 imported rows are in [benchmark.md](benchmark.md).

## What remains

Tagging v1.0.0 and publishing the GitHub release. Known limits and the roadmap are listed in
the [README](../README.md#limitations).

## Blockers and open items

- None blocking. The GitHub CLI is not installed on the development machine; CI status
  is read through the public GitHub REST API instead, and the GitHub release is created by
  the repository owner from the v1.0.0 tag.
- `.env.example` does not yet list `PUBLIC_ORIGIN`; the variable is documented in the
  README configuration table.
