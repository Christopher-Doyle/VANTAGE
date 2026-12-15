import { describe, expect, it } from "vitest";
import {
  commitDigest,
  planImport,
  selectRowsToCommit,
  type ExistingTransaction,
} from "@/lib/domain/import-plan";
import type { CanonicalRow } from "@/lib/domain/statement";

const ACCOUNT = "6f9c2a5e-1b0a-4f6e-9a51-6c1f0d2b7a10";

let line = 1;
const row = (
  postedDate: string,
  amountMinor: bigint,
  cleanedDescription: string,
): CanonicalRow => ({
  line: ++line,
  postedDate,
  amountMinor,
  description: cleanedDescription,
  cleanedDescription,
  sourceReference: null,
});

function asExisting(plan: ReturnType<typeof planImport>): ExistingTransaction[] {
  return plan.rows.map((r, i) => ({
    id: `t${i}`,
    postedDate: r.postedDate,
    amountMinor: r.amountMinor,
    cleanedDescription: r.cleanedDescription,
    description: r.description,
    fingerprint: r.fingerprint,
  }));
}

describe("import planning (VA-F03)", () => {
  it("marks everything new against an empty account", () => {
    const plan = planImport({
      accountId: ACCOUNT,
      rows: [row("2026-12-01", -100n, "A"), row("2026-12-02", -200n, "B")],
      existing: [],
    });
    expect(plan.counts).toEqual({ total: 2, new: 2, duplicate: 0, possibleDuplicate: 0 });
    expect(plan.rows.every((r) => r.defaultDecision === "keep")).toBe(true);
  });

  it("skips exact re-imports by default and points at the existing record", () => {
    const rows = [row("2026-12-01", -100n, "A"), row("2026-12-02", -200n, "B")];
    const first = planImport({ accountId: ACCOUNT, rows, existing: [] });
    const second = planImport({ accountId: ACCOUNT, rows, existing: asExisting(first) });
    expect(second.counts.duplicate).toBe(2);
    expect(second.rows[0]).toMatchObject({
      status: "duplicate",
      reason: "exact_match",
      matches: ["t0"],
      defaultDecision: "skip",
    });
  });

  it("flags the same amount within three days under another description for review", () => {
    const existing: ExistingTransaction[] = [
      {
        id: "x",
        postedDate: "2026-12-01",
        amountMinor: -4550n,
        cleanedDescription: "POS BAOBAB",
        description: "POS BAOBAB",
        fingerprint: "f".repeat(64),
      },
    ];
    const plan = planImport({
      accountId: ACCOUNT,
      rows: [
        row("2026-12-03", -4550n, "BAOBAB GROCER"),
        row("2026-12-05", -4550n, "BAOBAB GROCER"),
      ],
      existing,
    });
    expect(plan.rows[0]).toMatchObject({
      status: "possible_duplicate",
      reason: "similar_nearby",
      matches: ["x"],
      defaultDecision: "keep",
    });
    expect(plan.rows[1]!.status).toBe("new");
  });

  it("numbers identical rows within a file and asks for review of the repeat", () => {
    const plan = planImport({
      accountId: ACCOUNT,
      rows: [row("2026-12-01", -3000n, "COFFEE"), row("2026-12-01", -3000n, "COFFEE")],
      existing: [],
    });
    expect(plan.rows.map((r) => r.occurrence)).toEqual([1, 2]);
    expect(plan.rows[0]!.fingerprint).not.toBe(plan.rows[1]!.fingerprint);
    expect(plan.rows[1]).toMatchObject({
      status: "possible_duplicate",
      reason: "repeated_in_file",
    });
  });

  it("gives a kept duplicate the next free occurrence so it cannot collide", () => {
    const rows = [row("2026-12-01", -3000n, "COFFEE")];
    const first = planImport({ accountId: ACCOUNT, rows, existing: [] });
    const existing = asExisting(first);
    const second = planImport({ accountId: ACCOUNT, rows, existing });
    const selection = selectRowsToCommit({
      accountId: ACCOUNT,
      plan: second,
      decisions: new Map([[rows[0]!.line, "keep"]]),
      existingFingerprints: new Set(existing.map((t) => t.fingerprint)),
    });
    expect(selection.counts).toEqual({
      inserted: 1,
      skippedDuplicates: 0,
      skippedByUser: 0,
      keptDuplicates: 1,
    });
    expect(selection.insert[0]!.occurrence).toBe(2);
    expect(selection.insert[0]!.fingerprint).not.toBe(existing[0]!.fingerprint);
  });

  it("counts user skips separately from duplicate skips", () => {
    const rows = [row("2026-12-01", -100n, "A"), row("2026-12-02", -200n, "B")];
    const plan = planImport({ accountId: ACCOUNT, rows, existing: [] });
    const selection = selectRowsToCommit({
      accountId: ACCOUNT,
      plan,
      decisions: new Map([[rows[1]!.line, "skip"]]),
      existingFingerprints: new Set(),
    });
    expect(selection.counts).toEqual({
      inserted: 1,
      skippedDuplicates: 0,
      skippedByUser: 1,
      keptDuplicates: 0,
    });
  });

  it("produces the same digest regardless of key or decision order", () => {
    const a = commitDigest({
      accountId: ACCOUNT,
      fileHash: "abc",
      mapping: { b: 1, a: { d: 2, c: 3 } },
      decisions: new Map([
        [3, "skip"],
        [2, "keep"],
      ]),
    });
    const b = commitDigest({
      accountId: ACCOUNT.toUpperCase(),
      fileHash: "abc",
      mapping: { a: { c: 3, d: 2 }, b: 1 },
      decisions: new Map([
        [2, "keep"],
        [3, "skip"],
      ]),
    });
    expect(a).toBe(b);
    expect(
      commitDigest({ accountId: ACCOUNT, fileHash: "abd", mapping: {}, decisions: new Map() }),
    ).not.toBe(a);
  });
});
