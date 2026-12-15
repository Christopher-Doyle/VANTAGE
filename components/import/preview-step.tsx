"use client";

import { CircleAlert } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Money } from "@/components/ui/money";
import { formatIsoDate } from "@/lib/domain/dates";
import type { RowError } from "@/lib/domain/statement";
import { FIELD_TEXT, plural, ROW_ERROR_TEXT } from "./messages";
import type { PlannedRowJson, PreviewJson } from "./types";

const PAGE = 50;

export function StatusBadge({ row }: { row: PlannedRowJson }) {
  if (row.status === "duplicate") return <Badge tone="neutral">Already imported</Badge>;
  if (row.status === "possible_duplicate") return <Badge tone="warning">Check</Badge>;
  return <Badge tone="success">New</Badge>;
}

export function PreviewStep({
  preview,
  currency,
  onBack,
  onContinue,
}: {
  preview: PreviewJson;
  currency: string;
  onBack: () => void;
  onContinue: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const plan = preview.plan!;
  const rows = showAll ? plan.rows : plan.rows.slice(0, PAGE);
  const readable = plan.rows.length;

  return (
    <div className="stack">
      <dl className="summary-strip" aria-label="What the file contains">
        <div>
          <dt>Readable rows</dt>
          <dd>{readable.toLocaleString("en-ZA")}</dd>
        </div>
        <div>
          <dt>New</dt>
          <dd>{plan.counts.new.toLocaleString("en-ZA")}</dd>
        </div>
        <div>
          <dt>Already imported</dt>
          <dd>{plan.counts.duplicate.toLocaleString("en-ZA")}</dd>
        </div>
        <div>
          <dt>To check</dt>
          <dd>{plan.counts.possibleDuplicate.toLocaleString("en-ZA")}</dd>
        </div>
        <div data-tone={preview.errors.length > 0 ? "danger" : undefined}>
          <dt>Can’t be read</dt>
          <dd>{preview.errors.length.toLocaleString("en-ZA")}</dd>
        </div>
      </dl>

      {preview.errors.length > 0 && (
        <section className="stack" aria-labelledby="row-errors-title">
          <h3 id="row-errors-title" className="section-title">
            <CircleAlert size={18} strokeWidth={1.75} aria-hidden="true" />
            {plural(preview.errors.length, "row")} can’t be imported
          </h3>
          <p className="muted">
            These rows are left out. If many rows fail the same way, go back and adjust the mapping.
          </p>
          <DataTable<RowError>
            caption="Rows that can’t be imported"
            captionHidden
            dense
            rows={preview.errors.slice(0, 200)}
            rowKey={(e) => `${e.line}-${e.field}`}
            columns={[
              { key: "line", header: "Line", rowHeader: true, cell: (e) => e.line, align: "end" },
              { key: "field", header: "Column", cell: (e) => FIELD_TEXT[e.field] },
              { key: "problem", header: "Problem", cell: (e) => ROW_ERROR_TEXT[e.code] },
              {
                key: "value",
                header: "Value in file",
                cell: (e) =>
                  e.value ? (
                    <mark className="cell-error">{e.value}</mark>
                  ) : (
                    <span className="muted">(empty)</span>
                  ),
              },
            ]}
          />
        </section>
      )}

      <DataTable<PlannedRowJson>
        caption={`Rows to import (${readable.toLocaleString("en-ZA")})`}
        rows={rows}
        rowKey={(r) => String(r.line)}
        empty="No readable rows. Go back and check the mapping."
        columns={[
          { key: "line", header: "Line", rowHeader: true, align: "end", cell: (r) => r.line },
          { key: "date", header: "Date", cell: (r) => formatIsoDate(r.postedDate) },
          {
            key: "description",
            header: "Description",
            cell: (r) => r.description,
            className: "cell-wrap",
          },
          {
            key: "amount",
            header: `Amount (${currency})`,
            align: "end",
            cell: (r) => <Money minor={BigInt(r.amountMinor)} currency={currency} signed tone />,
          },
          { key: "status", header: "Status", cell: (r) => <StatusBadge row={r} /> },
        ]}
      />
      {!showAll && plan.rows.length > PAGE && (
        <Button variant="ghost" size="sm" onClick={() => setShowAll(true)}>
          Show all {plan.rows.length.toLocaleString("en-ZA")} rows
        </Button>
      )}

      <div className="wizard__actions">
        <Button variant="ghost" onClick={onBack}>
          Back to mapping
        </Button>
        <Button variant="primary" onClick={onContinue} disabled={readable === 0}>
          {plan.counts.duplicate + plan.counts.possibleDuplicate > 0
            ? "Review duplicates"
            : "Continue"}
        </Button>
      </div>
    </div>
  );
}
