import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth/auth-card";
import { SetupForm } from "@/components/auth/setup-form";
import { getConfig } from "@/lib/server/config";
import { getDb } from "@/lib/server/db";

export const metadata: Metadata = { title: "Set up" };

export default async function SetupPage() {
  if (getConfig().DEMO_MODE) redirect("/sign-in");
  if ((await getDb("owner").user.count()) > 0) redirect("/sign-in");
  return (
    <AuthCard
      title="Set up your local ledger"
      lede="Create the owner profile for this computer. Your password is hashed with Argon2id and stored only in your local database."
    >
      <SetupForm />
    </AuthCard>
  );
}
