import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { fromIsoDate, toIsoDate } from "@/lib/domain/dates";
import {
  forecast,
  HORIZONS,
  MAX_SCENARIO_PERCENT,
  NO_SCENARIO,
  validateScenario,
  type ForecastResult,
  type HistoryRow,
  type Horizon,
  type RecurringInput,
  type Scenario,
} from "@/lib/domain/forecast";
import { audit } from "../audit";
import type { Db } from "../db";
import { errors, jsonSafe } from "../http";
import { requireAccount } from "./accounts";

type Client = Db | Prisma.TransactionClient;

/** Category overrides a scenario may carry; more than this is not a scenario, it is a budget. */
export const MAX_CATEGORY_OVERRIDES = 10;

const percent = z
  .number()
  .int("Use a whole percentage")
  .min(
    -MAX_SCENARIO_PERCENT,
    `Use a percentage from -${MAX_SCENARIO_PERCENT} to ${MAX_SCENARIO_PERCENT}`,
  )
  .max(
    MAX_SCENARIO_PERCENT,
    `Use a percentage from -${MAX_SCENARIO_PERCENT} to ${MAX_SCENARIO_PERCENT}`,
  );

export const scenarioSchema = z
  .object({
    incomePct: percent.default(0),
    expensesPct: percent.default(0),
    categoryPct: z
      .record(z.uuid(), percent)
      .refine(
        (value) => Object.keys(value).length <= MAX_CATEGORY_OVERRIDES,
        `Adjust at most ${MAX_CATEGORY_OVERRIDES} categories`,
      )
      .default({}),
  })
  .strict();

export const forecastBodySchema = z
  .object({
    accountId: z.uuid(),
    horizonDays: z
      .number()
      .refine((value): value is Horizon => (HORIZONS as readonly number[]).includes(value), {
        message: "Choose 30, 60 or 90 days",
      }),
    scenario: scenarioSchema.default({ incomePct: 0, expensesPct: 0, categoryPct: {} }),
    /** Keep a record of this projection and its assumptions (owner only). */
    save: z.boolean().default(false),
  })
  .strict();

export type ForecastBody = z.output<typeof forecastBodySchema>;

export type ForecastResponse = {
  account: { id: string; label: string; currency: string };
  result: ForecastResult;
  savedRun: { id: string; createdAt: string } | null;
};

/** Every split ever posted to the account: the forecast needs its full history span. */
async function loadHistory(db: Client, accountId: string): Promise<HistoryRow[]> {
  const rows = await db.transactionSplit.findMany({
    where: { transaction: { accountId } },
    select: {
      amountMinor: true,
      categoryId: true,
      category: { select: { type: true } },
      transaction: { select: { postedAt: true } },
    },
  });
  return rows.map((r) => ({
    postedDate: toIsoDate(r.transaction.postedAt),
    amountMinor: r.amountMinor,
    categoryId: r.categoryId,
    categoryType: r.category?.type ?? null,
  }));
}

async function loadRecurring(db: Client, accountId: string): Promise<RecurringInput[]> {
  const items = await db.recurringItem.findMany({
    where: { accountId, enabled: true },
    orderBy: [{ startsOn: "asc" }, { id: "asc" }],
    select: {
      id: true,
      label: true,
      amountMinor: true,
      cadence: true,
      startsOn: true,
      endsOn: true,
      categoryId: true,
      category: { select: { type: true } },
    },
  });
  return items.map((item) => ({
    id: item.id,
    label: item.label,
    amountMinor: item.amountMinor,
    cadence: item.cadence,
    startsOn: toIsoDate(item.startsOn),
    endsOn: item.endsOn ? toIsoDate(item.endsOn) : null,
    categoryId: item.categoryId,
    categoryType: item.category?.type ?? null,
  }));
}

/** Balance at the end of the latest posted day: opening balance plus every transaction. */
async function currentBalance(db: Client, accountId: string, opening: bigint): Promise<bigint> {
  const total = await db.transaction.aggregate({
    where: { accountId },
    _sum: { amountMinor: true },
  });
  return opening + (total._sum.amountMinor ?? 0n);
}

/** Overrides may only name the caller's own expense categories. */
async function checkOverrides(db: Client, userId: string, scenario: Scenario) {
  const ids = Object.keys(scenario.categoryPct ?? {});
  if (ids.length === 0) return;
  const found = await db.category.count({ where: { userId, type: "expense", id: { in: ids } } });
  if (found !== ids.length) {
    throw errors.unprocessable(
      "unknown_category",
      "A scenario can only adjust your own spending categories.",
      [{ path: "scenario.categoryPct", message: "Choose spending categories from your list" }],
    );
  }
}

/**
 * Projects one account's balance. Nothing is stored unless `save` is set, so moving a
 * scenario slider never writes; a saved run keeps the assumptions next to the numbers.
 */
export async function runForecast(args: {
  db: Db;
  userId: string;
  body: ForecastBody;
  correlationId: string;
}): Promise<ForecastResponse> {
  const { db, userId, body, correlationId } = args;
  const account = await requireAccount(db, userId, body.accountId);
  const scenario: Scenario = body.scenario ?? NO_SCENARIO;
  const problems = validateScenario(scenario);
  if (problems.length > 0) {
    throw errors.validation(problems.map((message) => ({ path: "scenario", message })));
  }
  await checkOverrides(db, userId, scenario);

  const [history, recurring, balance] = await Promise.all([
    loadHistory(db, account.id),
    loadRecurring(db, account.id),
    currentBalance(db, account.id, account.openingBalanceMinor),
  ]);
  const result = forecast({
    history,
    recurring,
    balanceMinor: balance,
    horizonDays: body.horizonDays as Horizon,
    scenario,
  });

  let savedRun: ForecastResponse["savedRun"] = null;
  if (body.save) {
    if (result.kind !== "forecast") {
      throw errors.unprocessable(
        "no_forecast",
        "There is no projection to save until the account has 30 days of history.",
      );
    }
    savedRun = await db.$transaction(async (tx) => {
      const run = await tx.forecastRun.create({
        data: {
          userId,
          accountId: account.id,
          asOfDate: fromIsoDate(result.asOf),
          horizonDays: result.horizonDays,
          assumptionsJson: jsonSafe({
            scenario: result.scenario,
            assumptions: result.assumptions,
            warnings: result.warnings,
            observations: result.observations,
            recurring,
          }) as Prisma.InputJsonValue,
          resultsJson: jsonSafe({
            startBalanceMinor: result.startBalanceMinor,
            baselineMonthlyMinor: result.baselineMonthlyMinor,
            bandMonthlyMinor: result.bandMonthlyMinor,
            end: result.end,
            lowest: result.lowest,
            series: result.series,
            scheduled: result.scheduled,
          }) as Prisma.InputJsonValue,
        },
        select: { id: true, createdAt: true },
      });
      await audit(tx, {
        userId,
        action: "forecast.saved",
        resourceType: "forecast_run",
        resourceId: run.id,
        correlationId,
        metadata: { horizonDays: result.horizonDays },
      });
      return { id: run.id, createdAt: run.createdAt.toISOString() };
    });
  }

  return {
    account: { id: account.id, label: account.label, currency: account.currencyCode },
    result,
    savedRun,
  };
}

/** The most recent saved run for an account, if any. */
export async function latestSavedRun(db: Client, userId: string, accountId: string) {
  const run = await db.forecastRun.findFirst({
    where: { userId, accountId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, createdAt: true, horizonDays: true },
  });
  return run
    ? { id: run.id, createdAt: run.createdAt.toISOString(), horizonDays: run.horizonDays }
    : null;
}
