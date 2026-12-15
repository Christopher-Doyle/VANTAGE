"use client";

import { CalendarClock, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { CategoryChip, CategoryOptions } from "@/components/transactions/category-chip";
import type { CategoryOption } from "@/components/transactions/types";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { Money } from "@/components/ui/money";
import { api, ApiRequestError } from "@/lib/client/api";
import { formatIsoDate, isIsoDate } from "@/lib/domain/dates";
import { absMinor } from "@/lib/domain/money";
import { parseAmount } from "@/lib/domain/statement";
import type { RecurringJson } from "./types";

function schedule(item: RecurringJson) {
  const from = formatIsoDate(item.startsOn);
  const base = item.cadence === "weekly" ? `Weekly from ${from}` : `Monthly from ${from}`;
  return item.endsOn ? `${base} until ${formatIsoDate(item.endsOn)}` : base;
}

type Errors = Partial<Record<"label" | "amount" | "startsOn" | "endsOn", string>>;

function AddRecurringDialog({
  accountId,
  categories,
  currency,
  today,
  onClose,
  onAdded,
}: {
  accountId: string;
  categories: CategoryOption[];
  currency: string;
  today: string;
  onClose: () => void;
  onAdded: (item: RecurringJson) => void;
}) {
  const [label, setLabel] = useState("");
  const [direction, setDirection] = useState<"out" | "in">("out");
  const [amount, setAmount] = useState("");
  const [cadence, setCadence] = useState<"monthly" | "weekly">("monthly");
  const [startsOn, setStartsOn] = useState(today);
  const [endsOn, setEndsOn] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    const next: Errors = {};
    if (!label.trim()) next.label = "Give the item a name";
    const trimmed = amount.trim();
    const parsed = trimmed
      ? parseAmount(trimmed, trimmed.includes(",") && !trimmed.includes(".") ? "," : ".")
      : null;
    if (parsed === null || parsed === 0n) next.amount = "Enter an amount such as 450,00";
    if (!isIsoDate(startsOn)) next.startsOn = "Choose the first date";
    if (endsOn && (!isIsoDate(endsOn) || endsOn < startsOn)) {
      next.endsOn = "The last date must not be before the first";
    }
    setErrors(next);
    if (Object.keys(next).length > 0 || parsed === null) return;
    const magnitude = absMinor(parsed);
    setSaving(true);
    setError(null);
    try {
      const { data } = await api<RecurringJson>("/api/recurring", {
        method: "POST",
        body: {
          accountId,
          label: label.trim(),
          amountMinor: (direction === "out" ? -magnitude : magnitude).toString(),
          cadence,
          startsOn,
          endsOn: endsOn || null,
          categoryId: categoryId || null,
        },
      });
      onAdded(data);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Could not add the item.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Add a recurring item"
      description="A payment or income you expect on a schedule. It is placed on its due dates in the projection."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} loading={saving}>
            Add item
          </Button>
        </>
      }
    >
      <form
        className="stack"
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
        <Field label="Name" error={errors.label}>
          {(props) => (
            <Input
              {...props}
              data-autofocus
              value={label}
              maxLength={80}
              placeholder="e.g. Gym membership"
              onChange={(event) => setLabel(event.target.value)}
            />
          )}
        </Field>
        <fieldset className="mapping__fieldset">
          <legend>Direction</legend>
          <div className="segmented">
            {(
              [
                ["out", "Money out"],
                ["in", "Money in"],
              ] as const
            ).map(([value, text]) => (
              <label key={value}>
                <input
                  type="radio"
                  name="recurring-direction"
                  checked={direction === value}
                  onChange={() => setDirection(value)}
                />
                <span>{text}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="rule-form__match">
          <Field label={`Amount (${currency})`} error={errors.amount}>
            {(props) => (
              <Input
                {...props}
                inputMode="decimal"
                autoComplete="off"
                placeholder="0,00"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            )}
          </Field>
          <Field label="How often">
            {(props) => (
              <Select
                {...props}
                value={cadence}
                onChange={(event) => setCadence(event.target.value as typeof cadence)}
              >
                <option value="monthly">Monthly</option>
                <option value="weekly">Weekly</option>
              </Select>
            )}
          </Field>
        </div>
        <div className="rule-form__match">
          <Field label="First date" error={errors.startsOn}>
            {(props) => (
              <Input
                {...props}
                type="date"
                value={startsOn}
                onChange={(event) => setStartsOn(event.target.value)}
              />
            )}
          </Field>
          <Field label="Last date (optional)" error={errors.endsOn}>
            {(props) => (
              <Input
                {...props}
                type="date"
                value={endsOn}
                min={startsOn}
                onChange={(event) => setEndsOn(event.target.value)}
              />
            )}
          </Field>
        </div>
        <Field label="Category (optional)">
          {(props) => (
            <Select
              {...props}
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              <CategoryOptions categories={categories} emptyLabel="No category" />
            </Select>
          )}
        </Field>
      </form>
    </Dialog>
  );
}

/** Scheduled income and payments placed on their due dates in the projection. */
export function RecurringPanel({
  accountId,
  items,
  categories,
  currency,
  today,
  readOnly,
  onChanged,
}: {
  accountId: string;
  items: RecurringJson[];
  categories: CategoryOption[];
  currency: string;
  today: string;
  readOnly: boolean;
  onChanged: (items: RecurringJson[]) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [removing, setRemoving] = useState<RecurringJson | null>(null);
  const [error, setError] = useState<string | null>(null);
  const byId = new Map(categories.map((c) => [c.id, c]));

  async function remove(item: RecurringJson) {
    setBusy(item.id);
    setError(null);
    try {
      await api(`/api/recurring/${item.id}`, { method: "DELETE" });
      setRemoving(null);
      onChanged(items.filter((i) => i.id !== item.id));
    } catch (err) {
      setRemoving(null);
      setError(err instanceof ApiRequestError ? err.message : "Could not remove the item.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="tile recurring" data-span="5" aria-labelledby="recurring-title">
      <header className="tile__header">
        <div>
          <h2 className="tile__title" id="recurring-title">
            Recurring items
          </h2>
          <p className="tile__description">Placed on their due dates, not averaged</p>
        </div>
        {!readOnly && (
          <Button
            size="sm"
            icon={<Plus size={16} strokeWidth={1.75} aria-hidden="true" />}
            onClick={() => setAdding(true)}
          >
            Add item
          </Button>
        )}
      </header>
      {error && (
        <p className="notice" data-tone="danger" role="alert">
          {error}
        </p>
      )}
      {items.length === 0 ? (
        <p className="muted">
          No recurring items. Add rent, a subscription or a salary you expect, and it will land on
          its due date in the projection.
        </p>
      ) : (
        <ul className="recurring__list">
          {items.map((item) => (
            <li key={item.id} className="recurring__item">
              <CalendarClock size={18} strokeWidth={1.75} aria-hidden="true" />
              <div className="recurring__text">
                <span className="recurring__label">{item.label}</span>
                <span className="muted">{schedule(item)}</span>
                {item.categoryId && byId.get(item.categoryId) && (
                  <CategoryChip category={byId.get(item.categoryId)} />
                )}
              </div>
              <Money minor={BigInt(item.amountMinor)} currency={currency} signed tone />
              {!readOnly && (
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />}
                  onClick={() => setRemoving(item)}
                >
                  Remove<span className="visually-hidden"> {item.label}</span>
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {readOnly && (
        <p className="muted recurring__note">
          Recurring items can’t be changed in the synthetic demo.
        </p>
      )}
      {removing && (
        <Dialog
          open
          destructive
          onOpenChange={(open) => !open && setRemoving(null)}
          title={`Remove “${removing.label}”?`}
          description="It will no longer be placed in the projection. Imported transactions are not changed."
          footer={
            <>
              <Button variant="ghost" onClick={() => setRemoving(null)}>
                Keep item
              </Button>
              <Button
                variant="danger"
                loading={busy === removing.id}
                onClick={() => remove(removing)}
              >
                Remove item
              </Button>
            </>
          }
        />
      )}
      {adding && (
        <AddRecurringDialog
          accountId={accountId}
          categories={categories}
          currency={currency}
          today={today}
          onClose={() => setAdding(false)}
          onAdded={(item) => {
            setAdding(false);
            onChanged(
              [...items, item].sort((a, b) =>
                a.startsOn === b.startsOn
                  ? a.label.localeCompare(b.label)
                  : a.startsOn < b.startsOn
                    ? -1
                    : 1,
              ),
            );
          }}
        />
      )}
    </section>
  );
}
