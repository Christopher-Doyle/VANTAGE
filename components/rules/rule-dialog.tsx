"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { CategoryOptions } from "@/components/transactions/category-chip";
import type { CategoryOption } from "@/components/transactions/types";
import { api, ApiRequestError } from "@/lib/client/api";
import { absMinor, toDecimalString } from "@/lib/domain/money";
import { parseAmount } from "@/lib/domain/statement";
import type { RuleJson } from "./types";

type FieldErrors = Partial<Record<"name" | "value" | "categoryId" | "min" | "max", string>>;

function readAmount(value: string): bigint | null | "invalid" {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const decimal = trimmed.includes(",") && !trimmed.includes(".") ? "," : ".";
  const parsed = parseAmount(trimmed, decimal);
  return parsed === null ? "invalid" : absMinor(parsed);
}

/** Adds a rule or edits one. New rules go to the end of the order. */
export function RuleDialog({
  rule,
  categories,
  currency,
  onClose,
  onSaved,
}: {
  rule: RuleJson | null;
  categories: CategoryOption[];
  currency: string;
  onClose: () => void;
  onSaved: (rule: RuleJson, created: boolean) => void;
}) {
  const m = rule?.matcher;
  const [name, setName] = useState(rule?.name ?? "");
  const [operator, setOperator] = useState(m?.operator ?? "contains");
  const [value, setValue] = useState(m?.value ?? "");
  const [direction, setDirection] = useState(m?.direction ?? "any");
  const [categoryId, setCategoryId] = useState(rule?.categoryId ?? "");
  const [min, setMin] = useState(m?.minAbsMinor ? toDecimalString(BigInt(m.minAbsMinor)) : "");
  const [max, setMax] = useState(m?.maxAbsMinor ? toDecimalString(BigInt(m.maxAbsMinor)) : "");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    const next: FieldErrors = {};
    if (!name.trim()) next.name = "Give the rule a name";
    if (!value.trim()) next.value = "Enter the text to look for";
    if (!categoryId) next.categoryId = "Choose the category to set";
    const minValue = readAmount(min);
    const maxValue = readAmount(max);
    if (minValue === "invalid") next.min = "Enter an amount such as 50,00";
    if (maxValue === "invalid") next.max = "Enter an amount such as 500,00";
    if (typeof minValue === "bigint" && typeof maxValue === "bigint" && minValue > maxValue) {
      next.max = "The largest amount must not be below the smallest";
    }
    setFieldErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    setError(null);
    const body = {
      name: name.trim(),
      categoryId,
      matcher: {
        field: "description",
        operator,
        value,
        direction,
        ...(typeof minValue === "bigint" ? { minAbsMinor: minValue.toString() } : {}),
        ...(typeof maxValue === "bigint" ? { maxAbsMinor: maxValue.toString() } : {}),
      },
    };
    try {
      const { data } = rule
        ? await api<RuleJson>(`/api/rules/${rule.id}`, { method: "PATCH", body })
        : await api<RuleJson>("/api/rules", { method: "POST", body });
      onSaved(data, !rule);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Could not save the rule.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={rule ? "Edit rule" : "Add a rule"}
      description="A rule sets a category when a transaction’s description matches. It never changes a category you chose yourself."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} loading={saving}>
            {rule ? "Save rule" : "Add rule"}
          </Button>
        </>
      }
    >
      <form
        className="stack rule-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {error && (
          <p className="notice" data-tone="danger" role="alert">
            {error}
          </p>
        )}
        <Field label="Name" error={fieldErrors.name}>
          {(props) => (
            <Input
              {...props}
              value={name}
              maxLength={80}
              placeholder="e.g. Hardware stores"
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>
        <div className="rule-form__match">
          <Field label="Description">
            {(props) => (
              <Select
                {...props}
                value={operator}
                onChange={(event) => setOperator(event.target.value as typeof operator)}
              >
                <option value="contains">contains</option>
                <option value="starts_with">starts with</option>
                <option value="equals">is exactly</option>
              </Select>
            )}
          </Field>
          <Field label="Text" error={fieldErrors.value} hint="Upper or lower case both match.">
            {(props) => (
              <Input
                {...props}
                value={value}
                maxLength={120}
                autoComplete="off"
                onChange={(event) => setValue(event.target.value)}
              />
            )}
          </Field>
        </div>
        <fieldset className="mapping__fieldset">
          <legend>Applies to</legend>
          <div className="segmented">
            {(
              [
                ["any", "Money in and out"],
                ["debit", "Money out"],
                ["credit", "Money in"],
              ] as const
            ).map(([option, label]) => (
              <label key={option}>
                <input
                  type="radio"
                  name="rule-direction"
                  checked={direction === option}
                  onChange={() => setDirection(option)}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="rule-form__match">
          <Field label={`Smallest amount (${currency}, optional)`} error={fieldErrors.min}>
            {(props) => (
              <Input
                {...props}
                inputMode="decimal"
                autoComplete="off"
                placeholder="0,00"
                value={min}
                onChange={(event) => setMin(event.target.value)}
              />
            )}
          </Field>
          <Field label={`Largest amount (${currency}, optional)`} error={fieldErrors.max}>
            {(props) => (
              <Input
                {...props}
                inputMode="decimal"
                autoComplete="off"
                placeholder="0,00"
                value={max}
                onChange={(event) => setMax(event.target.value)}
              />
            )}
          </Field>
        </div>
        <Field label="Set category to" error={fieldErrors.categoryId}>
          {(props) => (
            <Select
              {...props}
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              <CategoryOptions categories={categories} emptyLabel="Choose a category" />
            </Select>
          )}
        </Field>
        <button type="submit" hidden tabIndex={-1} aria-hidden="true" />
      </form>
    </Dialog>
  );
}
