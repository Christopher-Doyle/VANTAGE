"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartFrame } from "@/components/charts/chart-frame";
import { DataTable } from "@/components/ui/data-table";
import { Money } from "@/components/ui/money";
import { formatMonthName, formatShortYearMonth, formatYearMonth } from "@/lib/domain/dates";
import { absMinor, formatCompactMoney, formatMoney, maxBigInt } from "@/lib/domain/money";
import { niceTicks } from "@/lib/domain/scale";

export type TrendMonth = {
  month: string;
  incomeMinor: string;
  expensesMinor: string;
  savingsMinor: string;
  rowCount: number;
};

type Point = {
  label: string;
  month: string;
  income: number;
  spending: number;
  incomeMinor: bigint;
  spendingMinor: bigint;
  savingsMinor: bigint;
  empty: boolean;
};

/**
 * Money in against money out for six months. Both bars measure rand on one axis; chart
 * geometry uses numbers of cents (safe far beyond any household total) while every
 * label is formatted from the exact integer.
 */
export function CashflowTrend({
  months,
  currency,
  synthetic,
}: {
  months: TrendMonth[];
  currency: string;
  synthetic: boolean;
}) {
  const points: Point[] = months.map((m, index) => {
    const income = BigInt(m.incomeMinor);
    const spending = absMinor(BigInt(m.expensesMinor));
    return {
      // The year shows on the first month and at each January, so labels stay short
      // enough for every month to fit on a phone.
      label:
        index === 0 || m.month.endsWith("-01")
          ? formatShortYearMonth(m.month)
          : formatMonthName(m.month),
      month: m.month,
      income: Number(income),
      spending: Number(spending),
      incomeMinor: income,
      spendingMinor: spending,
      savingsMinor: BigInt(m.savingsMinor),
      empty: m.rowCount === 0,
    };
  });
  const missing = points.filter((p) => p.empty);
  const ticks = niceTicks(
    maxBigInt(0n, ...points.flatMap((p) => [p.incomeMinor, p.spendingMinor])),
  );

  const chart = (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={points}
        margin={{ top: 8, right: 4, bottom: 0, left: 4 }}
        barGap={2}
        barCategoryGap="28%"
        // The frame hides the drawing from assistive technology and offers the table,
        // so the chart itself must not take keyboard focus.
        accessibilityLayer={false}
      >
        <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={{ stroke: "var(--chart-grid)" }}
          tick={{ fill: "var(--fg-muted)", fontSize: 12 }}
        />
        <YAxis
          width={64}
          tickLine={false}
          axisLine={false}
          tick={{ fill: "var(--fg-muted)", fontSize: 12 }}
          domain={[0, Number(ticks.at(-1)!)]}
          ticks={ticks.map(Number)}
          interval={0}
          tickFormatter={(value: number) => formatCompactMoney(BigInt(Math.round(value)), currency)}
        />
        <Tooltip
          cursor={{ fill: "var(--accent-soft)" }}
          content={(props) => (
            <TrendTooltip active={props.active} payload={props.payload} currency={currency} />
          )}
        />
        <Bar
          dataKey="income"
          name="Money in"
          fill="var(--series-income)"
          radius={[4, 4, 0, 0]}
          maxBarSize={24}
          isAnimationActive={false}
        />
        <Bar
          dataKey="spending"
          name="Money out"
          fill="var(--series-spend)"
          radius={[4, 4, 0, 0]}
          maxBarSize={24}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  );

  const table = (
    <DataTable<Point>
      caption="Money in, money out and net cash flow by month"
      captionHidden
      dense
      rows={points}
      rowKey={(p) => p.month}
      columns={[
        { key: "month", header: "Month", rowHeader: true, cell: (p) => formatYearMonth(p.month) },
        {
          key: "in",
          header: `Money in (${currency})`,
          align: "end",
          cell: (p) =>
            p.empty ? (
              <span className="muted">No data</span>
            ) : (
              <Money minor={p.incomeMinor} currency={currency} />
            ),
        },
        {
          key: "out",
          header: `Money out (${currency})`,
          align: "end",
          cell: (p) =>
            p.empty ? (
              <span className="muted">No data</span>
            ) : (
              <Money minor={p.spendingMinor} currency={currency} />
            ),
        },
        {
          key: "net",
          header: `Net (${currency})`,
          align: "end",
          cell: (p) =>
            p.empty ? (
              <span className="muted">No data</span>
            ) : (
              <Money minor={p.savingsMinor} currency={currency} signed tone />
            ),
        },
      ]}
    />
  );

  return (
    <ChartFrame
      title="Money in and out"
      unit={`${currency}, last six months, transfers between your accounts left out`}
      headingLevel={2}
      legend={[
        { label: "Money in", color: "var(--series-income)" },
        { label: "Money out", color: "var(--series-spend)" },
      ]}
      chart={chart}
      table={table}
      synthetic={synthetic}
      missingNote={
        missing.length > 0
          ? `No transactions imported for ${missing.map((p) => formatYearMonth(p.month)).join(", ")}.`
          : undefined
      }
    />
  );
}

function TrendTooltip({
  active,
  payload,
  currency,
}: {
  active?: boolean;
  payload?: readonly { payload?: unknown }[];
  currency: string;
}) {
  const point = payload?.[0]?.payload as Point | undefined;
  if (!active || !point) return null;
  return (
    <div className="chart-tooltip">
      <p className="chart-tooltip__title">{formatYearMonth(point.month)}</p>
      {point.empty ? (
        <p className="muted">No transactions imported</p>
      ) : (
        <dl>
          <div>
            <dt>
              <span
                className="chart-tooltip__key"
                style={{ background: "var(--series-income)" }}
                aria-hidden="true"
              />
              Money in
            </dt>
            <dd>{formatMoney(point.incomeMinor, { currency })}</dd>
          </div>
          <div>
            <dt>
              <span
                className="chart-tooltip__key"
                style={{ background: "var(--series-spend)" }}
                aria-hidden="true"
              />
              Money out
            </dt>
            <dd>{formatMoney(point.spendingMinor, { currency })}</dd>
          </div>
          <div>
            <dt>Net</dt>
            <dd>{formatMoney(point.savingsMinor, { currency, signDisplay: "exceptZero" })}</dd>
          </div>
        </dl>
      )}
    </div>
  );
}
