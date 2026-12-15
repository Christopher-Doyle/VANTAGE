import "server-only";
import { z } from "zod";
import {
  carriedIn,
  evaluateBudget,
  spentInMonth,
  type BudgetEvaluation,
} from "@/lib/domain/budget";
import { addMonths, isYearMonth, type YearMonth } from "@/lib/domain/dates";
import type { Prisma } from "@/generated/prisma/client";
import { audit } from "../audit";
import type { Db } from "../db";
import { ApiError, errors } from "../http";
import { loadSplitRows, reportingScope } from "./summary";

type Client = Db | Prisma.TransactionClient;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Largest monthly limit accepted: R10 000 000 000,00, far above any household budget. */
export const MAX_LIMIT_MINOR = 1_000_000_000_000n;

export type BudgetLine = {
  categoryId: string;
  categoryName: string;
  colorIndex: number;
  /** Spending in the month, whether or not a budget is set. */
  spentMinor: bigint;
  budget: {
    id: string;
    version: number;
    rolloverMode: "none" | "carry_unspent";
    evaluation: BudgetEvaluation;
  } | null;
};

export type BudgetOverview = {
  month: YearMonth;
  currency: string;
  lines: BudgetLine[];
  totals: {
    limitMinor: bigint;
    availableMinor: bigint;
    spentMinor: bigint;
    remainingMinor: bigint;
  };
  /** Whether the previous month has budgets that could be copied into this one. */
  canCopyFromPrevious: boolean;
};

/** Every expense category for a month with its budget, if any, evaluated against spending. */
export async function getBudgets(
  db: Client,
  userId: string,
  month: YearMonth,
): Promise<BudgetOverview> {
  const scope = await reportingScope(db, userId);
  const previousMonth = addMonths(month, -1);
  const [categories, budgets, previousBudgets, rows] = await Promise.all([
    db.category.findMany({
      where: { userId, type: "expense" },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: { id: true, name: true, colorIndex: true },
    }),
    db.budget.findMany({ where: { userId, yearMonth: month } }),
    db.budget.findMany({ where: { userId, yearMonth: previousMonth } }),
    loadSplitRows(
      db,
      scope.included.map((a) => a.id),
      previousMonth,
      month,
    ),
  ]);
  const byCategory = new Map(budgets.map((b) => [b.categoryId, b]));
  const previousByCategory = new Map(previousBudgets.map((b) => [b.categoryId, b]));

  const lines: BudgetLine[] = categories.map((category) => {
    const spent = spentInMonth(category.id, month, rows);
    const budget = byCategory.get(category.id);
    if (!budget) {
      return {
        categoryId: category.id,
        categoryName: category.name,
        colorIndex: category.colorIndex,
        spentMinor: spent,
        budget: null,
      };
    }
    const prior = previousByCategory.get(category.id);
    const carry = carriedIn(
      budget.rolloverMode,
      prior
        ? {
            limitMinor: prior.limitMinor,
            spentMinor: spentInMonth(category.id, previousMonth, rows),
          }
        : null,
    );
    return {
      categoryId: category.id,
      categoryName: category.name,
      colorIndex: category.colorIndex,
      spentMinor: spent,
      budget: {
        id: budget.id,
        version: budget.version,
        rolloverMode: budget.rolloverMode,
        evaluation: evaluateBudget(budget.limitMinor, spent, carry),
      },
    };
  });

  const budgeted = lines.flatMap((l) => (l.budget ? [l.budget.evaluation] : []));
  const sum = (pick: (e: BudgetEvaluation) => bigint) =>
    budgeted.reduce((total, e) => total + pick(e), 0n);
  return {
    month,
    currency: scope.currency,
    lines,
    totals: {
      limitMinor: sum((e) => e.limitMinor),
      availableMinor: sum((e) => e.availableMinor),
      spentMinor: sum((e) => e.spentMinor),
      remainingMinor: sum((e) => e.remainingMinor),
    },
    canCopyFromPrevious: previousBudgets.some((b) => !byCategory.has(b.categoryId)),
  };
}

// ---------------------------------------------------------------------------
// Writes

export const putBudgetSchema = z
  .object({
    categoryId: z.uuid(),
    month: z.string().refine(isYearMonth, "Use YYYY-MM"),
    limitMinor: z
      .string()
      .regex(/^\d{1,15}$/, "Use a whole number of cents, zero or more")
      .transform((value) => BigInt(value))
      .refine((value) => value <= MAX_LIMIT_MINOR, "That limit is too large"),
    rolloverMode: z.enum(["none", "carry_unspent"]).default("none"),
  })
  .strict();

export type PutBudgetBody = z.output<typeof putBudgetSchema>;

export type BudgetRecord = {
  id: string;
  categoryId: string;
  month: YearMonth;
  limitMinor: bigint;
  rolloverMode: "none" | "carry_unspent";
  version: number;
};

