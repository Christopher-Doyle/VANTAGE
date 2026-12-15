import { describe, expect, it } from "vitest";
import { generateSyntheticDataset } from "@/lib/domain/synthetic";

describe("synthetic demo dataset (VA-N02)", () => {
  const data = generateSyntheticDataset();

  it("is fully deterministic for a given seed and anchor", () => {
    const again = generateSyntheticDataset();
    const serialise = (value: unknown) =>
      JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v));
    expect(serialise(again)).toBe(serialise(data));
    expect(serialise(generateSyntheticDataset(7))).not.toBe(serialise(data));
  });

  it("covers six months and never invents data after the anchor date", () => {
    expect(data.months).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
    expect(data.transactions.every((t) => t.postedDate <= "2026-12-15")).toBe(true);
    expect(data.transactions.length).toBeGreaterThan(150);
  });

  it("keeps every split set equal to its transaction amount", () => {
    for (const t of data.transactions) {
      expect(t.splits.reduce((sum, s) => sum + s.amountMinor, 0n)).toBe(t.amountMinor);
    }
  });

  it("produces unique fingerprints per account", () => {
    const keys = data.transactions.map((t) => `${t.accountId}:${t.fingerprint}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("uses only invented names and a reserved demo email domain", () => {
    expect(data.user.email.endsWith(".invalid")).toBe(true);
    const text = data.transactions.map((t) => t.description).join("\n");
    expect(text).not.toMatch(
      /\b(FNB|ABSA|CAPITEC|NEDBANK|STANDARD BANK|INVESTEC|TYMEBANK|SARS)\b/i,
    );
  });
});
