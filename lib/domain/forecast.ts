/**
 * Explainable cash-flow projection (business rules 5 and 6, VA-F07).
 *
 * Method, in order:
 * 1. History must span at least 30 days, otherwise there is no forecast.
 * 2. Take the last three complete calendar months (fewer is allowed, with a warning).
 * 3. For each month, remove the scheduled recurring items that were active in it, so they
 *    are not counted twice. What is left is the month's residual net cash flow.
 * 4. The baseline is the median residual, distributed evenly over each future month's days
 *    with integer cents (largest remainder), plus recurring items on their due dates.
 * 5. The band uses the lowest and highest observed residual months around the median.
 * 6. Scenarios shift income and expenses (globally or per category) by whole percentages.
 *
 * Every number is traceable to history or to an explicit assumption returned alongside it.
 * The result is a projection, not a prediction.
 */
import {
  addDays,
  addMonths,
  daysBetween,
  daysInMonth,
  formatIsoDate,
  formatYearMonth,
  isYearMonth,
  type IsoDate,
  type YearMonth,
} from "./dates";
import { allocateByWeights } from "./splits";
import { applyPercent, divideRounded, sumMinor, type Minor } from "./money";
import type { CategoryKind } from "./summary";

export const MIN_HISTORY_DAYS = 30;
export const TARGET_MONTHS = 3;
export const HORIZONS = [30, 60, 90] as const;
export type Horizon = (typeof HORIZONS)[number];
export const MAX_SCENARIO_PERCENT = 100;

export type HistoryRow = {
  postedDate: IsoDate;
  amountMinor: Minor;
  categoryId: string | null;
  categoryType: CategoryKind | null;
};

export type RecurringInput = {
  id: string;
  label: string;
  amountMinor: Minor;
  cadence: "weekly" | "monthly";
  startsOn: IsoDate;
  endsOn?: IsoDate | null;
  categoryId: string | null;
  categoryType: CategoryKind | null;
};

export type Scenario = {
  /** Whole-percent shift applied to income, e.g. -10 for a 10% drop. */
  incomePct: number;
  /** Whole-percent shift applied to every expense category without an override. */
  expensesPct: number;
  /** Per-category overrides (whole percent) that replace expensesPct for that category. */
  categoryPct?: Record<string, number>;
};

export const NO_SCENARIO: Scenario = { incomePct: 0, expensesPct: 0 };

export type ForecastInput = {
  history: HistoryRow[];
  recurring: RecurringInput[];
  /** Balance at the end of the as-of date. */
  balanceMinor: Minor;
  horizonDays: Horizon;
  scenario?: Scenario;
  /** Defaults to the latest posted date in history. */
  asOf?: IsoDate;
};

export type Observation = {
  label: string; // YYYY-MM, or "last 30 days" for the fallback window
  from: IsoDate;
  to: IsoDate;
  netMinor: Minor;
  recurringMinor: Minor;
  residualMinor: Minor;
};

export type ForecastPoint = {
  date: IsoDate;
  medianMinor: Minor;
  lowMinor: Minor;
  highMinor: Minor;
  /** Recurring items scheduled on this day (already included in the balances). */
  scheduledMinor: Minor;
};

export type ScheduledOccurrence = {
  date: IsoDate;
  itemId: string;
  label: string;
  amountMinor: Minor;
};

export type ForecastWarning =
  | "insufficient_history" // fewer than three complete months
  | "no_complete_month" // only the trailing 30 days could be used
  | "single_observation" // band has zero width because only one month was observed
  | "transfers_included"; // transfers move this account's balance and are projected too

export type Assumption = {
  code: string;
  source: "history" | "recurring" | "scenario" | "method";
  detail: string;
};

export type ForecastResult =
  | {
      kind: "no_forecast";
      reason: "no_history" | "under_30_days";
      daysOfHistory: number;
      asOf: IsoDate | null;
    }
  | {
      kind: "forecast";
      asOf: IsoDate;
      horizonDays: Horizon;
      daysOfHistory: number;
      startBalanceMinor: Minor;
      baselineMonthlyMinor: Minor;
      bandMonthlyMinor: { low: Minor; high: Minor };
      observations: Observation[];
      series: ForecastPoint[];
      scheduled: ScheduledOccurrence[];
      end: { medianMinor: Minor; lowMinor: Minor; highMinor: Minor };
      lowest: { date: IsoDate; medianMinor: Minor };
      warnings: ForecastWarning[];
      assumptions: Assumption[];
      scenario: Scenario;
    };

// ---------------------------------------------------------------------------
// Recurring schedule

