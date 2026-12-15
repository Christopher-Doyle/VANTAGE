# Architecture

Vantage is one Next.js application and one PostgreSQL server, both on the owner's computer.
This document describes how the parts fit together. The decisions behind them are in
[`docs/adr`](adr).

## System context

```mermaid
flowchart LR
  subgraph machine["Owner's computer"]
    browser["Browser"]
    subgraph app["Next.js app on 127.0.0.1:4310"]
      proxy["proxy.ts<br/>Host check, CSP, headers"]
      pages["Server-rendered pages<br/>app/(app), app/(auth)"]
      api["Route handlers<br/>app/api"]
      domain["Pure domain logic<br/>lib/domain"]
      server["Data access and auth<br/>lib/server"]
    end
    subgraph pg["PostgreSQL 16 in Docker on 127.0.0.1:54329"]
      owner[("vantage<br/>owner data")]
      demo[("vantage_demo<br/>synthetic data")]
    end
  end
  bank["Bank website"] -. "owner downloads a CSV" .-> browser
  browser --> proxy --> pages & api
  pages & api --> server --> domain
  server --> owner
  server --> demo
```

There are no other systems: no outbound network calls, no external fonts or scripts, and no
telemetry. A statement reaches Vantage only when the owner chooses a CSV file in the import
wizard.

## Layers

| Layer          | Where                                         | Responsibility                                                                                                                                 |
| -------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Edge           | `proxy.ts`                                    | Refuses unknown Host names (DNS rebinding), sets a per-request CSP nonce and the security headers                                              |
| Pages          | `app/(app)`, `app/(auth)`, `app/page.tsx`     | Server components that load data directly through the repositories, then hand plain JSON to client components                                  |
| API            | `app/api/**/route.ts`                         | JSON endpoints used by the client components. Every handler is wrapped by `route()`                                                            |
| Route wrapper  | `lib/server/route.ts`                         | Access level (public, session, owner), same-origin and CSRF checks, demo write refusal, correlation ids, error mapping, `no-store`             |
| Repositories   | `lib/server/repos`, `lib/server/import`       | Zod-validated input, user-scoped queries, transactions, advisory locks, optimistic concurrency, audit entries                                  |
| Domain         | `lib/domain`                                  | Pure functions with no I/O: money, CSV parsing, statement mapping, fingerprints, import planning, splits, rules, budgets, summaries, forecasts |
| Persistence    | `prisma/schema.prisma`, `prisma/migrations`   | PostgreSQL schema, constraints and triggers                                                                                                    |
| Client helpers | `lib/client/api.ts`                           | `fetch` wrapper that adds the CSRF header and turns error bodies into typed errors                                                             |
| Design system  | `styles/*.css`, `lib/design`, `components/ui` | OKLCH tokens for dark and light themes, self-hosted Fraunces and Inter, accessible primitives                                                  |

The domain layer imports nothing from the server or the UI, so it is unit- and
property-tested in isolation and runs unchanged in the browser where live feedback needs it
(for example the remaining amount while splitting a transaction).

## Request lifecycle

1. `proxy.ts` checks the Host header against the allowlist and answers `421` to anything
   else. It then adds the CSP nonce and the headers.
2. A page calls `getPageContext()`, which resolves the session and the selected account and
   redirects to sign-in when there is none.
3. An API call goes through `route(access, handler)`:
   - Mutations need a same-origin `Origin`. Session routes also need the session's CSRF
     token in `x-csrf-token`.
   - `owner` routes return `403` to a demo session.
   - Errors become `{ error: { code, message, correlationId, fields? } }`. Unknown errors
     are an opaque `500` carrying the correlation id.
4. Repositories validate input with strict Zod schemas and scope every query to the
   session's user. Amounts leave the server as decimal strings of cents (`jsonSafe`).

## Data model

