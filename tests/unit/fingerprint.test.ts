import { describe, expect, it } from "vitest";
import {
  assignOccurrences,
  cleanDescription,
  transactionFingerprint,
} from "@/lib/domain/fingerprint";

const ACCOUNT = "6f1c2a52-6c55-4bb0-9a43-2f3f6b1b0c11";
const base = {
  accountId: ACCOUNT,
  postedDate: "2026-11-05",
  amountMinor: -142385n,
  cleanedDescription: cleanDescription("FreshCo Market  #0042"),
};

describe("transaction fingerprint (VA-F03, business rule 2)", () => {
  it("normalises descriptions consistently", () => {
    expect(cleanDescription("  FreshCo   Market, #0042 ")).toBe("FRESHCO MARKET 0042");
    expect(cleanDescription("ＦｒｅｓｈＣｏ")).toBe("FRESHCO"); // full-width → NFKC
  });

  it("is a stable 64-character SHA-256 hex digest", () => {
    const a = transactionFingerprint(base);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(transactionFingerprint({ ...base })).toBe(a);
  });

  it("is scoped to the account", () => {
    expect(
      transactionFingerprint({ ...base, accountId: "00000000-0000-4000-8000-000000000001" }),
    ).not.toBe(transactionFingerprint(base));
  });

  it("changes with date, amount, description, reference and occurrence", () => {
    const a = transactionFingerprint(base);
    expect(transactionFingerprint({ ...base, postedDate: "2026-11-06" })).not.toBe(a);
    expect(transactionFingerprint({ ...base, amountMinor: -142386n })).not.toBe(a);
    expect(transactionFingerprint({ ...base, cleanedDescription: "FRESHCO MARKET 0043" })).not.toBe(
      a,
    );
    expect(transactionFingerprint({ ...base, sourceReference: "REF1" })).not.toBe(a);
    expect(transactionFingerprint({ ...base, occurrence: 2 })).not.toBe(a);
  });

  it("cannot be confused by field boundaries", () => {
    const left = transactionFingerprint({
      ...base,
      cleanedDescription: "A",
      sourceReference: "B C",
    });
    const right = transactionFingerprint({
      ...base,
      cleanedDescription: "A B",
      sourceReference: "C",
    });
    expect(left).not.toBe(right);
  });

  it("numbers genuinely identical rows in file order", () => {
    const rows = assignOccurrences([base, { ...base, amountMinor: -500n }, base]);
    expect(rows.map((r) => r.occurrence)).toEqual([1, 1, 2]);
  });

  it("rejects invalid occurrences", () => {
    expect(() => transactionFingerprint({ ...base, occurrence: 0 })).toThrow(RangeError);
  });
});
