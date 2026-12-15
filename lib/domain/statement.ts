/**
 * Turning statement cells into canonical values: amounts in minor units, ISO dates, and a
 * suggested column mapping. All parsing is done by hand-written scanners with bounded
 * input length, never by user-influenced regular expressions.
 */
import { z } from "zod";
import { cleanDescription } from "./fingerprint";
import { isIsoDate, type IsoDate } from "./dates";
import type { Minor } from "./money";

const MAX_AMOUNT_LENGTH = 40;
const MAX_DIGITS = 15;

export type DecimalSeparator = "." | ",";

function isDigit(c: string | undefined): boolean {
  return c !== undefined && c >= "0" && c <= "9";
}

/**
 * Parses an amount into minor units (2 decimal places). Understands currency prefixes
 * (R, ZAR), grouping with spaces/commas/dots/apostrophes, leading or trailing minus signs,
 * accounting parentheses and DR/CR suffixes. Returns null when the text is not an amount.
 */
export function parseAmount(raw: string, decimal: DecimalSeparator = "."): Minor | null {
  if (raw.length > MAX_AMOUNT_LENGTH) return null;
  let s = raw.replace(/[\s  ]+/g, " ").trim();
  if (s.length === 0) return null;

  let negative = false;
  const upper = s.toUpperCase();
  if (upper.endsWith("DR")) {
    negative = !negative;
    s = s.slice(0, -2).trim();
  } else if (upper.endsWith("CR")) {
    s = s.slice(0, -2).trim();
  }
  if (s.startsWith("(") && s.endsWith(")")) {
    negative = !negative;
    s = s.slice(1, -1).trim();
  }
  if (s.startsWith("-")) {
    negative = !negative;
    s = s.slice(1).trim();
  } else if (s.startsWith("+")) {
    s = s.slice(1).trim();
  } else if (s.endsWith("-")) {
    negative = !negative;
    s = s.slice(0, -1).trim();
  }
  const prefix = s.toUpperCase();
  const prefixLength = prefix.startsWith("ZAR") ? 3 : prefix.startsWith("R") ? 1 : 0;
  s = s.slice(prefixLength).trim();
  if (prefixLength > 0 && s.startsWith("-") && !negative) {
    // A sign after the currency symbol, e.g. "R -12.00".
    negative = true;
    s = s.slice(1).trim();
  }

  const group = decimal === "." ? new Set([",", " ", "'"]) : new Set([".", " ", "'"]);
  let whole = "";
  let fraction = "";
  let seenDecimal = false;
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i]!;
    if (isDigit(c)) {
      if (seenDecimal) fraction += c;
      else whole += c;
    } else if (c === decimal && !seenDecimal) {
      seenDecimal = true;
    } else if (group.has(c) && !seenDecimal && isDigit(s[i - 1]) && isDigit(s[i + 1])) {
      // grouping separator between digits: ignore
    } else {
      return null;
    }
  }
  if (whole.length === 0 && fraction.length === 0) return null;
  if (seenDecimal && fraction.length === 0) return null;
  if (fraction.length > 2) return null;
  if (whole.length + fraction.length > MAX_DIGITS) return null;
  const minor = BigInt(whole || "0") * 100n + BigInt(fraction.padEnd(2, "0") || "0");
  return negative ? -minor : minor;
}

/**
 * Decides which decimal separator a column of amounts uses. A separator followed by one or
 * two digits is a decimal point; one followed by three digits is a thousands separator, which
 * votes for the other character. Dot wins a tie.
 */
export function sniffDecimalSeparator(samples: string[]): DecimalSeparator {
  let dot = 0;
  let comma = 0;
  for (const sample of samples) {
    const s = sample.trim();
    const last = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
    if (last < 0) continue;
    let digits = 0;
    while (isDigit(s[last + 1 + digits])) digits += 1;
    const isDot = s[last] === ".";
    if (digits === 1 || digits === 2) {
      if (isDot) dot += 2;
      else comma += 2;
    } else if (digits === 3) {
      if (isDot) comma += 1;
      else dot += 1;
    }
  }
  return comma > dot ? "," : ".";
}

