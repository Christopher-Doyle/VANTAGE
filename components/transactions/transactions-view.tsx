"use client";

import { Pencil, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input, Select } from "@/components/ui/field";
import { Money } from "@/components/ui/money";
import { useToast } from "@/components/ui/toast";
import { api, ApiRequestError } from "@/lib/client/api";
import { formatIsoDate, formatYearMonth } from "@/lib/domain/dates";
import { CategoryChip } from "./category-chip";
import { EditDrawer } from "./edit-drawer";
import type { CategoryOption, PageJson, TransactionJson } from "./types";

type Kind = "" | "income" | "expense" | "transfer";

const KINDS: [Kind, string][] = [
  ["", "All"],
  ["income", "Money in"],
  ["expense", "Money out"],
  ["transfer", "Transfers"],
];

export function TransactionsView({
  account,
  month,
  categories,
  initial,
}: {
  account: { id: string; label: string; currency: string };
  month: string;
  categories: CategoryOption[];
  initial: PageJson;
}) {
  const toast = useToast();
  const [items, setItems] = useState(initial.items);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<Kind>("");
  const [category, setCategory] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<TransactionJson | null>(null);
  const firstRun = useRef(true);
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  function query(extra: Record<string, string> = {}) {
    const params = new URLSearchParams({ accountId: account.id, month, limit: "50", ...extra });
    if (q.trim()) params.set("q", q.trim());
    if (kind) params.set("kind", kind);
    if (category) params.set("category", category);
    return `/api/transactions?${params.toString()}`;
  }

  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const { data } = await api<PageJson>(query(), { signal: controller.signal });
        setItems(data.items);
        setCursor(data.nextCursor);
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setError(err instanceof ApiRequestError ? err.message : "Could not load transactions.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, kind, category]);

  async function loadMore() {
    if (!cursor) return;
    setLoading(true);
    try {
      const { data } = await api<PageJson>(query({ cursor }));
      setItems((current) => [...current, ...data.items]);
      setCursor(data.nextCursor);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Could not load more.");
    } finally {
      setLoading(false);
    }
  }

  function categoryCell(t: TransactionJson) {
    if (t.splits.length > 1) {
      return (
        <span className="ledger__split">
          <Badge tone="accent">Split</Badge>
          <span className="muted">
            {t.splits.map((s) => byId.get(s.categoryId ?? "")?.name ?? "Uncategorised").join(", ")}
          </span>
        </span>
      );
    }
    return <CategoryChip category={byId.get(t.splits[0]?.categoryId ?? "")} />;
  }

  function editButton(t: TransactionJson) {
    return (
      <button
        type="button"
        className="icon-button"
        onClick={() => setEditing(t)}
        aria-label={`Categorise ${t.description}, ${formatIsoDate(t.postedDate)}`}
      >
        <Pencil size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>
    );
  }

  const filtered = q.trim() !== "" || kind !== "" || category !== "";
  const monthLabel = formatYearMonth(month);

  return (
    <div className="stack ledger">
      <div className="ledger__filters" role="search" aria-label="Filter transactions">
        <Field label="Search descriptions" className="ledger__search">
          {(props) => (
            <div className="input-with-icon">
              <Search size={16} strokeWidth={1.75} aria-hidden="true" />
              <Input
                {...props}
                type="search"
                value={q}
                maxLength={100}
                placeholder="e.g. grocer"
                onChange={(event) => setQ(event.target.value)}
              />
            </div>
          )}
        </Field>
        <fieldset className="mapping__fieldset">
          <legend>Show</legend>
          <div className="segmented">
            {KINDS.map(([value, label]) => (
              <label key={value || "all"}>
                <input
                  type="radio"
                  name="kind"
                  checked={kind === value}
                  onChange={() => setKind(value)}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <Field label="Category">
          {(props) => (
            <Select
              {...props}
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option value="">All categories</option>
              <option value="uncategorised">Uncategorised only</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>

      {error && (
        <p className="notice" data-tone="danger" role="alert">
          {error}
        </p>
      )}

      {items.length === 0 && !loading && !filtered ? (
        <EmptyState
          title={`No transactions in ${monthLabel}`}
          action={
            <ButtonLink variant="primary" href="/import">
              Import a statement
            </ButtonLink>
          }
        >
          Pick another month at the top, or import a statement that covers {monthLabel}.
        </EmptyState>
      ) : (
        <div className="loading-region" aria-busy={loading || undefined}>
          {items.length > 0 && (
            <ul className="ledger-list" aria-label={`${account.label}, ${monthLabel}`}>
              {items.map((t) => (
                <li key={t.id} className="ledger-item">
                  <p className="ledger-item__description">{t.description}</p>
                  <Money
                    className="ledger-item__amount"
                    minor={BigInt(t.amountMinor)}
                    currency={account.currency}
                    tone
                    signed
                  />
                  <p className="ledger-item__meta">
                    <time dateTime={t.postedDate}>{formatIsoDate(t.postedDate)}</time>
                    {categoryCell(t)}
                    {t.categorisedBy === "rule" && <Badge tone="neutral">By rule</Badge>}
                  </p>
                  <span className="ledger-item__edit">{editButton(t)}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="ledger-table" data-empty={items.length === 0 || undefined}>
            <DataTable<TransactionJson>
              caption={`${account.label}, ${monthLabel}`}
              rows={items}
              rowKey={(t) => t.id}
              empty="No transactions match these filters."
              columns={[
                {
                  key: "date",
                  header: "Date",
                  cell: (t) => <time dateTime={t.postedDate}>{formatIsoDate(t.postedDate)}</time>,
                },
                {
                  key: "description",
                  header: "Description",
                  rowHeader: true,
                  className: "cell-wrap",
                  cell: (t) => (
                    <span className="ledger__description">
                      {t.description}
                      {t.categorisedBy === "rule" && <Badge tone="neutral">By rule</Badge>}
                    </span>
                  ),
                },
                {
                  key: "category",
                  header: "Category",
                  cell: categoryCell,
                },
                {
                  key: "amount",
                  header: `Amount (${account.currency})`,
                  align: "end",
                  cell: (t) => (
                    <Money minor={BigInt(t.amountMinor)} currency={account.currency} tone signed />
                  ),
                },
                {
                  key: "edit",
                  header: <span className="visually-hidden">Actions</span>,
                  align: "end",
                  cell: editButton,
                },
              ]}
            />
          </div>
        </div>
      )}

      {cursor && (
        <div>
          <Button variant="secondary" onClick={loadMore} loading={loading}>
            Show more transactions
          </Button>
        </div>
      )}

      {editing && (
        <EditDrawer
          key={editing.id}
          transaction={editing}
          categories={categories}
          currency={account.currency}
          onClose={() => setEditing(null)}
          onSaved={(updated) => {
            setItems((current) => current.map((t) => (t.id === updated.id ? updated : t)));
            setEditing(null);
            toast({
              tone: "success",
              title: updated.splits.length > 1 ? "Split saved" : "Category saved",
            });
          }}
        />
      )}
    </div>
  );
}
