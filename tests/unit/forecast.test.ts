import { describe, expect, it } from "vitest";
import {
  completeMonths,
  forecast,
  medianMinor,
  occurrencesBetween,
  type HistoryRow,
  type RecurringInput,
} from "@/lib/domain/forecast";
import { addDays } from "@/lib/domain/dates";

const row = (
  postedDate: string,
  amountMinor: bigint,
  categoryId: string | null = null,
  categoryType: HistoryRow["categoryType"] = null,
): HistoryRow => ({ postedDate, amountMinor, categoryId, categoryType });

/** One row per month on the 10th, plus a row on 1 September so history starts there. */
function monthlyNets(nets: [string, bigint][]): HistoryRow[] {
  return [row("2026-09-01", 0n), ...nets.map(([month, net]) => row(`${month}-10`, net))];
}

const salary: RecurringInput = {
  id: "salary",
  label: "Salary",
  amountMinor: 3_000_000n,
  cadence: "monthly",
  startsOn: "2026-01-25",
  categoryId: "income",
  categoryType: "income",
};

describe("forecast (business rules 5 and 6)", () => {
  it("returns no forecast without history or with fewer than 30 days", () => {
    expect(
      forecast({ history: [], recurring: [], balanceMinor: 0n, horizonDays: 30 }),
    ).toMatchObject({ kind: "no_forecast", reason: "no_history" });

    const short = forecast({
      history: [row("2026-11-17", -100n), row("2026-12-15", -100n)],
      recurring: [],
      balanceMinor: 0n,
      horizonDays: 30,
    });
    expect(short).toMatchObject({
      kind: "no_forecast",
      reason: "under_30_days",
      daysOfHistory: 29,
    });
  });

  it("falls back to the trailing 30 days with warnings when no month is complete", () => {
    const result = forecast({
      history: [row("2026-11-16", -3_000n), row("2026-12-15", -3_000n)],
      recurring: [],
      balanceMinor: 10_000n,
      horizonDays: 30,
    });
    if (result.kind !== "forecast") throw new Error("expected a forecast");
    expect(result.daysOfHistory).toBe(30);
    expect(result.observations).toHaveLength(1);
    expect(result.observations[0]).toMatchObject({ label: "last 30 days", residualMinor: -6_000n });
    expect(result.warnings).toEqual(
      expect.arrayContaining(["no_complete_month", "insufficient_history", "single_observation"]),
    );
  });

  it("selects the last three complete calendar months", () => {
    expect(completeMonths("2026-07-03", "2026-12-15").map((w) => w.label)).toEqual([
      "2026-09",
      "2026-10",
      "2026-11",
    ]);
    expect(completeMonths("2026-07-03", "2026-11-30").map((w) => w.label)).toEqual([
      "2026-09",
      "2026-10",
      "2026-11",
    ]);
    expect(completeMonths("2026-10-02", "2026-12-15").map((w) => w.label)).toEqual(["2026-11"]);
  });

  it("uses the median of the last three months as the monthly baseline", () => {
    const result = forecast({
      history: [
        ...monthlyNets([
          ["2026-09", 100_00n],
          ["2026-10", 900_00n],
          ["2026-11", 300_00n],
        ]),
        row("2026-12-15", 0n),
      ],
      recurring: [],
      balanceMinor: 1_000_00n,
      horizonDays: 30,
    });
    if (result.kind !== "forecast") throw new Error("expected a forecast");
    expect(result.baselineMonthlyMinor).toBe(300_00n);
    expect(result.bandMonthlyMinor).toEqual({ low: 100_00n, high: 900_00n });
    expect(result.warnings).not.toContain("insufficient_history");
    expect(result.series).toHaveLength(30);
    expect(result.series[0]!.date).toBe("2026-12-16");
    // 16 remaining December days of a 31-day month plus 14 January days.
    const december = (300_00n * 16n) / 31n;
    expect(result.end.medianMinor - 1_000_00n).toBeGreaterThanOrEqual(
      december + (300_00n * 14n) / 31n,
    );
    expect(result.end.medianMinor - 1_000_00n).toBeLessThanOrEqual(
      december + (300_00n * 14n) / 31n + 2n,
    );
    for (const point of result.series) {
      expect(point.lowMinor).toBeLessThanOrEqual(point.medianMinor);
      expect(point.highMinor).toBeGreaterThanOrEqual(point.medianMinor);
    }
  });

  it("averages the two middle months when only two are available", () => {
    expect(medianMinor([10n, 21n])).toBe(16n); // 15.5 rounds half away from zero
    expect(medianMinor([-10n, -21n])).toBe(-16n);
    expect(medianMinor([5n, 1n, 3n])).toBe(3n);
  });

  it("does not double-count recurring items that already appear in history", () => {
    const history: HistoryRow[] = [row("2026-09-01", 0n)];
    for (const month of ["2026-09", "2026-10", "2026-11"]) {
      history.push(row(`${month}-25`, 3_000_000n, "income", "income"));
      history.push(row(`${month}-12`, -2_000_000n, "groceries", "expense"));
    }
    history.push(row("2026-12-14", 0n));
    const result = forecast({ history, recurring: [salary], balanceMinor: 0n, horizonDays: 30 });
    if (result.kind !== "forecast") throw new Error("expected a forecast");
    expect(result.observations.every((o) => o.residualMinor === -2_000_000n)).toBe(true);
    expect(result.baselineMonthlyMinor).toBe(-2_000_000n);
    expect(result.scheduled.map((s) => s.date)).toEqual(["2026-12-25"]);
    const christmas = result.series.find((p) => p.date === "2026-12-25")!;
    expect(christmas.scheduledMinor).toBe(3_000_000n);
  });

  it("applies scenario percentages to income, expenses and category overrides", () => {
    const history: HistoryRow[] = [row("2026-09-01", 0n)];
    for (const month of ["2026-09", "2026-10", "2026-11"]) {
      history.push(row(`${month}-02`, 1_000_000n, "pay", "income"));
      history.push(row(`${month}-03`, -400_000n, "food", "expense"));
      history.push(row(`${month}-04`, -100_000n, "fuel", "expense"));
    }
    history.push(row("2026-12-14", 0n));
    const base = { history, recurring: [], balanceMinor: 0n, horizonDays: 30 as const };

    const plain = forecast(base);
    const shifted = forecast({
      ...base,
      scenario: { incomePct: -10, expensesPct: 10, categoryPct: { fuel: 50 } },
    });
    if (plain.kind !== "forecast" || shifted.kind !== "forecast")
      throw new Error("expected forecasts");
    expect(plain.baselineMonthlyMinor).toBe(500_000n);
    // income 900 000, food -440 000, fuel -150 000
    expect(shifted.baselineMonthlyMinor).toBe(310_000n);
    expect(shifted.assumptions.map((a) => a.code)).toContain("scenario");
  });

  it("scales recurring items by the scenario too", () => {
    const history = [row("2026-09-01", 0n), row("2026-12-14", 0n)];
    const result = forecast({
      history,
      recurring: [salary],
      balanceMinor: 0n,
      horizonDays: 30,
      scenario: { incomePct: -20, expensesPct: 0 },
    });
    if (result.kind !== "forecast") throw new Error("expected a forecast");
    expect(result.scheduled[0]!.amountMinor).toBe(2_400_000n);
  });

  it("rejects out-of-range or fractional scenario values", () => {
    const base = {
      history: [row("2026-09-01", 0n)],
      recurring: [],
      balanceMinor: 0n,
      horizonDays: 30 as const,
    };
    expect(() => forecast({ ...base, scenario: { incomePct: 101, expensesPct: 0 } })).toThrow(
      RangeError,
    );
    expect(() => forecast({ ...base, scenario: { incomePct: 0, expensesPct: 2.5 } })).toThrow(
      RangeError,
    );
  });

  it("discloses transfers, the method and the recurring items as assumptions", () => {
    const history = [
      row("2026-09-01", 0n),
      row("2026-10-05", -50_000n, "transfers", "transfer"),
      row("2026-12-14", 0n),
    ];
    const result = forecast({ history, recurring: [salary], balanceMinor: 0n, horizonDays: 60 });
    if (result.kind !== "forecast") throw new Error("expected a forecast");
    expect(result.warnings).toContain("transfers_included");
    expect(result.assumptions.map((a) => a.code)).toEqual([
      "baseline_median",
      "as_of",
      "band_range",
      "recurring_items",
      "transfers",
    ]);
    expect(result.series).toHaveLength(60);
  });

  it("tracks the lowest projected balance", () => {
    const history = monthlyNets([
      ["2026-09", -100_00n],
      ["2026-10", -100_00n],
      ["2026-11", -100_00n],
    ]);
    const result = forecast({ history, recurring: [], balanceMinor: 50_00n, horizonDays: 90 });
    if (result.kind !== "forecast") throw new Error("expected a forecast");
    expect(result.lowest.date).toBe(result.series.at(-1)!.date);
    expect(result.lowest.medianMinor).toBe(result.end.medianMinor);
  });
});

