import Link from "next/link";
import { CategoryChip } from "@/components/transactions/category-chip";
import type { CategoryOption } from "@/components/transactions/types";
import { Money } from "@/components/ui/money";
import { absMinor, divideRounded } from "@/lib/domain/money";

export const RANKED_CATEGORIES = 6;

type Row = { categoryId: string | null; totalMinor: bigint };

/**
 * Spending by category as a ranked bar list. It is a real table, so the bars need no
 * separate data view: every bar has its name and amount beside it.
 */
export function CategoryRanking({
  rows,
  categories,
  currency,
  month,
  uncategorisedCount,
}: {
  rows: Row[];
  categories: CategoryOption[];
  currency: string;
  month: string;
  uncategorisedCount: number;
}) {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const spending = rows
    .map((r) => ({
      categoryId: r.categoryId,
      amount: r.totalMinor < 0n ? absMinor(r.totalMinor) : 0n,
    }))
    .filter((r) => r.amount > 0n);
  const top = spending.slice(0, RANKED_CATEGORIES);
  const rest = spending.slice(RANKED_CATEGORIES);
  const other = rest.reduce((sum, r) => sum + r.amount, 0n);
  const total = spending.reduce((sum, r) => sum + r.amount, 0n);
  // Categories whose refunds outweigh their spending this month. Refunds reduce money out
  // (docs/accounting-rules.md), so they are shown here to keep this total equal to it.
  const refunds = rows.reduce((sum, r) => (r.totalMinor > 0n ? sum + r.totalMinor : sum), 0n);
  const largest = top[0]?.amount ?? 0n;
  const share = (amount: bigint) =>
    largest === 0n ? 0 : Number(divideRounded(amount * 1000n, largest)) / 10;

  return (
    <section className="tile" data-span="7" aria-labelledby="categories-title">
      <header className="tile__header">
        <div>
          <h2 className="tile__title" id="categories-title">
            Spending by category
          </h2>
          <p className="tile__description">{currency}, largest first</p>
        </div>
        {uncategorisedCount > 0 && (
          <Link className="tile__link" href={`/transactions?month=${month}&category=uncategorised`}>
            Review {uncategorisedCount} uncategorised
          </Link>
        )}
      </header>
      {top.length === 0 ? (
        <p className="muted">No spending recorded this month.</p>
      ) : (
        <table className="ranking">
          <caption className="visually-hidden">Spending by category, largest first</caption>
          <thead className="visually-hidden">
            <tr>
              <th scope="col">Category</th>
              <td aria-hidden="true" />
              <th scope="col">Amount</th>
            </tr>
          </thead>
          <tbody>
            {top.map((r) => (
              <tr key={r.categoryId ?? "none"}>
                <th scope="row">
                  <CategoryChip category={r.categoryId ? byId.get(r.categoryId) : null} />
                </th>
                <td className="ranking__bar-cell" aria-hidden="true">
                  <span className="ranking__bar" style={{ width: `${share(r.amount)}%` }} />
                </td>
                <td className="ranking__amount">
                  <Money minor={r.amount} currency={currency} />
                </td>
              </tr>
            ))}
            {other > 0n && (
              <tr>
                <th scope="row" className="muted">
                  {rest.length} other {rest.length === 1 ? "category" : "categories"}
                </th>
                <td className="ranking__bar-cell" aria-hidden="true">
                  <span className="ranking__bar" data-other style={{ width: `${share(other)}%` }} />
                </td>
                <td className="ranking__amount">
                  <Money minor={other} currency={currency} />
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            {refunds > 0n && (
              <>
                <tr className="ranking__subtotal">
                  <th scope="row">Spending</th>
                  <td aria-hidden="true" />
                  <td className="ranking__amount">
                    <Money minor={total} currency={currency} />
                  </td>
                </tr>
                <tr className="ranking__subtotal">
                  <th scope="row">Refunds received</th>
                  <td aria-hidden="true" />
                  <td className="ranking__amount">
                    <Money minor={-refunds} currency={currency} signed />
                  </td>
                </tr>
              </>
            )}
            <tr>
              <th scope="row">{refunds > 0n ? "Money out, after refunds" : "Total spending"}</th>
              <td aria-hidden="true" />
              <td className="ranking__amount">
                <Money minor={total - refunds} currency={currency} />
              </td>
            </tr>
          </tfoot>
        </table>
      )}
    </section>
  );
}
