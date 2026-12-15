import { createHash } from "node:crypto";
import type { IsoDate } from "./dates";
import type { Minor } from "./money";

/**
 * Normalises a bank description for duplicate detection: Unicode NFKC, upper case,
 * punctuation folded to spaces, whitespace collapsed. Digits are kept, because they
 * often distinguish genuinely different transactions.
 */
export function cleanDescription(raw: string): string {
  return raw
    .normalize("NFKC")
    .toUpperCase()
    .replace(/[^\p{L}\p{N}&]+/gu, " ")
    .trim()
    .slice(0, 500);
}

export type FingerprintInput = {
  accountId: string;
  postedDate: IsoDate;
  amountMinor: Minor;
  cleanedDescription: string;
  sourceReference?: string | null;
  /**
   * 1-based position among rows with identical fields in the same source file. Two
   * genuine identical purchases on one day get occurrences 1 and 2, while re-importing
   * the same (or an overlapping) statement reproduces the same occurrences.
   */
  occurrence?: number;
};

const SEPARATOR = "\u001f"; // ASCII unit separator: cannot appear in cleaned descriptions.

/** SHA-256(account_id, posted_date, amount_minor, cleaned_description, source_reference, occurrence). */
export function transactionFingerprint(input: FingerprintInput): string {
  const occurrence = input.occurrence ?? 1;
  if (!Number.isInteger(occurrence) || occurrence < 1) {
    throw new RangeError("occurrence must be a positive integer");
  }
  const parts = [
    input.accountId.toLowerCase(),
    input.postedDate,
    input.amountMinor.toString(),
    input.cleanedDescription,
    input.sourceReference?.trim() ?? "",
    String(occurrence),
  ];
  return createHash("sha256").update(parts.join(SEPARATOR), "utf8").digest("hex");
}

/** Key used to number identical rows within one file (everything except occurrence). */
export function identityKey(input: Omit<FingerprintInput, "occurrence">): string {
  return [
    input.postedDate,
    input.amountMinor.toString(),
    input.cleanedDescription,
    input.sourceReference?.trim() ?? "",
  ].join(SEPARATOR);
}

/** Assigns occurrence numbers to rows in file order. */
export function assignOccurrences<T extends Omit<FingerprintInput, "occurrence">>(
  rows: T[],
): (T & { occurrence: number })[] {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const key = identityKey(row);
    const occurrence = (seen.get(key) ?? 0) + 1;
    seen.set(key, occurrence);
    return { ...row, occurrence };
  });
}
