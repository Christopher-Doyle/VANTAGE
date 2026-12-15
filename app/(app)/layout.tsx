import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { ToastProvider } from "@/components/ui/toast";
import { parseTheme, THEME_COOKIE } from "@/lib/ui/theme";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <ToastProvider>
      <AppShell
        theme={theme}
        accounts={[]}
        activeAccountId={null}
        demo={false}
        userLabel=""
        signOut={null}
      >
        {children}
      </AppShell>
    </ToastProvider>
  );
}
