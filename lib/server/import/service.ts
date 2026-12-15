import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { addDays, fromIsoDate, toIsoDate, type IsoDate } from "@/lib/domain/dates";
import { decodeUpload, parseCsv, sniffDelimiter, MAX_UPLOAD_BYTES } from "@/lib/domain/csv";
import {
  commitDigest,
  NEAR_DUPLICATE_DAYS,
  planImport,
  selectRowsToCommit,
  type Decision,
  type ExistingTransaction,
  type ImportPlan,
} from "@/lib/domain/import-plan";
import { categorise, matcherSchema, type Rule } from "@/lib/domain/rules";
import {
  mappingSchema,
  normaliseRows,
  suggestMapping,
  type CanonicalRow,
  type ColumnMapping,
  type MappingSuggestion,
  type RowError,
} from "@/lib/domain/statement";
import type { Prisma } from "@/generated/prisma/client";
import { audit } from "../audit";
import type { Db } from "../db";
import { ApiError, errors, zodFields } from "../http";
import { requireAccount } from "../repos/accounts";

/** Multipart overhead allowance on top of the 10 MB file limit. */
export const MAX_REQUEST_BYTES = MAX_UPLOAD_BYTES + 256 * 1024;
const SAMPLE_ROWS = 20;

const uuid = z.uuid({ message: "Choose an account" });

const mappingField = z
  .string()
  .max(4_000)
  .transform((text, ctx) => {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      ctx.addIssue({ code: "custom", message: "Mapping is not valid JSON" });
      return z.NEVER;
    }
  })
  .pipe(mappingSchema);

const decisionsField = z
  .string()
  .max(400_000)
  .transform((text, ctx) => {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      ctx.addIssue({ code: "custom", message: "Decisions are not valid JSON" });
      return z.NEVER;
    }
  })
  .pipe(z.record(z.string().regex(/^\d{1,6}$/), z.enum(["keep", "skip"])));

export const previewFieldsSchema = z
  .object({ accountId: uuid, mapping: mappingField.optional() })
  .strict();

export const commitFieldsSchema = z
  .object({
    accountId: uuid,
    mapping: mappingField,
    decisions: decisionsField.optional().transform((value) => value ?? {}),
    idempotencyKey: z
      .string()
      .regex(/^[A-Za-z0-9_-]{16,64}$/, "Use 16–64 letters, digits, dashes or underscores"),
  })
  .strict();

export function parseFields<T extends z.ZodType>(
  schema: T,
  fields: Record<string, string>,
): z.output<T> {
  const result = schema.safeParse({ ...fields });
  if (!result.success) throw errors.validation(zodFields(result.error));
  return result.data;
}

// ---------------------------------------------------------------------------

/** Today's date on this machine, plus a day of tolerance for statements in other time zones. */
function latestAllowedDate(): IsoDate {
  const today = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return addDays(today, 1);
}

const DECODE_MESSAGES = {
  empty: ["empty_file", "The file is empty."],
  too_large: ["file_too_large", "The file is larger than 10 MB."],
  binary: ["not_text", "This file is not a text CSV. Export the statement as CSV and try again."],
  encoding: [
    "unsupported_encoding",
    "The file's text encoding could not be read. Save it as UTF-8 CSV.",
  ],
} as const;

const PARSE_MESSAGES = {
  unterminated_quote: "A quoted field is never closed",
  too_many_rows: "The file has more than 20 000 rows. Split it into smaller files",
  too_many_fields: "A row has more than 64 columns",
  field_too_long: "A cell is longer than 2 000 characters",
} as const;

export type Analysis = {
  fileHash: string;
  encoding: string;
  delimiter: string;
  header: string[] | null;
  sample: string[][];
  rowCount: number;
  suggestion: MappingSuggestion;
  mapping: ColumnMapping | null;
  /** Where the mapping came from: the caller, a previous import of this layout, or detection. */
  mappingSource: "chosen" | "previous_import" | "detected" | null;
  /** Fingerprint of the header row layout, used to remember mappings between imports. */
  layout: string | null;
  rows: CanonicalRow[];
  errors: RowError[];
};

/**
 * Identifies a statement layout by its delimiter and header cells, so a mapping confirmed
 * once can be reused for the next file from the same bank. Files without a header have no
 * reliable layout identity and are always detected afresh.
 */
export function layoutSignature(delimiter: string, header: string[]): string {
  const cells = header.map((cell) => cell.trim().toLowerCase());
  return createHash("sha256")
    .update(JSON.stringify([delimiter, cells]))
    .digest("hex");
}

