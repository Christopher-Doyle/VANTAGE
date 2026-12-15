import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ImportWizard } from "@/components/import/import-wizard";
import { PageHeader } from "@/components/page/page-header";
import { getSession } from "@/lib/server/auth/session";
import { listAccounts } from "@/lib/server/repos/accounts";

export const metadata: Metadata = { title: "Import statement" };

export default async function ImportPage({
  searchParams,
}: {
  searchParams: Promise<{ account?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in?next=/import");
  const accounts = await listAccounts(session.db, session.userId);
  const requested = (await searchParams).account ?? (await cookies()).get("vantage-account")?.value;
  const active = accounts.find((a) => a.id === requested) ?? accounts[0];

  return (
    <>
      <PageHeader
        title="Import statement"
        lede="Bring in a CSV from your bank. You check every column and duplicate before anything is saved."
      />
      {active ? (
        <ImportWizard
          accounts={accounts.map((a) => ({ id: a.id, label: a.label, currency: a.currencyCode }))}
          initialAccountId={active.id}
          isDemo={session.isDemo}
        />
      ) : (
        <p className="notice" data-tone="warning">
          There is no account to import into yet.
        </p>
      )}
    </>
  );
}
