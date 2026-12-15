"use client";

import { Lock, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { Field, Input, Select } from "@/components/ui/field";
import { HeroFigure, Money } from "@/components/ui/money";
import { api, ApiRequestError } from "@/lib/client/api";
import { formatIsoDate } from "@/lib/domain/dates";
import { absMinor, toDecimalString, type Minor } from "@/lib/domain/money";
import { allocateByWeights, MAX_SPLITS, remainingToAllocate } from "@/lib/domain/splits";
import { parseAmount } from "@/lib/domain/statement";
import { CategoryOptions } from "./category-chip";
import type { CategoryOption, TransactionJson } from "./types";

type DraftSplit = { key: number; categoryId: string; amount: string; note: string };

let nextKey = 1;

function draftFrom(transaction: TransactionJson): DraftSplit[] {
  return transaction.splits.map((s) => ({
    key: nextKey++,
    categoryId: s.categoryId ?? "",
    amount: toDecimalString(absMinor(BigInt(s.amountMinor))),
    note: s.note ?? "",
  }));
}

/** Reads what the owner typed as a positive magnitude; the transaction's sign is applied. */
function readMagnitude(value: string): Minor | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const decimal = trimmed.includes(",") && !trimmed.includes(".") ? "," : ".";
  const parsed = parseAmount(trimmed, decimal);
  return parsed === null ? null : absMinor(parsed);
}

