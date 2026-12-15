import type { Metadata } from "next";
import { PageHeader } from "@/components/page/page-header";
import { RulesPanel } from "@/components/rules/rules-panel";
import type { RuleJson } from "@/components/rules/types";
import {
  AccountsSection,
  ExportSection,
  PrivacySection,
  type AccountRow,
} from "@/components/settings/data-sections";
import { DeleteSection } from "@/components/settings/delete-section";
import { jsonSafe } from "@/lib/server/http";
import { getPageContext } from "@/lib/server/page-context";
import { dataCounts } from "@/lib/server/repos/account-data";
import { accountOverview } from "@/lib/server/repos/accounts";
import { listCategories } from "@/lib/server/repos/categories";
import { listRules } from "@/lib/server/repos/rules";

export const metadata: Metadata = { title: "Settings & privacy" };

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { session, account } = await getPageContext(await searchParams, "/settings");
  const [rules, categories, accounts, counts] = await Promise.all([
    listRules(session.db, session.userId),
    listCategories(session.db, session.userId),
    accountOverview(session.db, session.userId),
    session.isDemo ? null : dataCounts(session.db, session.userId),
  ]);
  return (
    <>
      <PageHeader
        title="Settings & privacy"
        lede="How Vantage categorises your transactions, and what it keeps on this computer."
      />
      <RulesPanel
        initial={rules as RuleJson[]}
        categories={categories}
        currency={account?.currencyCode ?? "ZAR"}
        readOnly={session.isDemo}
      />
      <AccountsSection accounts={jsonSafe(accounts) as AccountRow[]} />
      <ExportSection synthetic={session.isDemo} />
      <PrivacySection />
      {counts && <DeleteSection counts={counts} />}
    </>
  );
}
