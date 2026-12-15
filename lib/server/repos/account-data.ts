import "server-only";
import { z } from "zod";
import { toCsv } from "@/lib/domain/csv";
import { toIsoDate } from "@/lib/domain/dates";
import { toDecimalString } from "@/lib/domain/money";
import { audit } from "../audit";
import { normalisePassword, verifyPassword } from "../auth/credentials";
import { attemptSucceeded, beginAttempt, throttleKeys } from "../auth/throttle";
import type { Db } from "../db";
import { ApiError, errors, jsonSafe } from "../http";

export const EXPORT_FORMAT_VERSION = 1;

/** What the owner has stored, by kind: shown before deletion and returned after it. */
export type DataCounts = {
  accounts: number;
  transactions: number;
  categories: number;
  budgets: number;
  rules: number;
  recurringItems: number;
  savedForecasts: number;
  importRecords: number;
  sessions: number;
  auditEvents: number;
};

export async function dataCounts(db: Db, userId: string): Promise<DataCounts> {
  const [
    accounts,
    transactions,
    categories,
    budgets,
    rules,
    recurringItems,
    savedForecasts,
    importRecords,
    sessions,
    auditEvents,
  ] = await Promise.all([
    db.account.count({ where: { userId } }),
    db.transaction.count({ where: { account: { userId } } }),
    db.category.count({ where: { userId } }),
    db.budget.count({ where: { userId } }),
    db.categorisationRule.count({ where: { userId } }),
    db.recurringItem.count({ where: { userId } }),
    db.forecastRun.count({ where: { userId } }),
    db.importBatch.count({ where: { account: { userId } } }),
    db.session.count({ where: { userId } }),
    db.auditEvent.count({ where: { userId } }),
  ]);
  return {
    accounts,
    transactions,
    categories,
    budgets,
    rules,
    recurringItems,
    savedForecasts,
    importRecords,
    sessions,
    auditEvents,
  };
}

export const exportQuerySchema = z.object({ format: z.enum(["json", "csv"]) }).strict();

/**
 * Everything the owner has stored, in one JSON document. Money is a string of minor units
 * (cents) so no value is rounded. Password hashes, session tokens and the hashes used for
 * duplicate detection are left out: they are not the owner's data, only ways to protect it.
 */
export async function buildJsonExport(db: Db, userId: string, synthetic: boolean) {
  const [
    user,
    accounts,
    categories,
    transactions,
    budgets,
    rules,
    recurring,
    forecasts,
    batches,
    events,
  ] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, createdAt: true } }),
    db.account.findMany({
      where: { userId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        label: true,
        currencyCode: true,
        openingBalanceMinor: true,
        createdAt: true,
      },
    }),
    db.category.findMany({
      where: { userId },
      orderBy: [{ type: "asc" }, { name: "asc" }],
      select: { id: true, name: true, type: true, parentId: true },
    }),
    db.transaction.findMany({
      where: { account: { userId } },
      orderBy: [{ postedAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        accountId: true,
        batchId: true,
        postedAt: true,
        amountMinor: true,
        description: true,
        sourceReference: true,
        categorisedBy: true,
        ruleId: true,
        splits: {
          orderBy: [{ position: "asc" }, { id: "asc" }],
          select: { categoryId: true, amountMinor: true, note: true },
        },
      },
    }),
    db.budget.findMany({
      where: { userId },
      orderBy: [{ yearMonth: "asc" }, { categoryId: "asc" }],
      select: {
        id: true,
        categoryId: true,
        yearMonth: true,
        currencyCode: true,
        limitMinor: true,
        rolloverMode: true,
      },
    }),
    db.categorisationRule.findMany({
      where: { userId },
      orderBy: [{ priority: "asc" }, { id: "asc" }],
      select: {
        id: true,
        name: true,
        priority: true,
        enabled: true,
        categoryId: true,
        matcherJson: true,
      },
    }),
    db.recurringItem.findMany({
      where: { userId },
      orderBy: [{ startsOn: "asc" }, { id: "asc" }],
      select: {
        id: true,
        accountId: true,
        label: true,
        amountMinor: true,
        cadence: true,
        startsOn: true,
        endsOn: true,
        enabled: true,
        categoryId: true,
      },
    }),
    db.forecastRun.findMany({
      where: { userId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        accountId: true,
        asOfDate: true,
        horizonDays: true,
        assumptionsJson: true,
        resultsJson: true,
        createdAt: true,
      },
    }),
    db.importBatch.findMany({
      where: { account: { userId } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        accountId: true,
        status: true,
        mappingJson: true,
        insertedCount: true,
        duplicateCount: true,
        errorCount: true,
        failureCode: true,
        importedAt: true,
        createdAt: true,
      },
    }),
    db.auditEvent.findMany({
      where: { userId },
      orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
      select: {
        action: true,
        resourceType: true,
        resourceId: true,
        metadata: true,
        occurredAt: true,
      },
    }),
  ]);

  return jsonSafe({
    format: "vantage-export",
    version: EXPORT_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    synthetic,
    moneyUnit: "Amounts ending in Minor are whole cents (minor units) written as strings.",
    owner: { email: user.email, createdAt: user.createdAt },
    accounts,
    categories,
    transactions: transactions.map(({ postedAt, batchId, ...t }) => ({
      ...t,
      postedOn: toIsoDate(postedAt),
      importId: batchId,
    })),
    budgets: budgets.map(({ yearMonth, ...b }) => ({ ...b, month: yearMonth })),
    rules: rules.map(({ matcherJson, ...r }) => ({ ...r, matcher: matcherJson })),
    recurringItems: recurring.map((r) => ({
      ...r,
      startsOn: toIsoDate(r.startsOn),
      endsOn: r.endsOn ? toIsoDate(r.endsOn) : null,
    })),
    savedForecasts: forecasts.map(({ asOfDate, assumptionsJson, resultsJson, ...f }) => ({
      ...f,
      asOf: toIsoDate(asOfDate),
      assumptions: assumptionsJson,
      results: resultsJson,
    })),
    imports: batches.map(({ mappingJson, ...b }) => ({ ...b, mapping: mappingJson })),
    activity: events,
  });
}

