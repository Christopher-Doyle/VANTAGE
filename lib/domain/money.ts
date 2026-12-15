/**
 * Money is always a signed integer count of minor units (cents for ZAR), held as a
 * `bigint`. Nothing in this module converts an amount to a JavaScript `number`, so no
 * binary floating-point rounding can creep into stored or computed values (VA-N01).
 */

export type Minor = bigint;

export const DEFAULT_CURRENCY = "ZAR";
export const DISPLAY_LOCALE = "en-ZA";

/** ISO 4217 currency codes are three upper-case letters. */
export function isCurrencyCode(code: string): boolean {
  return /^[A-Z]{3}$/.test(code);
}

/** Number of minor-unit digits for a currency (2 for ZAR, 0 for JPY). */
export function currencyExponent(currency: string): number {
  return (
    new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
      .maximumFractionDigits ?? 2
  );
}

/** Exact decimal string for a minor amount, e.g. -123456n, 2 → "-1234.56". */
export function toDecimalString(minor: Minor, exponent = 2): string {
  const negative = minor < 0n;
  const digits = (negative ? -minor : minor).toString().padStart(exponent + 1, "0");
  const whole = exponent === 0 ? digits : digits.slice(0, -exponent);
  const fraction = exponent === 0 ? "" : `.${digits.slice(-exponent)}`;
  return `${negative ? "-" : ""}${whole}${fraction}`;
}

const formatterCache = new Map<string, Intl.NumberFormat>();

function formatter(currency: string, signDisplay: Intl.NumberFormatOptions["signDisplay"]) {
  const key = `${currency}:${signDisplay}`;
  let cached = formatterCache.get(key);
  if (!cached) {
    cached = new Intl.NumberFormat(DISPLAY_LOCALE, {
      style: "currency",
      currency,
      signDisplay,
    });
    formatterCache.set(key, cached);
  }
  return cached;
}

type FormatOptions = {
  currency?: string;
  /** "auto" shows "-" for negatives only; "exceptZero" also shows "+" for income. */
  signDisplay?: "auto" | "exceptZero" | "never";
};

/**
 * Formats minor units in the account currency with `Intl.NumberFormat('en-ZA')`.
 * The amount is passed to Intl as an exact decimal string, never as a float.
 */
export function formatMoney(minor: Minor, options: FormatOptions = {}): string {
  const currency = options.currency ?? DEFAULT_CURRENCY;
  const decimal = toDecimalString(minor, currencyExponent(currency));
  // Intl accepts exact decimal strings (ECMA-402 NumberFormat v3).
  return formatter(currency, options.signDisplay ?? "auto").format(decimal as unknown as number);
}

const compactCache = new Map<string, Intl.NumberFormat>();

/**
 * Short form for chart axes, such as "R 12 k" or "R 1,5 m". Like formatMoney it passes an
 * exact decimal string to Intl, so no amount ever goes through a float.
 */
export function formatCompactMoney(minor: Minor, currency: string = DEFAULT_CURRENCY): string {
  let cached = compactCache.get(currency);
  if (!cached) {
    cached = new Intl.NumberFormat(DISPLAY_LOCALE, {
      style: "currency",
      currency,
      notation: "compact",
      maximumFractionDigits: 1,
    });
    compactCache.set(currency, cached);
  }
  return cached.format(toDecimalString(minor, currencyExponent(currency)) as unknown as number);
}

export type MoneyParts = {
  sign: "" | "-" | "+";
  symbol: string;
  integer: string;
  fraction: string;
  decimal: string;
};

/** Splits a formatted amount so the UI can render a large figure with a small symbol. */
export function moneyParts(minor: Minor, options: FormatOptions = {}): MoneyParts {
  const currency = options.currency ?? DEFAULT_CURRENCY;
  const decimal = toDecimalString(minor < 0n ? -minor : minor, currencyExponent(currency));
  const parts = formatter(currency, "never").formatToParts(decimal as unknown as number);
  const sign = minor < 0n ? "-" : minor > 0n && options.signDisplay === "exceptZero" ? "+" : "";
  return {
    sign,
    symbol: parts.find((p) => p.type === "currency")?.value ?? currency,
    integer: parts
      .filter((p) => p.type === "integer" || p.type === "group")
      .map((p) => p.value)
      .join(""),
    decimal: parts.find((p) => p.type === "decimal")?.value ?? "",
    fraction: parts.find((p) => p.type === "fraction")?.value ?? "",
  };
}

export function sumMinor(values: Iterable<Minor>): Minor {
  let total = 0n;
  for (const value of values) total += value;
  return total;
}

export function absMinor(value: Minor): Minor {
  return value < 0n ? -value : value;
}

/**
 * Integer percentage change applied to an amount with half-away-from-zero rounding,
 * computed entirely in bigint: applyPercent(1000n, 10) → 1100n.
 * `percentTimes100` allows two decimal places: 1250 = 12.5 %.
 */
export function applyPercent(value: Minor, percent: number, percentScale = 1): Minor {
  if (!Number.isInteger(percent) || !Number.isInteger(percentScale) || percentScale <= 0) {
    throw new RangeError("percent and scale must be integers");
  }
  const denominator = 100n * BigInt(percentScale);
  const numerator = value * (denominator + BigInt(percent));
  return divideRounded(numerator, denominator);
}

/** Integer division rounding half away from zero. */
export function divideRounded(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) throw new RangeError("division by zero");
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  const quotient = (n * 2n + d) / (2n * d);
  return negative ? -quotient : quotient;
}

export function minBigInt(...values: bigint[]): bigint {
  return values.reduce((a, b) => (b < a ? b : a));
}

export function maxBigInt(...values: bigint[]): bigint {
  return values.reduce((a, b) => (b > a ? b : a));
}
