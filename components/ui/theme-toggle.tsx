"use client";

import { Moon, Sun } from "lucide-react";
import { useState } from "react";
import { THEME_COOKIE, type Theme } from "@/lib/ui/theme";

/** Switches between dark and light. The outgoing icon blurs as it fades. */
export function ThemeToggle({ initial, compact = false }: { initial: Theme; compact?: boolean }) {
  const [theme, setTheme] = useState<Theme>(initial);
  const next: Theme = theme === "dark" ? "light" : "dark";

  function toggle() {
    document.documentElement.dataset.theme = next;
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=strict`;
    setTheme(next);
  }

  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={toggle}
      aria-label={`Switch to ${next} theme`}
      data-compact={compact || undefined}
    >
      <span className="theme-toggle__icons" aria-hidden="true">
        <Sun className="theme-toggle__icon" data-active={theme === "light"} strokeWidth={1.75} />
        <Moon className="theme-toggle__icon" data-active={theme === "dark"} strokeWidth={1.75} />
      </span>
      {!compact && <span>{theme === "dark" ? "Dark" : "Light"} theme</span>}
    </button>
  );
}
