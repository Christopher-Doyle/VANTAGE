import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { evaluateBudget, spentInMonth } from "@/lib/domain/budget";
import { allocateByWeights } from "@/lib/domain/splits";

describe("budget properties (VA-F05)", () => {
  it("remaining = limit − spent, consistent with how a transaction is split", () => {
    fc.assert(
      fc.property(
        fc.array(fc.bigInt({ min: -500_000n, max: -1n }), { minLength: 1, maxLength: 30 }),
        fc.array(fc.integer({ min: 1, max: 9 }), { minLength: 2, maxLength: 4 }),
        fc.bigInt({ min: 0n, max: 10_000_000n }),
        (amounts, weights, limit) => {
          // Split each expense across categories c0..cN, then budget each category.
          const splits = amounts.flatMap((amount, t) =>
            allocateByWeights(amount, weights).map((part, i) => ({
              categoryId: `c${i}`,
              postedDate: `2026-11-${String((t % 28) + 1).padStart(2, "0")}`,
              amountMinor: part,
            })),
          );
          const perCategory = weights.map((_, i) => spentInMonth(`c${i}`, "2026-11", splits));
          const total = amounts.reduce((a, b) => a + b, 0n);
          // Splitting never creates or loses spending across categories.
          expect(perCategory.reduce((a, b) => a + b, 0n)).toBe(-total);
          for (const spent of perCategory) {
            const evaluation = evaluateBudget(limit, spent);
            expect(evaluation.remainingMinor).toBe(limit - spent);
          }
        },
      ),
    );
  });
});
