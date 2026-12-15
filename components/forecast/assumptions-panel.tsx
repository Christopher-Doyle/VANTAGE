import { TriangleAlert } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";
import { Money } from "@/components/ui/money";
import { formatIsoDate, formatYearMonth, isYearMonth } from "@/lib/domain/dates";
import { NoValue } from "@/components/ui/no-value";
import type { AssumptionJson, ForecastWarningJson, ObservationJson } from "./types";

const SOURCE_LABEL: Record<AssumptionJson["source"], string> = {
  history: "Your history",
  recurring: "Recurring items",
  scenario: "Your scenario",
  method: "Method",
};

export function warningText(warning: ForecastWarningJson, observed: number): string | null {
  switch (warning) {
    case "insufficient_history":
      return `Based on ${observed} ${observed === 1 ? "period" : "periods"} rather than three complete months, so the range is less dependable.`;
    case "no_complete_month":
      return "There is no complete calendar month yet, so the last 30 days stand in for one.";
    case "single_observation":
      return "With only one period to compare, there is no range around the line.";
    default:
      return null; // transfers are explained in the assumptions list
  }
}

function periodLabel(o: ObservationJson) {
  return isYearMonth(o.label)
    ? formatYearMonth(o.label)
    : `${formatIsoDate(o.from)} to ${formatIsoDate(o.to)}`;
}

/** Every assumption behind the projection, with where it comes from. Always shown. */
export function AssumptionsPanel({
  assumptions,
  warnings,
  observations,
  currency,
}: {
  assumptions: AssumptionJson[];
  warnings: ForecastWarningJson[];
  observations: ObservationJson[];
  currency: string;
}) {
  const notes = warnings
    .map((w) => warningText(w, observations.length))
    .filter((text): text is string => text !== null);
  return (
    <section className="tile assumptions" data-span="7" aria-labelledby="assumptions-title">
      <header className="tile__header">
        <div>
          <h2 className="tile__title" id="assumptions-title">
            How this projection is made
          </h2>
          <p className="tile__description">Every assumption, and where it comes from</p>
        </div>
      </header>
      {notes.length > 0 && (
        <ul className="assumptions__warnings">
          {notes.map((note) => (
            <li key={note} className="notice" data-tone="warning">
              <TriangleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
              {note}
            </li>
          ))}
        </ul>
      )}
      <ul className="assumptions__list">
        {assumptions.map((a) => (
          <li key={a.code}>
            <span className="badge" data-source={a.source}>
              {SOURCE_LABEL[a.source]}
            </span>
            <span>{a.detail}</span>
          </li>
        ))}
      </ul>
      <h3 className="assumptions__subtitle">Where the baseline comes from</h3>
      <DataTable<ObservationJson>
        caption={`Observed periods behind the baseline, in ${currency}`}
        captionHidden
        dense
        rows={observations}
        rowKey={(o) => o.label}
        columns={[
          { key: "period", header: "Period", rowHeader: true, cell: periodLabel },
          {
            key: "net",
            header: `Net cash flow (${currency})`,
            align: "end",
            cell: (o) => <Money minor={BigInt(o.netMinor)} currency={currency} signed tone />,
          },
          {
            key: "recurring",
            header: `Recurring items (${currency})`,
            align: "end",
            cell: (o) =>
              BigInt(o.recurringMinor) === 0n ? (
                <NoValue />
              ) : (
                <Money minor={BigInt(o.recurringMinor)} currency={currency} signed />
              ),
          },
          {
            key: "residual",
            header: `Day-to-day (${currency})`,
            align: "end",
            cell: (o) => <Money minor={BigInt(o.residualMinor)} currency={currency} signed tone />,
          },
        ]}
      />
    </section>
  );
}
