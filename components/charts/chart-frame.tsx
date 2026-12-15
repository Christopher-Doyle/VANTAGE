"use client";

import { FlaskConical, Table2, ChartSpline, TriangleAlert } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

export type LegendItem = { label: string; color: string; pattern?: "dashed" | "band" };

function removeFromTabOrder(node: HTMLDivElement | null) {
  node?.querySelectorAll<HTMLElement>('[tabindex="0"]').forEach((el) => {
    el.tabIndex = -1;
  });
}

/**
 * Wraps every chart with its unit, an accessible legend, data provenance flags and a
 * data-table alternative. The table is the source of truth for assistive technology;
 * the drawn chart is hidden from it.
 */
export function ChartFrame({
  title,
  unit,
  legend,
  synthetic = false,
  missingNote,
  chart,
  table,
  height = 240,
  headingLevel = 3,
}: {
  title: string;
  unit: string;
  legend?: LegendItem[];
  synthetic?: boolean;
  missingNote?: string | undefined;
  chart: ReactNode;
  table: ReactNode;
  height?: number;
  headingLevel?: 2 | 3;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const id = useId();
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <figure className="chart-frame" aria-labelledby={`${id}-title`}>
      <figcaption className="chart-frame__caption">
        <div>
          <Heading id={`${id}-title`} className="chart-frame__title">
            {title}
          </Heading>
          <p className="chart-frame__unit">{unit}</p>
        </div>
        <div className="chart-frame__tools">
          {synthetic && (
            <span className="badge" data-tone="synthetic">
              <FlaskConical size={14} strokeWidth={1.75} aria-hidden="true" />
              Synthetic data
            </span>
          )}
          <button
            type="button"
            className="chip-button"
            aria-pressed={view === "table"}
            onClick={() => setView(view === "chart" ? "table" : "chart")}
          >
            {view === "chart" ? (
              <Table2 size={14} strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <ChartSpline size={14} strokeWidth={1.75} aria-hidden="true" />
            )}
            {view === "chart" ? "Show table" : "Show chart"}
          </button>
        </div>
      </figcaption>
      {missingNote && (
        <p className="chart-frame__missing">
          <TriangleAlert size={14} strokeWidth={1.75} aria-hidden="true" />
          {missingNote}
        </p>
      )}
      {view === "chart" ? (
        <>
          <div className="chart-frame__plot" style={{ height }} aria-hidden="true">
            {chart}
          </div>
          {/* Screen readers always get the table, even while the chart is shown. Its
              scroll region is taken out of the tab order: nothing invisible takes focus. */}
          <div className="visually-hidden" ref={removeFromTabOrder}>
            {table}
          </div>
        </>
      ) : (
        <div className="chart-frame__table">{table}</div>
      )}
      {legend && legend.length > 0 && (
        <ul className="chart-legend" aria-label={`${title} legend`}>
          {legend.map((item) => (
            <li key={item.label}>
              <span
                className="chart-legend__swatch"
                data-pattern={item.pattern}
                style={{
                  background: item.pattern === "dashed" ? undefined : item.color,
                  borderColor: item.color,
                }}
                aria-hidden="true"
              />
              {item.label}
            </li>
          ))}
        </ul>
      )}
    </figure>
  );
}