/** Decodes and parses an upload, suggests a mapping and applies the chosen one. Stores nothing. */
export function analyseUpload(
  bytes: Uint8Array,
  mapping?: ColumnMapping,
  rememberedMapping?: (layout: string) => ColumnMapping | null,
): Analysis {
  const decoded = decodeUpload(bytes);
  if (!decoded.ok) {
    const [code, message] = DECODE_MESSAGES[decoded.code];
    if (decoded.code === "too_large") throw errors.tooLarge(message);
    throw errors.unprocessable(code, message);
  }
  const delimiter = sniffDelimiter(decoded.text);
  const parsed = parseCsv(decoded.text, { delimiter });
  const problem = parsed.problems[0];
  if (problem) {
    throw errors.unprocessable(
      "malformed_csv",
      `${PARSE_MESSAGES[problem.code]} (line ${problem.line}).`,
    );
  }
  const suggestion = suggestMapping(parsed.rows);
  const layout =
    suggestion.mapping?.hasHeader && parsed.rows[0]
      ? layoutSignature(delimiter, parsed.rows[0])
      : null;
  const remembered = !mapping && layout && rememberedMapping ? rememberedMapping(layout) : null;
  const chosen = mapping ?? remembered ?? suggestion.mapping;
  const mappingSource = mapping
    ? "chosen"
    : remembered
      ? "previous_import"
      : chosen
        ? "detected"
        : null;
  const hasHeader = chosen?.hasHeader ?? suggestion.mapping?.hasHeader ?? false;
  const normalised = chosen
    ? normaliseRows(parsed.rows, parsed.lines, chosen, { today: latestAllowedDate() })
    : { rows: [], errors: [] };
  return {
    fileHash: createHash("sha256").update(bytes).digest("hex"),
    encoding: decoded.encoding,
    delimiter,
    header: hasHeader ? (parsed.rows[0] ?? null) : null,
    sample: parsed.rows.slice(hasHeader ? 1 : 0, (hasHeader ? 1 : 0) + SAMPLE_ROWS),
    rowCount: parsed.rows.length - (hasHeader ? 1 : 0),
    suggestion,
    mapping: chosen,
    mappingSource,
    layout,
    rows: normalised.rows,
    errors: normalised.errors,
  };
}

type Client = Db | Prisma.TransactionClient;

/** Existing transactions that could match: the imported date range, widened for near-duplicates. */
async function loadExisting(
  db: Client,
  accountId: string,
  rows: CanonicalRow[],
): Promise<ExistingTransaction[]> {
  if (rows.length === 0) return [];
  let min = rows[0]!.postedDate;
  let max = min;
  for (const r of rows) {
    if (r.postedDate < min) min = r.postedDate;
    if (r.postedDate > max) max = r.postedDate;
  }
  const found = await db.transaction.findMany({
    where: {
      accountId,
      postedAt: {
        gte: fromIsoDate(addDays(min, -NEAR_DUPLICATE_DAYS)),
        lte: fromIsoDate(addDays(max, NEAR_DUPLICATE_DAYS)),
      },
    },
    select: {
      id: true,
      postedAt: true,
      amountMinor: true,
      description: true,
      cleanedDescription: true,
      fingerprint: true,
    },
  });
  return found.map((t) => ({
    id: t.id,
    postedDate: toIsoDate(t.postedAt),
    amountMinor: t.amountMinor,
    description: t.description,
    cleanedDescription: t.cleanedDescription,
    fingerprint: t.fingerprint,
  }));
}

/** Mappings confirmed by recent completed imports into this account, newest first per layout. */
async function rememberedMappings(
  db: Client,
  accountId: string,
): Promise<Map<string, ColumnMapping>> {
  const batches = await db.importBatch.findMany({
    where: { accountId, status: "completed" },
    orderBy: [{ importedAt: "desc" }, { id: "asc" }],
    take: 25,
    select: { mappingJson: true },
  });
  const out = new Map<string, ColumnMapping>();
  for (const batch of batches) {
    const stored = batch.mappingJson as { layout?: unknown; mapping?: unknown } | null;
    if (typeof stored?.layout !== "string" || out.has(stored.layout)) continue;
    const parsed = mappingSchema.safeParse(stored.mapping);
    if (parsed.success) out.set(stored.layout, parsed.data);
  }
  return out;
}

export type PreviewResult = Omit<Analysis, "rows"> & {
  plan: ImportPlan | null;
  /** Existing records referenced by possible duplicates, for side-by-side review. */
  matches: { id: string; postedDate: IsoDate; amountMinor: bigint; description: string }[];
};

