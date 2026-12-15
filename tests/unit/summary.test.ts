import { describe, expect, it } from "vitest";
import { summariseMonth, type SplitRow } from "@/lib/domain/summary";

const row = (
  postedDate: string,
  amountMinor: bigint,
  categoryId: string | null,
  categoryType: SplitRow["categoryType"],
): SplitRow => ({
  postedDate,
  amountMinor,
  categoryId,
  categoryType,
});

const rows: SplitRow[] = [
  row("2026-11-25", 3_450_000n, "salary", "income"),
  row("2026-11-01", -1_150_000n, "rent", "expense"),
  row("2026-11-05", -6_000n, "groceries", "expense"),
  row("2026-11-05", -4_000n, "household", "expense"),
  row("2026-11-26", -300_000n, "transfers", "transfer"),
  row("2026-11-27", -15_000n, null, null),
  row("2026-11-28", 2_500n, "groceries", "expense"), // refund
  row("2026-10-30", -99_999n, "rent", "expense"), // other month
];

describe("monthly summary (VA-F06, business rules 1 and 4)", () => {
  const summary = summariseMonth("2026-11", rows);

  it("computes savings = income + expenses with expenses negative", () => {
    expect(summary.incomeMinor).toBe(3_450_000n);
    expect(summary.expensesMinor).toBe(-1_150_000n - 6_000n - 4_000n - 15_000n + 2_500n);
    expect(summary.savingsMinor).toBe(summary.incomeMinor + summary.expensesMinor);
  });

  it("excludes transfers from income and spending by default but reports them", () => {
    expect(summary.transfersMinor).toBe(-300_000n);
    expect(summary.byCategory.find((c) => c.categoryId === "transfers")).toBeUndefined();
    const withTransfers = summariseMonth("2026-11", rows, { includeTransfers: true });
    expect(withTransfers.expensesMinor).toBe(summary.expensesMinor - 300_000n);
  });

  it("treats a refund in an expense category as reduced spending, not income", () => {
    expect(summary.byCategory.find((c) => c.categoryId === "groceries")?.totalMinor).toBe(-3_500n);
  });

  it("keeps uncategorised money visible", () => {
    expect(summary.uncategorisedCount).toBe(1);
    expect(summary.byCategory.find((c) => c.categoryId === null)).toMatchObject({
      kind: "expense",
      totalMinor: -15_000n,
    });
  });

  it("ranks categories by magnitude", () => {
    expect(summary.byCategory[0]?.categoryId).toBe("salary");
    expect(summary.byCategory[1]?.categoryId).toBe("rent");
  });

  it("returns an explicit empty month rather than inventing data", () => {
    const empty = summariseMonth("2027-01", rows);
    expect(empty).toMatchObject({
      rowCount: 0,
      incomeMinor: 0n,
      expensesMinor: 0n,
      byCategory: [],
    });
  });
});