function toRecord(b: {
  id: string;
  categoryId: string;
  yearMonth: string;
  limitMinor: bigint;
  rolloverMode: "none" | "carry_unspent";
  version: number;
}): BudgetRecord {
  return {
    id: b.id,
    categoryId: b.categoryId,
    month: b.yearMonth,
    limitMinor: b.limitMinor,
    rolloverMode: b.rolloverMode,
    version: b.version,
  };
}

/**
 * Creates the budget with the caller-chosen id, or replaces its limit and rollover. A
 * replacement must name the version it read (If-Match); the category and month of an
 * existing budget never change.
 */
export async function putBudget(args: {
  db: Db;
  userId: string;
  id: string;
  expectedVersion: number | null;
  body: PutBudgetBody;
  correlationId: string;
}): Promise<{ budget: BudgetRecord; created: boolean }> {
  const { db, userId, id, expectedVersion, body, correlationId } = args;
  if (!UUID.test(id)) throw errors.notFound();
  const category = await db.category.findFirst({
    where: { id: body.categoryId, userId },
    select: { type: true },
  });
  if (!category) {
    throw errors.validation([{ path: "categoryId", message: "Choose one of your categories." }]);
  }
  if (category.type !== "expense") {
    throw errors.validation([
      { path: "categoryId", message: "Budgets apply to spending categories only." },
    ]);
  }

  return db.$transaction(async (tx) => {
    const existing = await tx.budget.findUnique({ where: { id } });
    if (existing && existing.userId !== userId) throw errors.notFound();

    if (!existing) {
      if (expectedVersion !== null) throw errors.notFound();
      const clash = await tx.budget.findFirst({
        where: { userId, categoryId: body.categoryId, yearMonth: body.month },
        select: { id: true },
      });
      if (clash) {
        throw new ApiError(
          409,
          "budget_exists",
          "This category already has a budget for that month. Reload to edit it.",
        );
      }
      const created = await tx.budget.create({
        data: {
          id,
          userId,
          categoryId: body.categoryId,
          yearMonth: body.month,
          limitMinor: body.limitMinor,
          rolloverMode: body.rolloverMode,
        },
      });
      await audit(tx, {
        userId,
        action: "budget.created",
        resourceType: "budget",
        resourceId: id,
        correlationId,
      });
      return { budget: toRecord(created), created: true };
    }

    if (expectedVersion === null) {
      throw new ApiError(
        428,
        "precondition_required",
        "Send If-Match with the version you are replacing.",
      );
    }
    if (existing.categoryId !== body.categoryId || existing.yearMonth !== body.month) {
      throw errors.validation([
        { path: "categoryId", message: "A budget’s category and month can’t be changed." },
      ]);
    }
    const updated = await tx.budget.updateMany({
      where: { id, userId, version: expectedVersion },
      data: {
        limitMinor: body.limitMinor,
        rolloverMode: body.rolloverMode,
        version: { increment: 1 },
      },
    });
    if (updated.count === 0) {
      throw new ApiError(
        409,
        "version_conflict",
        "This budget changed since you opened it. Reload to see it.",
      );
    }
    await audit(tx, {
      userId,
      action: "budget.updated",
      resourceType: "budget",
      resourceId: id,
      correlationId,
    });
    const row = await tx.budget.findUniqueOrThrow({ where: { id } });
    return { budget: toRecord(row), created: false };
  });
}

export async function deleteBudget(args: {
  db: Db;
  userId: string;
  id: string;
  correlationId: string;
}) {
  const { db, userId, id, correlationId } = args;
  if (!UUID.test(id)) throw errors.notFound();
  await db.$transaction(async (tx) => {
    const removed = await tx.budget.deleteMany({ where: { id, userId } });
    if (removed.count === 0) throw errors.notFound();
    await audit(tx, {
      userId,
      action: "budget.deleted",
      resourceType: "budget",
      resourceId: id,
      correlationId,
    });
  });
}

export const copyBudgetsSchema = z
  .object({ month: z.string().refine(isYearMonth, "Use YYYY-MM") })
  .strict();

/** Copies last month's limits into categories that have no budget for `month` yet. */
export async function copyPreviousBudgets(args: {
  db: Db;
  userId: string;
  month: YearMonth;
  correlationId: string;
}): Promise<{ copied: number }> {
  const { db, userId, month, correlationId } = args;
  return db.$transaction(async (tx) => {
    const previous = await tx.budget.findMany({
      where: { userId, yearMonth: addMonths(month, -1) },
    });
    const result = await tx.budget.createMany({
      data: previous.map((b) => ({
        userId,
        categoryId: b.categoryId,
        yearMonth: month,
        limitMinor: b.limitMinor,
        rolloverMode: b.rolloverMode,
        currencyCode: b.currencyCode,
      })),
      skipDuplicates: true,
    });
    await audit(tx, {
      userId,
      action: "budget.copied",
      resourceType: "budget",
      correlationId,
      metadata: { month, copied: result.count },
    });
    return { copied: result.count };
  });
}
