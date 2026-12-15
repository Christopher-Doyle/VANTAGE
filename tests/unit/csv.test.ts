import { describe, expect, it } from "vitest";
import {
  csvCell,
  decodeUpload,
  MAX_UPLOAD_BYTES,
  neutraliseFormula,
  parseCsv,
  sniffDelimiter,
  toCsv,
} from "@/lib/domain/csv";

const utf8 = (text: string) => new TextEncoder().encode(text);

describe("decodeUpload (VA-F02 upload safety)", () => {
  it("accepts UTF-8 with and without a BOM", () => {
    expect(decodeUpload(utf8("a,b\n1,2\n"))).toEqual({
      ok: true,
      text: "a,b\n1,2\n",
      encoding: "utf-8",
    });
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8("a,b\n")]);
    expect(decodeUpload(bom)).toMatchObject({ ok: true, text: "a,b\n" });
  });

  it("accepts UTF-16 little-endian with a BOM", () => {
    const body = "Date,Amount\n";
    const bytes = new Uint8Array(2 + body.length * 2);
    bytes[0] = 0xff;
    bytes[1] = 0xfe;
    for (let i = 0; i < body.length; i += 1) bytes[2 + i * 2] = body.charCodeAt(i);
    expect(decodeUpload(bytes)).toMatchObject({ ok: true, text: body, encoding: "utf-16le" });
  });

  it("falls back to Windows-1252 for legacy exports", () => {
    // "Café" with é as 0xE9, which is invalid on its own in UTF-8.
    const bytes = new Uint8Array([0x43, 0x61, 0x66, 0xe9, 0x2c, 0x31, 0x0a]);
    expect(decodeUpload(bytes)).toEqual({ ok: true, text: "Café,1\n", encoding: "windows-1252" });
  });

  it("rejects empty, oversized and binary input", () => {
    expect(decodeUpload(new Uint8Array())).toEqual({ ok: false, code: "empty" });
    expect(decodeUpload(utf8(" \r\n "))).toEqual({ ok: false, code: "empty" });
    expect(decodeUpload(new Uint8Array(MAX_UPLOAD_BYTES + 1))).toEqual({
      ok: false,
      code: "too_large",
    });
    const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    expect(decodeUpload(pngHeader)).toEqual({ ok: false, code: "binary" });
    expect(decodeUpload(utf8("a,b\u0000\n"))).toEqual({ ok: false, code: "binary" });
  });
});

