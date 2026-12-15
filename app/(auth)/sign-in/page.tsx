import { FlaskConical } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth/auth-card";
import { SignInForm } from "@/components/auth/sign-in-form";
import { safeNextPath } from "@/lib/server/auth/redirect";
import { getSession } from "@/lib/server/auth/session";
import { getConfig } from "@/lib/server/config";
import { getDb } from "@/lib/server/db";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const next = safeNextPath((await searchParams).next);
  const session = await getSession();
  if (session && !session.isDemo) redirect(next as never);

  if (getConfig().DEMO_MODE) {
    return (
      <AuthCard
        title="Owner sign-in is off"
        lede="This instance runs the public synthetic demo only. Owner data is not reachable here."
      >
        <a href="/demo" className="btn btn--primary btn--lg">
          <FlaskConical aria-hidden="true" />
          <span>Explore the synthetic demo</span>
        </a>
      </AuthCard>
    );
  }

  const ownerExists = (await getDb("owner").user.count()) > 0;
  if (!ownerExists) redirect("/setup");

  return (
    <AuthCard
      title="Open your ledger"
      lede="Sign in with the email and password you chose when you set up this machine."
      footer={
        <p>
          Just looking? <a href="/demo">Explore the synthetic demo</a> instead.
        </p>
      }
    >
      <SignInForm next={next} />
      <p className="auth-card__hint">
        Forgotten passwords cannot be recovered remotely: nothing leaves this computer. See{" "}
        <Link href="/">the privacy notes</Link>.
      </p>
    </AuthCard>
  );
}