```mermaid
erDiagram
  USER ||--o{ SESSION : has
  USER ||--o{ ACCOUNT : owns
  USER ||--o{ CATEGORY : defines
  USER ||--o{ CATEGORISATION_RULE : defines
  USER ||--o{ BUDGET : sets
  USER ||--o{ RECURRING_ITEM : schedules
  USER ||--o{ FORECAST_RUN : saves
  USER ||--o{ AUDIT_EVENT : "is subject of"
  ACCOUNT ||--o{ IMPORT_BATCH : receives
  ACCOUNT ||--o{ TRANSACTION : holds
  IMPORT_BATCH ||--o{ TRANSACTION : inserted
  TRANSACTION ||--|{ TRANSACTION_SPLIT : "divides into"
  CATEGORY ||--o{ TRANSACTION_SPLIT : classifies
  CATEGORY ||--o{ BUDGET : limits
  CATEGORISATION_RULE ||--o{ TRANSACTION : "categorised"
```

- Every amount is a `BIGINT` of minor units. A deferred constraint trigger checks that a
  transaction's splits add up to its amount when the database transaction commits.
- Transactions carry a SHA-256 fingerprint, unique per account, which makes repeated
  imports idempotent.
- `transaction.version` and `budget.version` back the `ETag`/`If-Match` concurrency checks.
- Deleting the user cascades to everything they own.

## Two databases, one code path

The owner database and the demo database share one schema. The session decides which one a
request uses (ADR 0006):

- The owner cookie is only ever looked up in the owner database, and the demo cookie only
  in the demo database. A demo request therefore holds no connection that could reach
  owner rows.
- Configuration refuses a demo URL that addresses the owner database. The demo seed refuses
  to wipe a database that holds any account other than the demo account.
- With `DEMO_MODE=true` (used by `npm run demo`), the owner database is never opened, and
  owner setup and sign-in are switched off.
- The demo is read-mostly. Previews, filters and forecast scenarios work. Anything that
  would persist a change is owner-only, enforced by the route wrapper.

## Import pipeline

```mermaid
flowchart LR
  file["CSV file"] --> decode["Decode<br/>UTF-8 or UTF-16, control characters refused"]
  decode --> parse["Parse<br/>linear, row and field caps"]
  parse --> map["Map columns<br/>dates, amounts, decimal mark"]
  map --> plan["Plan<br/>fingerprint and duplicate review"]
  plan --> preview["Preview<br/>nothing stored"]
  plan --> commit["Commit<br/>one transaction, idempotency key"]
  commit --> rules["Categorise by rules"]
```

Preview and commit are separate requests that send the same file. The commit:

- re-runs the whole pipeline on the server;
- takes an advisory lock per account;
- inserts in one database transaction;
- records the idempotency key with a hash of the request, so a retry returns the original
  outcome and a changed retry is a conflict.

Only the file's SHA-256 is stored, never the file. Details are in ADR 0004.

## Forecast

`lib/domain/forecast.ts`:

1. Takes the last three complete months before the latest transaction, removes the
   recurring items, and uses the median as the baseline.
2. Spreads the baseline across each future month in whole cents and places recurring items
   on their due dates.
3. Bounds the band by the weakest and strongest observed months.

Scenarios shift income, spending or single categories by whole percentages. Every result
lists its assumptions with their sources. Saved runs keep their assumptions next to their
numbers. Details are in ADR 0003 and ADR 0008.

## Front end

- Pages are server components. Interactive parts (import wizard, ledger, drawers, dialogs,
  forecast controls) are client components that call the API.
- Charts use Recharts, drawn inside `ChartFrame`. The frame provides a title, units, a
  legend, a synthetic-data badge and a data table, both visible on request and as a hidden
  copy for screen readers.
- Theme is a cookie read on the server, so the first paint is already in the right theme.
  Dark is the default.
- Layout is a bento grid that becomes a single column on phones. The sidebar becomes a
  drawer.

## Testing

| Level                 | Tooling                     | Where                                               |
| --------------------- | --------------------------- | --------------------------------------------------- |
| Unit and property     | Vitest, fast-check          | `tests/unit`, `tests/property`                      |
| Integration (HTTP+DB) | Playwright request contexts | `tests/integration`, against `vantage_test`         |
| End to end and a11y   | Playwright, axe-core        | `tests/e2e`, Chromium at 1440×900 and 390×844       |
| Benchmark             | Playwright (opt-in)         | `tests/benchmark`, see [benchmark.md](benchmark.md) |

The integration and end-to-end suites start their own production build on `127.0.0.1:4311`
against separate test databases. CI runs the same suites against a PostgreSQL service
container.
