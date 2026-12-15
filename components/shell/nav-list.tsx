"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ITEMS } from "./nav-items";

export function NavList({
  collapsed = false,
  onNavigate,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  return (
    <ul className="nav-list">
      {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
        const current = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <li key={href}>
            <Link
              href={href}
              className="nav-link"
              aria-current={current ? "page" : undefined}
              title={collapsed ? label : undefined}
              onClick={onNavigate}
            >
              <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
              <span className="nav-link__label">{label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
