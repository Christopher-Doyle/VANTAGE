/**
 * Monthly analytics (business rules 1 and 4). Works on split-level rows so a split
 * transaction contributes to each of its categories. Transfers between the owner's own
 * accounts are excluded from income and spending by default; uncategorised money is
 * classified by its sign and reported as such, never silently dropped.
 */
import { absMinor, sumMinor, type Minor } from "./money";
import type { YearMonth } from "./dates";

export type CategoryKind = "income" | "expense" | "transfer";

export type SplitRow = {
  postedDate: string; // YYYY-MM-DD
  amountMinor: Minor; // split amount, signed
  categoryId: string | null;
  categoryType: CategoryKind | null;
};

export type CategoryTotal = {
  categoryId: string | null; // null = uncategorised
  kind: "income" | "expense";
  totalMinor: Minor; // signed: income positive, expenses negative
};

export type MonthSummary = {
  month: YearMonth;
  incomeMinor: Minor;
  /** Negative (expenses are negative). */
  expensesMinor: Minor;
  /** income + expenses. */
  savingsMinor: Minor;
  /** Signed total of transfer-category splits, reported separately and excluded above. */
  transfersMinor: Minor;
  byCategory: CategoryTotal[];
  uncategorisedCount: number;
  rowCount: number;
};

type Options = { includeTransfers?: boolean };

/** How a split is treated: an explicit category type wins; otherwise the sign decides. */
export function classify(row: SplitRow): CategoryKind {
  if (row.categoryType) return row.categoryType;
  return row.amountMinor < 0n ? "expense" : "income";
}

export function summariseMonth(
  month: YearMonth,
  rows: SplitRow[],
  options: Options = {},
): MonthSummary {
  const inMonth = rows.filter((r) => r.postedDate.startsWith(month));
  let income = 0n;
  let expenses = 0n;
  let transfers = 0n;
  let uncategorisedCount = 0;
  const totals = new Map<string, CategoryTotal>();

  for (const row of inMonth) {
    if (!row.categoryId) uncategorisedCount += 1;
    let kind = classify(row);
    if (kind === "transfer") {
      transfers += row.amountMinor;
      if (!options.includeTransfers) continue;
      kind = row.amountMinor < 0n ? "expense" : "income";
    }
    // An expense category with a refund (positive) reduces spending rather than adding income.
    if (kind === "expense") expenses += row.amountMinor;
    else income += row.amountMinor;

    const key = `${kind}:${row.categoryId ?? "none"}`;
    const current = totals.get(key);
    if (current) current.totalMinor += row.amountMinor;
    else totals.set(key, { categoryId: row.categoryId, kind, totalMinor: row.amountMinor });
  }

  const byCategory = [...totals.values()].sort((a, b) => {
    const diff = absMinor(b.totalMinor) - absMinor(a.totalMinor);
    return diff === 0n
      ? String(a.categoryId).localeCompare(String(b.categoryId))
      : diff > 0n
        ? 1
        : -1;
  });

  return {
    month,
    incomeMinor: income,
    expensesMinor: expenses,
    savingsMinor: income + expenses,
    transfersMinor: transfers,
    byCategory,
    uncategorisedCount,
    rowCount: inMonth.length,
  };
}

export function summariseMonths(
  months: YearMonth[],
  rows: SplitRow[],
  options: Options = {},
): MonthSummary[] {
  return months.map((month) => summariseMonth(month, rows, options));
}

/** Change from the previous month; null when there is no previous observation. */
export function delta(current: Minor, previous: Minor | null): Minor | null {
  return previous === null ? null : current - previous;
}

export function totalSpending(summary: MonthSummary): Minor {
  return absMinor(
    sumMinor(summary.byCategory.filter((c) => c.kind === "expense").map((c) => c.totalMinor)),
  );
}
