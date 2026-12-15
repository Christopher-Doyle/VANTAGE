/**
 * Calendar helpers. Storage and calculations are in UTC; conversion to the browser's
 * time zone happens only at display boundaries. Posted dates are calendar dates
 * (no time of day), represented as "YYYY-MM-DD" strings or UTC-midnight Dates.
 */

export type YearMonth = string; // "YYYY-MM"
export type IsoDate = string; // "YYYY-MM-DD"

const YEAR_MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isYearMonth(value: string): value is YearMonth {
  return YEAR_MONTH.test(value);
}

export function parseYearMonth(value: string): { year: number; month: number } {
  const match = YEAR_MONTH.exec(value);
  if (!match) throw new RangeError(`Invalid year-month: ${value.slice(0, 20)}`);
  return { year: Number(match[1]), month: Number(match[2]) };
}

export function yearMonth(year: number, month: number): YearMonth {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
}

export function addMonths(value: YearMonth, delta: number): YearMonth {
  const { year, month } = parseYearMonth(value);
  const index = year * 12 + (month - 1) + delta;
  return yearMonth(Math.floor(index / 12), (index % 12) + 1);
}

export function yearMonthOf(date: Date): YearMonth {
  return yearMonth(date.getUTCFullYear(), date.getUTCMonth() + 1);
}

/** Inclusive start and exclusive end of a month, both UTC midnight. */
export function monthRange(value: YearMonth): { start: Date; end: Date } {
  const { year, month } = parseYearMonth(value);
  return {
    start: new Date(Date.UTC(year, month - 1, 1)),
    end: new Date(Date.UTC(year, month, 1)),
  };
}

export function daysInMonth(value: YearMonth): number {
  const { start, end } = monthRange(value);
  return Math.round((end.getTime() - start.getTime()) / 86_400_000);
}

/** Validates a real calendar date (rejects 2026-02-30). */
export function isIsoDate(value: string): value is IsoDate {
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function toIsoDate(date: Date): IsoDate {
  return date.toISOString().slice(0, 10);
}

export function fromIsoDate(value: IsoDate): Date {
  if (!isIsoDate(value)) throw new RangeError(`Invalid date: ${String(value).slice(0, 20)}`);
  return new Date(`${value}T00:00:00.000Z`);
}

export function addDays(value: IsoDate, delta: number): IsoDate {
  const date = fromIsoDate(value);
  date.setUTCDate(date.getUTCDate() + delta);
  return toIsoDate(date);
}

/** Whole days from a to b (b − a). */
export function daysBetween(a: IsoDate, b: IsoDate): number {
  return Math.round((fromIsoDate(b).getTime() - fromIsoDate(a).getTime()) / 86_400_000);
}

const monthFormatter = new Intl.DateTimeFormat("en-ZA", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const shortMonthFormatter = new Intl.DateTimeFormat("en-ZA", {
  month: "short",
  year: "2-digit",
  timeZone: "UTC",
});
const dayFormatter = new Intl.DateTimeFormat("en-ZA", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function formatYearMonth(value: YearMonth): string {
  return monthFormatter.format(monthRange(value).start);
}

export function formatShortYearMonth(value: YearMonth): string {
  return shortMonthFormatter.format(monthRange(value).start);
}

const monthNameFormatter = new Intl.DateTimeFormat("en-ZA", { month: "short", timeZone: "UTC" });

/** Month name alone, e.g. "Sept", for chart axes where the year is shown elsewhere. */
export function formatMonthName(value: YearMonth): string {
  return monthNameFormatter.format(monthRange(value).start);
}

/** Posted dates are calendar dates, so they are formatted in UTC to avoid day shifts. */
export function formatIsoDate(value: IsoDate): string {
  return dayFormatter.format(fromIsoDate(value));
}

/**
 * Day and month, e.g. "5 Dec", for date axes where the year is clear from context. Built
 * from the parts because en-ZA pads the day to two digits even when asked not to.
 */
export function formatDayMonth(value: IsoDate): string {
  if (!isIsoDate(value)) throw new RangeError(`Invalid date: ${String(value).slice(0, 20)}`);
  return `${Number(value.slice(8, 10))} ${formatMonthName(value.slice(0, 7))}`;
}
