import { describe, expect, it } from "vitest";
import {
  applyPercent,
  currencyExponent,
  divideRounded,
  formatCompactMoney,
  formatMoney,
  isCurrencyCode,
  moneyParts,
  sumMinor,
  toDecimalString,
} from "@/lib/domain/money";

// en-ZA uses a no-break space as the group separator and a comma decimal.
const normalise = (s: string) => s.replace(/\s/g, " ");

describe("money (VA-N01: integer minor units only)", () => {
  it("renders exact decimal strings from bigint minor units", () => {
    expect(toDecimalString(123456n)).toBe("1234.56");
    expect(toDecimalString(-5n)).toBe("-0.05");
    expect(toDecimalString(0n)).toBe("0.00");
    expect(toDecimalString(1234n, 0)).toBe("1234");
  });

  it("keeps precision far beyond Number.MAX_SAFE_INTEGER", () => {
    const huge = 9_007_199_254_740_993_01n; // not representable as a double
    expect(toDecimalString(huge)).toBe("9007199254740993.01");
  });

  it("formats ZAR with Intl en-ZA", () => {
    expect(normalise(formatMoney(123456n))).toBe("R 1 234,56");
    expect(normalise(formatMoney(-10000n))).toBe("-R 100,00");
    expect(normalise(formatMoney(2500n, { signDisplay: "exceptZero" }))).toBe("+R 25,00");
  });

  it("uses the currency's own minor-unit exponent", () => {
    expect(currencyExponent("ZAR")).toBe(2);
    expect(currencyExponent("JPY")).toBe(0);
  });

  it("splits a figure for display without losing the sign", () => {
    const parts = moneyParts(-1234567n);
    expect(parts.sign).toBe("-");
    expect(parts.symbol).toBe("R");
    expect(normalise(parts.integer)).toBe("12 345");
    expect(parts.decimal).toBe(",");
    expect(parts.fraction).toBe("67");
  });

  it("sums exactly", () => {
    expect(sumMinor([10n, -3n, 1n])).toBe(8n);
    expect(sumMinor([])).toBe(0n);
  });

  it("applies percentage shifts with half-away-from-zero rounding", () => {
    expect(applyPercent(1000n, 10)).toBe(1100n);
    expect(applyPercent(-1000n, 10)).toBe(-1100n);
    expect(applyPercent(333n, -50)).toBe(167n); // 166.5 → 167
    expect(applyPercent(-333n, -50)).toBe(-167n);
    expect(applyPercent(1000n, 1250, 100)).toBe(1125n); // +12.5 %
  });

  it("rejects fractional percentages and division by zero", () => {
    expect(() => applyPercent(100n, 1.5)).toThrow(RangeError);
    expect(() => divideRounded(1n, 0n)).toThrow(RangeError);
  });

  it("validates ISO currency codes", () => {
    expect(isCurrencyCode("ZAR")).toBe(true);
    expect(isCurrencyCode("zar")).toBe(false);
    expect(isCurrencyCode("RAND")).toBe(false);
  });
});

describe("formatCompactMoney", () => {
  it("shortens large amounts for chart axes without losing the sign", () => {
    expect(normalise(formatCompactMoney(0n))).toBe("R 0");
    expect(normalise(formatCompactMoney(1_250_000n))).toBe("R 12,5K");
    expect(normalise(formatCompactMoney(150_000_000n))).toBe("R 1,5M");
    expect(normalise(formatCompactMoney(-450_050n))).toBe("-R 4,5K");
  });

  it("accepts amounts beyond the float-safe integer range", () => {
    // 2^53 + 1 rand and one cent, more than a float holds exactly.
    expect(normalise(formatCompactMoney(900_719_925_474_099_301n))).toBe("R 9007,2T");
  });
});
