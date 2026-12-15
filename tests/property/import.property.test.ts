import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { planImport, selectRowsToCommit, type ExistingTransaction } from "@/lib/domain/import-plan";
import type { CanonicalRow } from "@/lib/domain/statement";

const ACCOUNT = "0b7e8c64-5d61-4d3a-8f62-2f4f1f6c9b11";

const rowArb = fc.record({
  day: fc.integer({ min: 1, max: 28 }),
  amount: fc.bigInt({ min: -50_000n, max: 50_000n }).filter((v) => v !== 0n),
  description: fc.constantFrom("COFFEE", "BAOBAB GROCER", "RENT", "SALARY", "FUEL"),
});

function toRows(drafts: { day: number; amount: bigint; description: string }[]): CanonicalRow[] {
  return drafts.map((d, i) => ({
    line: i + 2,
    postedDate: `2026-11-${String(d.day).padStart(2, "0")}`,
    amountMinor: d.amount,
    description: d.description,
    cleanedDescription: d.description,
    sourceReference: null,
  }));
}

/** Simulates committing with default decisions and returns the account's new contents. */
function importOnce(ledger: ExistingTransaction[], rows: CanonicalRow[]): ExistingTransaction[] {
  const plan = planImport({ accountId: ACCOUNT, rows, existing: ledger });
  const selection = selectRowsToCommit({
    accountId: ACCOUNT,
    plan,
    decisions: new Map(),
    existingFingerprints: new Set(ledger.map((t) => t.fingerprint)),
  });
  return [
    ...ledger,
    ...selection.insert.map((r, i) => ({
      id: `${ledger.length + i}`,
      postedDate: r.postedDate,
      amountMinor: r.amountMinor,
      cleanedDescription: r.cleanedDescription,
      description: r.description,
      fingerprint: r.fingerprint,
    })),
  ];
}

const total = (ledger: ExistingTransaction[]) => ledger.reduce((sum, t) => sum + t.amountMinor, 0n);

describe("import properties (VA-F03)", () => {
  it("importing the same batch twice never double-counts", () => {
    fc.assert(
      fc.property(fc.array(rowArb, { minLength: 1, maxLength: 40 }), (drafts) => {
        const rows = toRows(drafts);
        const once = importOnce([], rows);
        const twice = importOnce(once, rows);
        expect(once).toHaveLength(rows.length);
        expect(twice).toHaveLength(once.length);
        expect(total(twice)).toBe(total(once));
        expect(total(once)).toBe(rows.reduce((sum, r) => sum + r.amountMinor, 0n));
      }),
      { numRuns: 200 },
    );
  });

  it("an overlapping statement only adds the rows that were not imported yet", () => {
    fc.assert(
      fc.property(
        fc.array(rowArb, { minLength: 2, maxLength: 40 }),
        fc.integer({ min: 1, max: 39 }),
        (drafts, cut) => {
          const rows = toRows(drafts);
          const split = Math.min(cut, rows.length - 1);
          // First statement: rows [0, split]; second statement: the whole period.
          const first = importOnce([], rows.slice(0, split));
          const both = importOnce(first, rows);
          expect(both).toHaveLength(rows.length);
          expect(new Set(both.map((t) => t.fingerprint)).size).toBe(both.length);
          expect(total(both)).toBe(rows.reduce((sum, r) => sum + r.amountMinor, 0n));
        },
      ),
      { numRuns: 200 },
    );
  });
});
