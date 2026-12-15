import { randomUUID } from "node:crypto";
import { FileUp } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/page/page-header";
import type { ForecastResponseJson } from "@/components/forecast/types";
import { AlertsTile, type Alert } from "@/components/overview/alerts-tile";
import { BudgetSnapshot, type SnapshotLine } from "@/components/overview/budget-snapshot";
import { CashflowTrend, type TrendMonth } from "@/components/overview/cashflow-trend";
import { CategoryRanking } from "@/components/overview/category-ranking";
import { ForecastTile } from "@/components/overview/forecast-tile";
import { NetCashflowTile } from "@/components/overview/net-cashflow-tile";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Money } from "@/components/ui/money";
import {
  addMonths,
  formatIsoDate,
  formatYearMonth,
  monthRange,
  toIsoDate,
} from "@/lib/domain/dates";
import { jsonSafe } from "@/lib/server/http";
import { getPageContext } from "@/lib/server/page-context";
import { getBudgets } from "@/lib/server/repos/budgets";
import { runForecast } from "@/lib/server/repos/forecasts";
import { listCategories } from "@/lib/server/repos/categories";
import { getSummary } from "@/lib/server/repos/summary";

export const metadata: Metadata = { title: "Overview" };

export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { session, month, account } = await getPageContext(await searchParams, "/overview");
  const [summary, budgets, categories, projection] = await Promise.all([
    getSummary(session.db, session.userId, month),
    getBudgets(session.db, session.userId, month),
    listCategories(session.db, session.userId),
    account
      ? runForecast({
          db: session.db,
          userId: session.userId,
          body: {
            accountId: account.id,
            horizonDays: 30,
            scenario: { incomePct: 0, expensesPct: 0, categoryPct: {} },
            save: false,
          },
          correlationId: randomUUID(),
        })
      : null,
  ]);
  const { current, currency } = summary;
  const header = (
    <PageHeader
      title="Overview"
      lede={`${formatYearMonth(month)} across ${summary.accounts.map((a) => a.label).join(" and ") || "your accounts"}.`}
    />
  );

  if (!summary.coverage) {
    return (
      <>
        {header}
        <EmptyState
          icon={<FileUp size={28} strokeWidth={1.5} />}
          title="Import a statement to get started"
          action={
            <ButtonLink variant="primary" href="/import">
              Import a CSV statement
            </ButtonLink>
          }
        >
          Vantage reads the CSV export from your bank on this computer. Nothing is uploaded anywhere
          else.
        </EmptyState>
      </>
    );
  }

  const snapshot: SnapshotLine[] = budgets.lines.flatMap((line) =>
    line.budget
      ? [
          {
            categoryId: line.categoryId,
            categoryName: line.categoryName,
            ...line.budget.evaluation,
          },
        ]
      : [],
  );

  const lastDay = toIsoDate(new Date(monthRange(month).end.getTime() - 86_400_000));
  const partial = summary.coverage.last < lastDay && summary.coverage.last.startsWith(month);
  const alerts: Alert[] = [];
  for (const line of snapshot.filter((l) => l.status === "over")) {
    alerts.push({
      id: `over-${line.categoryId}`,
      tone: "danger",
      text: (
        <>
          {line.categoryName} is over budget by{" "}
          <Money minor={-line.remainingMinor} currency={currency} />.
        </>
      ),
      href: `/budgets?month=${month}`,
      action: "Review budget",
    });
  }
  for (const line of snapshot.filter((l) => l.status === "warning")) {
    alerts.push({
      id: `warn-${line.categoryId}`,
      tone: "warning",
      text: `${line.categoryName} has used ${line.usedPercent}% of its budget.`,
      href: `/budgets?month=${month}`,
      action: "Review budget",
    });
  }
  if (current.uncategorisedCount > 0) {
    alerts.push({
      id: "uncategorised",
      tone: "warning",
      text:
        current.uncategorisedCount === 1
          ? "1 transaction this month has no category, so it counts by its sign only."
          : `${current.uncategorisedCount} transactions this month have no category, so they count by their sign only.`,
      href: `/transactions?month=${month}&category=uncategorised`,
      action: "Categorise",
    });
  }
  if (current.rowCount === 0) {
    alerts.push({
      id: "empty-month",
      tone: "info",
      text: `No transactions imported for ${formatYearMonth(month)}.`,
      href: "/import",
      action: "Import",
    });
  }
  for (const account of summary.excludedAccounts) {
    alerts.push({
      id: `excluded-${account.id}`,
      tone: "info",
      text: `${account.label} (${account.currency}) is not included: totals only add up ${currency} accounts.`,
    });
  }

  // A short alert list sits on its own full-width row instead of a tall, mostly empty tile
  // beside the forecast.
  const sideAlerts = Boolean(projection) && alerts.length > 1;

  return (
    <>
      {header}
      <div className="bento">
        <NetCashflowTile
          month={month}
          previousMonth={addMonths(month, -1)}
          currency={currency}
          incomeMinor={current.incomeMinor}
          expensesMinor={current.expensesMinor}
          savingsMinor={current.savingsMinor}
          deltaMinor={summary.deltas.savingsMinor}
          coverageNote={
            partial
              ? `Includes transactions up to ${formatIsoDate(summary.coverage.last)}.`
              : undefined
          }
        />
        <div className="tile" data-span="7">
          <CashflowTrend
            months={jsonSafe(summary.trend) as TrendMonth[]}
            currency={currency}
            synthetic={session.isDemo}
          />
        </div>
        <CategoryRanking
          rows={current.byCategory.filter((c) => c.kind === "expense")}
          categories={categories}
          currency={currency}
          month={month}
          uncategorisedCount={current.uncategorisedCount}
        />
        <BudgetSnapshot lines={snapshot} currency={currency} month={month} />
        {projection && (
          <ForecastTile
            response={jsonSafe(projection) as ForecastResponseJson}
            synthetic={session.isDemo}
            span={sideAlerts ? 7 : 12}
          />
        )}
        <AlertsTile alerts={alerts} span={sideAlerts ? 5 : 12} />
      </div>
    </>
  );
}