function dayOfMonth(date: IsoDate): number {
  return Number(date.slice(8, 10));
}

/** Occurrences of a recurring item between `from` and `to` inclusive. */
export function occurrencesBetween(
  item: RecurringInput,
  from: IsoDate,
  to: IsoDate,
): ScheduledOccurrence[] {
  const out: ScheduledOccurrence[] = [];
  const last = item.endsOn && item.endsOn < to ? item.endsOn : to;
  if (last < from || item.startsOn > last) return out;
  const push = (date: IsoDate) => {
    if (date >= from && date <= last && date >= item.startsOn) {
      out.push({ date, itemId: item.id, label: item.label, amountMinor: item.amountMinor });
    }
  };

  if (item.cadence === "weekly") {
    let date = item.startsOn;
    if (date < from) {
      const skip = Math.floor(daysBetween(date, from) / 7) * 7;
      date = addDays(date, skip);
    }
    for (; date <= last; date = addDays(date, 7)) push(date);
    return out;
  }

  const anchorDay = dayOfMonth(item.startsOn);
  let month: YearMonth = from.slice(0, 7);
  const lastMonth: YearMonth = last.slice(0, 7);
  for (; month <= lastMonth; month = addMonths(month, 1)) {
    const day = Math.min(anchorDay, daysInMonth(month));
    push(`${month}-${String(day).padStart(2, "0")}`);
  }
  return out;
}

// ---------------------------------------------------------------------------
// History windows

type Window = { label: string; from: IsoDate; to: IsoDate };

