import { describe, expect, it } from "vitest";
import {
  allocateByWeights,
  isBalanced,
  remainingToAllocate,
  validateSplits,
} from "@/lib/domain/splits";

describe("split invariant (VA-F04, business rule 3)", () => {
  it("accepts R100 split into R60 + R40 without creating money (acceptance)", () => {
    const splits = [
      { categoryId: "groceries", amountMinor: -6000n },
      { categoryId: "household", amountMinor: -4000n },
    ];
    expect(remainingToAllocate(-10000n, splits)).toBe(0n);
    expect(isBalanced(-10000n, splits)).toBe(true);
  });

  it("reports the exact remaining amount when unbalanced", () => {
    const problems = validateSplits(-10000n, [
      { categoryId: "a", amountMinor: -6000n },
      { categoryId: "b", amountMinor: -3999n },
    ]);
    expect(problems).toEqual([{ code: "sum_mismatch", remainingMinor: -1n }]);
  });

  it("rejects over-allocation, zero parts, sign flips and empty sets", () => {
    expect(validateSplits(-10000n, [{ categoryId: "a", amountMinor: -10001n }])).toEqual([
      { code: "sum_mismatch", remainingMinor: 1n },
    ]);
    expect(
      validateSplits(-10000n, [
        { categoryId: "a", amountMinor: 0n },
        { categoryId: "b", amountMinor: -10000n },
      ]),
    ).toContainEqual({
      code: "zero_amount",
      index: 0,
    });
    // A positive part inside an expense would let money be invented in one category.
    expect(
      validateSplits(-10000n, [
        { categoryId: "a", amountMinor: -12000n },
        { categoryId: "b", amountMinor: 2000n },
      ]),
    ).toContainEqual({ code: "sign_mismatch", index: 1 });
    expect(validateSplits(-10000n, [])).toEqual([{ code: "empty" }]);
  });

  it("allocates by weights with the largest-remainder method", () => {
    expect(allocateByWeights(-10000n, [1, 1, 1])).toEqual([-3334n, -3333n, -3333n]);
    expect(allocateByWeights(10001n, [60, 40])).toEqual([6001n, 4000n]);
    expect(() => allocateByWeights(100n, [0, 0])).toThrow(RangeError);
  });
});
