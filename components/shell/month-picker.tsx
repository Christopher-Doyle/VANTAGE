"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { addMonths, formatYearMonth } from "@/lib/domain/dates";

/** Moves the reporting month through the `month` URL parameter (YYYY-MM). */
export function MonthPicker({ month, max }: { month: string; max?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function go(target: string) {
    const next = new URLSearchParams(params.toString());
    next.set("month", target);
    router.push(`${pathname}?${next.toString()}` as never);
  }

  const previous = addMonths(month, -1);
  const following = addMonths(month, 1);
  const atMax = max !== undefined && following > max;

  return (
    <div className="month-picker" role="group" aria-label="Reporting month">
      <button
        type="button"
        className="icon-button"
        onClick={() => go(previous)}
        aria-label={`Previous month, ${formatYearMonth(previous)}`}
      >
        <ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />
      </button>
      <span className="month-picker__label" aria-live="polite">
        {formatYearMonth(month)}
      </span>
      <button
        type="button"
        className="icon-button"
        onClick={() => go(following)}
        disabled={atMax}
        aria-label={`Next month, ${formatYearMonth(following)}`}
      >
        <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  );
}
