/**
 * In-house CSV handling for statement imports and exports.
 *
 * The parser is a single-pass RFC 4180 state machine (quoted fields, doubled quotes,
 * embedded line breaks, CRLF/LF/CR endings). It uses no regular expressions, so its run
 * time is linear in the input and it cannot be driven into catastrophic backtracking.
 */

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_ROWS = 20_000;
export const MAX_FIELDS = 64;
export const MAX_FIELD_LENGTH = 2_000;

export type DecodeResult =
  | { ok: true; text: string; encoding: "utf-8" | "utf-16le" | "utf-16be" | "windows-1252" }
  | { ok: false; code: "empty" | "too_large" | "binary" | "encoding" };

/**
 * Turns uploaded bytes into text, or refuses. UTF-8 (with or without BOM) and UTF-16 with a
 * BOM are accepted. Bytes that are not valid UTF-8 are decoded as Windows-1252, a common
 * export encoding, only if they contain no control characters. NUL bytes or other control
 * characters mean the file is not text.
 */
export function decodeUpload(bytes: Uint8Array): DecodeResult {
  if (bytes.byteLength === 0) return { ok: false, code: "empty" };
  if (bytes.byteLength > MAX_UPLOAD_BYTES) return { ok: false, code: "too_large" };

  let text: string;
  let encoding: "utf-8" | "utf-16le" | "utf-16be" | "windows-1252";
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    encoding = "utf-16le";
  } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    encoding = "utf-16be";
  } else {
    encoding = "utf-8";
  }

  try {
    text = new TextDecoder(encoding, { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    if (encoding !== "utf-8") return { ok: false, code: "encoding" };
    try {
      text = new TextDecoder("windows-1252", { fatal: true }).decode(bytes);
      encoding = "windows-1252";
    } catch {
      return { ok: false, code: "encoding" };
    }
  }

  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  if (hasBinaryControls(text)) return { ok: false, code: "binary" };
  if (text.trim().length === 0) return { ok: false, code: "empty" };
  return { ok: true, text, encoding };
}

function hasBinaryControls(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    // Allow tab, LF, CR. Anything else below 0x20, DEL, or C1 controls means binary.
    if ((c < 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d) || c === 0x7f) return true;
    if (c >= 0x80 && c <= 0x9f) return true;
  }
  return false;
}

export type ParseProblem = {
  code: "unterminated_quote" | "too_many_rows" | "too_many_fields" | "field_too_long";
  /** 1-based physical line where the problem starts. */
  line: number;
};

export type ParseResult = {
  rows: string[][];
  /** 1-based physical line on which each row starts (rows can span lines). */
  lines: number[];
  problems: ParseProblem[];
};

export type ParseOptions = {
  delimiter: string;
  maxRows?: number;
  maxFields?: number;
  maxFieldLength?: number;
};

/** Parses CSV text. Blank lines are skipped. Stops at the first structural problem. */
export function parseCsv(text: string, options: ParseOptions): ParseResult {
  const { delimiter } = options;
  if (delimiter.length !== 1 || delimiter === '"' || delimiter === "\n" || delimiter === "\r") {
    throw new RangeError("delimiter must be a single non-quote, non-newline character");
  }
  const maxRows = options.maxRows ?? MAX_ROWS;
  const maxFields = options.maxFields ?? MAX_FIELDS;
  const maxFieldLength = options.maxFieldLength ?? MAX_FIELD_LENGTH;

  const rows: string[][] = [];
  const lines: number[] = [];
  const problems: ParseProblem[] = [];

  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let quotedField = false;
  let line = 1;
  let rowLine = 1;
  let i = 0;

  const fail = (code: ParseProblem["code"], at: number) => {
    problems.push({ code, line: at });
  };

  const endField = (): boolean => {
    if (field.length > maxFieldLength) {
      fail("field_too_long", rowLine);
      return false;
    }
    row.push(field);
    field = "";
    quotedField = false;
    if (row.length > maxFields) {
      fail("too_many_fields", rowLine);
      return false;
    }
    return true;
  };

  const endRow = (): boolean => {
    if (!endField()) return false;
    const blank = row.length === 1 && row[0] === "";
    if (!blank) {
      if (rows.length >= maxRows) {
        fail("too_many_rows", rowLine);
        return false;
      }
      rows.push(row);
      lines.push(rowLine);
    }
    row = [];
    return true;
  };

  while (i < text.length) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      if (ch === "\n" || (ch === "\r" && text[i + 1] !== "\n")) line += 1;
      field += ch;
      i += 1;
      if (field.length > maxFieldLength) {
        fail("field_too_long", rowLine);
        return { rows, lines, problems };
      }
      continue;
    }

    if (ch === '"' && field.length === 0 && !quotedField) {
      inQuotes = true;
      quotedField = true;
      i += 1;
      continue;
    }
    if (ch === delimiter) {
      if (!endField()) return { rows, lines, problems };
      i += 1;
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      if (!endRow()) return { rows, lines, problems };
      i += ch === "\r" && text[i + 1] === "\n" ? 2 : 1;
      line += 1;
      rowLine = line;
      continue;
    }
    // A stray quote inside an unquoted field, or text after a closing quote, is kept
    // literally: lenient in the way most spreadsheet tools are.
    field += ch;
    i += 1;
  }

  if (inQuotes) {
    fail("unterminated_quote", rowLine);
    return { rows, lines, problems };
  }
  if (field.length > 0 || row.length > 0) endRow();
  return { rows, lines, problems };
}

