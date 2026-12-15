import "server-only";
import { addMonths, monthRange, toIsoDate, yearMonthOf, type YearMonth } from "@/lib/domain/dates";
import { delta, summariseMonths, type MonthSummary, type SplitRow } from "@/lib/domain/summary";
import type { Prisma } from "@/generated/prisma/client";
import type { Db } from "../db";

type Client = Db | Prisma.TransactionClient;

export const TREND_MONTHS = 6;

/**
 * Accounts reported together. Money in different currencies is never added up, so the
 * reporting currency is the first account's and accounts in other currencies are listed
 * as excluded rather than converted.
 */
export async function reportingScope(db: Client, userId: string) {
  const accounts = await db.account.findMany({
    where: { userId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, label: true, currencyCode: true },
  });
  const currency = accounts[0]?.currencyCode ?? "ZAR";
  return {
    currency,
    included: accounts.filter((a) => a.currencyCode === currency),
    excluded: accounts.filter((a) => a.currencyCode !== currency),
  };
}

/** Split-level rows for the given accounts between two months, inclusive. */
export async function loadSplitRows(
  db: Client,
  accountIds: string[],
  from: YearMonth,
  to: YearMonth,
): Promise<SplitRow[]> {
  if (accountIds.length === 0) return [];
  const rows = await db.transactionSplit.findMany({
    where: {
      transaction: {
        accountId: { in: accountIds },
        postedAt: { gte: monthRange(from).start, lt: monthRange(to).end },
      },
    },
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

export type SummaryResult = {
  month: YearMonth;
  currency: string;
  accounts: { id: string; label: string }[];
  excludedAccounts: { id: string; label: string; currency: string }[];
  current: MonthSummary;
  previous: MonthSummary | null;
  deltas: { incomeMinor: bigint | null; expensesMinor: bigint | null; savingsMinor: bigint | null };
  trend: MonthSummary[];
  /** First and last dates with any transaction in scope, or null when there are none. */
  coverage: { first: string; last: string } | null;
};

/** Income, spending, savings and category totals for a month, with a six-month trend. */
export async function getSummary(
  db: Client,
  userId: string,
  month: YearMonth,
): Promise<SummaryResult> {
  const scope = await reportingScope(db, userId);
  const ids = scope.included.map((a) => a.id);
  const months = Array.from({ length: TREND_MONTHS }, (_, i) =>
    addMonths(month, i - TREND_MONTHS + 1),
  );
  const rows = await loadSplitRows(db, ids, months[0]!, month);
  const trend = summariseMonths(months, rows);
  const current = trend.at(-1)!;
  const before = trend.at(-2)!;
  const previous = before.rowCount > 0 ? before : null;

  const bounds =
    ids.length === 0
      ? null
      : await db.transaction.aggregate({
          where: { accountId: { in: ids } },
          _min: { postedAt: true },
          _max: { postedAt: true },
        });
  const coverage =
    bounds?._min.postedAt && bounds._max.postedAt
      ? { first: toIsoDate(bounds._min.postedAt), last: toIsoDate(bounds._max.postedAt) }
      : null;

  return {
    month,
    currency: scope.currency,
    accounts: scope.included.map(({ id, label }) => ({ id, label })),
    excludedAccounts: scope.excluded.map(({ id, label, currencyCode }) => ({
      id,
      label,
      currency: currencyCode,
    })),
    current,
    previous,
    deltas: {
      incomeMinor: delta(current.incomeMinor, previous?.incomeMinor ?? null),
      expensesMinor: delta(current.expensesMinor, previous?.expensesMinor ?? null),
      savingsMinor: delta(current.savingsMinor, previous?.savingsMinor ?? null),
    },
    trend,
    coverage,
  };
}

/** The latest month with a transaction in any reported account, or null. */
export async function latestReportedMonth(db: Client, userId: string): Promise<YearMonth | null> {
  const scope = await reportingScope(db, userId);
  const latest = await db.transaction.findFirst({
    where: { accountId: { in: scope.included.map((a) => a.id) } },
    orderBy: [{ postedAt: "desc" }, { id: "desc" }],
    select: { postedAt: true },
  });
  return latest ? yearMonthOf(latest.postedAt) : null;
}
