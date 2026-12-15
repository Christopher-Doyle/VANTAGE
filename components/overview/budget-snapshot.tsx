import { CircleAlert, CircleCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { Money } from "@/components/ui/money";

export type SnapshotLine = {
  categoryId: string;
  categoryName: string;
  limitMinor: bigint;
  availableMinor: bigint;
  spentMinor: bigint;
  remainingMinor: bigint;
  usedPercent: number;
  status: "on_track" | "warning" | "over";
};

const STATUS = {
  on_track: { label: "On track", Icon: CircleCheck },
  warning: { label: "Close to the limit", Icon: TriangleAlert },
  over: { label: "Over budget", Icon: CircleAlert },
} as const;

/** One budget meter: the fill carries severity, and the words say it too. */
export function BudgetMeter({ line, currency }: { line: SnapshotLine; currency: string }) {
  const { label, Icon } = STATUS[line.status];
  return (
    <div className="budget-meter" data-status={line.status}>
      <div className="budget-meter__head">
        <span className="budget-meter__name">{line.categoryName}</span>
        <span className="budget-meter__figures">
          <Money minor={line.spentMinor} currency={currency} />
          <span className="muted"> of </span>
          <Money minor={line.availableMinor} currency={currency} />
        </span>
      </div>
      <div
        className="budget-meter__track"
        role="meter"
        aria-label={`${line.categoryName} budget used`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(line.usedPercent, 100)}
        aria-valuetext={`${line.usedPercent}% used, ${label.toLowerCase()}`}
      >
        <span style={{ width: `${Math.min(line.usedPercent, 100)}%` }} />
      </div>
      <p className="budget-meter__status">
        <Icon size={14} strokeWidth={1.75} aria-hidden="true" />
        <span>
          {label}
          <span className="muted">
            {line.remainingMinor < 0n ? (
              <>
                , over by <Money minor={-line.remainingMinor} currency={currency} />
              </>
            ) : (
              <>
                , <Money minor={line.remainingMinor} currency={currency} /> left
              </>
            )}
          </span>
        </span>
      </p>
    </div>
  );
}

/** The budgets that most need attention: over first, then the most used. */
export function BudgetSnapshot({
  lines,
  currency,
  month,
  limit = 4,
}: {
  lines: SnapshotLine[];
  currency: string;
  month: string;
  limit?: number;
}) {
  const rank = { over: 0, warning: 1, on_track: 2 } as const;
  const shown = [...lines]
    .sort((a, b) => rank[a.status] - rank[b.status] || b.usedPercent - a.usedPercent)
    .slice(0, limit);
  return (
    <section className="tile" data-span="5" aria-labelledby="budgets-title">
      <header className="tile__header">
        <div>
          <h2 className="tile__title" id="budgets-title">
            Budgets
          </h2>
          <p className="tile__description">
            {lines.length === 0
              ? "No budgets for this month"
              : `${shown.length} of ${lines.length}, most at risk first`}
          </p>
        </div>
        <Link className="tile__link" href={`/budgets?month=${month}`}>
          {lines.length === 0 ? "Set budgets" : "All budgets"}
        </Link>
      </header>
      {shown.length === 0 ? (
        <p className="muted">
          Set a monthly limit for a category to see how much of it is left as you import.
        </p>
      ) : (
        <div className="stack">
          {shown.map((line) => (
            <BudgetMeter key={line.categoryId} line={line} currency={currency} />
          ))}
        </div>
      )}
    </section>
  );
}
