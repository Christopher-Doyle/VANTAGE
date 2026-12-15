# Vantage

A personal finance dashboard that runs on your own computer. Import the CSV statements your
bank already gives you, see where the money went, keep budgets on track, and look at a
projection of the next one to three months whose every number you can trace.

[![CI](https://github.com/Christopher-Doyle/VANTAGE/actions/workflows/ci.yml/badge.svg)](https://github.com/Christopher-Doyle/VANTAGE/actions/workflows/ci.yml)
[![CodeQL](https://github.com/Christopher-Doyle/VANTAGE/actions/workflows/codeql.yml/badge.svg)](https://github.com/Christopher-Doyle/VANTAGE/actions/workflows/codeql.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)

![The overview in the synthetic demo: net cash flow for November 2026, six months of money in and out, spending by category and budgets](docs/screenshots/overview-dark.png)

_All screenshots show the built-in synthetic demo. No real person's data appears anywhere
in this repository._

## Why

Most budgeting apps want your bank login or your statements on their servers. Vantage keeps
everything on your machine: a Next.js app on `127.0.0.1` and PostgreSQL in Docker, with no
outbound calls, no analytics and no telemetry. You bring the data by exporting a CSV from
your bank. Nothing else gets in, and nothing gets out unless you export it.

## What it does

- **Import bank statements.** A five-step, keyboard-friendly wizard reads a CSV, detects
  columns, date format and decimal mark, shows every parsed row and any row errors with
  line numbers, and reviews possible duplicates before anything is saved. Importing is all
  or nothing, and importing the same statement twice adds nothing.
- **Transactions.** Search and filter by month, category or direction. Recategorise
  transactions or split them across categories, exact to the cent.
- **Rules.** Ordered "description contains" rules categorise new imports. Manual choices
  are never overwritten.
- **Overview.** Net cash flow for the month with its change, six months of money in and
  out, spending ranked by category, the budgets most at risk, a 30-day projection and what
  needs attention.
- **Budgets.** Monthly limits per spending category, with warning and over-budget states,
  optional carry-over of unspent money, and copying last month's limits.
- **Forecast.** A 30, 60 or 90-day fan chart labelled as a projection, not a prediction.
  The baseline comes from your own recent months, recurring items fall on their due dates,
  and what-if sliders shift income or spending. Every assumption is listed with its source.
- **Your data, your call.** Export everything as JSON or the ledger as spreadsheet-safe
  CSV, or delete everything after typing a confirmation phrase and your password.
- **A public demo** with synthetic data in its own database, marked on every screen.

Every chart has a data table, units, an accessible legend and a synthetic-data marker.
Dark and light themes are both fully designed. The layout works down to phone width, where
the sidebar becomes a drawer.

| Transactions                                                   | Forecast, light theme                                               | Overview on a phone                                          |
| -------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------ |
| ![Transactions ledger](docs/screenshots/transactions-dark.png) | ![Forecast in the light theme](docs/screenshots/forecast-light.png) | ![Overview on a phone](docs/screenshots/overview-mobile.png) |

| Budgets                                                     | Forecast with scenario controls                                        | Settings and privacy                                                | Overview, light theme                                               |
| ----------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------- |
| ![Budgets for the month](docs/screenshots/budgets-dark.png) | ![Forecast with the what-if panel](docs/screenshots/forecast-dark.png) | ![Settings, export and privacy](docs/screenshots/settings-dark.png) | ![Overview in the light theme](docs/screenshots/overview-light.png) |

## Quick start

You need Node.js 24, npm and Docker (for PostgreSQL 16).

```sh
git clone https://github.com/Christopher-Doyle/VANTAGE.git
cd VANTAGE
npm install
npm run env:init          # writes .env with a random local database password
```

**Try the synthetic demo** (one command: starts PostgreSQL, seeds the demo, builds and
serves it):

```sh
npm run demo              # then open http://127.0.0.1:4310/demo
```

**Use it with your own statements:**

```sh
npm run db:up             # PostgreSQL 16 on 127.0.0.1:54329
npm run db:migrate
npm run build
npm start                 # http://127.0.0.1:4310, then set up your profile
```

`npm run dev` runs the development server instead of the last two commands.

## Scripts

| Script                                         | What it does                                                     |
| ---------------------------------------------- | ---------------------------------------------------------------- |
| `dev`, `build`, `start`                        | Run, build or serve the app on `127.0.0.1:4310`                  |
| `demo`                                         | Start PostgreSQL, seed and serve the synthetic demo              |
| `db:up`, `db:down`                             | Start or stop the PostgreSQL container                           |
| `db:migrate`, `db:migrate:all`, `db:seed:demo` | Apply migrations to the owner (or every) database; seed the demo |
| `lint`, `typecheck`, `format:check`            | Static checks                                                    |
| `test`                                         | Unit and property tests                                          |
| `test:integration`, `test:e2e`                 | HTTP integration tests; plus browser and accessibility tests     |
| `screenshots`                                  | Capture these screenshots from the running demo                  |
| `benchmark`                                    | Time imports, reads and exports on a 10 000-row ledger           |

## Configuration

`npm run env:init` creates `.env` from `.env.example`. The settings that matter:

| Variable               | Default             | Purpose                                                                                                                       |
| ---------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`         | set by init         | The owner database                                                                                                            |
| `DEMO_DATABASE_URL`    | set by init         | The synthetic demo database. It must be a different database from `DATABASE_URL`; the app refuses to start otherwise          |
| `APP_HOST`, `APP_PORT` | `127.0.0.1`, `4310` | Where the app listens. Binding wider prints a warning                                                                         |
| `DEMO_MODE`            | `false`             | Serve only the demo; the owner database is never opened                                                                       |
| `PUBLIC_ORIGIN`        | unset               | The public `https://` address when a reverse proxy serves the app. Makes cookies Secure, sends HSTS and allows that host name |
| `RETENTION_DAYS`       | `365`               | How long activity log entries are kept                                                                                        |

Requests for any host name other than `127.0.0.1`, `localhost`, `[::1]`, `APP_HOST` or the
host of `PUBLIC_ORIGIN` are refused.

## Architecture

```mermaid
flowchart LR
  browser["Browser"] --> proxy["proxy.ts<br/>Host check, CSP"]
  proxy --> pages["Server-rendered pages"]
  proxy --> api["API routes<br/>route(): access, CSRF, errors"]
  pages --> repos["Repositories<br/>lib/server"]
  api --> repos
  repos --> domain["Pure domain logic<br/>lib/domain"]
  repos --> owner[("vantage<br/>owner")]
  repos --> demo[("vantage_demo<br/>synthetic")]
```

- **Stack:** Next.js 16 (App Router), React 19, TypeScript (strict), PostgreSQL 16 through
  Prisma 7, Recharts, Zod, Argon2id. Fraunces and Inter are self-hosted.
- **Money** is always integer cents (`bigint` / `BIGINT`) and travels as decimal strings.
- **Domain logic** (parsing, fingerprints, splits, budgets, summaries, forecasts) is pure
  and tested on its own, including property-based tests.
- **Owner and demo** use separate databases chosen by the session. A demo session has no
  path to owner rows, and demo writes are refused on the server.

More: [architecture](docs/architecture.md) · [accounting rules](docs/accounting-rules.md)
· [API (OpenAPI)](docs/api/openapi.yaml) · [decision records](docs/adr) ·
[requirements traceability](docs/requirements-traceability.md) ·
[five-minute demo](docs/DEMO.md)

## Security and privacy

- Binds to `127.0.0.1` by default. PostgreSQL is published on `127.0.0.1` only.
- Argon2id password hashing and throttled sign-in. Sessions are HttpOnly and
  SameSite=Strict, with idle and absolute expiry.
- A CSRF token and a same-origin check on every change, a nonce-based Content Security
  Policy, and a Host allowlist against DNS rebinding.
- Statement files are never stored, only their SHA-256. Logs redact amounts,
  descriptions, emails and secrets.
- Export and full deletion are always available in Settings.

See [privacy](docs/privacy.md), the [threat review](docs/security/threat-review.md) and
[SECURITY.md](SECURITY.md) for reporting a vulnerability.

## Testing

```sh
npm test                  # unit and property tests
npm run test:e2e          # integration, browser and axe accessibility tests
```

The integration and browser suites build the app and run it on `127.0.0.1:4311` against
separate test databases. They cover:

- the 100-row import done once with the keyboard alone;
- an R100 expense split into R60 and R40;
- budgets agreeing with imports to the cent;
- forecasts tracing back to their source months;
- the demo never reaching owner data;
- every screen checked with axe in both themes at desktop and phone sizes.

[Benchmark results](docs/benchmark.md) for a 10 000-transaction ledger are recorded with
the machine they ran on.

## Limitations

- **One owner per install.** There is no multi-user support.
- **CSV import only.** There is no bank connection (by design), and no OFX or PDF import.
- **One currency at a time.** Accounts in another currency are listed but left out of
  totals. No exchange rates are applied.
- **The forecast is a simple, transparent method** (median of recent months plus scheduled
  items), not a statistical model. It is not financial advice.
- **The public demo** needs a reverse proxy with rate limiting if it is hosted on the
  internet.
- **The interface is in English.** Formatting is South African (en-ZA, rand).

## Roadmap

- Editing recurring items in place, and suggesting them from repeated transactions
- Savings goals
- OFX/QFX import
- Streaming exports for very large ledgers
- Encrypted backup and restore of the database volume

## Contributing and licence

See [CONTRIBUTING.md](CONTRIBUTING.md) and the [changelog](CHANGELOG.md). Released under
the [MIT licence](LICENSE). Built by [Christopher Doyle](https://github.com/Christopher-Doyle).
