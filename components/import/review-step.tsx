"use client";

import { CircleCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Money } from "@/components/ui/money";
import { formatIsoDate } from "@/lib/domain/dates";
import { plural } from "./messages";
import type { Decision, PlannedRowJson, PreviewJson } from "./types";

const REASON_TEXT = {
  exact_match: "Same date, amount and description as a transaction you already imported.",
  similar_nearby:
    "Same amount within three days of an existing transaction, with a different description.",
  repeated_in_file:
    "This exact row appears more than once in the file. Both can be genuine, such as two identical purchases.",
} as const;

export function ReviewStep({
  preview,
  decisions,
  onDecide,
  currency,
  onBack,
  onContinue,
}: {
  preview: PreviewJson;
  decisions: Record<number, Decision>;
  onDecide: (lines: number[], decision: Decision) => void;
  currency: string;
  onBack: () => void;
  onContinue: () => void;
}) {
  const flagged = preview.plan!.rows.filter((r) => r.status !== "new");
  const matches = new Map(preview.matches.map((m) => [m.id, m]));
  const decisionOf = (row: PlannedRowJson) => decisions[row.line] ?? row.defaultDecision;
  const exact = flagged.filter((r) => r.status === "duplicate").map((r) => r.line);

  if (flagged.length === 0) {
    return (
      <div className="stack">
        <p className="notice" data-tone="success" role="status">
          <CircleCheck size={18} strokeWidth={1.75} aria-hidden="true" />
          No duplicates found. Every readable row is new to this account.
        </p>
        <div className="wizard__actions">
          <Button variant="ghost" onClick={onBack}>
            Back to preview
          </Button>
          <Button variant="primary" onClick={onContinue}>
            Continue
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="stack">
      <p className="wizard__lede">
        {plural(flagged.length, "row")} look like money you may already have. Rows already imported
        are skipped unless you keep them; rows to check are kept unless you skip them.
      </p>
      <div className="cluster">
        {exact.length > 0 && (
          <Button size="sm" variant="secondary" onClick={() => onDecide(exact, "skip")}>
            Skip all already imported
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            onDecide(
              flagged.map((r) => r.line),
              "keep",
            )
          }
        >
          Keep all
        </Button>
      </div>

      <ul className="review-list">
        {flagged.map((row) => {
          const decision = decisionOf(row);
          const existing = row.matches.map((id) => matches.get(id)).filter(Boolean);
          return (
            <li key={row.line} className="review-item" data-decision={decision}>
              <fieldset>
                <legend className="review-item__legend">
                  Line {row.line}: {row.description}
                </legend>
                <p className="review-item__reason">{REASON_TEXT[row.reason ?? "exact_match"]}</p>
                <div className="review-item__compare">
                  <div>
                    <h4>In this file</h4>
                    <p className="review-item__meta">
                      <span>{formatIsoDate(row.postedDate)}</span>
                      <Money minor={BigInt(row.amountMinor)} currency={currency} tone />
                    </p>
                    <p className="review-item__text">{row.description}</p>
                  </div>
                  <div>
                    <h4>Already in VANTAGE</h4>
                    {existing.length === 0 ? (
                      <p className="muted">Nothing stored yet; the repeat is inside this file.</p>
                    ) : (
                      existing.map((m) => (
                        <div key={m!.id}>
                          <p className="review-item__meta">
                            <span>{formatIsoDate(m!.postedDate)}</span>
                            <Money minor={BigInt(m!.amountMinor)} currency={currency} tone />
                          </p>
                          <p className="review-item__text">{m!.description}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
                <div className="segmented">
                  <label>
                    <input
                      type="radio"
                      name={`decision-${row.line}`}
                      checked={decision === "keep"}
                      onChange={() => onDecide([row.line], "keep")}
                    />
                    <span>Keep</span>
                  </label>
                  <label>
                    <input
                      type="radio"
                      name={`decision-${row.line}`}
                      checked={decision === "skip"}
                      onChange={() => onDecide([row.line], "skip")}
                    />
                    <span>Skip</span>
                  </label>
                </div>
              </fieldset>
            </li>
          );
        })}
      </ul>

      <div className="wizard__actions">
        <Button variant="ghost" onClick={onBack}>
          Back to preview
        </Button>
        <Button variant="primary" onClick={onContinue}>
          Continue
        </Button>
      </div>
    </div>
  );
}
