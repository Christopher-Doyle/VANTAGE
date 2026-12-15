"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { api, ApiRequestError } from "@/lib/client/api";
import { formatYearMonth } from "@/lib/domain/dates";
import { toDecimalString } from "@/lib/domain/money";
import { parseAmount } from "@/lib/domain/statement";
import type { BudgetLineJson } from "./types";

/** Largest limit the API accepts, in cents. Kept in step with MAX_LIMIT_MINOR. */
const MAX_LIMIT_MINOR = 1_000_000_000_000n;

function readLimit(value: string): bigint | "empty" | "invalid" | "negative" | "too_large" {
  const trimmed = value.trim();
  if (!trimmed) return "empty";
  const decimal = trimmed.includes(",") && !trimmed.includes(".") ? "," : ".";
  const parsed = parseAmount(trimmed, decimal);
  if (parsed === null) return "invalid";
  if (parsed < 0n) return "negative";
  if (parsed > MAX_LIMIT_MINOR) return "too_large";
  return parsed;
}

const LIMIT_ERRORS = {
  empty: "Enter a monthly limit",
  invalid: "Enter an amount such as 1 500,00",
  negative: "A limit can’t be below zero",
  too_large: "That limit is larger than Vantage accepts",
} as const;

/**
 * Sets or changes one category's limit for one month. A new budget gets its id here, so
 * a retried request can never create two; a change names the version it was based on.
 */
export function BudgetDialog({
  line,
  month,
  currency,
  onClose,
  onSaved,
}: {
  line: BudgetLineJson;
  month: string;
  currency: string;
  onClose: () => void;
  onSaved: (created: boolean) => void;
}) {
  const budget = line.budget;
  const [limit, setLimit] = useState(
    budget ? toDecimalString(BigInt(budget.evaluation.limitMinor)).replace(".", ",") : "",
  );
  const [carry, setCarry] = useState(budget?.rolloverMode === "carry_unspent");
  const [limitError, setLimitError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newId] = useState(() => crypto.randomUUID());
  const carryHintId = useId();

  async function save() {
    const parsed = readLimit(limit);
    if (typeof parsed === "string") {
      setLimitError(LIMIT_ERRORS[parsed]);
      return;
    }
    setLimitError(undefined);
    setSaving(true);
    setError(null);
    try {
      await api(`/api/budgets/${budget?.id ?? newId}`, {
        method: "PUT",
        body: {
          categoryId: line.categoryId,
          month,
          limitMinor: parsed.toString(),
          rolloverMode: carry ? "carry_unspent" : "none",
        },
        headers: budget ? { "if-match": `"v${budget.version}"` } : {},
      });
      onSaved(!budget);
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 409) {
        setConflict(true);
        setError(
          budget
            ? "This budget was changed somewhere else after you opened it. Load the latest version, then make your change again."
            : "A budget for this category and month was added somewhere else. Load the latest version to see it.",
        );
      } else {
        setError(err instanceof ApiRequestError ? err.message : "Could not save the budget.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`${budget ? "Change" : "Set"} the ${line.categoryName} budget`}
      description={`Monthly limit for ${formatYearMonth(month)}. Spending is money out in this category, less refunds.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          {conflict ? (
            <Button variant="primary" onClick={() => onSaved(false)}>
              Load the latest version
            </Button>
          ) : (
            <Button variant="primary" onClick={save} loading={saving}>
              Save budget
            </Button>
          )}
        </>
      }
    >
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!conflict) void save();
        }}
      >
        {error && (
          <p className="notice" data-tone={conflict ? "warning" : "danger"} role="alert">
            {error}
          </p>
        )}
        <Field label={`Monthly limit (${currency})`} error={limitError} required>
          {(props) => (
            <Input
              {...props}
              data-autofocus
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              value={limit}
              disabled={conflict}
              onChange={(event) => setLimit(event.target.value)}
            />
          )}
        </Field>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={carry}
            disabled={conflict}
            aria-describedby={carryHintId}
            onChange={(event) => setCarry(event.target.checked)}
          />
          <span>Add what was left last month to this month’s limit</span>
        </label>
        <p className="muted field__hint" id={carryHintId}>
          Only money left under last month’s budget carries over. Overspending is never carried
          forward.
        </p>
      </form>
    </Dialog>
  );
}