export async function previewImport(
  db: Db,
  userId: string,
  accountId: string,
  bytes: Uint8Array,
  mapping?: ColumnMapping,
): Promise<PreviewResult> {
  await requireAccount(db, userId, accountId);
  const templates = await rememberedMappings(db, accountId);
  const { rows, ...analysis } = analyseUpload(
    bytes,
    mapping,
    (layout) => templates.get(layout) ?? null,
  );
  if (!analysis.mapping) return { ...analysis, plan: null, matches: [] };
  const existing = await loadExisting(db, accountId, rows);
  const plan = planImport({ accountId, rows, existing });
  const referenced = new Set(plan.rows.flatMap((r) => r.matches));
  return {
    ...analysis,
    plan,
    matches: existing
      .filter((t) => referenced.has(t.id))
      .map(({ id, postedDate, amountMinor, description }) => ({
        id,
        postedDate,
        amountMinor,
        description,
      })),
  };
}

// ---------------------------------------------------------------------------

export type CommitOutcome = {
  batchId: string;
  status: "completed";
  counts: {
    inserted: number;
    skippedDuplicates: number;
    skippedByUser: number;
    keptDuplicates: number;
    errors: number;
    categorisedByRules: number;
  };
  replayed: boolean;
};

async function loadRules(db: Client, userId: string): Promise<Rule[]> {
  const rows = await db.categorisationRule.findMany({ where: { userId, enabled: true } });
  const rules: Rule[] = [];
  for (const r of rows) {
    const matcher = matcherSchema.safeParse(r.matcherJson);
    if (matcher.success) {
      rules.push({
        id: r.id,
        priority: r.priority,
        enabled: r.enabled,
        categoryId: r.categoryId,
        matcher: matcher.data,
      });
    }
  }
  return rules;
}

function outcomeFromBatch(batch: {
  id: string;
  insertedCount: number;
  duplicateCount: number;
  errorCount: number;
  mappingJson: unknown;
}): CommitOutcome {
  const extra = (batch.mappingJson as { outcome?: Partial<CommitOutcome["counts"]> }).outcome ?? {};
  return {
    batchId: batch.id,
    status: "completed",
    counts: {
      inserted: batch.insertedCount,
      skippedDuplicates: batch.duplicateCount,
      skippedByUser: extra.skippedByUser ?? 0,
      keptDuplicates: extra.keptDuplicates ?? 0,
      errors: batch.errorCount,
      categorisedByRules: extra.categorisedByRules ?? 0,
    },
    replayed: true,
  };
}

/**
 * Commits an import atomically. Either every selected row (with its split and any rule
 * categorisation) is stored together with a completed batch record, or nothing is. A retry
 * with the same idempotency key and the same content returns the earlier outcome.
 */
