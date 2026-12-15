import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { ForecastView } from "@/components/forecast/forecast-view";
import type { ForecastResponseJson, RecurringJson } from "@/components/forecast/types";
import { PageHeader } from "@/components/page/page-header";
import { toIsoDate } from "@/lib/domain/dates";
import { jsonSafe } from "@/lib/server/http";
import { getPageContext } from "@/lib/server/page-context";
import { listCategories } from "@/lib/server/repos/categories";
import { latestSavedRun, runForecast } from "@/lib/server/repos/forecasts";
import { listRecurring } from "@/lib/server/repos/recurring";

export const metadata: Metadata = { title: "Forecast" };

export default async function ForecastPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { session, account } = await getPageContext(await searchParams, "/forecast");
  const header = (
    <PageHeader
      title="Forecast"
      lede={`Where ${account?.label ?? "your account"} could be in the next 30, 60 or 90 days, worked out from its own history. It is a projection, not a prediction, and not financial advice.`}
    />
  );
  if (!account) return header;

  const [response, recurring, categories, latestRun] = await Promise.all([
    runForecast({
      db: session.db,
      userId: session.userId,
      body: {
        accountId: account.id,
        horizonDays: 30,
        scenario: { incomePct: 0, expensesPct: 0, categoryPct: {} },
        save: false,
      },
      correlationId: randomUUID(),
    }),
    listRecurring(session.db, session.userId, account.id),
    listCategories(session.db, session.userId),
    session.isDemo ? null : latestSavedRun(session.db, session.userId, account.id),
  ]);

  return (
    <>
      {header}
      <ForecastView
        key={account.id}
        initial={jsonSafe(response) as ForecastResponseJson}
        categories={categories}
        recurring={jsonSafe(recurring) as RecurringJson[]}
        latestRun={latestRun}
        readOnly={session.isDemo}
        synthetic={session.isDemo}
        today={toIsoDate(new Date())}
      />
    </>
  );
}
