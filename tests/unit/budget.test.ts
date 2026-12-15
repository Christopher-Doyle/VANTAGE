import { describe, expect, it } from "vitest";
import { carriedIn, evaluateBudget, spentInMonth, type BudgetSplit } from "@/lib/domain/budget";

const splits: BudgetSplit[] = [
  { categoryId: "groceries", postedDate: "2026-11-03", amountMinor: -142_385n },
  { categoryId: "groceries", postedDate: "2026-11-09", amountMinor: -6_000n }, // R60 part of a split
  { categoryId: "household", postedDate: "2026-11-09", amountMinor: -4_000n }, // R40 part
  { categoryId: "groceries", postedDate: "2026-11-20", amountMinor: 2_500n }, // refund
  { categoryId: "groceries", postedDate: "2026-10-31", amountMinor: -99_999n }, // other month
  { categoryId: null, postedDate: "2026-11-11", amountMinor: -50_000n },
];

describe("budgets (VA-F05, business rules 3 and 4)", () => {
  it("counts the absolute value of negative expense splits, net of refunds", () => {
    expect(spentInMonth("groceries", "2026-11", splits)).toBe(142_385n + 6_000n - 2_500n);
    expect(spentInMonth("household", "2026-11", splits)).toBe(4_000n);
  });

  it("reduces the matching month's budget by exactly the imported cents (acceptance)", () => {
    const evaluation = evaluateBudget(650_000n, spentInMonth("groceries", "2026-11", splits));
    expect(evaluation.remainingMinor).toBe(650_000n - 145_885n);
  });

  it("never treats a refund-only month as negative spending", () => {
    expect(
      spentInMonth("groceries", "2026-12", [
        { categoryId: "groceries", postedDate: "2026-12-01", amountMinor: 500n },
      ]),
    ).toBe(0n);
  });

  it("flags warning at 80% and over when remaining goes negative", () => {
    expect(evaluateBudget(10_000n, 7_999n).status).toBe("on_track");
    expect(evaluateBudget(10_000n, 8_000n).status).toBe("warning");
    expect(evaluateBudget(10_000n, 10_000n)).toMatchObject({
      status: "warning",
      remainingMinor: 0n,
      usedPercent: 100,
    });
    expect(evaluateBudget(10_000n, 10_001n)).toMatchObject({ status: "over", remainingMinor: -1n });
  });

  it("handles a zero limit without dividing by zero", () => {
    expect(evaluateBudget(0n, 0n)).toMatchObject({ usedPercent: 0, status: "on_track" });
    expect(evaluateBudget(0n, 1n)).toMatchObject({ usedPercent: 100, status: "over" });
  });

  it("carries only unspent allowance, one month back, when enabled", () => {
    expect(carriedIn("carry_unspent", { limitMinor: 10_000n, spentMinor: 7_000n })).toBe(3_000n);
    expect(carriedIn("carry_unspent", { limitMinor: 10_000n, spentMinor: 12_000n })).toBe(0n);
    expect(carriedIn("none", { limitMinor: 10_000n, spentMinor: 7_000n })).toBe(0n);
    expect(evaluateBudget(10_000n, 12_000n, 3_000n)).toMatchObject({
      availableMinor: 13_000n,
      remainingMinor: 1_000n,
    });
  });

  it("rejects negative limits", () => {
    expect(() => evaluateBudget(-1n, 0n)).toThrow(RangeError);
  });
});