function lastDayOf(month: YearMonth): IsoDate {
  return `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;
}

/** The most recent complete calendar months covered by history, oldest first. */
export function completeMonths(earliest: IsoDate, asOf: IsoDate, limit = TARGET_MONTHS): Window[] {
  const windows: Window[] = [];
  let month: YearMonth = asOf.slice(0, 7);
  if (asOf !== lastDayOf(month)) month = addMonths(month, -1);
  while (windows.length < limit) {
    const from: IsoDate = `${month}-01`;
    if (from < earliest) break;
    windows.unshift({ label: month, from, to: lastDayOf(month) });
    month = addMonths(month, -1);
  }
  return windows;
}

// ---------------------------------------------------------------------------
// Composition: residual cash flow per component, so scenarios can scale each part.

type ComponentKey = string; // "income" | "transfer" | "expense:<categoryId|none>"

function componentOf(categoryId: string | null, kind: CategoryKind | null, amount: Minor) {
  const resolved: CategoryKind = kind ?? (amount < 0n ? "expense" : "income");
  if (resolved === "income") return "income";
  if (resolved === "transfer") return "transfer";
  return `expense:${categoryId ?? "none"}`;
}

type Composition = Map<ComponentKey, Minor>;

function add(map: Composition, key: ComponentKey, amount: Minor) {
  map.set(key, (map.get(key) ?? 0n) + amount);
}

function total(map: Composition): Minor {
  return sumMinor(map.values());
}

function observe(
  window: Window,
  history: HistoryRow[],
  recurring: RecurringInput[],
): { observation: Observation; composition: Composition } {
  const composition: Composition = new Map();
  let net = 0n;
  for (const row of history) {
    if (row.postedDate < window.from || row.postedDate > window.to) continue;
    net += row.amountMinor;
    add(
      composition,
      componentOf(row.categoryId, row.categoryType, row.amountMinor),
      row.amountMinor,
    );
  }
  let scheduled = 0n;
  for (const item of recurring) {
    for (const occurrence of occurrencesBetween(item, window.from, window.to)) {
      scheduled += occurrence.amountMinor;
      add(
        composition,
        componentOf(item.categoryId, item.categoryType, item.amountMinor),
        -occurrence.amountMinor,
      );
    }
  }
  return {
    observation: {
      label: window.label,
      from: window.from,
      to: window.to,
      netMinor: net,
      recurringMinor: scheduled,
      residualMinor: net - scheduled,
    },
    composition,
  };
}

/** Median composition: the middle month, or the per-component mean of the two middle months. */
function medianComposition(entries: { residual: Minor; composition: Composition }[]): Composition {
  const sorted = [...entries].sort((a, b) =>
    a.residual === b.residual ? 0 : a.residual < b.residual ? -1 : 1,
  );
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return new Map(sorted[mid]!.composition);
  const a = sorted[mid - 1]!.composition;
  const b = sorted[mid]!.composition;
  const out: Composition = new Map();
  for (const key of new Set([...a.keys(), ...b.keys()])) {
    out.set(key, divideRounded((a.get(key) ?? 0n) + (b.get(key) ?? 0n), 2n));
  }
  return out;
}

export function medianMinor(values: Minor[]): Minor {
  if (values.length === 0) throw new RangeError("median of an empty list");
  const sorted = [...values].sort((a, b) => (a === b ? 0 : a < b ? -1 : 1));
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return divideRounded(sorted[mid - 1]! + sorted[mid]!, 2n);
}

// ---------------------------------------------------------------------------
// Scenarios

export function validateScenario(scenario: Scenario): string[] {
  const problems: string[] = [];
  const check = (name: string, value: number) => {
    if (!Number.isInteger(value) || Math.abs(value) > MAX_SCENARIO_PERCENT) {
      problems.push(name);
    }
  };
  check("incomePct", scenario.incomePct);
  check("expensesPct", scenario.expensesPct);
  for (const [id, value] of Object.entries(scenario.categoryPct ?? {})) {
    check(`categoryPct.${id}`, value);
  }
  return problems;
}

function percentFor(key: ComponentKey, scenario: Scenario): number {
  if (key === "income") return scenario.incomePct;
  if (key === "transfer") return 0;
  const categoryId = key.slice("expense:".length);
  return scenario.categoryPct?.[categoryId] ?? scenario.expensesPct;
}

/** Applies a scenario to a composition, component by component. */
export function applyScenario(composition: Composition, scenario: Scenario): Composition {
  const out: Composition = new Map();
  for (const [key, amount] of composition) {
    out.set(key, applyPercent(amount, percentFor(key, scenario)));
  }
  return out;
}

function scaledRecurring(item: RecurringInput, scenario: Scenario): Minor {
  const key = componentOf(item.categoryId, item.categoryType, item.amountMinor);
  return applyPercent(item.amountMinor, percentFor(key, scenario));
}

// ---------------------------------------------------------------------------
// Projection

function distributeMonthly(amount: Minor, month: YearMonth): Minor[] {
  return allocateByWeights(amount, new Array<number>(daysInMonth(month)).fill(1));
}

export function forecast(input: ForecastInput): ForecastResult {
  const scenario = input.scenario ?? NO_SCENARIO;
  const problems = validateScenario(scenario);
  if (problems.length > 0) throw new RangeError(`invalid scenario: ${problems.join(", ")}`);

  if (input.history.length === 0) {
    return {
      kind: "no_forecast",
      reason: "no_history",
      daysOfHistory: 0,
      asOf: input.asOf ?? null,
    };
  }
  let earliest = input.history[0]!.postedDate;
  let latest = earliest;
  for (const row of input.history) {
    if (row.postedDate < earliest) earliest = row.postedDate;
    if (row.postedDate > latest) latest = row.postedDate;
  }
  const asOf = input.asOf && input.asOf > latest ? input.asOf : latest;
  const daysOfHistory = daysBetween(earliest, asOf) + 1;
  if (daysOfHistory < MIN_HISTORY_DAYS) {
    return { kind: "no_forecast", reason: "under_30_days", daysOfHistory, asOf };
  }

  const warnings: ForecastWarning[] = [];
  let windows = completeMonths(earliest, asOf);
  if (windows.length === 0) {
    windows = [{ label: "last 30 days", from: addDays(asOf, -(MIN_HISTORY_DAYS - 1)), to: asOf }];
    warnings.push("no_complete_month");
  }
  if (windows.length < TARGET_MONTHS) warnings.push("insufficient_history");
  if (windows.length === 1) warnings.push("single_observation");

  const observed = windows.map((w) => observe(w, input.history, input.recurring));
  const observations = observed.map((o) => o.observation);
  const residuals = observations.map((o) => o.residualMinor);
  const medianResidual = medianMinor(residuals);
  const lowOffset = residuals.reduce((a, b) => (b < a ? b : a)) - medianResidual;
  const highOffset = residuals.reduce((a, b) => (b > a ? b : a)) - medianResidual;

  const composition = applyScenario(
    medianComposition(
      observed.map((o) => ({ residual: o.observation.residualMinor, composition: o.composition })),
    ),
    scenario,
  );
  const baselineMonthly = total(composition);
  if (input.history.some((r) => r.categoryType === "transfer")) warnings.push("transfers_included");

  // Recurring occurrences inside the horizon, scaled by the scenario.
  const first = addDays(asOf, 1);
  const last = addDays(asOf, input.horizonDays);
  const scheduled: ScheduledOccurrence[] = input.recurring
    .flatMap((item) =>
      occurrencesBetween(item, first, last).map((o) => ({
        ...o,
        amountMinor: scaledRecurring(item, scenario),
      })),
    )
    .sort((a, b) =>
      a.date === b.date ? a.label.localeCompare(b.label) : a.date < b.date ? -1 : 1,
    );
  const scheduledByDate = new Map<IsoDate, Minor>();
  for (const s of scheduled)
    scheduledByDate.set(s.date, (scheduledByDate.get(s.date) ?? 0n) + s.amountMinor);

  const dailyCache = new Map<string, Minor[]>();
  const daily = (amount: Minor, date: IsoDate): Minor => {
    const month = date.slice(0, 7);
    const key = `${month}:${amount}`;
    let parts = dailyCache.get(key);
    if (!parts) {
      parts = distributeMonthly(amount, month);
      dailyCache.set(key, parts);
    }
    return parts[dayOfMonth(date) - 1]!;
  };

  const series: ForecastPoint[] = [];
  let median = input.balanceMinor;
  let low = input.balanceMinor;
  let high = input.balanceMinor;
  let lowest = { date: asOf, medianMinor: input.balanceMinor };
  for (let i = 1; i <= input.horizonDays; i += 1) {
    const date = addDays(asOf, i);
    const scheduledToday = scheduledByDate.get(date) ?? 0n;
    median += daily(baselineMonthly, date) + scheduledToday;
    low += daily(baselineMonthly + lowOffset, date) + scheduledToday;
    high += daily(baselineMonthly + highOffset, date) + scheduledToday;
    series.push({
      date,
      medianMinor: median,
      lowMinor: low,
      highMinor: high,
      scheduledMinor: scheduledToday,
    });
    if (median < lowest.medianMinor) lowest = { date, medianMinor: median };
  }

  return {
    kind: "forecast",
    asOf,
    horizonDays: input.horizonDays,
    daysOfHistory,
    startBalanceMinor: input.balanceMinor,
    baselineMonthlyMinor: baselineMonthly,
    bandMonthlyMinor: { low: baselineMonthly + lowOffset, high: baselineMonthly + highOffset },
    observations,
    series,
    scheduled,
    end: { medianMinor: median, lowMinor: low, highMinor: high },
    lowest,
    warnings,
    assumptions: describeAssumptions({
      observations,
      recurring: input.recurring,
      scenario,
      warnings,
      asOf,
    }),
    scenario,
  };
}

function describeAssumptions(args: {
  observations: Observation[];
  recurring: RecurringInput[];
  scenario: Scenario;
  warnings: ForecastWarning[];
  asOf: IsoDate;
}): Assumption[] {
  const { observations, recurring, scenario, warnings, asOf } = args;
  const months = observations
    .map((o) =>
      isYearMonth(o.label)
        ? formatYearMonth(o.label)
        : `${formatIsoDate(o.from)} to ${formatIsoDate(o.to)}`,
    )
    .join(", ");
  const list: Assumption[] = [
    {
      code: "baseline_median",
      source: "history",
      detail: `Day-to-day cash flow follows the median of ${observations.length} observed period${
        observations.length === 1 ? "" : "s"
      } (${months}), spread evenly across each day.`,
    },
    {
      code: "as_of",
      source: "history",
      detail: `The projection starts after ${formatIsoDate(asOf)}, the latest transaction date in this account.`,
    },
    {
      code: "band_range",
      source: "method",
      detail:
        "The shaded range spans the weakest and strongest observed periods; it is not a probability.",
    },
  ];
  const active = recurring.filter((r) => !r.endsOn || r.endsOn > asOf);
  list.push({
    code: "recurring_items",
    source: "recurring",
    detail:
      active.length === 0
        ? "No recurring items are scheduled."
        : `${active.length} recurring item${active.length === 1 ? " is" : "s are"} applied on ${
            active.length === 1 ? "its" : "their"
          } due date and removed from history so ${active.length === 1 ? "it is" : "they are"} not counted twice.`,
  });
  if (warnings.includes("transfers_included")) {
    list.push({
      code: "transfers",
      source: "method",
      detail:
        "Transfers change this account's balance, so they are projected here even though spending analytics exclude them.",
    });
  }
  const overrides = Object.entries(scenario.categoryPct ?? {});
  if (scenario.incomePct !== 0 || scenario.expensesPct !== 0 || overrides.length > 0) {
    const signed = (n: number) => `${n > 0 ? "+" : ""}${n}%`;
    list.push({
      code: "scenario",
      source: "scenario",
      detail: `Scenario applied: income ${signed(scenario.incomePct)}, expenses ${signed(scenario.expensesPct)}${
        overrides.length > 0
          ? `, ${overrides.length} category override${overrides.length === 1 ? "" : "s"}`
          : ""
      }.`,
    });
  }
  return list;
}
