# Development status

Last updated 2026-12-15. Current milestone: **M7, budgets and overview**.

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
| M7  | Budgets and overview                       | in progress |
| M8  | Forecast                                   | planned     |
| M9  | Export, deletion, privacy                  | planned     |
| M10 | End-to-end, accessibility, security review | planned     |
| M11 | Documentation and release                  | planned     |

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

## Test results

Last full run on 2026-12-15:

| Suite                  | Command                    | Result                                                           |
| ---------------------- | -------------------------- | ---------------------------------------------------------------- |
| Unit and property      | `npm test`                 | 173 passed, 0 failed (22 files)                                  |
| Integration (Postgres) | `npm run test:integration` | 50 passed, 0 failed (auth, import, transactions, rules)          |
| End to end with axe    | `npm run test:e2e`         | 57 passed, 0 failed (the 50 integration tests plus 7 in-browser) |

## What remains

Budgets and the overview (M7), the forecast screen (M8), export, deletion and the privacy
page (M9), the full end-to-end and accessibility pass with the security review and
benchmark (M10), and the release documentation (M11).

## Blockers and open items

- None blocking. The GitHub CLI is not installed on the development machine; CI status
  is read through the public GitHub REST API instead.
