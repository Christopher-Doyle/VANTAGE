import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { AppShell } from "@/components/shell/app-shell";
import { ToastProvider } from "@/components/ui/toast";
import { getSession } from "@/lib/server/auth/session";
import { parseTheme, THEME_COOKIE } from "@/lib/ui/theme";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (!session) {
    const path = (await headers()).get("x-pathname") ?? "/overview";
    redirect(`/sign-in?next=${encodeURIComponent(path)}` as never);
  }
  const jar = await cookies();
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);
  const accounts = await session.db.account.findMany({
    where: { userId: session.userId },
    orderBy: { createdAt: "asc" },
    select: { id: true, label: true, currencyCode: true },
  });
  const preferred = jar.get("vantage-account")?.value;
  const active = accounts.find((a) => a.id === preferred) ?? accounts[0] ?? null;

  return (
    <ToastProvider>
      <meta name="csrf-token" content={session.csrfToken} />
      <AppShell
        theme={theme}
        accounts={accounts.map((a) => ({ id: a.id, label: a.label, currency: a.currencyCode }))}
        activeAccountId={active?.id ?? null}
        demo={session.isDemo}
        userLabel={session.isDemo ? "Demo visitor" : session.email}
        signOut={<SignOutButton isDemo={session.isDemo} />}
      >
        {children}
      </AppShell>
    </ToastProvider>
  );
}
