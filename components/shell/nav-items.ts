import {
  ChartNoAxesCombined,
  FileUp,
  LayoutDashboard,
  ListOrdered,
  PiggyBank,
  Settings,
  type LucideIcon,
} from "lucide-react";
import type { Route } from "next";

export type NavItem = { href: Route; label: string; icon: LucideIcon };

export const NAV_ITEMS: NavItem[] = [
  { href: "/overview", label: "Overview", icon: LayoutDashboard },
  { href: "/transactions", label: "Transactions", icon: ListOrdered },
  { href: "/import", label: "Import", icon: FileUp },
  { href: "/budgets", label: "Budgets", icon: PiggyBank },
  { href: "/forecast", label: "Forecast", icon: ChartNoAxesCombined },
  { href: "/settings", label: "Settings & privacy", icon: Settings },
];
