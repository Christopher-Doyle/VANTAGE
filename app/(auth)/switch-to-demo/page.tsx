import { FlaskConical } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth/auth-card";
import { getSession } from "@/lib/server/auth/session";

export const metadata: Metadata = { title: "Open the demo" };

export default async function SwitchToDemoPage() {
  const session = await getSession();
  if (!session || session.isDemo) redirect("/demo");
  return (
    <AuthCard
      title="Open the synthetic demo?"
      lede="You are signed in to your own ledger. Opening the demo signs you out in this browser. Your data stays exactly as it is."
    >
      <form method="post" action="/demo" className="stack">
        <button type="submit" className="btn btn--primary btn--lg">
          <FlaskConical aria-hidden="true" />
          <span>Sign out and open the demo</span>
        </button>
        <Link href="/overview" className="btn btn--ghost btn--lg">
          <span>Stay signed in</span>
        </Link>
      </form>
    </AuthCard>
  );
}
