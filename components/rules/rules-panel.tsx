"use client";

import { ArrowDown, ArrowUp, Lock, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { CategoryChip } from "@/components/transactions/category-chip";
import type { CategoryOption } from "@/components/transactions/types";
import { api, ApiRequestError } from "@/lib/client/api";
import { formatMoney } from "@/lib/domain/money";
import { RuleDialog } from "./rule-dialog";
import type { MatcherJson, RuleJson } from "./types";

const OPERATOR_TEXT: Record<MatcherJson["operator"], string> = {
  contains: "contains",
  starts_with: "starts with",
  equals: "is exactly",
};

/** Plain-language description of what a rule matches. */
export function describeMatcher(matcher: MatcherJson, currency: string): string {
  const parts = [`Description ${OPERATOR_TEXT[matcher.operator]} “${matcher.value}”`];
  if (matcher.direction === "debit") parts.push("money out only");
  if (matcher.direction === "credit") parts.push("money in only");
  const min = matcher.minAbsMinor ? formatMoney(BigInt(matcher.minAbsMinor), { currency }) : null;
  const max = matcher.maxAbsMinor ? formatMoney(BigInt(matcher.maxAbsMinor), { currency }) : null;
  if (min && max) parts.push(`between ${min} and ${max}`);
  else if (min) parts.push(`${min} or more`);
  else if (max) parts.push(`up to ${max}`);
  return parts.join(", ");
}

type ApplyOutcome = { checked: number; changed: number; cleared: number; skippedManual: number };

function plural(count: number, word: string) {
  return `${count.toLocaleString("en-ZA")} ${word}${count === 1 ? "" : "s"}`;
}

export function RulesPanel({
  initial,
  categories,
  currency,
  readOnly,
}: {
  initial: RuleJson[];
  categories: CategoryOption[];
  currency: string;
  readOnly: boolean;
}) {
  const toast = useToast();
  const [rules, setRules] = useState(initial);
  const [editing, setEditing] = useState<RuleJson | "new" | null>(null);
  const [deleting, setDeleting] = useState<RuleJson | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState<ApplyOutcome | null>(null);
  const byId = new Map(categories.map((c) => [c.id, c]));

  async function run<T>(key: string, action: () => Promise<T>): Promise<T | undefined> {
    setBusy(key);
    setError(null);
    try {
      return await action();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Something went wrong. Try again.");
      return undefined;
    } finally {
      setBusy(null);
    }
  }

  async function move(index: number, offset: -1 | 1) {
    const order = rules.map((r) => r.id);
    const target = index + offset;
    if (target < 0 || target >= order.length) return;
    [order[index], order[target]] = [order[target]!, order[index]!];
    const result = await run(`move-${index}`, () =>
      api<{ items: RuleJson[] }>("/api/rules/order", { method: "PUT", body: { ids: order } }),
    );
    if (result) {
      setRules(result.data.items);
      // Keep keyboard focus on the same rule's control after it moves.
      const moved = result.data.items[target];
      window.requestAnimationFrame(() => {
        const button = document.querySelector<HTMLButtonElement>(
          `[data-rule="${moved?.id}"] [data-move="${offset < 0 ? "up" : "down"}"]:not(:disabled)`,
        );
        (
          button ??
          document.querySelector<HTMLButtonElement>(
            `[data-rule="${moved?.id}"] [data-move]:not(:disabled)`,
          )
        )?.focus();
      });
    }
  }

  async function toggle(rule: RuleJson) {
    const result = await run(`toggle-${rule.id}`, () =>
      api<RuleJson>(`/api/rules/${rule.id}`, { method: "PATCH", body: { enabled: !rule.enabled } }),
    );
    if (result) setRules((list) => list.map((r) => (r.id === rule.id ? result.data : r)));
  }

  async function remove(rule: RuleJson) {
    const result = await run(`delete-${rule.id}`, () =>
      api(`/api/rules/${rule.id}`, { method: "DELETE" }),
    );
    setDeleting(null);
    if (result) {
      setRules((list) => list.filter((r) => r.id !== rule.id));
      toast({ tone: "success", title: "Rule deleted" });
    }
  }

  async function apply() {
    const result = await run("apply", () =>
      api<ApplyOutcome>("/api/rules/apply", { method: "POST" }),
    );
    if (result) setApplied(result.data);
  }

  return (
    <section className="settings-section" aria-labelledby="rules-title">
      <header className="settings-section__header">
        <div>
          <h2 id="rules-title" className="section-title">
            Categorisation rules
          </h2>
          <p className="muted settings-section__lede">
            Rules run on every import, top to bottom, and the first one that matches sets the
            category. Categories you chose yourself and split transactions are never changed.
          </p>
        </div>
        {!readOnly && (
          <div className="cluster">
            <Button
              variant="secondary"
              icon={<RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />}
              onClick={apply}
              loading={busy === "apply"}
              disabled={rules.length === 0}
            >
              Apply to existing transactions
            </Button>
            <Button
              variant="primary"
              icon={<Plus size={16} strokeWidth={1.75} aria-hidden="true" />}
              onClick={() => setEditing("new")}
            >
              Add rule
            </Button>
          </div>
        )}
      </header>

      {readOnly && (
        <p className="notice" data-tone="warning" role="status">
          <Lock size={18} strokeWidth={1.75} aria-hidden="true" />
          Rules can’t be changed in the synthetic demo. These are the demo’s own rules.
        </p>
      )}
      {error && (
        <p className="notice" data-tone="danger" role="alert">
          {error}
        </p>
      )}
      {applied && (
        <p className="notice" data-tone="success" role="status">
          Checked {plural(applied.checked, "transaction")}: {applied.changed} recategorised,{" "}
          {applied.cleared} cleared because no rule matches them now,{" "}
          {plural(applied.skippedManual, "manual choice")} left as they were.
        </p>
      )}

      {rules.length === 0 ? (
        <EmptyState title="No rules yet">
          Add a rule to categorise recurring payments automatically, for example every description
          that contains your grocer’s name.
        </EmptyState>
      ) : (
        <ol className="rule-list">
          {rules.map((rule, index) => {
            const label = `${rule.name}`;
            return (
              <li
                key={rule.id}
                className="rule-item"
                data-rule={rule.id}
                data-disabled={!rule.enabled || undefined}
              >
                <span className="rule-item__position" aria-hidden="true">
                  {index + 1}
                </span>
                <div className="rule-item__body">
                  <p className="rule-item__name">
                    {rule.name}
                    {!rule.enabled && <span className="muted"> (paused)</span>}
                  </p>
                  <p className="rule-item__match">{describeMatcher(rule.matcher, currency)}</p>
                  <p className="rule-item__sets">
                    <span className="muted">Sets</span>{" "}
                    <CategoryChip category={byId.get(rule.categoryId)} />
                  </p>
                </div>
                {readOnly ? (
                  <Badge tone={rule.enabled ? "success" : "neutral"}>
                    {rule.enabled ? "On" : "Paused"}
                  </Badge>
                ) : (
                  <div className="rule-item__actions">
                    <label className="checkbox rule-item__toggle">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        disabled={busy !== null}
                        onChange={() => toggle(rule)}
                      />
                      <span>
                        On<span className="visually-hidden">: {label}</span>
                      </span>
                    </label>
                    <button
                      type="button"
                      className="icon-button"
                      data-move="up"
                      onClick={() => move(index, -1)}
                      disabled={index === 0 || busy !== null}
                      aria-label={`Move ${label} up`}
                    >
                      <ArrowUp size={16} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      data-move="down"
                      onClick={() => move(index, 1)}
                      disabled={index === rules.length - 1 || busy !== null}
                      aria-label={`Move ${label} down`}
                    >
                      <ArrowDown size={16} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => setEditing(rule)}
                      aria-label={`Edit ${label}`}
                    >
                      <Pencil size={16} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => setDeleting(rule)}
                      aria-label={`Delete ${label}`}
                    >
                      <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {editing && (
        <RuleDialog
          rule={editing === "new" ? null : editing}
          categories={categories}
          currency={currency}
          onClose={() => setEditing(null)}
          onSaved={(saved, created) => {
            setRules((list) =>
              created ? [...list, saved] : list.map((r) => (r.id === saved.id ? saved : r)),
            );
            setEditing(null);
            toast({
              tone: "success",
              title: created ? "Rule added" : "Rule saved",
              description:
                "Use Apply to existing transactions to run it on what you have already imported.",
            });
          }}
        />
      )}

      {deleting && (
        <Dialog
          open
          destructive
          onOpenChange={(open) => !open && setDeleting(null)}
          size="sm"
          title={`Delete “${deleting.name}”?`}
          description="Future imports won’t use this rule. Transactions it already categorised keep their category."
          footer={
            <>
              <Button variant="ghost" onClick={() => setDeleting(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={() => remove(deleting)}
                loading={busy === `delete-${deleting.id}`}
              >
                Delete rule
              </Button>
            </>
          }
        />
      )}
    </section>
  );
}
