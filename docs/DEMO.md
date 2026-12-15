# Five-minute demonstration

A script for showing Vantage to a reviewer in five minutes, following the demonstration
plan in the design specification. Everything shown uses synthetic data.

## Before you start

```sh
npm install
npm run env:init      # once: writes .env with a random database password
npm run demo          # starts PostgreSQL, seeds the demo, builds and serves it
```

Open <http://127.0.0.1:4310/demo>. Keep these at hand:

- `fixtures/csv/synthetic-zar-100-rows.csv`, a fabricated 100-row statement
- `fixtures/csv/template-with-row-errors.csv`, a statement with deliberate row errors
- this repository open in an editor, with the README and `docs/` visible

`npm run demo` serves only the synthetic demo database. Owner sign-in is switched off, and
the owner database is never opened.

## 00:00 to 00:30: what it is

- Show the README: the product statement, the screenshots and the architecture diagram.
- Open the running demo and point at the **Synthetic demo data** badge, which is on every
  screen.

## 00:30 to 01:15: the problem and the trust boundary

- **The problem.** People want to see where their money went, whether a budget is on track
  and what the next month may look like, without handing bank credentials or statements
  to a cloud service.
- **The trust boundary.** Everything runs on this computer: Next.js on `127.0.0.1` and
  PostgreSQL in Docker on `127.0.0.1`. There are no outbound calls, no telemetry, and
  nothing is uploaded. Statements are CSV files the owner exports from their bank.
- **Decisions worth naming.**
  - Money is integer cents throughout (`bigint`).
  - Imports are idempotent and de-duplicated by fingerprint.
  - The forecast is a transparent median with a range, not a model.
  - The demo lives in its own database (ADR 0006).

## 01:15 to 03:00: the main workflow

1. **Overview.**
   - Show net cash flow for the month with its change from last month, money in and out
     over six months, spending by category, the budgets most at risk, the 30-day
     projection and the alerts.
   - Open **Show table** on a chart to show that every chart has a data table.
2. **Import.**
   - Choose `synthetic-zar-100-rows.csv` and select **Read file**.
   - Vantage detects the columns, the date format (ISO dates here) and the decimal mark.
   - **Preview rows** shows each parsed row. **Review duplicates** lists anything that
     looks like money already imported.
   - The last step explains that importing is turned off in the demo.
   - Mention that the whole wizard works by keyboard alone.
3. **Transactions.**
   - Filter by month and category, search for a merchant, and open a transaction.
   - Split it across two categories: the remaining amount updates as you type, and the
     split cannot be saved unless the parts add up to the exact cent.
4. **Budgets.**
   - Show spent, budget and what is left per category, with the meter changing at 80% and
     past 100%.
5. **Forecast.**
   - Move **All spending** to 10% less and watch the projection and the range move.
   - Switch to 90 days.
   - Point at the assumptions panel, which lists every number used and where it came
     from, and at **Projection, not a prediction**.

## 03:00 to 04:00: a refused action and how it is shown

Pick one or two:

- **Rows with errors.** Read `template-with-row-errors.csv`. Each bad row is listed with
  its line number and the reason, and the valid rows can still be imported.
- **The demo is read-mostly.** Try to save a transaction edit. The drawer explains that
  saving is turned off. The API refuses the same request with `403` whatever the browser
  sends, as `tests/integration/transactions.spec.ts` shows.
- **Not enough history.** In owner mode (below), an account with under 30 days of history
  shows why there is no projection yet and how much history it has.

## 04:00 to 05:00: how it is built and tested

- **Tests.** `npm test` runs the unit and property tests. `npm run test:e2e` runs the
  integration and browser tests, including keyboard-only import and axe accessibility
  checks.
- **Source tree.**
  - `lib/domain`: pure money, parsing, budget and forecast logic.
  - `lib/server`: data access, auth and HTTP.
  - `app`: pages and API routes.
  - `components`: the interface.
- **Decision records.** `docs/adr`, `docs/security/threat-review.md` and
  `docs/benchmark.md`.
- **Roadmap.** See the README.

## Owner mode, for the acceptance checks

The acceptance scenarios need a real owner profile in the separate owner database:

```sh
npm run db:up
npm run db:migrate
npm run dev           # http://127.0.0.1:4310
```

1. Set up a profile.
2. Import `synthetic-zar-100-rows.csv`: 100 transactions are added. Importing it again
   adds none.
3. Set a budget on a category. Its spending matches the imported expenses to the cent.
4. Split an R100,00 expense into R60,00 and R40,00. The total stays R100,00.
5. Open the forecast. Each figure traces back to the months and recurring items listed
   under the assumptions.

## Hosting the demo publicly

`npm run demo` binds to `127.0.0.1`. To publish it:

- Put it behind a reverse proxy that terminates TLS, rate-limits by client address and
  caps request bodies.
- Set `PUBLIC_ORIGIN` to the public `https://` address, so that host name is accepted and
  cookies are Secure.
- Keep `DEMO_MODE=true`, so the owner database is never configured or opened.
