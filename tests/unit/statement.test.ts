import { describe, expect, it } from "vitest";
import {
  mappingSchema,
  normaliseRows,
  parseAmount,
  parseDate,
  sniffDateFormat,
  sniffDecimalSeparator,
  suggestMapping,
} from "@/lib/domain/statement";
import { parseCsv } from "@/lib/domain/csv";

describe("parseAmount", () => {
  it.each([
    ["-45.00", ".", -4500n],
    ["45", ".", 4500n],
    ["1,234.56", ".", 123456n],
    ["R 1 234.56", ".", 123456n],
    ["R-12.00", ".", -1200n],
    ["ZAR 99.9", ".", 9990n],
    ["(250.00)", ".", -25000n],
    ["250.00-", ".", -25000n],
    ["250.00 DR", ".", -25000n],
    ["250.00 CR", ".", 25000n],
    ["+10.5", ".", 1050n],
    ["-1 234,56", ",", -123456n],
    ["1.234,56", ",", 123456n],
    ["11500,00", ",", 1150000n],
    ["1 000.00", ".", 100000n],
    ["0.07", ".", 7n],
  ] as const)("%s (%s) → %s", (raw, decimal, expected) => {
    expect(parseAmount(raw, decimal)).toBe(expected);
  });

  it.each([
    "",
    "abc",
    "12.345",
    "1..2",
    "--5",
    "1,2,",
    "12.",
    "1 2 3 a",
    "9".repeat(16),
    "€5",
    "=1+1",
  ])("rejects %j", (raw) => {
    expect(parseAmount(raw)).toBeNull();
  });

  it("never loses precision on large values", () => {
    expect(parseAmount("9999999999999.99")).toBe(999999999999999n);
  });
});

describe("sniffDecimalSeparator", () => {
  it("reads decimals from digits after the last separator", () => {
    expect(sniffDecimalSeparator(["-45.00", "1,234.56"])).toBe(".");
    expect(sniffDecimalSeparator(["-45,00", "1.234,56"])).toBe(",");
    expect(sniffDecimalSeparator(["1.234", "5.678"])).toBe(",");
    expect(sniffDecimalSeparator(["1,234"])).toBe(".");
    expect(sniffDecimalSeparator(["100", "200"])).toBe(".");
  });
});

describe("dates", () => {
  it("parses each supported format and rejects impossible dates", () => {
    expect(parseDate("2026-12-01", "YYYY-MM-DD")).toBe("2026-12-01");
    expect(parseDate("2026-12-01T08:30:00", "YYYY-MM-DD")).toBe("2026-12-01");
    expect(parseDate("2026/12/01", "YYYY/MM/DD")).toBe("2026-12-01");
    expect(parseDate("1/12/2026", "DD/MM/YYYY")).toBe("2026-12-01");
    expect(parseDate("12/1/2026", "MM/DD/YYYY")).toBe("2026-12-01");
    expect(parseDate("01-12-2026", "DD-MM-YYYY")).toBe("2026-12-01");
    expect(parseDate("01.12.2026", "DD.MM.YYYY")).toBe("2026-12-01");
    expect(parseDate("1 Dec 2026", "D MMM YYYY")).toBe("2026-12-01");
    expect(parseDate("01-Des-2026", "D MMM YYYY")).toBe("2026-12-01");
    expect(parseDate("20261201", "YYYYMMDD")).toBe("2026-12-01");
    expect(parseDate("31/02/2026", "DD/MM/YYYY")).toBeNull();
    expect(parseDate("01/12/26", "DD/MM/YYYY")).toBeNull();
    expect(parseDate("2026-13-01", "YYYY-MM-DD")).toBeNull();
    expect(parseDate("26-12-01", "YYYY-MM-DD")).toBeNull();
  });

  it("prefers day-first when samples are ambiguous and reports the alternative", () => {
    expect(sniffDateFormat(["01/12/2026", "05/11/2026"])).toEqual({
      format: "DD/MM/YYYY",
      alternatives: ["MM/DD/YYYY"],
    });
    expect(sniffDateFormat(["12/25/2026"])).toEqual({ format: "MM/DD/YYYY", alternatives: [] });
    expect(sniffDateFormat(["2026-12-01"]).format).toBe("YYYY-MM-DD");
    expect(sniffDateFormat(["nonsense"]).format).toBeNull();
  });
});

const parse = (text: string, delimiter = ",") => parseCsv(text, { delimiter });