// ---------------------------------------------------------------------------
// Dates

export const DATE_FORMATS = [
  "YYYY-MM-DD",
  "YYYY/MM/DD",
  "DD/MM/YYYY",
  "MM/DD/YYYY",
  "DD-MM-YYYY",
  "DD.MM.YYYY",
  "D MMM YYYY",
  "YYYYMMDD",
] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
// Afrikaans abbreviations that differ from English.
const MONTH_ALIASES: Record<string, number> = { MEI: 5, OKT: 10, DES: 12 };

function build(year: number, month: number, day: number): IsoDate | null {
  if (year < 1900 || year > 2100) return null;
  const iso = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return isIsoDate(iso) ? iso : null;
}

function splitNumbers(s: string, separator: string): number[] | null {
  const parts = s.split(separator);
  if (parts.length !== 3) return null;
  const out: number[] = [];
  for (const part of parts) {
    if (part.length === 0 || part.length > 4) return null;
    for (const c of part) if (!isDigit(c)) return null;
    out.push(Number(part));
  }
  return out;
}

/** Parses a date in the given format into YYYY-MM-DD, or null. A trailing time is ignored. */
export function parseDate(raw: string, format: DateFormat): IsoDate | null {
  let s = raw.trim();
  if (s.length === 0 || s.length > 40) return null;
  if (format === "YYYY-MM-DD" || format === "YYYY/MM/DD") {
    if (s.length > 10 && (s[10] === "T" || s[10] === " ")) s = s.slice(0, 10);
    const sep = format === "YYYY-MM-DD" ? "-" : "/";
    const p = splitNumbers(s, sep);
    if (!p || String(p[0]).length !== 4 || s.split(sep)[0]!.length !== 4) return null;
    return build(p[0]!, p[1]!, p[2]!);
  }
  if (format === "YYYYMMDD") {
    if (s.length !== 8) return null;
    for (const c of s) if (!isDigit(c)) return null;
    return build(Number(s.slice(0, 4)), Number(s.slice(4, 6)), Number(s.slice(6, 8)));
  }
  if (format === "D MMM YYYY") {
    const parts = s.replaceAll("-", " ").split(" ").filter(Boolean);
    if (parts.length !== 3) return null;
    const [d, m, y] = parts as [string, string, string];
    const key = m.slice(0, 3).toUpperCase();
    const month = MONTHS.indexOf(key) + 1 || MONTH_ALIASES[key] || 0;
    if (!month || y.length !== 4 || ![...d].every(isDigit) || ![...y].every(isDigit)) return null;
    return build(Number(y), month, Number(d));
  }
  const sep = format === "DD-MM-YYYY" ? "-" : format === "DD.MM.YYYY" ? "." : "/";
  const p = splitNumbers(s, sep);
  if (!p || s.split(sep)[2]!.length !== 4) return null;
  if (format === "MM/DD/YYYY") return build(p[2]!, p[0]!, p[1]!);
  return build(p[2]!, p[1]!, p[0]!);
}

export type DateSniff = {
  format: DateFormat | null;
  /** Other formats that parse every sample, e.g. MM/DD/YYYY when no day exceeds 12. */
  alternatives: DateFormat[];
};

/**
 * Finds the formats that parse at least `minShare` of the non-empty samples (all of them by
 * default). Formats that read more samples come first; among equals, day-first wins (en-ZA).
 */
export function sniffDateFormat(samples: string[], minShare = 1): DateSniff {
  const values = samples.map((s) => s.trim()).filter(Boolean);
  if (values.length === 0) return { format: null, alternatives: [] };
  const scored = DATE_FORMATS.map((format, order) => ({
    format,
    order,
    hits: values.filter((v) => parseDate(v, format) !== null).length,
  }))
    .filter((s) => s.hits > 0 && s.hits / values.length >= minShare)
    .sort((a, b) => b.hits - a.hits || a.order - b.order);
  const fits = scored.map((s) => s.format);
  return { format: fits[0] ?? null, alternatives: fits.slice(1) };
}

