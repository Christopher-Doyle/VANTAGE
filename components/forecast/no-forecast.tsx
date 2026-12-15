import { ChartSpline, FileUp } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { formatIsoDate } from "@/lib/domain/dates";
import { MIN_HISTORY_DAYS } from "@/lib/domain/forecast";

/** The screens shown instead of a projection, each with the way forward. */
export function NoForecast({
  reason,
  daysOfHistory,
  asOf,
  accountLabel,
}: {
  reason: "no_history" | "under_30_days";
  daysOfHistory: number;
  asOf: string | null;
  accountLabel: string;
}) {
  if (reason === "no_history") {
    return (
      <EmptyState
        icon={<ChartSpline size={28} strokeWidth={1.5} />}
        title="Import a statement to see a projection"
        action={
          <ButtonLink
            variant="primary"
            href="/import"
            icon={<FileUp size={18} strokeWidth={1.75} aria-hidden="true" />}
          >
            Import a CSV statement
          </ButtonLink>
        }
      >
        A projection is built only from {accountLabel}’s own history. Import at least{" "}
        {MIN_HISTORY_DAYS} days of transactions to start.
      </EmptyState>
    );
  }
  const shown = Math.min(daysOfHistory, MIN_HISTORY_DAYS);
  return (
    <EmptyState
      tone="warning"
      icon={<ChartSpline size={28} strokeWidth={1.5} />}
      title={`A projection needs ${MIN_HISTORY_DAYS} days of history`}
      action={
        <ButtonLink
          variant="primary"
          href="/import"
          icon={<FileUp size={18} strokeWidth={1.75} aria-hidden="true" />}
        >
          Import an earlier statement
        </ButtonLink>
      }
    >
      <p>
        {accountLabel} has {daysOfHistory} {daysOfHistory === 1 ? "day" : "days"} so far
        {asOf ? `, up to ${formatIsoDate(asOf)}` : ""}. Projecting from less would mostly be
        guesswork, so there is no forecast until there is enough.
      </p>
      <div className="history-meter">
        <div
          className="budget-meter__track"
          role="meter"
          aria-label="History imported"
          aria-valuemin={0}
          aria-valuemax={MIN_HISTORY_DAYS}
          aria-valuenow={shown}
          aria-valuetext={`${daysOfHistory} of ${MIN_HISTORY_DAYS} days`}
        >
          <span style={{ width: `${(shown / MIN_HISTORY_DAYS) * 100}%` }} />
        </div>
        <span className="muted">
          {daysOfHistory} of {MIN_HISTORY_DAYS} days
        </span>
      </div>
    </EmptyState>
  );
}
