import type { RowError } from "@/lib/domain/statement";

export const ROW_ERROR_TEXT: Record<RowError["code"], string> = {
  missing_column: "The row has fewer columns than the mapping needs",
  invalid_date: "The date does not match the chosen date format",
  future_date: "The date is in the future",
  missing_description: "The description is empty",
  invalid_amount: "The amount is not a number",
  zero_amount: "The amount is zero",
  both_debit_and_credit: "Both money out and money in are filled in",
};

export const FIELD_TEXT: Record<RowError["field"], string> = {
  date: "Date",
  description: "Description",
  amount: "Amount",
  row: "Row",
};

export const DATE_FORMAT_LABELS: Record<string, string> = {
  "YYYY-MM-DD": "2026-12-31",
  "YYYY/MM/DD": "2026/12/31",
  "DD/MM/YYYY": "31/12/2026 (day first)",
  "MM/DD/YYYY": "12/31/2026 (month first)",
  "DD-MM-YYYY": "31-12-2026",
  "DD.MM.YYYY": "31.12.2026",
  "D MMM YYYY": "31 Dec 2026",
  YYYYMMDD: "20261231",
};

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString("en-ZA")} ${count === 1 ? one : many}`;
}
