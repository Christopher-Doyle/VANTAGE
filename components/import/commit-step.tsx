"use client";

import { CircleCheck, Lock } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/button";
import { plural } from "./messages";
import type { CommitJson, Decision, PreviewJson } from "./types";

export function selectionCounts(preview: PreviewJson, decisions: Record<number, Decision>) {
  let toImport = 0;
  let skippedDuplicates = 0;
  let skippedByYou = 0;
  for (const row of preview.plan?.rows ?? []) {
    const decision = decisions[row.line] ?? row.defaultDecision;
    if (decision === "keep") toImport += 1;
    else if (row.status === "duplicate") skippedDuplicates += 1;
    else skippedByYou += 1;
  }
  return { toImport, skippedDuplicates, skippedByYou, errors: preview.errors.length };
}

export function CommitStep({
  preview,
  decisions,
  accountLabel,
  isDemo,
  onBack,
  onCommit,
  busy,
}: {
  preview: PreviewJson;
  decisions: Record<number, Decision>;
  accountLabel: string;
  isDemo: boolean;
  onBack: () => void;
  onCommit: () => void;
  busy: boolean;
}) {
  const counts = selectionCounts(preview, decisions);
  return (
    <div className="stack">
      <dl className="summary-strip" aria-label="What will happen">
        <div data-tone="accent">
          <dt>Will be imported</dt>
          <dd>{counts.toImport.toLocaleString("en-ZA")}</dd>
        </div>
        <div>
          <dt>Already imported, skipped</dt>
          <dd>{counts.skippedDuplicates.toLocaleString("en-ZA")}</dd>
        </div>
        <div>
          <dt>Skipped by you</dt>
          <dd>{counts.skippedByYou.toLocaleString("en-ZA")}</dd>
        </div>
        <div>
          <dt>Can’t be read</dt>
          <dd>{counts.errors.toLocaleString("en-ZA")}</dd>
        </div>
      </dl>
      <p className="wizard__lede">
        {counts.toImport === 0
          ? "Nothing new to import. Every row is already in this account or was skipped."
          : `${plural(counts.toImport, "transaction")} will be added to ${accountLabel} in one step. If anything fails, nothing is added. Imported amounts and dates can’t be edited later; categories and splits can.`}
      </p>
      {isDemo && (
        <p className="notice" data-tone="warning" role="status">
          <Lock size={18} strokeWidth={1.75} aria-hidden="true" />
          Importing is turned off in the synthetic demo. You can still try the preview with any CSV.
        </p>
      )}
      <div className="wizard__actions">
        <Button variant="ghost" onClick={onBack} disabled={busy}>
          Back
        </Button>
        <Button
          variant="primary"
          onClick={onCommit}
          loading={busy}
          disabled={isDemo || counts.toImport === 0}
        >
          {counts.toImport === 0
            ? "Nothing to import"
            : `Import ${plural(counts.toImport, "transaction")}`}
        </Button>
      </div>
    </div>
  );
}

export function DoneStep({ outcome, onAgain }: { outcome: CommitJson; onAgain: () => void }) {
  const { counts } = outcome;
  return (
    <div className="stack">
      <p className="notice" data-tone="success" role="status">
        <CircleCheck size={18} strokeWidth={1.75} aria-hidden="true" />
        {outcome.replayed ? "This import was already completed. " : "Import complete. "}
        {plural(counts.inserted, "transaction")} added
        {counts.skippedDuplicates > 0
          ? `, ${counts.skippedDuplicates.toLocaleString("en-ZA")} already imported and skipped`
          : ""}
        {counts.errors > 0 ? `, ${plural(counts.errors, "row")} could not be read` : ""}.
      </p>
      {counts.categorisedByRules > 0 && (
        <p className="muted">
          Your rules categorised {plural(counts.categorisedByRules, "transaction")}. The rest are
          uncategorised until you assign them.
        </p>
      )}
      <div className="wizard__actions">
        <Button variant="ghost" onClick={onAgain}>
          Import another file
        </Button>
        <ButtonLink variant="primary" href="/transactions">
          Review transactions
        </ButtonLink>
      </div>
    </div>
  );
}
