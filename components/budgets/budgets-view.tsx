"use client";

import {
  CircleAlert,
  CircleCheck,
  Copy,
  Lock,
  Pencil,
  Plus,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CategoryChip } from "@/components/transactions/category-chip";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { Money } from "@/components/ui/money";
import { useToast } from "@/components/ui/toast";
import { api, ApiRequestError } from "@/lib/client/api";
import { addMonths, formatYearMonth } from "@/lib/domain/dates";
import { BudgetDialog } from "./budget-dialog";
import { NoValue } from "@/components/ui/no-value";
import type { BudgetLineJson, BudgetOverviewJson, EvaluationJson } from "./types";

const STATUS = {
  on_track: { label: "On track", Icon: CircleCheck },
  warning: { label: "Close to the limit", Icon: TriangleAlert },
  over: { label: "Over budget", Icon: CircleAlert },
} as const;

function UsedCell({ name, evaluation }: { name: string; evaluation: EvaluationJson }) {
  const { label, Icon } = STATUS[evaluation.status];
  const shown = Math.min(evaluation.usedPercent, 100);
  return (
    <div className="budget-meter budget-meter--cell" data-status={evaluation.status}>
      <div
        className="budget-meter__track"
        role="meter"
        aria-label={`${name} budget used`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={shown}
        aria-valuetext={`${evaluation.usedPercent}% used, ${label.toLowerCase()}`}
      >
        <span style={{ width: `${shown}%` }} />
      </div>
      <p className="budget-meter__status">
        <Icon size={14} strokeWidth={1.75} aria-hidden="true" />
        <span>
          {label}
          <span className="muted">, {evaluation.usedPercent}%</span>
        </span>
      </p>
    </div>
  );
}

/** Every expense category for the month, with its limit, spending and what is left. */
export function BudgetsView({
  overview,
  readOnly,
}: {
  overview: BudgetOverviewJson;
  readOnly: boolean;
}) {
  const { month, currency, lines, totals } = overview;
  const router = useRouter();
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [editing, setEditing] = useState<BudgetLineJson | null>(null);
  const [removing, setRemoving] = useState<BudgetLineJson | null>(null);
  const [busy, setBusy] = useState<"copy" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const budgeted = lines.filter((l) => l.budget);
  const carried = budgeted.reduce(
    (sum, l) => sum + BigInt(l.budget!.evaluation.carriedInMinor),
    0n,
  );
  const remaining = BigInt(totals.remainingMinor);

  function refresh() {
    startTransition(() => router.refresh());
  }

  async function copyPrevious() {
    setBusy("copy");
    setError(null);
    try {
      const { data } = await api<{ copied: number }>("/api/budgets/copy", {
        method: "POST",
        body: { month },
      });
      toast({
        tone: "success",
        title: data.copied === 1 ? "Copied 1 budget" : `Copied ${data.copied} budgets`,
      });
      refresh();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Could not copy the budgets.");
    } finally {
      setBusy(null);
    }
  }

  async function remove(line: BudgetLineJson) {
    setBusy("remove");
    setError(null);
    try {
      await api(`/api/budgets/${line.budget!.id}`, { method: "DELETE" });
      toast({ tone: "success", title: `${line.categoryName} budget removed` });
      setRemoving(null);
      refresh();
    } catch (err) {
      setRemoving(null);
      setError(err instanceof ApiRequestError ? err.message : "Could not remove the budget.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="budgets">
      {readOnly && (
        <p className="notice" data-tone="info">
          <Lock size={16} strokeWidth={1.75} aria-hidden="true" />
          Budgets can’t be changed in the synthetic demo. These are the demo’s own limits.
        </p>
      )}
      {error && (
        <p className="notice" data-tone="danger" role="alert">
          {error}
        </p>
      )}

      <dl className="summary-strip" aria-label={`Budget totals for ${formatYearMonth(month)}`}>
        <div>
          <dt>Budgeted</dt>
          <dd>
            <Money minor={BigInt(totals.availableMinor)} currency={currency} />
          </dd>
        </div>
        <div>
          <dt>Spent in budgeted categories</dt>
          <dd>
            <Money minor={BigInt(totals.spentMinor)} currency={currency} />
          </dd>
        </div>
        <div data-tone={remaining < 0n ? "danger" : undefined}>
          <dt>{remaining < 0n ? "Over in total" : "Left to spend"}</dt>
          <dd>
            <Money minor={remaining < 0n ? -remaining : remaining} currency={currency} />
          </dd>
        </div>
      </dl>
      {carried > 0n && (
        <p className="muted budgets__note">
          Includes <Money minor={carried} currency={currency} /> carried over from{" "}
          {formatYearMonth(addMonths(month, -1))}.
        </p>
      )}

      {!readOnly && overview.canCopyFromPrevious && (
        <div className="notice budgets__copy" data-tone="info">
          <span>
            {budgeted.length === 0
              ? `No budgets for ${formatYearMonth(month)} yet.`
              : "Some categories had a budget last month but not this month."}{" "}
            Start from {formatYearMonth(addMonths(month, -1))}’s limits?
          </span>
          <Button
            size="sm"
            icon={<Copy size={16} strokeWidth={1.75} aria-hidden="true" />}
            loading={busy === "copy"}
            onClick={copyPrevious}
          >
            Copy last month’s budgets
          </Button>
        </div>
      )}

      <section className="tile" aria-labelledby="budget-table-title">
        <header className="tile__header">
          <div>
            <h2 className="tile__title" id="budget-table-title">
              Spending categories
            </h2>
            <p className="tile__description">
              {budgeted.length} of {lines.length} have a budget for {formatYearMonth(month)}
            </p>
          </div>
        </header>
        <DataTable<BudgetLineJson>
          caption={`Budgets and spending for ${formatYearMonth(month)}, in ${currency}`}
          captionHidden
          rows={lines}
          rowKey={(l) => l.categoryId}
          columns={[
            {
              key: "category",
              header: "Category",
              rowHeader: true,
              cell: (l) => (
                <CategoryChip
                  category={{
                    id: l.categoryId,
                    name: l.categoryName,
                    type: "expense",
                    colorIndex: l.colorIndex,
                  }}
                />
              ),
            },
            {
              key: "used",
              header: "Used",
              className: "budgets__used",
              cell: (l) =>
                l.budget ? (
                  <UsedCell name={l.categoryName} evaluation={l.budget.evaluation} />
                ) : (
                  <span className="muted">No budget</span>
                ),
            },
            {
              key: "spent",
              header: `Spent (${currency})`,
              align: "end",
              cell: (l) => <Money minor={BigInt(l.spentMinor)} currency={currency} />,
            },
            {
              key: "limit",
              header: `Budget (${currency})`,
              align: "end",
              cell: (l) =>
                l.budget ? (
                  <>
                    <Money minor={BigInt(l.budget.evaluation.availableMinor)} currency={currency} />
                    {l.budget.rolloverMode === "carry_unspent" && (
                      <span className="budgets__carry">
                        {BigInt(l.budget.evaluation.carriedInMinor) > 0n ? (
                          <>
                            incl.{" "}
                            <Money
                              minor={BigInt(l.budget.evaluation.carriedInMinor)}
                              currency={currency}
                            />{" "}
                            carried
                          </>
                        ) : (
                          "Carries unspent money"
                        )}
                      </span>
                    )}
                  </>
                ) : (
                  <NoValue />
                ),
            },
            {
              key: "left",
              header: `Left (${currency})`,
              align: "end",
              cell: (l) => {
                if (!l.budget) return <NoValue />;
                const left = BigInt(l.budget.evaluation.remainingMinor);
                return left < 0n ? (
                  <span className="budgets__over">
                    <Money minor={-left} currency={currency} /> over
                  </span>
                ) : (
                  <Money minor={left} currency={currency} />
                );
              },
            },
            ...(readOnly
              ? []
              : [
                  {
                    key: "actions",
                    header: <span className="visually-hidden">Actions</span>,
                    align: "end" as const,
                    cell: (l: BudgetLineJson) => (
                      <div className="budgets__actions">
                        {l.budget ? (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              icon={<Pencil size={16} strokeWidth={1.75} aria-hidden="true" />}
                              onClick={() => setEditing(l)}
                            >
                              Change
                              <span className="visually-hidden"> {l.categoryName} budget</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              icon={<Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />}
                              onClick={() => setRemoving(l)}
                            >
                              Remove
                              <span className="visually-hidden"> {l.categoryName} budget</span>
                            </Button>
                          </>
                        ) : (
                          <Button
                            size="sm"
                            icon={<Plus size={16} strokeWidth={1.75} aria-hidden="true" />}
                            onClick={() => setEditing(l)}
                          >
                            Set budget<span className="visually-hidden"> for {l.categoryName}</span>
                          </Button>
                        )}
                      </div>
                    ),
                  },
                ]),
          ]}
        />
      </section>

      {editing && (
        <BudgetDialog
          line={editing}
          month={month}
          currency={currency}
          onClose={() => setEditing(null)}
          onSaved={(created) => {
            const name = editing.categoryName;
            setEditing(null);
            toast({
              tone: "success",
              title: created ? `${name} budget set` : `${name} budget saved`,
            });
            refresh();
          }}
        />
      )}

      {removing && (
        <Dialog
          open
          destructive
          onOpenChange={(open) => !open && setRemoving(null)}
          title={`Remove the ${removing.categoryName} budget?`}
          description={`The limit for ${formatYearMonth(month)} is removed. Transactions and other months’ budgets stay as they are.`}
          footer={
            <>
              <Button variant="ghost" onClick={() => setRemoving(null)}>
                Keep budget
              </Button>
              <Button variant="danger" loading={busy === "remove"} onClick={() => remove(removing)}>
                Remove budget
              </Button>
            </>
          }
        />
      )}
    </div>
  );
}
