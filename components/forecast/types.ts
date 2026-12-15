/** Forecast data as the API and page hand it to the browser: money as strings of cents. */
export type ForecastPointJson = {
  date: string;
  medianMinor: string;
  lowMinor: string;
  highMinor: string;
  scheduledMinor: string;
};

export type ObservationJson = {
  label: string;
  from: string;
  to: string;
  netMinor: string;
  recurringMinor: string;
  residualMinor: string;
};

export type AssumptionJson = {
  code: string;
  source: "history" | "recurring" | "scenario" | "method";
  detail: string;
};

export type ScenarioJson = {
  incomePct: number;
  expensesPct: number;
  categoryPct?: Record<string, number>;
};

export type ForecastWarningJson =
  "insufficient_history" | "no_complete_month" | "single_observation" | "transfers_included";

export type ForecastResultJson =
  | {
      kind: "no_forecast";
      reason: "no_history" | "under_30_days";
      daysOfHistory: number;
      asOf: string | null;
    }
  | {
      kind: "forecast";
      asOf: string;
      horizonDays: 30 | 60 | 90;
      daysOfHistory: number;
      startBalanceMinor: string;
      baselineMonthlyMinor: string;
      bandMonthlyMinor: { low: string; high: string };
      observations: ObservationJson[];
      series: ForecastPointJson[];
      scheduled: { date: string; itemId: string; label: string; amountMinor: string }[];
      end: { medianMinor: string; lowMinor: string; highMinor: string };
      lowest: { date: string; medianMinor: string };
      warnings: ForecastWarningJson[];
      assumptions: AssumptionJson[];
      scenario: ScenarioJson;
    };

export type ForecastResponseJson = {
  account: { id: string; label: string; currency: string };
  result: ForecastResultJson;
  savedRun: { id: string; createdAt: string } | null;
};

export type RecurringJson = {
  id: string;
  accountId: string;
  label: string;
  amountMinor: string;
  cadence: "weekly" | "monthly";
  startsOn: string;
  endsOn: string | null;
  categoryId: string | null;
};
