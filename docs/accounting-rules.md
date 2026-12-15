# Accounting rules

How Vantage turns imported rows into totals, budgets and projections. Each rule names the
module that implements it, and the tests in `tests/unit` and `tests/property` check it.

## 1. Money

- Every amount is a signed integer count of minor units (cents for ZAR), held as a
  `bigint` in code and `BIGINT` in PostgreSQL. No amount is ever a floating-point number.
  (`lib/domain/money.ts`)
- Money in is positive, money out is negative, as on a bank statement.
- Amounts travel through the API as decimal strings of cents, such as `"-41235"`, so
  JavaScript never rounds them.
- Wherever a calculation must divide (spreading a monthly figure over days, splitting
  evenly, percentages), it uses integer arithmetic with an explicit rule: half away from
  zero for single values, and the largest-remainder method when parts must add up to a
  whole. No cent is ever created or lost.

## 2. Importing

- Amounts are read from one signed column or from separate debit and credit columns, with
  either a comma or a dot as the decimal mark. (`lib/domain/statement.ts`)
- Dates are read in one of eight formats (ISO, day first, month first, with English or
  Afrikaans month names) and stored as calendar dates in UTC, so they never shift a day.
- Each row gets a fingerprint: SHA-256 of the account, date, amount, cleaned description,
  bank reference and the row's position among identical rows in the same file. A row whose
  fingerprint already exists is a duplicate and is shown for review, never silently
  dropped. (`lib/domain/fingerprint.ts`, `lib/domain/import-plan.ts`)
- A commit is all or nothing and idempotent: the same idempotency key always produces the
  same result, and a failed commit leaves no rows behind.

## 3. Splits

- Every transaction has at least one split. A transaction with one category has a single
  split for its full amount. (`lib/domain/splits.ts`)
- The splits of a transaction must add up exactly to its amount, every split has the
  transaction's sign, and no split is zero. These checks run in the browser for feedback,
  in the API for enforcement, and in a deferred database trigger as a last line.
- Splits keep the order they were entered in.

## 4. Monthly totals

Totals work on splits, so a split transaction counts towards each of its categories.
(`lib/domain/summary.ts`)

- **Income** is the sum of splits in income categories, plus uncategorised money in.
- **Spending** is the sum of splits in expense categories, plus uncategorised money out.
  A refund (money in, in an expense category) reduces spending in that category rather
  than counting as income.
- **Transfers** between your own accounts are left out of income and spending, and
  reported separately.
- **Net cash flow** (savings) is income plus spending, where spending is negative.
- Uncategorised rows are counted by their sign and reported as uncategorised, never
  dropped.
- Totals add up accounts that share the first account's currency. Accounts in another
  currency are listed as excluded; no exchange rates are applied.

## 5. Budgets

(`lib/domain/budget.ts`)

- Spending against a budget is the money out in that category in that month, less refunds
  in the same category, and never below zero.
- Remaining = available − spending, where available = the month's limit plus any carried
  amount.
- With carry-over turned on, the unspent part of last month's budget is added to this
  month. Overspending is never carried forward.
- A budget is **close to the limit** from 80% used, checked with exact integer arithmetic,
  and **over budget** when remaining is below zero.

## 6. Forecast

(`lib/domain/forecast.ts`, ADR 0003)

- No forecast is made with fewer than 30 days of history.
- The baseline is the median net cash flow of the last three complete calendar months
  before the latest transaction (fewer, with a warning, when there are not three). If no
  month is complete, the last 30 days stand in for one month.
- Recurring items are removed from each observed month before the median is taken and
  then placed on their own due dates, so they are not counted twice.
- The baseline is spread evenly over each future month's days in whole cents.
- The band runs from the weakest to the strongest observed month. It is a range of what
  has happened, not a probability.
- Scenarios shift income, all spending, or chosen spending categories by whole
  percentages from −100 to 100. Transfers are never shifted.
- Every projection lists its assumptions and their sources. It is a projection, not a
  prediction, and not financial advice.
