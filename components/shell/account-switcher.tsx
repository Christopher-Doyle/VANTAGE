"use client";

import { ChevronsUpDown, Landmark } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";

export type AccountOption = { id: string; label: string; currency: string };

/** Switches the active account through the `account` URL parameter. */
export function AccountSwitcher({
  accounts,
  activeId,
  collapsed = false,
}: {
  accounts: AccountOption[];
  activeId: string | null;
  collapsed?: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const active = accounts.find((a) => a.id === activeId) ?? accounts[0];

  if (!active) {
    return <p className="account-switcher__empty">No accounts yet</p>;
  }

  return (
    <label className="account-switcher" data-collapsed={collapsed || undefined}>
      <Landmark size={18} strokeWidth={1.75} aria-hidden="true" />
      <span className="visually-hidden">Active account</span>
      <select
        value={active.id}
        onChange={(event) => {
          const next = new URLSearchParams(params.toString());
          next.set("account", event.target.value);
          document.cookie = `vantage-account=${event.target.value}; path=/; max-age=31536000; samesite=strict`;
          router.replace(`?${next.toString()}`);
          router.refresh();
        }}
      >
        {accounts.map((account) => (
          <option key={account.id} value={account.id}>
            {account.label} ({account.currency})
          </option>
        ))}
      </select>
      <ChevronsUpDown
        className="account-switcher__chevron"
        size={14}
        strokeWidth={1.75}
        aria-hidden="true"
      />
    </label>
  );
}
