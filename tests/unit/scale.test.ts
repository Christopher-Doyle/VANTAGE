import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { niceRange, niceTicks } from "@/lib/domain/scale";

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

describe("niceRange", () => {
  it("covers ranges that cross zero with round steps", () => {
    expect(niceRange(-1_230_000n, 2_870_000n)).toEqual([
      -2_000_000n,
      -1_000_000n,
      0n,
      1_000_000n,
      2_000_000n,
      3_000_000n,
    ]);
    expect(niceRange(1_810_000n, 1_960_000n)).toEqual([
      1_800_000n,
      1_850_000n,
      1_900_000n,
      1_950_000n,
      2_000_000n,
    ]);
  });

  it("gives a flat series a visible range", () => {
    const ticks = niceRange(500_000n, 500_000n);
    expect(ticks[0]! <= 500_000n && ticks.at(-1)! >= 500_000n).toBe(true);
    expect(ticks.length).toBeGreaterThanOrEqual(2);
  });

  it("always covers both ends with at most six round ticks", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: -(10n ** 14n), max: 10n ** 14n }),
        fc.bigInt({ min: -(10n ** 14n), max: 10n ** 14n }),
        (a, b) => {
          const [min, max] = a < b ? [a, b] : [b, a];
          const ticks = niceRange(min, max);
          expect(ticks[0]! <= min).toBe(true);
          expect(ticks.at(-1)! >= max).toBe(true);
          expect(ticks.length).toBeGreaterThanOrEqual(2);
          expect(ticks.length).toBeLessThanOrEqual(6);
          const step = ticks[1]! - ticks[0]!;
          for (let i = 1; i < ticks.length; i += 1) expect(ticks[i]! - ticks[i - 1]!).toBe(step);
          expect(["1", "2", "25", "5"]).toContain(step.toString().replace(/0+$/, ""));
        },
      ),
    );
  });
});
