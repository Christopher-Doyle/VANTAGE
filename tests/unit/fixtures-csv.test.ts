import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { decodeUpload, parseCsv, sniffDelimiter } from "@/lib/domain/csv";
import { normaliseRows, suggestMapping } from "@/lib/domain/statement";
import { sumMinor } from "@/lib/domain/money";

const dir = join(process.cwd(), "fixtures", "csv");

function load(name: string) {
  const decoded = decodeUpload(new Uint8Array(readFileSync(join(dir, name))));
  if (!decoded.ok) throw new Error(`${name}: ${decoded.code}`);
  const delimiter = sniffDelimiter(decoded.text);
  const parsed = parseCsv(decoded.text, { delimiter });
  const { mapping, unresolved } = suggestMapping(parsed.rows);
  if (!mapping) throw new Error(`${name}: unresolved ${unresolved.join(", ")}`);
  return { delimiter, mapping, parsed, ...normaliseRows(parsed.rows, parsed.lines, mapping) };
}

describe("CSV fixtures map automatically (VA-F02)", () => {
  it("synthetic 100-row ZAR file", () => {
    const result = load("synthetic-zar-100-rows.csv");
    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(100);
    expect(result.mapping).toMatchObject({
      amountMode: "signed",
      amountColumn: 2,
      dateFormat: "YYYY-MM-DD",
    });
    // The trailing balance column ends at the opening balance plus every amount.
    const lastBalance = result.parsed.rows.at(-1)![3]!;
    expect(1_250_000n + sumMinor(result.rows.map((r) => r.amountMinor))).toBe(
      BigInt(lastBalance.replace(".", "")),
    );
  });

  it("semicolon file with BOM, CRLF, comma decimals and space grouping", () => {
    const result = load("template-signed-amount-ddmmyyyy-semicolon.csv");
    expect(result.delimiter).toBe(";");
    expect(result.mapping).toMatchObject({
      dateFormat: "DD/MM/YYYY",
      decimalSeparator: ",",
      amountColumn: 2,
    });
    expect(result.errors).toEqual([]);
    expect(result.rows.map((r) => r.amountMinor)).toEqual([-24550n, 3450000n, -29900n, -3875n]);
    expect(result.rows[2]!.description).toBe("DEBIETORDER SKYLINK; DATA");
  });

  it("separate debit and credit columns with quoted commas and a reference", () => {
    const result = load("template-debit-credit-yyyymmdd-slash.csv");
    expect(result.mapping).toMatchObject({
      amountMode: "debit_credit",
      debitColumn: 3,
      creditColumn: 4,
      referenceColumn: 2,
      dateFormat: "YYYY/MM/DD",
    });
    expect(result.rows.map((r) => r.amountMinor)).toEqual([-41230n, -41230n, 3450000n, -200000n]);
    expect(result.rows[3]!.description).toBe('Transfer to "Savings pocket"');
    expect(result.rows[0]!.sourceReference).toBe("REF-1001");
  });

  it("file without a header row", () => {
    const result = load("template-no-header-iso.csv");
    expect(result.mapping.hasHeader).toBe(false);
    expect(result.rows).toHaveLength(3);
  });

  it("reports bad rows by line and keeps the good ones", () => {
    const result = load("template-with-row-errors.csv");
    expect(result.rows.map((r) => r.line)).toEqual([2, 7]);
    expect(result.errors.map((e) => [e.line, e.code])).toEqual([
      [3, "invalid_date"],
      [4, "missing_description"],
      [5, "invalid_amount"],
      [6, "zero_amount"],
    ]);
  });

  it("refuses a file with an unterminated quote", () => {
    const decoded = decodeUpload(
      new Uint8Array(readFileSync(join(dir, "malformed-unterminated-quote.csv"))),
    );
    if (!decoded.ok) throw new Error("expected text");
    expect(parseCsv(decoded.text, { delimiter: "," }).problems).toEqual([
      { code: "unterminated_quote", line: 2 },
    ]);
  });
});