/** Share of values a column must parse to be suggested; the rest are reported per line. */
export const DETECTION_SHARE = 0.8;

function amountShare(values: string[]): number {
  const filled = values.filter((v) => v.trim());
  if (filled.length === 0) return 1;
  const decimal = sniffDecimalSeparator(filled);
  return filled.filter((v) => parseAmount(v, decimal) !== null).length / filled.length;
}

// ---------------------------------------------------------------------------
// Column mapping

export const mappingSchema = z
  .object({
    hasHeader: z.boolean(),
    dateColumn: z.number().int().min(0).max(63),
    dateFormat: z.enum(DATE_FORMATS),
    descriptionColumn: z.number().int().min(0).max(63),
    referenceColumn: z.number().int().min(0).max(63).nullable().default(null),
    amountMode: z.enum(["signed", "debit_credit"]),
    amountColumn: z.number().int().min(0).max(63).nullable().default(null),
    debitColumn: z.number().int().min(0).max(63).nullable().default(null),
    creditColumn: z.number().int().min(0).max(63).nullable().default(null),
    decimalSeparator: z.enum([".", ","]),
    /** Flip signs when a bank exports spending as positive numbers. */
    invertSign: z.boolean().default(false),
  })
  .strict()
  .superRefine((m, ctx) => {
    if (m.amountMode === "signed" && m.amountColumn === null) {
      ctx.addIssue({ code: "custom", path: ["amountColumn"], message: "Choose the amount column" });
    }
    if (m.amountMode === "debit_credit" && (m.debitColumn === null || m.creditColumn === null)) {
      ctx.addIssue({
        code: "custom",
        path: [m.debitColumn === null ? "debitColumn" : "creditColumn"],
        message: "Choose both the money-out and money-in columns",
      });
    }
  });

export type ColumnMapping = z.output<typeof mappingSchema>;

const HEADER_HINTS: Record<string, string[]> = {
  date: ["date", "datum", "posted", "transaction date", "value date", "trans date"],
  description: [
    "description",
    "beskrywing",
    "narrative",
    "details",
    "memo",
    "payee",
    "transaction",
  ],
  amount: ["amount", "bedrag", "value"],
  debit: ["debit", "debiet", "money out", "withdrawal", "paid out", "out"],
  credit: ["credit", "krediet", "money in", "deposit", "paid in", "in"],
  reference: ["reference", "verwysing", "ref", "cheque", "id"],
  balance: ["balance", "saldo", "running balance"],
};

function headerScore(header: string, role: keyof typeof HEADER_HINTS): number {
  const h = header.trim().toLowerCase();
  let best = 0;
  for (const hint of HEADER_HINTS[role]!) {
    if (h === hint) best = Math.max(best, 3);
    else if (h.startsWith(hint) || h.endsWith(hint)) best = Math.max(best, 2);
    else if (hint.length > 3 && h.includes(hint)) best = Math.max(best, 1);
  }
  return best;
}

function looksLikeDataRow(row: string[]): boolean {
  return row.some((cell) => DATE_FORMATS.some((f) => parseDate(cell, f) !== null));
}

export type MappingSuggestion = {
  mapping: ColumnMapping | null;
  /** Columns we could not decide; the wizard asks for these. */
  unresolved: ("date" | "description" | "amount")[];
  dateAlternatives: DateFormat[];
};

