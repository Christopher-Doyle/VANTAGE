# ADR 0005 — API endpoints beyond the specification's table

- Status: accepted
- Date: 2026-12-15

## Context

The specification lists the core endpoints (import preview and commit, transactions,
budgets, summary, forecasts, export, account deletion) but not authentication, categories
or categorisation rules, which the screens need. Every endpoint must follow the same error
shape, validate with strict schemas and never reveal records the caller does not own.

## Decision

Add the smallest set of endpoints the screens use:

| Method and path                | Access        | Purpose                                                 |
| ------------------------------ | ------------- | ------------------------------------------------------- |
| `POST /api/auth/setup`         | public, once  | Create the single owner profile on first run            |
| `POST /api/auth/sign-in`       | public        | Start an owner session (rate limited)                   |
| `POST /api/auth/sign-out`      | any session   | End the session                                         |
| `GET /api/auth/session`        | any session   | Current session and CSRF token                          |
| `GET /api/categories`          | owner or demo | The caller's categories                                 |
| `GET /api/transactions`        | owner or demo | One account's ledger, cursor paginated                  |
| `GET /api/transactions/{id}`   | owner or demo | One transaction with its splits and ETag                |
| `PATCH /api/transactions/{id}` | owner         | Recategorise or split; requires `If-Match`              |
| `GET /api/rules`               | owner or demo | Rules in evaluation order                               |
| `POST /api/rules`              | owner         | Add a rule at the end of the order                      |
| `PATCH /api/rules/{id}`        | owner         | Rename, change the matcher or category, pause or resume |
| `DELETE /api/rules/{id}`       | owner         | Delete a rule; categories it set are kept               |
| `PUT /api/rules/order`         | owner         | Replace the order; must list every rule exactly once    |
| `POST /api/rules/apply`        | owner         | Re-run rules over existing transactions                 |

Conventions shared by all of them:

- **Pagination.** List endpoints that can grow without bound use an opaque cursor over a
  stable sort (`posted date desc, id desc`) and cap the page size at 100. An unknown query
  parameter is a 400, not ignored.
- **Concurrency.** Transactions carry a version. Reads return it as an ETag (`"v3"`); writes
  must send it in `If-Match`. A missing header is a 400 and a stale one a 409, so concurrent
  edits are never silently overwritten. Applying rules also bumps the version of every
  transaction it changes.
- **Ownership.** Every lookup filters by the session's owner before anything else, so another
  owner's id is indistinguishable from a missing one (404).
- **Money on the wire.** Amounts are integer minor units sent as decimal strings, never JSON
  numbers.

There is no `/api/accounts` endpoint yet: accounts are listed server-side for the shell and
pages. One will be added with the settings work if the browser needs it.

## Consequences

The OpenAPI document written for the release must cover these endpoints alongside the
specification's own. Rule ordering uses a two-step priority rewrite inside one database
transaction so the unique `(user, priority)` index and the non-negative check hold at every
step.
