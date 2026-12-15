/**
 * Import planning (VA-F03, business rule 2). Classifies each canonical row against what the
 * account already holds, so the user reviews duplicates instead of the app silently
 * dropping or doubling money.
 *
 * - duplicate: the same fingerprint already exists. Skipped by default (re-importing an
 *   overlapping statement is the common case).
 * - possible_duplicate: the same amount within a few days under a different description,
 *   or an identical row repeated inside this file. Kept by default but shown for review.
 * - new: nothing similar exists.
 */
import { createHash } from "node:crypto";
import { assignOccurrences, transactionFingerprint } from "./fingerprint";
import { daysBetween, type IsoDate } from "./dates";
import type { Minor } from "./money";
import type { CanonicalRow } from "./statement";

export const NEAR_DUPLICATE_DAYS = 3;
export const MAX_OCCURRENCE = 1_000;

export type ExistingTransaction = {
  id: string;
  postedDate: IsoDate;
  amountMinor: Minor;
  cleanedDescription: string;
  description: string;
  fingerprint: string;
};

export type RowStatus = "new" | "duplicate" | "possible_duplicate";
export type Decision = "keep" | "skip";

export type PlannedRow = CanonicalRow & {
  occurrence: number;
  fingerprint: string;
  status: RowStatus;
  reason: "exact_match" | "similar_nearby" | "repeated_in_file" | null;
  /** Existing transactions this row resembles (ids), for side-by-side review. */
  matches: string[];
  defaultDecision: Decision;
};

export type ImportPlan = {
  rows: PlannedRow[];
  counts: { total: number; new: number; duplicate: number; possibleDuplicate: number };
};

export function planImport(args: {
  accountId: string;
  rows: CanonicalRow[];
  existing: ExistingTransaction[];
}): ImportPlan {
  const { accountId, existing } = args;
  const byFingerprint = new Map(existing.map((t) => [t.fingerprint, t]));
  const byAmount = new Map<string, ExistingTransaction[]>();
  for (const t of existing) {
    const key = t.amountMinor.toString();
    const list = byAmount.get(key);
    if (list) list.push(t);
    else byAmount.set(key, [t]);
  }

  const numbered = assignOccurrences(args.rows.map((r) => ({ ...r, accountId })));
  const planned: PlannedRow[] = numbered.map((row) => {
    const fingerprint = transactionFingerprint(row);
    const exact = byFingerprint.get(fingerprint);
    if (exact) {
      return {
        ...row,
        fingerprint,
        status: "duplicate",
        reason: "exact_match",
        matches: [exact.id],
        defaultDecision: "skip",
      };
    }
    const nearby = (byAmount.get(row.amountMinor.toString()) ?? []).filter(
      (t) => Math.abs(daysBetween(t.postedDate, row.postedDate)) <= NEAR_DUPLICATE_DAYS,
    );
    if (nearby.length > 0) {
      return {
        ...row,
        fingerprint,
        status: "possible_duplicate",
        reason: "similar_nearby",
        matches: nearby.map((t) => t.id),
        defaultDecision: "keep",
      };
    }
    if (row.occurrence > 1) {
      return {
        ...row,
        fingerprint,
        status: "possible_duplicate",
        reason: "repeated_in_file",
        matches: [],
        defaultDecision: "keep",
      };
    }
    return {
      ...row,
      fingerprint,
      status: "new",
      reason: null,
      matches: [],
      defaultDecision: "keep",
    };
  });

  return {
    rows: planned,
    counts: {
      total: planned.length,
      new: planned.filter((r) => r.status === "new").length,
      duplicate: planned.filter((r) => r.status === "duplicate").length,
      possibleDuplicate: planned.filter((r) => r.status === "possible_duplicate").length,
    },
  };
}

export type RowToInsert = CanonicalRow & { occurrence: number; fingerprint: string };

export type CommitSelection = {
  insert: RowToInsert[];
  counts: {
    inserted: number;
    skippedDuplicates: number;
    skippedByUser: number;
    keptDuplicates: number;
  };
};

/**
 * Applies the user's review decisions (keyed by source line). A duplicate the user chose to
 * keep is a genuine repeat, so it gets the next free occurrence number and therefore a new
 * fingerprint; it can never collide with the row it resembles.
 */
export function selectRowsToCommit(args: {
  accountId: string;
  plan: ImportPlan;
  decisions: ReadonlyMap<number, Decision>;
  existingFingerprints: ReadonlySet<string>;
}): CommitSelection {
  const { accountId, plan, decisions, existingFingerprints } = args;
  const taken = new Set(existingFingerprints);
  const insert: RowToInsert[] = [];
  let skippedDuplicates = 0;
  let skippedByUser = 0;
  let keptDuplicates = 0;

  for (const row of plan.rows) {
    const decision = decisions.get(row.line) ?? row.defaultDecision;
    if (decision === "skip") {
      if (row.status === "duplicate") skippedDuplicates += 1;
      else skippedByUser += 1;
      continue;
    }
    let { occurrence, fingerprint } = row;
    while (taken.has(fingerprint)) {
      occurrence += 1;
      if (occurrence > MAX_OCCURRENCE) throw new RangeError("too many identical rows");
      fingerprint = transactionFingerprint({ accountId, ...row, occurrence });
    }
    if (row.status === "duplicate") keptDuplicates += 1;
    taken.add(fingerprint);
    const {
      status: _status,
      reason: _reason,
      matches: _matches,
      defaultDecision: _default,
      ...rest
    } = row;
    insert.push({ ...rest, occurrence, fingerprint });
  }

  return {
    insert,
    counts: { inserted: insert.length, skippedDuplicates, skippedByUser, keptDuplicates },
  };
}

/**
 * Stable digest of a commit request, stored with the idempotency key. Retrying with the same
 * key and the same content returns the earlier outcome; the same key with different content
 * is a conflict.
 */
export function commitDigest(args: {
  accountId: string;
  fileHash: string;
  mapping: unknown;
  decisions: ReadonlyMap<number, Decision>;
}): string {
  const decisions = [...args.decisions.entries()].sort((a, b) => a[0] - b[0]);
  const canonical = JSON.stringify([
    args.accountId.toLowerCase(),
    args.fileHash,
    sortKeys(args.mapping),
    decisions,
  ]);
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, sortKeys(v)]),
    );
  }
  return value;
}