export function EditDrawer({
  transaction,
  categories,
  currency,
  readOnly = false,
  onClose,
  onSaved,
}: {
  transaction: TransactionJson;
  categories: CategoryOption[];
  currency: string;
  /** The synthetic demo is shared by every visitor, so it cannot save changes. */
  readOnly?: boolean;
  onClose: () => void;
  onSaved: (updated: TransactionJson) => void;
}) {
  const [current, setCurrent] = useState(transaction);
  const [mode, setMode] = useState<"single" | "split">(
    transaction.splits.length > 1 ? "split" : "single",
  );
  const [single, setSingle] = useState(transaction.splits[0]?.categoryId ?? "");
  const [splits, setSplits] = useState<DraftSplit[]>(() =>
    transaction.splits.length > 1
      ? draftFrom(transaction)
      : [
          {
            key: nextKey++,
            categoryId: transaction.splits[0]?.categoryId ?? "",
            amount: "",
            note: "",
          },
          { key: nextKey++, categoryId: "", amount: "", note: "" },
        ],
  );
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);

  const total = BigInt(current.amountMinor);
  const sign = total < 0n ? -1n : 1n;
  const magnitudes = splits.map((s) => readMagnitude(s.amount));
  const signed = magnitudes.map((m) => (m === null ? 0n : m * sign));
  const remaining = remainingToAllocate(
    total,
    signed.map((amountMinor) => ({ amountMinor })),
  );
  const invalidIndex = magnitudes.findIndex(
    (m, i) => splits[i]!.amount.trim() !== "" && (m === null || m === 0n),
  );
  const allFilled = magnitudes.every((m) => m !== null && m > 0n);
  const balanced = remaining === 0n;
  const allocated = absMinor(total - remaining);
  const percent = total === 0n ? 0 : Number((allocated * 100n) / absMinor(total));

  function update(index: number, patch: Partial<DraftSplit>) {
    setSplits((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function splitEvenly() {
    const parts = allocateByWeights(
      absMinor(total),
      splits.map(() => 1),
    );
    setSplits((rows) => rows.map((row, i) => ({ ...row, amount: toDecimalString(parts[i]!) })));
  }

  async function reload() {
    const { data } = await api<TransactionJson>(`/api/transactions/${current.id}`);
    setCurrent(data);
    setSingle(data.splits[0]?.categoryId ?? "");
    if (data.splits.length > 1) {
      setMode("split");
      setSplits(draftFrom(data));
    }
    setConflict(false);
    setError(null);
  }

  async function save() {
    setSaving(true);
    setError(null);
    const body =
      mode === "single"
        ? { categoryId: single || null }
        : {
            splits: splits.map((s, i) => ({
              categoryId: s.categoryId || null,
              amountMinor: signed[i]!.toString(),
              note: s.note.trim() || null,
            })),
          };
    try {
      const { data } = await api<TransactionJson>(`/api/transactions/${current.id}`, {
        method: "PATCH",
        body,
        headers: { "if-match": `"v${current.version}"` },
      });
      onSaved(data);
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 409) setConflict(true);
      setError(err instanceof ApiRequestError ? err.message : "Could not save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const canSave = mode === "single" || (balanced && allFilled && splits.length >= 2);

  return (
    <Drawer
      open
      onOpenChange={(open) => !open && onClose()}
      title="Categorise transaction"
      description="Amounts and dates come from your statement and can’t be changed. You can choose a category or split the amount across several."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={save}
            loading={saving}
            disabled={readOnly || !canSave || conflict}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="stack">
        <div className="edit-summary">
          <HeroFigure minor={total} currency={currency} className="edit-summary__amount" />
          <p className="edit-summary__description">{current.description}</p>
          <p className="muted">{formatIsoDate(current.postedDate)}</p>
        </div>

        {readOnly && (
          <p className="notice" data-tone="warning" role="status">
            <Lock size={18} strokeWidth={1.75} aria-hidden="true" />
            Saving is turned off in the synthetic demo. You can still try categories and splits
            here.
          </p>
        )}

        {error && (
          <div className="notice" data-tone="danger" role="alert">
            <div className="stack">
              <span>{error}</span>
              {conflict && (
                <Button size="sm" variant="secondary" onClick={reload}>
                  Load the latest version
                </Button>
              )}
            </div>
          </div>
        )}

        <fieldset className="mapping__fieldset">
          <legend>How to categorise</legend>
          <div className="segmented">
            <label>
              <input
                type="radio"
                name="edit-mode"
                checked={mode === "single"}
                onChange={() => setMode("single")}
              />
              <span>One category</span>
            </label>
            <label>
              <input
                type="radio"
                name="edit-mode"
                checked={mode === "split"}
                onChange={() => setMode("split")}
              />
              <span>Split across categories</span>
            </label>
          </div>
        </fieldset>

        {mode === "single" ? (
          <Field label="Category">
            {(props) => (
              <Select {...props} value={single} onChange={(event) => setSingle(event.target.value)}>
                <CategoryOptions categories={categories} />
              </Select>
            )}
          </Field>
        ) : (
          <div className="stack">
            <div
              className="split-meter"
              data-state={balanced ? "balanced" : remaining * sign > 0n ? "short" : "over"}
            >
              <div className="split-meter__bar" aria-hidden="true">
                <span style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} />
              </div>
              <p className="split-meter__text" role="status" aria-live="polite">
                {balanced ? (
                  <>Fully allocated</>
                ) : remaining * sign > 0n ? (
                  <>
                    <Money minor={absMinor(remaining)} currency={currency} /> left to allocate
                  </>
                ) : (
                  <>
                    Over by <Money minor={absMinor(remaining)} currency={currency} />
                  </>
                )}
              </p>
            </div>

            <ol className="split-list">
              {splits.map((split, index) => (
                <li key={split.key} className="split-row">
                  <p className="split-row__title" aria-hidden="true">
                    Split {index + 1}
                  </p>
                  <Field
                    label={
                      <>
                        <span className="visually-hidden">Split {index + 1} </span>
                        Category
                      </>
                    }
                  >
                    {(props) => (
                      <Select
                        {...props}
                        value={split.categoryId}
                        onChange={(event) => update(index, { categoryId: event.target.value })}
                      >
                        <CategoryOptions categories={categories} />
                      </Select>
                    )}
                  </Field>
                  <Field
                    label={
                      <>
                        <span className="visually-hidden">Split {index + 1} </span>
                        Amount ({currency})
                      </>
                    }
                    error={invalidIndex === index ? "Enter an amount above zero" : undefined}
                  >
                    {(props) => (
                      <Input
                        {...props}
                        inputMode="decimal"
                        autoComplete="off"
                        value={split.amount}
                        placeholder="0,00"
                        onChange={(event) => update(index, { amount: event.target.value })}
                      />
                    )}
                  </Field>
                  <Field
                    className="split-row__note"
                    label={
                      <>
                        <span className="visually-hidden">Split {index + 1} </span>
                        Note (optional)
                      </>
                    }
                  >
                    {(props) => (
                      <Input
                        {...props}
                        maxLength={200}
                        value={split.note}
                        onChange={(event) => update(index, { note: event.target.value })}
                      />
                    )}
                  </Field>
                  <button
                    type="button"
                    className="icon-button split-row__remove"
                    onClick={() => setSplits((rows) => rows.filter((_, i) => i !== index))}
                    disabled={splits.length <= 2}
                    aria-label={`Remove split ${index + 1}`}
                  >
                    <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ol>
            <div className="cluster">
              <Button
                size="sm"
                variant="secondary"
                icon={<Plus size={16} strokeWidth={1.75} aria-hidden="true" />}
                onClick={() =>
                  setSplits((rows) => [
                    ...rows,
                    { key: nextKey++, categoryId: "", amount: "", note: "" },
                  ])
                }
                disabled={splits.length >= MAX_SPLITS}
              >
                Add split
              </Button>
              <Button size="sm" variant="ghost" onClick={splitEvenly}>
                Split evenly
              </Button>
            </div>
            <p className="muted">
              Enter amounts without a sign; they take the transaction’s direction. Splits must add
              up exactly before you can save.
            </p>
          </div>
        )}
      </div>
    </Drawer>
  );
}