/** Proposes a mapping from the first rows of a file, so the user only confirms it. */
export function suggestMapping(rows: string[][]): MappingSuggestion {
  const first = rows[0] ?? [];
  const hasHeader = rows.length > 1 && !looksLikeDataRow(first) && looksLikeDataRow(rows[1]!);
  const header = hasHeader ? first : [];
  const data = (hasHeader ? rows.slice(1) : rows).slice(0, 50);
  const width = Math.max(0, ...data.map((r) => r.length));
  const column = (i: number) => data.map((r) => r[i] ?? "");

  const pick = (
    role: keyof typeof HEADER_HINTS,
    exclude: Set<number>,
    accept: (i: number) => boolean,
  ) => {
    let best: { i: number; score: number } | null = null;
    for (let i = 0; i < width; i += 1) {
      if (exclude.has(i) || !accept(i)) continue;
      const score = header.length ? headerScore(header[i] ?? "", role) : 0;
      if (!best || score > best.score) best = { i, score };
    }
    return best;
  };

  const used = new Set<number>();
  const unresolved: MappingSuggestion["unresolved"] = [];

  const dateFit = (i: number) => sniffDateFormat(column(i), DETECTION_SHARE).format !== null;
  const date = pick("date", used, dateFit);
  if (date) used.add(date.i);
  else unresolved.push("date");
  const dateSniff = date
    ? sniffDateFormat(column(date.i), DETECTION_SHARE)
    : { format: null, alternatives: [] };

  const amountFit = (i: number) =>
    column(i).some((v) => v.trim()) && amountShare(column(i)) >= DETECTION_SHARE;
  const amountFitOrEmpty = (i: number) => amountShare(column(i)) >= DETECTION_SHARE;

  const debit = header.length ? pick("debit", used, amountFitOrEmpty) : null;
  const credit = header.length ? pick("credit", used, amountFitOrEmpty) : null;
  const splitColumns =
    debit && credit && debit.i !== credit.i && debit.score >= 2 && credit.score >= 2
      ? { debit, credit }
      : null;

  let amount: { i: number; score: number } | null = null;
  if (splitColumns) {
    used.add(splitColumns.debit.i);
    used.add(splitColumns.credit.i);
  } else {
    // Prefer a header match; otherwise the first numeric column that is not a balance.
    const candidates: { i: number; score: number }[] = [];
    for (let i = 0; i < width; i += 1) {
      if (used.has(i) || !amountFit(i)) continue;
      const balancePenalty =
        header.length && headerScore(header[i] ?? "", "balance") >= 2 ? -10 : 0;
      candidates.push({
        i,
        score: (header.length ? headerScore(header[i] ?? "", "amount") : 0) + balancePenalty,
      });
    }
    candidates.sort((a, b) => b.score - a.score || a.i - b.i);
    amount = candidates[0] && candidates[0].score > -10 ? candidates[0] : null;
    if (amount) used.add(amount.i);
    else unresolved.push("amount");
  }

  // Description: header match, else the column with the longest average text.
  let description = header.length ? pick("description", used, () => true) : null;
  if (!description || description.score === 0) {
    let bestLength = -1;
    for (let i = 0; i < width; i += 1) {
      if (used.has(i) || amountFit(i)) continue;
      const avg = column(i).reduce((sum, v) => sum + v.trim().length, 0) / Math.max(1, data.length);
      if (avg > bestLength) {
        bestLength = avg;
        description = { i, score: 0 };
      }
    }
  }
  if (description) used.add(description.i);
  else unresolved.push("description");

  const reference = header.length ? pick("reference", used, () => true) : null;

  if (!date || !dateSniff.format || !description || (!amount && !splitColumns)) {
    return { mapping: null, unresolved, dateAlternatives: dateSniff.alternatives };
  }

  const amountSamples = splitColumns
    ? [...column(splitColumns.debit.i), ...column(splitColumns.credit.i)]
    : column(amount!.i);

  return {
    mapping: {
      hasHeader,
      dateColumn: date.i,
      dateFormat: dateSniff.format,
      descriptionColumn: description.i,
      referenceColumn: reference && reference.score >= 2 ? reference.i : null,
      amountMode: splitColumns ? "debit_credit" : "signed",
      amountColumn: splitColumns ? null : amount!.i,
      debitColumn: splitColumns ? splitColumns.debit.i : null,
      creditColumn: splitColumns ? splitColumns.credit.i : null,
      decimalSeparator: sniffDecimalSeparator(amountSamples.filter((v) => v.trim())),
      invertSign: false,
    },
    unresolved,
    dateAlternatives: dateSniff.alternatives,
  };
}

// ---------------------------------------------------------------------------
// Normalisation

export type CanonicalRow = {
  /** 1-based line in the source file, for error messages and review. */
  line: number;
  postedDate: IsoDate;
  amountMinor: Minor;
  description: string;
  cleanedDescription: string;
  sourceReference: string | null;
};

