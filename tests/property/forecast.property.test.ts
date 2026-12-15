import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { forecast, type HistoryRow } from "@/lib/domain/forecast";
import { generateSyntheticDataset } from "@/lib/domain/synthetic";

const monthArb = fc.constantFrom("2026-09", "2026-10", "2026-11");

describe("forecast properties", () => {
  it("keeps the band ordered and the median path free of lost cents", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            month: monthArb,
            day: fc.integer({ min: 1, max: 28 }),
            amount: fc.bigInt({ min: -2_000_000n, max: 2_000_000n }),
          }),
          { minLength: 1, maxLength: 60 },
        ),
        fc.bigInt({ min: -5_000_000n, max: 5_000_000n }),
        fc.constantFrom(30 as const, 60 as const, 90 as const),
        (rows, balance, horizonDays) => {
          const history: HistoryRow[] = [
            { postedDate: "2026-09-01", amountMinor: 0n, categoryId: null, categoryType: null },
            { postedDate: "2026-11-30", amountMinor: 0n, categoryId: null, categoryType: null },
            ...rows.map((r) => ({
              postedDate: `${r.month}-${String(r.day).padStart(2, "0")}`,
              amountMinor: r.amount,
              categoryId: null,
              categoryType: null,
            })),
          ];
          const result = forecast({ history, recurring: [], balanceMinor: balance, horizonDays });
          if (result.kind !== "forecast") throw new Error("expected a forecast");
          expect(result.asOf).toBe("2026-11-30");
          for (const point of result.series) {
            expect(point.lowMinor <= point.medianMinor).toBe(true);
            expect(point.medianMinor <= point.highMinor).toBe(true);
          }
          // The projection starts on 1 December, so after 31 days exactly one monthly
          // baseline has been added, to the cent.
          if (horizonDays >= 31) {
            expect(result.series[30]!.medianMinor - balance).toBe(result.baselineMonthlyMinor);
          }
        },
      ),
      { numRuns: 150 },
    );
  });

  it("is deterministic for the synthetic demo dataset", () => {
    const data = generateSyntheticDataset();
    const categoryType = new Map(data.categories.map((c) => [c.id, c.type]));
    const account = data.accounts[0]!;
    const history: HistoryRow[] = data.transactions
      .filter((t) => t.accountId === account.id)
      .flatMap((t) =>
        t.splits.map((s) => ({
          postedDate: t.postedDate,
          amountMinor: s.amountMinor,
          categoryId: s.categoryId,
          categoryType: s.categoryId ? (categoryType.get(s.categoryId) ?? null) : null,
        })),
      );
    const recurring = data.recurring
      .filter((r) => r.accountId === account.id)
      .map((r) => ({
        ...r,
        endsOn: null,
        categoryType: categoryType.get(r.categoryId) ?? null,
      }));
    const run = () => forecast({ history, recurring, balanceMinor: 0n, horizonDays: 90 });
    const first = run();
    expect(first.kind).toBe("forecast");
    expect(run()).toEqual(first);
    if (first.kind === "forecast") {
      expect(first.observations.map((o) => o.label)).toEqual(["2026-09", "2026-10", "2026-11"]);
      expect(first.warnings).not.toContain("insufficient_history");
    }
  });
});
