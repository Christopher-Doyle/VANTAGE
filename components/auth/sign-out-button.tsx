"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client/api";

export function SignOutButton({ isDemo }: { isDemo: boolean }) {
  const router = useRouter();
  return (
    <button
      type="button"
      className="icon-button"
      aria-label={isDemo ? "Leave the demo" : "Sign out"}
      title={isDemo ? "Leave the demo" : "Sign out"}
      onClick={async () => {
        await api("/api/auth/sign-out", { method: "POST" }).catch(() => undefined);
        router.replace("/");
        router.refresh();
      }}
    >
      <LogOut size={18} strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
}
