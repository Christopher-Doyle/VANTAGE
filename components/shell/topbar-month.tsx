"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { isYearMonth } from "@/lib/domain/dates";
import { MonthPicker } from "./month-picker";

const MONTHLY_PAGES = new Set(["/overview", "/transactions", "/budgets"]);

/** The reporting-month control, shown in the top bar on pages that report by month. */
export function TopbarMonth({ defaultMonth, max }: { defaultMonth: string; max: string }) {
  const pathname = usePathname();
  const params = useSearchParams();
  if (!MONTHLY_PAGES.has(pathname)) return null;
  const fromUrl = params.get("month");
  const month = fromUrl && isYearMonth(fromUrl) ? fromUrl : defaultMonth;
  return <MonthPicker month={month} max={max} />;
}
