"use client";

import { useId } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartFrame } from "@/components/charts/chart-frame";
import { DataTable } from "@/components/ui/data-table";
import { Money } from "@/components/ui/money";
import { formatDayMonth, formatIsoDate } from "@/lib/domain/dates";
import { formatCompactMoney, formatMoney, maxBigInt, minBigInt } from "@/lib/domain/money";
import { niceRange } from "@/lib/domain/scale";
import { NoValue } from "@/components/ui/no-value";
import type { ForecastPointJson } from "./types";

type Point = {
  date: string;
  median: number;
  band: [number, number];
  medianMinor: bigint;
  lowMinor: bigint;
  highMinor: bigint;
  scheduledMinor: bigint;
  start: boolean;
};

/** Evenly spaced date ticks, always including the first and last day. */
function dateTicks(points: Point[], count: number): string[] {
  if (points.length <= count) return points.map((p) => p.date);
  const step = (points.length - 1) / (count - 1);
  return Array.from({ length: count }, (_, i) => points[Math.round(i * step)]!.date);
}

/**
 * Projected balance as a fan: the median line with the range of observed months around it.
 * The band lightens as it widens, so the eye reads the later days as less certain.
 */
export function FanChart({
  asOf,
  startBalanceMinor,
  series,
  currency,
  title,
  unit,
  synthetic,
  missingNote,
  compact = false,
  headingLevel = 2,
}: {
  asOf: string;
  startBalanceMinor: string;
  series: ForecastPointJson[];
  currency: string;
  title: string;
  unit: string;
  synthetic: boolean;
  missingNote?: string | undefined;
  compact?: boolean;
  headingLevel?: 2 | 3;
}) {
  const gradientId = `fan-${useId().replace(/:/g, "")}`;
  const start = BigInt(startBalanceMinor);
  const points: Point[] = [
    {
      date: asOf,
      median: Number(start),
      band: [Number(start), Number(start)],
      medianMinor: start,
      lowMinor: start,
      highMinor: start,
      scheduledMinor: 0n,
      start: true,
    },
    ...series.map((p) => {
      const low = BigInt(p.lowMinor);
      const high = BigInt(p.highMinor);
      const median = BigInt(p.medianMinor);
      return {
        date: p.date,
        median: Number(median),
        band: [Number(low), Number(high)] as [number, number],
        medianMinor: median,
        lowMinor: low,
        highMinor: high,
        scheduledMinor: BigInt(p.scheduledMinor),
        start: false,
      };
    }),
  ];
  const ticks = niceRange(
    minBigInt(...points.map((p) => p.lowMinor)),
    maxBigInt(...points.map((p) => p.highMinor)),
    compact ? 3 : 4,
  );
  const crossesZero = ticks[0]! < 0n && ticks.at(-1)! > 0n;

  const chart = (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart
        data={points}
        margin={{ top: 8, right: 24, bottom: 4, left: 4 }}
        accessibilityLayer={false}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" x2="1" y1="0" y2="0">
            <stop
              offset="0%"
              stopColor="color-mix(in oklch, var(--series-income) 42%, transparent)"
            />
            <stop
              offset="100%"
              stopColor="color-mix(in oklch, var(--series-income) 30%, transparent)"
            />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
        <XAxis
          dataKey="date"
          ticks={dateTicks(points, compact ? 3 : 5)}
          interval={0}
          tickMargin={8}
          tickFormatter={(value: string) => formatDayMonth(value)}
          tickLine={false}
          axisLine={{ stroke: "var(--chart-grid)" }}
          tick={{ fill: "var(--fg-muted)", fontSize: 12 }}
        />
        <YAxis
          width={compact ? 56 : 64}
          domain={[Number(ticks[0]!), Number(ticks.at(-1)!)]}
          ticks={ticks.map(Number)}
          interval={0}
          tickFormatter={(value: number) => formatCompactMoney(BigInt(Math.round(value)), currency)}
          tickLine={false}
          axisLine={false}
          tick={{ fill: "var(--fg-muted)", fontSize: 12 }}
        />
        {crossesZero && <ReferenceLine y={0} stroke="var(--fg-subtle)" strokeDasharray="4 4" />}
        <Area
          dataKey="band"
          type="linear"
          // Thin edges mark where the observed range ends, so the band never reads as a shadow.
          stroke="color-mix(in oklch, var(--series-income) 55%, transparent)"
          strokeWidth={1}
          fill={`url(#${gradientId})`}
          isAnimationActive={false}
          activeDot={false}
        />
        <Line
          dataKey="median"
          type="linear"
          stroke="var(--series-income)"
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4, stroke: "var(--surface-1)", strokeWidth: 2 }}
          isAnimationActive={false}
        />
        <Tooltip
          cursor={{ stroke: "var(--border-strong)" }}
          content={(props) => (
            <FanTooltip active={props.active} payload={props.payload} currency={currency} />
          )}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );

  const table = (
    <DataTable<Point>
      caption={`${title}, projected balance by day in ${currency}`}
      captionHidden
      dense
      rows={points}
      rowKey={(p) => p.date}
      columns={[
        {
          key: "date",
          header: "Date",
          rowHeader: true,
          cell: (p) =>
            p.start ? `${formatIsoDate(p.date)} (latest balance)` : formatIsoDate(p.date),
        },
        {
          key: "median",
          header: `Median (${currency})`,
          align: "end",
          cell: (p) => <Money minor={p.medianMinor} currency={currency} />,
        },
        {
          key: "low",
          header: `Low (${currency})`,
          align: "end",
          cell: (p) => <Money minor={p.lowMinor} currency={currency} />,
        },
        {
          key: "high",
          header: `High (${currency})`,
          align: "end",
          cell: (p) => <Money minor={p.highMinor} currency={currency} />,
        },
        {
          key: "scheduled",
          header: `Scheduled (${currency})`,
          align: "end",
          cell: (p) =>
            p.scheduledMinor === 0n ? (
              <NoValue />
            ) : (
              <Money minor={p.scheduledMinor} currency={currency} signed tone />
            ),
        },
      ]}
    />
  );

  return (
    <ChartFrame
      title={title}
      unit={unit}
      headingLevel={headingLevel}
      height={compact ? 160 : 300}
      legend={[
        { label: "Median projection", color: "var(--series-income)" },
        { label: "Range of observed months", color: "var(--series-income)", pattern: "band" },
      ]}
      chart={chart}
      table={table}
      synthetic={synthetic}
      missingNote={missingNote}
    />
  );
}

function FanTooltip({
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
      <p className="chart-tooltip__title">
        {formatIsoDate(point.date)}
        {point.start ? ", latest balance" : ""}
      </p>
      <dl>
        <div>
          <dt>
            <span
              className="chart-tooltip__key"
              style={{ background: "var(--series-income)" }}
              aria-hidden="true"
            />
            Median
          </dt>
          <dd>{formatMoney(point.medianMinor, { currency })}</dd>
        </div>
        {!point.start && (
          <div>
            <dt>Range</dt>
            <dd>
              {formatMoney(point.lowMinor, { currency })} to{" "}
              {formatMoney(point.highMinor, { currency })}
            </dd>
          </div>
        )}
        {point.scheduledMinor !== 0n && (
          <div>
            <dt>Scheduled</dt>
            <dd>{formatMoney(point.scheduledMinor, { currency, signDisplay: "exceptZero" })}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}