export const DELIMITER_CANDIDATES = [",", ";", "\t", "|"] as const;

/**
 * Picks the delimiter that splits the first lines into the most consistent number of
 * columns (more than one). Ties go to the earlier candidate (comma first).
 */
export function sniffDelimiter(text: string, sampleRows = 25): string {
  let best: { delimiter: string; score: number } = { delimiter: ",", score: -1 };
  const sample = firstLines(text, sampleRows + 5);
  for (const delimiter of DELIMITER_CANDIDATES) {
    const { rows } = parseCsv(sample, { delimiter, maxRows: sampleRows });
    if (rows.length === 0) continue;
    const counts = new Map<number, number>();
    for (const r of rows) counts.set(r.length, (counts.get(r.length) ?? 0) + 1);
    let modeWidth = 1;
    let modeCount = 0;
    for (const [width, count] of counts) {
      if (count > modeCount || (count === modeCount && width > modeWidth)) {
        modeWidth = width;
        modeCount = count;
      }
    }
    if (modeWidth < 2) continue;
    // Consistency first, then width as a tie-breaker.
    const score = (modeCount / rows.length) * 1000 + Math.min(modeWidth, MAX_FIELDS);
    if (score > best.score) best = { delimiter, score };
  }
  return best.delimiter;
}

function firstLines(text: string, count: number): string {
  let seen = 0;
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (ch === "\n" && !inQuotes) {
      seen += 1;
      if (seen >= count) return text.slice(0, i + 1);
    }
  }
  return text;
}

// ---------------------------------------------------------------------------
// Export side

const FORMULA_TRIGGERS = new Set(["=", "+", "-", "@", "\t", "\r"]);

function isPlainNumber(value: string): boolean {
  // Optional sign, digits, optional single dot with digits. Checked by hand (no regex).
  let i = 0;
  if (value[0] === "-" || value[0] === "+") i = 1;
  let digits = 0;
  let dot = false;
  for (; i < value.length; i += 1) {
    const c = value[i]!;
    if (c >= "0" && c <= "9") digits += 1;
    else if (c === "." && !dot && digits > 0) dot = true;
    else return false;
  }
  return digits > 0 && value[value.length - 1] !== ".";
}

// A separator a spreadsheet might split on (semicolon is the list separator in comma-decimal
// locales such as en-ZA), optional spaces, then a formula trigger.
const INNER_TRIGGER = /([;,|\t\r\n] *)([=+\-@])/g;

/**
 * Neutralises spreadsheet formula injection. A plain signed number such as "-123.45" is
 * left alone so it stays numeric. Any other cell that starts with = + - @ tab or CR is
 * prefixed with an apostrophe, and so is every = + - @ that follows a separator inside
 * the text, in case a spreadsheet splits the cell there (for example on ";").
 */
export function neutraliseFormula(value: string): string {
  if (value.length === 0 || isPlainNumber(value)) return value;
  const inner = value.replace(INNER_TRIGGER, "$1'$2");
  return FORMULA_TRIGGERS.has(inner[0]!) ? `'${inner}` : inner;
}

/** One CSV cell: formula-neutralised, then quoted when it contains a delimiter, quote or newline. */
export function csvCell(value: string | number | bigint | null | undefined): string {
  if (value === null || value === undefined) return "";
  const safe = neutraliseFormula(String(value));
  if (/[",\r\n]/.test(safe)) return `"${safe.replaceAll('"', '""')}"`;
  return safe;
}

export function toCsv(rows: (string | number | bigint | null | undefined)[][]): string {
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