export async function commitImport(args: {
  db: Db;
  userId: string;
  accountId: string;
  bytes: Uint8Array;
  mapping: ColumnMapping;
  decisions: Record<string, Decision>;
  idempotencyKey: string;
  correlationId: string;
  /** Test-only fault injection: throw after the rows are written, before completion. */
  injectFault?: boolean;
}): Promise<CommitOutcome> {
  const { db, userId, accountId, mapping, idempotencyKey, correlationId } = args;
  await requireAccount(db, userId, accountId);
  const analysis = analyseUpload(args.bytes, mapping);
  const decisions = new Map<number, Decision>(
    Object.entries(args.decisions).map(([line, decision]) => [Number(line), decision]),
  );
  const requestHash = commitDigest({ accountId, fileHash: analysis.fileHash, mapping, decisions });

  try {
    return await db.$transaction(
      async (tx) => {
        // One import per account at a time; concurrent retries queue here.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(724002, hashtext(${accountId}))`;

        const prior = await tx.importBatch.findUnique({
          where: { accountId_idempotencyKey: { accountId, idempotencyKey } },
        });
        if (prior && prior.requestHash !== requestHash) {
          throw errors.conflict(
            "idempotency_conflict",
            "This import key was already used for a different file or choices. Start the import again.",
          );
        }
        if (prior?.status === "completed") return outcomeFromBatch(prior);

        const existing = await loadExisting(tx, accountId, analysis.rows);
        const plan = planImport({ accountId, rows: analysis.rows, existing });
        // Fingerprints anywhere in the account (not just the date window) must stay unique.
        const planned = plan.rows.map((r) => r.fingerprint);
        const clashes = await tx.transaction.findMany({
          where: { accountId, fingerprint: { in: planned } },
          select: { fingerprint: true },
        });
        const selection = selectRowsToCommit({
          accountId,
          plan,
          decisions,
          existingFingerprints: new Set([
            ...existing.map((t) => t.fingerprint),
            ...clashes.map((c) => c.fingerprint),
          ]),
        });

        const rules = await loadRules(tx, userId);
        let categorisedByRules = 0;
        const outcomeCounts = {
          skippedByUser: selection.counts.skippedByUser,
          keptDuplicates: selection.counts.keptDuplicates,
          categorisedByRules: 0,
        };

        const batchData = {
          filenameHash: analysis.fileHash,
          mappingJson: {
            mapping,
            delimiter: analysis.delimiter,
            encoding: analysis.encoding,
          } as Prisma.InputJsonValue,
          status: "committing" as const,
          requestHash,
          failureCode: null,
        };
        const batch = prior
          ? await tx.importBatch.update({ where: { id: prior.id }, data: batchData })
          : await tx.importBatch.create({ data: { ...batchData, accountId, idempotencyKey } });

        const transactions: Prisma.TransactionCreateManyInput[] = [];
        const splits: Prisma.TransactionSplitCreateManyInput[] = [];
        for (const row of selection.insert) {
          const id = randomUUID();
          const decision = categorise(rules, {
            cleanedDescription: row.cleanedDescription,
            amountMinor: row.amountMinor,
            categorisedBy: "none",
            splitCount: 1,
          });
          const ruled = decision.outcome === "categorised";
          if (ruled) categorisedByRules += 1;
          transactions.push({
            id,
            accountId,
            batchId: batch.id,
            postedAt: fromIsoDate(row.postedDate),
            amountMinor: row.amountMinor,
            description: row.description,
            cleanedDescription: row.cleanedDescription,
            sourceReference: row.sourceReference,
            fingerprint: row.fingerprint,
            categorisedBy: ruled ? "rule" : "none",
            ruleId: ruled ? decision.ruleId : null,
          });
          splits.push({
            transactionId: id,
            categoryId: ruled ? decision.categoryId : null,
            amountMinor: row.amountMinor,
          });
        }
        if (transactions.length > 0) {
          await tx.transaction.createMany({ data: transactions });
          await tx.transactionSplit.createMany({ data: splits });
        }
        if (args.injectFault) throw new Error("injected fault after insert");

        outcomeCounts.categorisedByRules = categorisedByRules;
        await tx.importBatch.update({
          where: { id: batch.id },
          data: {
            status: "completed",
            insertedCount: selection.counts.inserted,
            duplicateCount: selection.counts.skippedDuplicates,
            errorCount: analysis.errors.length,
            importedAt: new Date(),
            mappingJson: {
              mapping,
              layout: analysis.layout,
              delimiter: analysis.delimiter,
              encoding: analysis.encoding,
              outcome: outcomeCounts,
            } as Prisma.InputJsonValue,
          },
        });
        await audit(tx, {
          userId,
          action: "import.committed",
          resourceType: "import_batch",
          resourceId: batch.id,
          correlationId,
          metadata: {
            inserted: selection.counts.inserted,
            skippedDuplicates: selection.counts.skippedDuplicates,
            errors: analysis.errors.length,
          },
        });
        return {
          batchId: batch.id,
          status: "completed" as const,
          counts: {
            inserted: selection.counts.inserted,
            skippedDuplicates: selection.counts.skippedDuplicates,
            skippedByUser: selection.counts.skippedByUser,
            keptDuplicates: selection.counts.keptDuplicates,
            errors: analysis.errors.length,
            categorisedByRules,
          },
          replayed: false,
        };
      },
      { maxWait: 10_000, timeout: 120_000 },
    );
  } catch (error) {
    if (error instanceof ApiError) throw error;
    // The transaction rolled back. Record the failure outside it so the attempt is visible
    // and a retry with the same key can try again.
    await recordFailure(
      db,
      accountId,
      idempotencyKey,
      requestHash,
      analysis.fileHash,
      mapping,
      correlationId,
      userId,
    );
    throw error;
  }
}

async function recordFailure(
  db: Db,
  accountId: string,
  idempotencyKey: string,
  requestHash: string,
  fileHash: string,
  mapping: ColumnMapping,
  correlationId: string,
  userId: string,
) {
  try {
    const batch = await db.importBatch.upsert({
      where: { accountId_idempotencyKey: { accountId, idempotencyKey } },
      create: {
        accountId,
        idempotencyKey,
        requestHash,
        filenameHash: fileHash,
        mappingJson: { mapping } as Prisma.InputJsonValue,
        status: "failed",
        failureCode: "commit_failed",
      },
      update: { status: "failed", failureCode: "commit_failed" },
    });
    await audit(db, {
      userId,
      action: "import.failed",
      resourceType: "import_batch",
      resourceId: batch.id,
      correlationId,
    });
  } catch {
    // Recording the failure is best effort; the original error is what the caller sees.
  }
}
