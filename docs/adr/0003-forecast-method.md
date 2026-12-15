# ADR 0003 — Forecast method and its disclosures

- Status: accepted
- Date: 2026-12-15

## Context

Business rules 5 and 6 define the forecast: the baseline is the median of the last three
complete monthly net cash-flow observations, distributed daily, with scheduled recurring
transactions applied on their due dates; scenarios shift income or selected expense
categories by a percentage; fewer than 30 days of data means no forecast. The rules leave
four details open: how to avoid counting recurring items twice, what the uncertainty band
is, how scenarios apply to a median, and what to do when no calendar month is complete.

## Decision

- **Residuals, not raw net.** For each observed month the scheduled recurring items active
  in that month are subtracted from its net cash flow. The baseline is the median of these
  residuals, so a salary or rent that is also a recurring item is counted once, on its due
  date. The assumption that past recurring items actually occurred is listed in the result.
- **Composition for scenarios.** Each month's residual is kept as components (income,
  transfers, one per expense category). The median month's composition (or the per-component
  mean of the two middle months when only two exist) is scaled by the scenario percentages
  and summed. Recurring items are scaled with the same percentages. Transfers are never
  scaled.
- **Band.** The band spans the weakest and strongest observed residual months around the
  median, accumulated daily. It is labelled as a range of observed outcomes, never as a
  probability or confidence interval.
- **Whole cents.** Each month's baseline is spread over that month's days with the largest
  remainder method, so a full month adds exactly the monthly baseline.
- **Thin history.** Under 30 days of history: no forecast. With 30 days but no complete
  month: the trailing 30 days form a single observation, with warnings. One or two complete
  months: forecast with an insufficient-history warning.
- **Transfers move the balance.** Transfers are excluded from spending analytics but are
  included in an account's balance projection, and the result says so.
- **Scenario bounds.** Whole percentages from −100 to +100, validated at the domain and API.

## Consequences

- Every projected number can be traced to the observation months, the recurring items and
  the scenario, which are returned with the series and shown in the assumptions panel.
- The method deliberately ignores seasonality and trends; it is a short-term projection,
  labelled "Projection, not a prediction" in the interface.
- Users who add a recurring item that did not exist historically will see past residuals
  reduced by it; the disclosure explains this, and the item can be given a start date to
  limit its effect.
