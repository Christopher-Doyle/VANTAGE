import type { Metadata } from "next";
import { PageHeader } from "@/components/page/page-header";
import { TransactionsView } from "@/components/transactions/transactions-view";
import { jsonSafe } from "@/lib/server/http";
import { getPageContext } from "@/lib/server/page-context";
import { listCategories } from "@/lib/server/repos/categories";
import { listTransactions } from "@/lib/server/repos/transactions";
import type { PageJson } from "@/components/transactions/types";

export const metadata: Metadata = { title: "Transactions" };

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { session, account, month } = await getPageContext(await searchParams, "/transactions");
  const header = (
    <PageHeader
      title="Transactions"
      lede="Everything imported into this account. Choose a category, or split one payment across several."
    />
  );
  if (!account) return header;

  const [categories, page] = await Promise.all([
    listCategories(session.db, session.userId),
    listTransactions(session.db, session.userId, { accountId: account.id, month, limit: 50 }),
  ]);

  return (
    <>
      {header}
      <TransactionsView
        key={`${account.id}:${month}`}
        account={{ id: account.id, label: account.label, currency: account.currencyCode }}
        month={month}
        categories={categories}
        initial={jsonSafe(page) as PageJson}
        readOnly={session.isDemo}
      />
    </>
  );
}
