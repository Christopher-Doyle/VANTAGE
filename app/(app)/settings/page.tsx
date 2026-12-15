import type { Metadata } from "next";
import { PageHeader } from "@/components/page/page-header";
import { RulesPanel } from "@/components/rules/rules-panel";
import type { RuleJson } from "@/components/rules/types";
import { getPageContext } from "@/lib/server/page-context";
import { listCategories } from "@/lib/server/repos/categories";
import { listRules } from "@/lib/server/repos/rules";

export const metadata: Metadata = { title: "Settings & privacy" };

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { session, account } = await getPageContext(await searchParams, "/settings");
  const [rules, categories] = await Promise.all([
    listRules(session.db, session.userId),
    listCategories(session.db, session.userId),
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
    </>
  );
}
