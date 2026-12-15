# Requirements traceability

Every P0/P1 requirement from the design specification, where it is implemented, which
tests prove it and its current status. Status values: `planned` · `implemented`
(code exists) · `tested` (automated tests pass) · `verified` (exercised end to end in
the running app).

| ID     | Pri | Behaviour                                                                  | Implementation         | Tests                       | Status  |
| ------ | --- | -------------------------------------------------------------------------- | ---------------------- | --------------------------- | ------- |
| VA-F01 | P0  | Sign in and create a local owner profile                                   | —                      | —                           | planned |
| VA-F02 | P0  | Upload CSV; preview columns, locale, date and amount parsing before commit | —                      | —                           | planned |
| VA-F03 | P0  | Deduplicate imports by stable fingerprint and account scope                | —                      | —                           | planned |
| VA-F04 | P0  | View and filter transactions; recategorise and split                       | —                      | —                           | planned |
| VA-F05 | P0  | Monthly category budgets; track remaining allowance                        | —                      | —                           | planned |
| VA-F06 | P0  | Month-over-month income, spending, savings and category charts             | —                      | —                           | planned |
| VA-F07 | P0  | Baseline cash-flow projection with clearly listed assumptions              | —                      | —                           | planned |
| VA-F08 | P0  | Export own data as CSV/JSON; delete account records                        | —                      | —                           | planned |
| VA-F09 | P1  | User-defined categorisation rules with explicit priority                   | —                      | —                           | planned |
| VA-N01 | P0  | All money uses integer minor units, never floating point                   | —                      | —                           | planned |
| VA-N02 | P0  | Public demo uses synthetic values only and cannot expose owner data        | `lib/server/config.ts` | `tests/unit/config.test.ts` | planned |
| VA-N03 | P0  | Never store bank passwords or connect to bank portals                      | —                      | —                           | planned |

## Acceptance checklist

| Scenario                                                                    | Test | Status  |
| --------------------------------------------------------------------------- | ---- | ------- |
| A synthetic ZAR CSV with 100 rows imports exactly once with accurate totals | —    | planned |
| Imported expenses reduce the matching month's budget by the correct cents   | —    | planned |
| A R100 expense splits into R60 + R40 without creating money                 | —    | planned |
| A forecast traces back to historical data and explicit assumptions          | —    | planned |
| The public demo never exposes owner uploads or data                         | —    | planned |