/**
 * The ledger as CSV, one row per split, for spreadsheets. Amounts are decimal numbers with
 * a dot so they stay numeric; every text cell is neutralised against formula injection.
 */
export async function buildCsvExport(db: Db, userId: string): Promise<string> {
  const rows = await db.transaction.findMany({
    where: { account: { userId } },
    orderBy: [{ postedAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      postedAt: true,
      amountMinor: true,
      description: true,
      account: { select: { label: true, currencyCode: true } },
      splits: {
        orderBy: [{ position: "asc" }, { id: "asc" }],
        select: { amountMinor: true, note: true, category: { select: { name: true, type: true } } },
      },
    },
  });
  const header = [
    "date",
    "account",
    "currency",
    "description",
    "amount",
    "split",
    "split_amount",
    "category",
    "category_type",
    "note",
    "transaction_id",
  ];
  const body = rows.flatMap((t) =>
    t.splits.map((s, index) => [
      toIsoDate(t.postedAt),
      t.account.label,
      t.account.currencyCode,
      t.description,
      toDecimalString(t.amountMinor),
      `${index + 1} of ${t.splits.length}`,
      toDecimalString(s.amountMinor),
      s.category?.name ?? "Uncategorised",
      s.category?.type ?? "",
      s.note ?? "",
      t.id,
    ]),
  );
  return toCsv([header, ...body]);
}

export const CONFIRMATION_PHRASE = "delete my data";

export const deleteAccountSchema = z
  .object({
    confirmation: z.string().max(100),
    // Normalised exactly as at setup and sign-in, so the same password always matches.
    password: z.string().min(1, "Enter your password").max(1_024).transform(normalisePassword),
  })
  .strict();

/**
 * Deletes the owner and everything they stored, after the typed phrase and the password
 * are checked on the server. A single anonymous audit event records that it happened,
 * with counts only, so the log shows the deletion without keeping anything about the owner.
 */
export async function deleteAllData(args: {
  db: Db;
  userId: string;
  body: z.output<typeof deleteAccountSchema>;
  correlationId: string;
}): Promise<DataCounts> {
  const { db, userId, body, correlationId } = args;
  if (body.confirmation.trim().toLowerCase() !== CONFIRMATION_PHRASE) {
    throw errors.unprocessable(
      "confirmation_mismatch",
      `Type “${CONFIRMATION_PHRASE}” to confirm.`,
      [{ path: "confirmation", message: `Type “${CONFIRMATION_PHRASE}” exactly` }],
    );
  }
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  const [emailKey, globalKey] = throttleKeys(user.email) as [string, string];
  const wait = await beginAttempt(db, [emailKey, globalKey], globalKey);
  if (wait > 0) throw errors.rateLimited(wait);
  if (!(await verifyPassword(user.passwordHash, body.password))) {
    throw new ApiError(401, "invalid_password", "That password is not correct.", [
      { path: "password", message: "That password is not correct" },
    ]);
  }

  await attemptSucceeded(db, [emailKey, globalKey]);
  const counts = await dataCounts(db, userId);
  await db.$transaction(
    async (tx) => {
      // The owner's activity, plus the anonymous failed sign-in records and throttle
      // counts that relate to this single-owner install. Earlier deletion records stay.
      await tx.auditEvent.deleteMany({
        where: { OR: [{ userId }, { userId: null, action: { not: "owner.deleted" } }] },
      });
      await tx.loginThrottle.deleteMany({});
      // Accounts, transactions, splits, imports, budgets, rules, categories, recurring
      // items, saved forecasts and sessions all cascade from the user row.
      await tx.user.delete({ where: { id: userId } });
      await audit(tx, {
        userId: null,
        action: "owner.deleted",
        correlationId,
        metadata: { ...counts },
      });
    },
    { timeout: 60_000 },
  );
  return counts;
}
