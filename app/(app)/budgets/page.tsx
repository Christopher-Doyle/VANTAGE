import type { Metadata } from "next";
import { BudgetsView } from "@/components/budgets/budgets-view";
import type { BudgetOverviewJson } from "@/components/budgets/types";
import { PageHeader } from "@/components/page/page-header";
import { formatYearMonth } from "@/lib/domain/dates";
import { jsonSafe } from "@/lib/server/http";
import { getPageContext } from "@/lib/server/page-context";
import { getBudgets } from "@/lib/server/repos/budgets";

export const metadata: Metadata = { title: "Budgets" };

export default async function BudgetsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { session, month } = await getPageContext(await searchParams, "/budgets");
  const overview = await getBudgets(session.db, session.userId, month);
  return (
    <>
      <PageHeader
        title="Budgets"
        lede={`Monthly limits for ${formatYearMonth(month)}. You’ll see a warning once a category has used 80% of its limit.`}
      />
      <BudgetsView overview={jsonSafe(overview) as BudgetOverviewJson} readOnly={session.isDemo} />
    </>
  );
}
