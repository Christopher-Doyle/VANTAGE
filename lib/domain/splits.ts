/**
 * Split allocation (business rule 3): the splits of a transaction must sum exactly to
 * the transaction amount, every split carries the transaction's sign, and no split is
 * zero. These checks run in the browser for feedback, in the API for enforcement, and
 * a deferred database trigger backs them up.
 */
import { absMinor, divideRounded, sumMinor, type Minor } from "./money";

export type SplitDraft = { categoryId: string | null; amountMinor: Minor; note?: string | null };

export type SplitProblem =
  | { code: "empty" }
  | { code: "too_many"; max: number }
  | { code: "zero_amount"; index: number }
  | { code: "sign_mismatch"; index: number }
  | { code: "sum_mismatch"; remainingMinor: Minor };

export const MAX_SPLITS = 20;

/** Amount still to allocate: positive or negative remainder, zero when balanced. */
export function remainingToAllocate(
  total: Minor,
  splits: Pick<SplitDraft, "amountMinor">[],
): Minor {
  return total - sumMinor(splits.map((s) => s.amountMinor));
}

export function validateSplits(total: Minor, splits: SplitDraft[]): SplitProblem[] {
  const problems: SplitProblem[] = [];
  if (splits.length === 0) return [{ code: "empty" }];
  if (splits.length > MAX_SPLITS) problems.push({ code: "too_many", max: MAX_SPLITS });
  splits.forEach((split, index) => {
    if (split.amountMinor === 0n) problems.push({ code: "zero_amount", index });
    else if (total !== 0n && split.amountMinor < 0n !== total < 0n) {
      problems.push({ code: "sign_mismatch", index });
    }
  });
  const remaining = remainingToAllocate(total, splits);
  if (remaining !== 0n) problems.push({ code: "sum_mismatch", remainingMinor: remaining });
  return problems;
}

export function isBalanced(total: Minor, splits: SplitDraft[]): boolean {
  return validateSplits(total, splits).length === 0;
}

/**
 * Splits `total` into parts proportional to integer weights using the largest-remainder
 * method, so the parts always sum to `total` exactly. Useful for "split evenly".
 */
export function allocateByWeights(total: Minor, weights: number[]): Minor[] {
  if (weights.length === 0) throw new RangeError("at least one weight is required");
  if (weights.some((w) => !Number.isInteger(w) || w < 0)) {
    throw new RangeError("weights must be non-negative integers");
  }
  const weightSum = BigInt(weights.reduce((a, b) => a + b, 0));
  if (weightSum === 0n) throw new RangeError("weights must not all be zero");
  const magnitude = absMinor(total);
  const sign = total < 0n ? -1n : 1n;
  const floors = weights.map((w) => (magnitude * BigInt(w)) / weightSum);
  const remainders = weights.map((w, i) => ({ i, r: (magnitude * BigInt(w)) % weightSum }));
  let leftover = magnitude - sumMinor(floors);
  remainders.sort((a, b) => (b.r === a.r ? a.i - b.i : b.r > a.r ? 1 : -1));
  for (const { i } of remainders) {
    if (leftover === 0n) break;
    floors[i] = floors[i]! + 1n;
    leftover -= 1n;
  }
  return floors.map((part) => part * sign);
}

/** Percentage of a total, rounded half away from zero (for display hints only). */
export function shareOf(part: Minor, total: Minor): Minor {
  if (total === 0n) return 0n;
  return divideRounded(part * 100n, total);
}
