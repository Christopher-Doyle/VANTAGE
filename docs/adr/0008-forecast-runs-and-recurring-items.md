# ADR 0008 — Forecast runs and recurring items

- Status: accepted
- Date: 2026-12-15

## Context

The specification lists `POST /api/forecasts` and a `forecast_run` table holding the
assumptions and results of a projection. The forecast screen recomputes as scenario
sliders move, and the projection depends on recurring items that the owner schedules.
The method itself is recorded in ADR 0003.

## Decision

- **Computing does not write.** `POST /api/forecasts` returns a projection for one account,
  horizon and scenario without storing anything. Moving a slider therefore never adds rows,
  and the demo can compute projections of its own synthetic data.
- **Saving is explicit.** With `"save": true` the projection is stored as a `forecast_run`
  together with every assumption, warning, observed month and recurring item it used, and
  the response is 201 with the run id. Only the owner can save; the demo gets 403. A request
  to save when there is no forecast (under 30 days of history) is a 422.
- **Full history.** The projection reads every split posted to the account so the history
  span, and with it the 30-day rule, is exact. Personal ledgers are small; the benchmark in
  M10 records the cost.
- **Recurring items.** `GET /api/recurring?accountId=`, `POST /api/recurring` and
  `DELETE /api/recurring/{id}` manage scheduled items. Writes are owner-only, an account
  holds at most 50 items, and a category, when given, must be the owner's own.
- **Scenario limits.** Shifts are whole percentages from -100 to 100. At most ten spending
  categories can be adjusted individually, and only expense categories can be named.

## Consequences

Saved runs are a record the owner can export (M9), so a past projection can always be
traced back to the data and assumptions it was built from. Recomputing is cheap enough to
follow the sliders with a short debounce.