describe("recurring schedule", () => {
  it("clamps monthly items to the last day of short months", () => {
    const item: RecurringInput = { ...salary, startsOn: "2026-01-31" };
    expect(occurrencesBetween(item, "2027-02-01", "2027-04-30").map((o) => o.date)).toEqual([
      "2027-02-28",
      "2027-03-31",
      "2027-04-30",
    ]);
    expect(occurrencesBetween(item, "2028-02-01", "2028-02-29").map((o) => o.date)).toEqual([
      "2028-02-29",
    ]);
  });

  it("repeats weekly items every seven days from their start", () => {
    const item: RecurringInput = { ...salary, cadence: "weekly", startsOn: "2026-12-02" };
    expect(occurrencesBetween(item, "2026-12-10", "2026-12-31").map((o) => o.date)).toEqual([
      "2026-12-16",
      "2026-12-23",
      "2026-12-30",
    ]);
  });

  it("respects start and end dates", () => {
    const item: RecurringInput = { ...salary, startsOn: "2026-12-20", endsOn: "2027-01-31" };
    expect(occurrencesBetween(item, "2026-12-01", "2027-03-31").map((o) => o.date)).toEqual([
      "2026-12-20",
      "2027-01-20",
    ]);
    expect(occurrencesBetween(item, addDays("2027-01-31", 1), "2027-03-31")).toEqual([]);
  });
});