describe("parseCsv (RFC 4180)", () => {
  it("handles quotes, doubled quotes, embedded delimiters and newlines", () => {
    const text =
      'Date,Description,Amount\r\n2026-12-01,"Coffee, beans",-45.00\r\n2026-12-02,"Say ""hi""\nthere",10\r\n';
    const result = parseCsv(text, { delimiter: "," });
    expect(result.problems).toEqual([]);
    expect(result.rows).toEqual([
      ["Date", "Description", "Amount"],
      ["2026-12-01", "Coffee, beans", "-45.00"],
      ["2026-12-02", 'Say "hi"\nthere', "10"],
    ]);
    expect(result.lines).toEqual([1, 2, 3]);
  });

  it("accepts LF, CRLF and bare CR endings, skips blank lines and keeps empty fields", () => {
    const result = parseCsv("a;b\r\r\n1;\n\n;2\r3;4", { delimiter: ";" });
    expect(result.rows).toEqual([
      ["a", "b"],
      ["1", ""],
      ["", "2"],
      ["3", "4"],
    ]);
    expect(result.lines).toEqual([1, 3, 5, 6]);
  });

  it("reports an unterminated quote with its starting line", () => {
    const result = parseCsv('a,b\n1,"open\n2,3\n', { delimiter: "," });
    expect(result.problems).toEqual([{ code: "unterminated_quote", line: 2 }]);
  });

  it("enforces row, field and field-length bounds", () => {
    expect(parseCsv("1\n2\n3\n", { delimiter: ",", maxRows: 2 }).problems[0]?.code).toBe(
      "too_many_rows",
    );
    expect(parseCsv("1,2,3\n", { delimiter: ",", maxFields: 2 }).problems[0]?.code).toBe(
      "too_many_fields",
    );
    expect(
      parseCsv(`"${"x".repeat(50)}"\n`, { delimiter: ",", maxFieldLength: 10 }).problems[0]?.code,
    ).toBe("field_too_long");
  });

  it("parses a large hostile input in linear time", () => {
    const hostile = '"'.repeat(200_001);
    const started = performance.now();
    parseCsv(hostile, { delimiter: ",", maxFieldLength: 1_000_000 });
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe("sniffDelimiter", () => {
  it("detects comma, semicolon, tab and pipe", () => {
    expect(sniffDelimiter("Date,Amount,Description\n2026-12-01,-1.00,A\n")).toBe(",");
    expect(sniffDelimiter("Datum;Bedrag;Beskrywing\n01/12/2026;-1,50;A\n02/12/2026;3,00;B\n")).toBe(
      ";",
    );
    expect(sniffDelimiter("Date\tAmount\n2026-12-01\t-1.00\n")).toBe("\t");
    expect(sniffDelimiter("Date|Amount\n2026-12-01|-1.00\n")).toBe("|");
  });

  it("is not fooled by commas inside quoted fields", () => {
    const text =
      'Date;Description;Amount\n01/12/2026;"Rent, December";-11500,00\n02/12/2026;"Bread, milk";-45,50\n';
    expect(sniffDelimiter(text)).toBe(";");
  });
});

describe("formula-injection neutralisation (export safety)", () => {
  it("prefixes cells that a spreadsheet would treat as a formula", () => {
    expect(neutraliseFormula('=HYPERLINK("x")')).toBe('\'=HYPERLINK("x")');
    expect(neutraliseFormula("+27 11 000")).toBe("'+27 11 000");
    expect(neutraliseFormula("-cmd|' /C calc'!A0")).toBe("'-cmd|' /C calc'!A0");
    expect(neutraliseFormula("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(neutraliseFormula("\tTAB")).toBe("'\tTAB");
    expect(neutraliseFormula("\rCR")).toBe("'\rCR");
  });

  it("neutralises formulas that follow a separator inside the text", () => {
    expect(neutraliseFormula('SHOP;=HYPERLINK("x");')).toBe('SHOP;\'=HYPERLINK("x");');
    expect(neutraliseFormula("A; @SUM(B1)")).toBe("A; '@SUM(B1)");
    expect(neutraliseFormula("A|+1+1")).toBe("A|'+1+1");
    expect(neutraliseFormula("A\t-2")).toBe("A\t'-2");
    expect(neutraliseFormula("=A;=B")).toBe("'=A;'=B");
    expect(neutraliseFormula("Rent; December")).toBe("Rent; December");
  });

  it("leaves signed numbers and ordinary text untouched", () => {
    expect(neutraliseFormula("-123.45")).toBe("-123.45");
    expect(neutraliseFormula("+10")).toBe("+10");
    expect(neutraliseFormula("-0.50")).toBe("-0.50");
    expect(neutraliseFormula("Groceries")).toBe("Groceries");
    expect(neutraliseFormula("-")).toBe("'-");
    expect(neutraliseFormula("-1.")).toBe("'-1.");
    expect(neutraliseFormula("")).toBe("");
  });

  it("quotes cells that contain delimiters, quotes or newlines", () => {
    expect(csvCell('Say "hi", then')).toBe('"Say ""hi"", then"');
    expect(csvCell("=1,2")).toBe('"\'=1,2"');
    expect(csvCell(-1500n)).toBe("-1500");
    expect(csvCell(null)).toBe("");
    expect(
      toCsv([
        ["a", "-1.00"],
        ["=x", null],
      ]),
    ).toBe("a,-1.00\r\n'=x,\r\n");
  });

  it("round-trips through the parser", () => {
    const rows = [
      ["Date", "Description"],
      ["2026-12-01", 'Line one\nline "two", three'],
    ];
    expect(parseCsv(toCsv(rows), { delimiter: "," }).rows).toEqual(rows);
  });
});
