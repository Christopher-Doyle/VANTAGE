import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { allocateByWeights, isBalanced } from "@/lib/domain/splits";

const amount = fc.bigInt({ min: -10_000_000_000n, max: 10_000_000_000n }).filter((v) => v !== 0n);
const weights = fc
  .array(fc.integer({ min: 0, max: 1000 }), { minLength: 1, maxLength: 20 })
  .filter((w) => w.some((x) => x > 0));

describe("split properties (VA-F04)", () => {
  it("weighted allocation always sums exactly to the original amount", () => {
    fc.assert(
      fc.property(amount, weights, (total, w) => {
        const parts = allocateByWeights(total, w);
        expect(parts.reduce((a, b) => a + b, 0n)).toBe(total);
        expect(parts.every((p) => p === 0n || p < 0n === total < 0n)).toBe(true);
      }),
    );
  });

  it("any split set produced from non-zero parts of the same sign is balanced", () => {
    fc.assert(
      fc.property(amount, weights, (total, w) => {
        const splits = allocateByWeights(total, w)
          .filter((p) => p !== 0n)
          .map((amountMinor, i) => ({ categoryId: `c${i}`, amountMinor }));
        expect(isBalanced(total, splits)).toBe(true);
      }),
    );
  });

  it("moving any cent between splits keeps the set balanced; adding one breaks it", () => {
    fc.assert(
      fc.property(fc.bigInt({ min: -1_000_000n, max: -3n }), (total) => {
        const [a, b] = allocateByWeights(total, [1, 1]) as [bigint, bigint];
        expect(
          isBalanced(total, [
            { categoryId: "x", amountMinor: a + 1n },
            { categoryId: "y", amountMinor: b - 1n },
          ]),
        ).toBe(a + 1n !== 0n);
        expect(
          isBalanced(total, [
            { categoryId: "x", amountMinor: a - 1n },
            { categoryId: "y", amountMinor: b },
          ]),
        ).toBe(false);
      }),
    );
  });
});
