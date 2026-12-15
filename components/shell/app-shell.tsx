"use client";

import { FileUp, FlaskConical, Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Drawer } from "@/components/ui/drawer";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import type { Theme } from "@/lib/ui/theme";
import { AccountSwitcher, type AccountOption } from "./account-switcher";
import { Brand } from "./brand";
import { NavList } from "./nav-list";

const COLLAPSE_KEY = "vantage-sidebar-collapsed";

export function AppShell({
  children,
  theme,
  accounts,
  activeAccountId,
  demo,
  userLabel,
  signOut,
  topbar,
}: {
  children: ReactNode;
  theme: Theme;
  accounts: AccountOption[];
  activeAccountId: string | null;
  demo: boolean;
  userLabel: string;
  signOut: ReactNode;
  topbar?: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    // Restore the user's sidebar preference after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === "1");
  }, []);

  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    window.localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
  }

  const footer = (compact: boolean) => (
    <div className="sidebar__footer">
      <AccountSwitcher accounts={accounts} activeId={activeAccountId} collapsed={compact} />
      <ThemeToggle initial={theme} compact={compact} />
      <div className="sidebar__user" data-compact={compact || undefined}>
        {!compact && <span className="sidebar__user-label">{userLabel}</span>}
        {signOut}
      </div>
    </div>
  );

  return (
    <div className="app-shell" data-collapsed={collapsed || undefined}>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <aside className="sidebar" aria-label="Primary">
        <div className="sidebar__top">
          <Link href="/overview" className="sidebar__brand" aria-label="Vantage overview">
            <Brand compact={collapsed} />
          </Link>
          <button
            type="button"
            className="icon-button sidebar__collapse"
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
          >
            {collapsed ? (
              <PanelLeftOpen size={18} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={18} strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
        </div>
        <nav aria-label="Main">
          <NavList collapsed={collapsed} />
        </nav>
        {footer(collapsed)}
      </aside>

      <Drawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title={<Brand />}
        side="left"
        className="nav-drawer"
      >
        <nav aria-label="Main">
          <NavList onNavigate={() => setDrawerOpen(false)} />
        </nav>
        {footer(false)}
      </Drawer>

      <div className="app-shell__main">
        <header className="topbar">
          <button
            type="button"
            className="icon-button topbar__menu"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation"
          >
            <Menu size={20} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <div className="topbar__slot">{topbar}</div>
          <div className="topbar__actions">
            {demo && (
              <span className="badge" data-tone="synthetic" role="status">
                <FlaskConical size={14} strokeWidth={1.75} aria-hidden="true" />
                Synthetic demo data
              </span>
            )}
            <Link href="/import" className="btn btn--primary btn--md">
              <FileUp size={16} strokeWidth={1.75} aria-hidden="true" />
              <span>Import</span>
            </Link>
          </div>
        </header>
        <main id="main" className="page" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}