export type RowError = {
  line: number;
  field: "date" | "description" | "amount" | "row";
  code:
    | "missing_column"
    | "invalid_date"
    | "future_date"
    | "missing_description"
    | "invalid_amount"
    | "zero_amount"
    | "both_debit_and_credit";
  value: string;
};

const MAX_DESCRIPTION_LENGTH = 500;

/** Applies a mapping to parsed rows. Rows with problems are reported, never guessed. */
export function normaliseRows(
  rows: string[][],
  lines: number[],
  mapping: ColumnMapping,
  options: { today?: IsoDate } = {},
): { rows: CanonicalRow[]; errors: RowError[] } {
  const out: CanonicalRow[] = [];
  const errors: RowError[] = [];
  const start = mapping.hasHeader ? 1 : 0;
  for (let index = start; index < rows.length; index += 1) {
    const cells = rows[index]!;
    const line = lines[index] ?? index + 1;
    const cell = (i: number | null) => (i === null ? "" : (cells[i] ?? null));
    const required = [
      mapping.dateColumn,
      mapping.descriptionColumn,
      mapping.amountColumn,
      mapping.debitColumn,
      mapping.creditColumn,
    ];
    if (required.some((i) => i !== null && cells[i] === undefined)) {
      errors.push({
        line,
        field: "row",
        code: "missing_column",
        value: cells.join(", ").slice(0, 120),
      });
      continue;
    }

    const rawDate = cell(mapping.dateColumn) ?? "";
    const postedDate = parseDate(rawDate, mapping.dateFormat);
    if (!postedDate) {
      errors.push({ line, field: "date", code: "invalid_date", value: rawDate.slice(0, 60) });
      continue;
    }
    if (options.today && postedDate > options.today) {
      errors.push({ line, field: "date", code: "future_date", value: rawDate.slice(0, 60) });
      continue;
    }

    const description = (cell(mapping.descriptionColumn) ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, MAX_DESCRIPTION_LENGTH);
    const cleaned = cleanDescription(description);
    if (cleaned.length === 0) {
      errors.push({
        line,
        field: "description",
        code: "missing_description",
        value: description.slice(0, 60),
      });
      continue;
    }

    let amount: Minor | null;
    let rawAmount: string;
    if (mapping.amountMode === "signed") {
      rawAmount = cell(mapping.amountColumn) ?? "";
      amount = parseAmount(rawAmount, mapping.decimalSeparator);
    } else {
      const rawDebit = (cell(mapping.debitColumn) ?? "").trim();
      const rawCredit = (cell(mapping.creditColumn) ?? "").trim();
      rawAmount = rawDebit || rawCredit;
      const debit = rawDebit ? parseAmount(rawDebit, mapping.decimalSeparator) : 0n;
      const credit = rawCredit ? parseAmount(rawCredit, mapping.decimalSeparator) : 0n;
      if (debit === null || credit === null) {
        amount = null;
      } else if (debit !== 0n && credit !== 0n) {
        errors.push({
          line,
          field: "amount",
          code: "both_debit_and_credit",
          value: `${rawDebit} / ${rawCredit}`,
        });
        continue;
      } else {
        // Money out is always negative, whichever sign the bank printed.
        amount = debit !== 0n ? -(debit < 0n ? -debit : debit) : credit < 0n ? -credit : credit;
      }
    }
    if (amount === null) {
      errors.push({ line, field: "amount", code: "invalid_amount", value: rawAmount.slice(0, 60) });
      continue;
    }
    if (mapping.invertSign) amount = -amount;
    if (amount === 0n) {
      errors.push({ line, field: "amount", code: "zero_amount", value: rawAmount.slice(0, 60) });
      continue;
    }

    const reference =
      mapping.referenceColumn === null ? "" : (cell(mapping.referenceColumn) ?? "").trim();
    out.push({
      line,
      postedDate,
      amountMinor: amount,
      description,
      cleanedDescription: cleaned,
      sourceReference: reference ? reference.slice(0, 120) : null,
    });
  }
  return { rows: out, errors };
}
