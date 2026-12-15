import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { AppShell } from "@/components/shell/app-shell";
import { TopbarMonth } from "@/components/shell/topbar-month";
import { ToastProvider } from "@/components/ui/toast";
import { getSession } from "@/lib/server/auth/session";
import { ACCOUNT_COOKIE, currentMonth, latestMonth } from "@/lib/server/page-context";
import { listAccounts } from "@/lib/server/repos/accounts";
import { parseTheme, THEME_COOKIE } from "@/lib/ui/theme";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  if (!session) {
    const path = (await headers()).get("x-pathname") ?? "/overview";
    redirect(`/sign-in?next=${encodeURIComponent(path)}` as never);
  }
  const jar = await cookies();
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);
  const accounts = await listAccounts(session.db, session.userId);
  const preferred = jar.get(ACCOUNT_COOKIE)?.value;
  const active = accounts.find((a) => a.id === preferred) ?? accounts[0] ?? null;
  const thisMonth = currentMonth();
  const latest = active ? await latestMonth(session.db, active.id) : null;
  const defaultMonth = latest ?? thisMonth;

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
        topbar={
          <Suspense fallback={null}>
            <TopbarMonth
              defaultMonth={defaultMonth}
              max={defaultMonth > thisMonth ? defaultMonth : thisMonth}
            />
          </Suspense>
        }
      >
        {children}
      </AppShell>
    </ToastProvider>
  );
}
