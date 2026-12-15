import "server-only";
import { z } from "zod";
import { fromIsoDate, isIsoDate, isYearMonth, monthRange, toIsoDate } from "@/lib/domain/dates";
import { validateSplits, type SplitProblem } from "@/lib/domain/splits";
import { cleanDescription } from "@/lib/domain/text";
import type { Prisma } from "@/generated/prisma/client";
import { audit } from "../audit";
import type { Db } from "../db";
import { ApiError, errors } from "../http";
import { requireAccount } from "./accounts";

export const PAGE_MAX = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------------
// Listing with a stable cursor (posted date desc, id desc)

export const listQuerySchema = z
  .object({
    accountId: z.uuid(),
    month: z.string().refine(isYearMonth, "Use YYYY-MM").optional(),
    q: z.string().max(100).optional(),
    category: z.union([z.uuid(), z.literal("uncategorised")]).optional(),
    kind: z.enum(["income", "expense", "transfer"]).optional(),
    cursor: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(PAGE_MAX).default(50),
  })
  .strict();

export type ListQuery = z.output<typeof listQuerySchema>;

type Cursor = { d: string; i: string };

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

export function decodeCursor(raw: string): Cursor {
  try {
    const value = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as unknown;
    if (
      value &&
      typeof value === "object" &&
      typeof (value as Cursor).d === "string" &&
      typeof (value as Cursor).i === "string" &&
      isIsoDate((value as Cursor).d) &&
      UUID.test((value as Cursor).i)
    ) {
      return { d: (value as Cursor).d, i: (value as Cursor).i };
    }
  } catch {
    // fall through
  }
  throw errors.validation([
    { path: "cursor", message: "The page cursor is invalid. Start again." },
  ]);
}

const transactionSelect = {
  id: true,
  postedAt: true,
  amountMinor: true,
  description: true,
  sourceReference: true,
  categorisedBy: true,
  version: true,
  splits: {
    select: { id: true, categoryId: true, amountMinor: true, note: true },
    orderBy: [{ position: "asc" }, { id: "asc" }],
  },
} satisfies Prisma.TransactionSelect;

type TransactionRow = Prisma.TransactionGetPayload<{ select: typeof transactionSelect }>;

export type TransactionDto = {
  id: string;
  postedDate: string;
  amountMinor: bigint;
  description: string;
  sourceReference: string | null;
  categorisedBy: "none" | "rule" | "manual";
  version: number;
  splits: { id: string; categoryId: string | null; amountMinor: bigint; note: string | null }[];
};

function toDto(row: TransactionRow): TransactionDto {
  return {
    id: row.id,
    postedDate: toIsoDate(row.postedAt),
    amountMinor: row.amountMinor,
    description: row.description,
    sourceReference: row.sourceReference,
    categorisedBy: row.categorisedBy,
    version: row.version,
    splits: row.splits,
  };
}

export function etagFor(version: number): string {
  return `"v${version}"`;
}

/** Accepts `"v3"` or `W/"v3"`; returns null when the header is absent or malformed. */
export function parseIfMatch(header: string | null): number | null {
  if (!header) return null;
  const match = /^(?:W\/)?"v(\d{1,9})"$/.exec(header.trim());
  return match ? Number(match[1]) : null;
}

export async function listTransactions(db: Db, userId: string, query: ListQuery) {
  await requireAccount(db, userId, query.accountId);
  const and: Prisma.TransactionWhereInput[] = [{ accountId: query.accountId }];
  if (query.month) {
    const { start, end } = monthRange(query.month);
    and.push({ postedAt: { gte: start, lt: end } });
  }
  const text = query.q ? cleanDescription(query.q) : "";
  if (text) and.push({ cleanedDescription: { contains: text } });
  if (query.category === "uncategorised") and.push({ splits: { some: { categoryId: null } } });
  else if (query.category) and.push({ splits: { some: { categoryId: query.category } } });
  const transfer: Prisma.TransactionWhereInput = {
    splits: { some: { category: { type: "transfer" } } },
  };
  if (query.kind === "transfer") and.push(transfer);
  if (query.kind === "income") and.push({ amountMinor: { gt: 0 } }, { NOT: transfer });
  if (query.kind === "expense") and.push({ amountMinor: { lt: 0 } }, { NOT: transfer });
  if (query.cursor) {
    const cursor = decodeCursor(query.cursor);
    const date = fromIsoDate(cursor.d);
    and.push({ OR: [{ postedAt: { lt: date } }, { postedAt: date, id: { lt: cursor.i } }] });
  }

  const rows = await db.transaction.findMany({
    where: { AND: and },
    orderBy: [{ postedAt: "desc" }, { id: "desc" }],
    take: query.limit + 1,
    select: transactionSelect,
  });
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return {
    items: page.map(toDto),
    nextCursor:
      rows.length > query.limit && last
        ? encodeCursor({ d: toIsoDate(last.postedAt), i: last.id })
        : null,
  };
}

