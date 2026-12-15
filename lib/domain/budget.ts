/**
 * Budgets (business rules 3 and 4). Spending against a budget is the magnitude of the
 * category's negative expense splits in that month; refunds (positive splits in the
 * same category) reduce it, but never below zero. Remaining = limit − spending.
 */
import { absMinor, divideRounded, maxBigInt, sumMinor, type Minor } from "./money";
import type { YearMonth } from "./dates";

export type BudgetStatus = "on_track" | "warning" | "over";
export const WARNING_AT_PERCENT = 80n;

export type BudgetSplit = { categoryId: string | null; postedDate: string; amountMinor: Minor };

/** Eligible expense magnitude for one category and month. */
export function spentInMonth(categoryId: string, month: YearMonth, splits: BudgetSplit[]): Minor {
  const net = sumMinor(
    splits
      .filter((s) => s.categoryId === categoryId && s.postedDate.startsWith(month))
      .map((s) => s.amountMinor),
  );
  // Net spending is negative; a month of only refunds counts as zero spending.
  return net < 0n ? absMinor(net) : 0n;
}

export type BudgetEvaluation = {
  limitMinor: Minor;
  carriedInMinor: Minor;
  availableMinor: Minor;
  spentMinor: Minor;
  remainingMinor: Minor; // negative when overspent
  /** Whole percent of the available allowance used (can exceed 100). */
  usedPercent: number;
  status: BudgetStatus;
};

export function evaluateBudget(
  limitMinor: Minor,
  spentMinor: Minor,
  carriedInMinor: Minor = 0n,
): BudgetEvaluation {
  if (limitMinor < 0n) throw new RangeError("limit must not be negative");
  const available = limitMinor + carriedInMinor;
  const remaining = available - spentMinor;
  const usedPercent =
    available === 0n
      ? spentMinor > 0n
        ? 100
        : 0
      : Number(divideRounded(spentMinor * 100n, available));
  const status: BudgetStatus =
    remaining < 0n
      ? "over"
      : spentMinor * 100n >= available * WARNING_AT_PERCENT && spentMinor > 0n
        ? "warning"
        : "on_track"; // exact comparison, no rounding at the threshold
  return {
    limitMinor,
    carriedInMinor,
    availableMinor: available,
    spentMinor,
    remainingMinor: remaining,
    usedPercent,
    status,
  };
}

/**
 * Rollover "carry_unspent": the unspent part of last month's allowance (never an
 * overspend) is added to this month. Only one month back, so it cannot snowball.
 */
export function carriedIn(
  mode: "none" | "carry_unspent",
  previous: { limitMinor: Minor; spentMinor: Minor } | null,
): Minor {
  if (mode !== "carry_unspent" || !previous) return 0n;
  return maxBigInt(0n, previous.limitMinor - previous.spentMinor);
}
