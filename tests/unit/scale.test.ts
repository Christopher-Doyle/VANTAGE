import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { niceTicks } from "@/lib/domain/scale";

describe("niceTicks", () => {
  it("picks round steps that cover the largest value", () => {
    expect(niceTicks(3_800_000n)).toEqual([0n, 1_000_000n, 2_000_000n, 3_000_000n, 4_000_000n]);
    expect(niceTicks(1_729_254n)).toEqual([0n, 500_000n, 1_000_000n, 1_500_000n, 2_000_000n]);
    expect(niceTicks(9_000n)).toEqual([0n, 2_500n, 5_000n, 7_500n, 10_000n]);
    expect(niceTicks(250n)).toEqual([0n, 100n, 200n, 300n]);
  });

  it("returns a usable axis for an empty chart", () => {
    expect(niceTicks(0n)).toEqual([0n, 100n]);
  });

  it("always starts at zero, covers the max and uses a round step", () => {
    fc.assert(
      fc.property(fc.bigInt({ min: 1n, max: 10n ** 15n }), (max) => {
        const ticks = niceTicks(max);
        expect(ticks[0]).toBe(0n);
        expect(ticks.at(-1)! >= max).toBe(true);
        expect(ticks.length).toBeGreaterThanOrEqual(2);
        expect(ticks.length).toBeLessThanOrEqual(6);
        const step = ticks[1]!;
        const digits = step.toString().replace(/0+$/, "");
        expect(["1", "2", "25", "5"]).toContain(digits);
      }),
    );
  });
});