export async function getTransaction(db: Db, userId: string, id: string): Promise<TransactionDto> {
  if (!UUID.test(id)) throw errors.notFound();
  const row = await db.transaction.findFirst({
    where: { id, account: { userId } },
    select: transactionSelect,
  });
  if (!row) throw errors.notFound();
  return toDto(row);
}

// ---------------------------------------------------------------------------
// Recategorise and split (annotations only; money is immutable)

const minorString = z
  .string()
  .regex(/^-?\d{1,15}$/, "Use a whole number of cents")
  .transform((value) => BigInt(value));

export const patchSchema = z
  .object({
    categoryId: z.uuid().nullable().optional(),
    splits: z
      .array(
        z
          .object({
            categoryId: z.uuid().nullable(),
            amountMinor: minorString,
            note: z.string().trim().max(200).nullable().optional(),
          })
          .strict(),
      )
      .min(1)
      .max(20)
      .optional(),
  })
  .strict()
  .refine((body) => (body.categoryId === undefined) !== (body.splits === undefined), {
    message: "Send either categoryId or splits",
    path: ["categoryId"],
  });

export type PatchBody = z.output<typeof patchSchema>;

const SPLIT_MESSAGES: Record<SplitProblem["code"], string> = {
  empty: "Add at least one split.",
  too_many: "Use at most 20 splits.",
  zero_amount: "Each split needs an amount.",
  sign_mismatch: "Each split must have the same sign as the transaction.",
  sum_mismatch: "The splits must add up to the transaction amount exactly.",
};

export async function updateTransaction(args: {
  db: Db;
  userId: string;
  id: string;
  expectedVersion: number;
  body: PatchBody;
  correlationId: string;
}): Promise<TransactionDto> {
  const { db, userId, id, expectedVersion, body, correlationId } = args;
  const current = await getTransaction(db, userId, id);

  const splits = body.splits ?? [
    { categoryId: body.categoryId ?? null, amountMinor: current.amountMinor, note: null },
  ];
  const problems = validateSplits(current.amountMinor, splits);
  if (problems.length > 0) {
    throw errors.unprocessable(
      "invalid_splits",
      SPLIT_MESSAGES[problems[0]!.code],
      problems.map((p) => ({
        path: "index" in p && p.index !== undefined ? `splits.${p.index}.amountMinor` : "splits",
        message: SPLIT_MESSAGES[p.code],
      })),
    );
  }

  const categoryIds = [
    ...new Set(splits.map((s) => s.categoryId).filter((c): c is string => c !== null)),
  ];
  if (categoryIds.length > 0) {
    const owned = await db.category.count({ where: { userId, id: { in: categoryIds } } });
    if (owned !== categoryIds.length) {
      throw errors.validation([{ path: "categoryId", message: "Choose one of your categories." }]);
    }
  }

  await db.$transaction(async (tx) => {
    const updated = await tx.transaction.updateMany({
      where: { id, version: expectedVersion, account: { userId } },
      data: { version: { increment: 1 }, categorisedBy: "manual", ruleId: null },
    });
    if (updated.count === 0) {
      throw new ApiError(
        409,
        "version_conflict",
        "This transaction changed since you opened it. Reload to see the latest version.",
      );
    }
    await tx.transactionSplit.deleteMany({ where: { transactionId: id } });
    await tx.transactionSplit.createMany({
      data: splits.map((s, position) => ({
        transactionId: id,
        position,
        categoryId: s.categoryId,
        amountMinor: s.amountMinor,
        note: s.note ?? null,
      })),
    });
    await audit(tx, {
      userId,
      action: splits.length > 1 ? "transaction.split" : "transaction.recategorised",
      resourceType: "transaction",
      resourceId: id,
      correlationId,
      metadata: { splits: splits.length },
    });
  });

  return getTransaction(db, userId, id);
}
