import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { HeroFigure, Money } from "@/components/ui/money";
import { formatYearMonth } from "@/lib/domain/dates";
import { absMinor, formatMoney } from "@/lib/domain/money";

/** The month's headline: money in minus money out, against the month before. */
export function NetCashflowTile({
  month,
  previousMonth,
  currency,
  incomeMinor,
  expensesMinor,
  savingsMinor,
  deltaMinor,
  coverageNote,
}: {
  month: string;
  previousMonth: string;
  currency: string;
  incomeMinor: bigint;
  expensesMinor: bigint;
  savingsMinor: bigint;
  deltaMinor: bigint | null;
  /** Says how far the imported data goes when the month is not complete. */
  coverageNote?: string | undefined;
}) {
  const direction =
    deltaMinor === null ? null : deltaMinor > 0n ? "up" : deltaMinor < 0n ? "down" : "flat";
  return (
    <section className="tile net-tile" data-span="5" aria-labelledby="net-title">
      <header className="tile__header">
        <div>
          <h2 className="tile__title" id="net-title">
            Net cash flow, {formatYearMonth(month)}
          </h2>
          <p className="tile__description">
            Money in minus money out. Refunds reduce money out; transfers are left out.
          </p>
        </div>
      </header>
      <HeroFigure minor={savingsMinor} currency={currency} signed className="net-tile__figure" />
      {direction === null ? (
        <p className="delta-chip" data-direction="none">
          No data for {formatYearMonth(previousMonth)} to compare with
        </p>
      ) : (
        <p className="delta-chip" data-direction={direction}>
          {direction === "up" && <ArrowUpRight size={16} strokeWidth={1.75} aria-hidden="true" />}
          {direction === "down" && (
            <ArrowDownRight size={16} strokeWidth={1.75} aria-hidden="true" />
          )}
          {direction === "flat" && <Minus size={16} strokeWidth={1.75} aria-hidden="true" />}
          {direction === "flat"
            ? `Same as ${formatYearMonth(previousMonth)}`
            : `${formatMoney(absMinor(deltaMinor!), { currency })} ${direction === "up" ? "better" : "worse"} than ${formatYearMonth(previousMonth)}`}
        </p>
      )}
      {coverageNote && <p className="net-tile__note">{coverageNote}</p>}
      <dl className="net-tile__split">
        <div>
          <dt>
            <span className="net-tile__key" data-series="income" aria-hidden="true" />
            Money in
          </dt>
          <dd>
            <Money minor={incomeMinor} currency={currency} />
          </dd>
        </div>
        <div>
          <dt>
            <span className="net-tile__key" data-series="spend" aria-hidden="true" />
            Money out
          </dt>
          <dd>
            <Money minor={absMinor(expensesMinor)} currency={currency} />
          </dd>
        </div>
      </dl>
    </section>
  );
}