describe("suggestMapping", () => {
  it("maps a signed-amount file with a header and a trailing balance column", () => {
    const { rows } = parse(
      "Date,Description,Amount,Balance\n2026-12-01,BAOBAB GROCER,-245.50,10000.00\n2026-12-02,SALARY,34500.00,44500.00\n",
    );
    const suggestion = suggestMapping(rows);
    expect(suggestion.unresolved).toEqual([]);
    expect(suggestion.mapping).toMatchObject({
      hasHeader: true,
      dateColumn: 0,
      dateFormat: "YYYY-MM-DD",
      descriptionColumn: 1,
      amountMode: "signed",
      amountColumn: 2,
      decimalSeparator: ".",
    });
  });

  it("maps separate money-out and money-in columns with comma decimals", () => {
    const { rows } = parse(
      "Datum;Beskrywing;Debiet;Krediet;Saldo\n01/12/2026;Kruideniersware;245,50;;9754,50\n02/12/2026;Salaris;;34500,00;44254,50\n",
      ";",
    );
    const { mapping } = suggestMapping(rows);
    expect(mapping).toMatchObject({
      hasHeader: true,
      dateFormat: "DD/MM/YYYY",
      descriptionColumn: 1,
      amountMode: "debit_credit",
      debitColumn: 2,
      creditColumn: 3,
      decimalSeparator: ",",
    });
  });

  it("guesses columns by content when there is no header", () => {
    const { rows } = parse(
      "01/12/2026,-245.50,CARD PURCHASE BAOBAB GROCER\n02/12/2026,34500.00,SALARY KESTREL\n",
    );
    const { mapping } = suggestMapping(rows);
    expect(mapping).toMatchObject({
      hasHeader: false,
      dateColumn: 0,
      amountColumn: 1,
      descriptionColumn: 2,
    });
  });

  it("reports what it could not resolve", () => {
    const { rows } = parse("a,b\nx,y\n");
    const suggestion = suggestMapping(rows);
    expect(suggestion.mapping).toBeNull();
    expect(suggestion.unresolved).toContain("date");
  });
});

describe("normaliseRows", () => {
  const mapping = mappingSchema.parse({
    hasHeader: true,
    dateColumn: 0,
    dateFormat: "DD/MM/YYYY",
    descriptionColumn: 1,
    amountMode: "debit_credit",
    debitColumn: 2,
    creditColumn: 3,
    referenceColumn: 4,
    decimalSeparator: ",",
  });

  it("produces canonical rows and reports each bad row with its line", () => {
    const { rows, lines } = parse(
      [
        "Date;Description;Out;In;Ref",
        "01/12/2026;Card  purchase   Baobab;245,50;;A1",
        "02/12/2026;Salary;;34 500,00;",
        "31/02/2026;Bad date;1,00;;",
        "03/12/2026;;1,00;;",
        "04/12/2026;Both;1,00;2,00;",
        "05/12/2026;Not money;abc;;",
        "06/12/2026;Zero;0,00;;",
        "20/12/2026;Future;1,00;;",
        "07/12/2026;Short",
      ].join("\n"),
      ";",
    );
    const result = normaliseRows(rows, lines, mapping, { today: "2026-12-15" });
    expect(result.rows).toEqual([
      {
        line: 2,
        postedDate: "2026-12-01",
        amountMinor: -24550n,
        description: "Card purchase Baobab",
        cleanedDescription: "CARD PURCHASE BAOBAB",
        sourceReference: "A1",
      },
      {
        line: 3,
        postedDate: "2026-12-02",
        amountMinor: 3450000n,
        description: "Salary",
        cleanedDescription: "SALARY",
        sourceReference: null,
      },
    ]);
    expect(result.errors.map((e) => [e.line, e.code])).toEqual([
      [4, "invalid_date"],
      [5, "missing_description"],
      [6, "both_debit_and_credit"],
      [7, "invalid_amount"],
      [8, "zero_amount"],
      [9, "future_date"],
      [10, "missing_column"],
    ]);
  });

  it("treats money out as negative even when the bank prints it with a minus", () => {
    const { rows, lines } = parse("d;x;o;i;r\n01/12/2026;Fee;-5,00;;\n", ";");
    expect(normaliseRows(rows, lines, mapping).rows[0]?.amountMinor).toBe(-500n);
  });

  it("can invert signs for banks that export spending as positive", () => {
    const signed = mappingSchema.parse({
      hasHeader: false,
      dateColumn: 0,
      dateFormat: "YYYY-MM-DD",
      descriptionColumn: 1,
      amountMode: "signed",
      amountColumn: 2,
      decimalSeparator: ".",
      invertSign: true,
    });
    const { rows, lines } = parse("2026-12-01,Coffee,45.00\n");
    expect(normaliseRows(rows, lines, signed).rows[0]?.amountMinor).toBe(-4500n);
  });

  it("rejects mappings with missing amount columns or unknown keys", () => {
    const base = {
      hasHeader: true,
      dateColumn: 0,
      dateFormat: "YYYY-MM-DD",
      descriptionColumn: 1,
      decimalSeparator: ".",
    };
    expect(mappingSchema.safeParse({ ...base, amountMode: "signed" }).success).toBe(false);
    expect(
      mappingSchema.safeParse({ ...base, amountMode: "debit_credit", debitColumn: 2 }).success,
    ).toBe(false);
    expect(
      mappingSchema.safeParse({ ...base, amountMode: "signed", amountColumn: 2, extra: 1 }).success,
    ).toBe(false);
  });
});
