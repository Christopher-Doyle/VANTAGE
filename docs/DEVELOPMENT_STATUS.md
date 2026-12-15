# Development status

Last updated: 2026-12-15 · Current milestone: **M5 — CSV import**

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
| M5  | CSV import                                 | in progress |
| M6  | Transactions                               | planned     |
| M7  | Budgets and overview                       | planned     |
| M8  | Forecast                                   | planned     |
| M9  | Export, deletion, privacy                  | planned     |
| M10 | End-to-end, accessibility, security review | planned     |
| M11 | Documentation and release                  | planned     |

## Test results

| Suite                  | Command                    | Result                                          |
| ---------------------- | -------------------------- | ----------------------------------------------- |
| Unit and property      | `npm test`                 | 167 passed, 0 failed (21 files)                 |
| Integration (Postgres) | `npm run test:integration` | 16 passed, 0 failed (auth, sessions, demo, CSP) |

## Blockers and open items

- None blocking. The GitHub CLI is not installed on the development machine; CI status
  is read through the public GitHub REST API instead.
