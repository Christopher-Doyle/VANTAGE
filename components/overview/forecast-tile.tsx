import { Info } from "lucide-react";
import Link from "next/link";
import { FanChart } from "@/components/forecast/fan-chart";
import type { ForecastResponseJson } from "@/components/forecast/types";
import { formatIsoDate } from "@/lib/domain/dates";
import { MIN_HISTORY_DAYS } from "@/lib/domain/forecast";

/** The next 30 days for the active account, with the way to the full forecast. */
export function ForecastTile({
  response,
  synthetic,
  span = 7,
}: {
  response: ForecastResponseJson;
  synthetic: boolean;
  span?: 7 | 12;
}) {
  const { account, result } = response;
  return (
    <section className="tile forecast-tile" data-span={span} aria-label="Forecast, next 30 days">
      <div className="forecast-tile__head">
        <p className="projection-label">
          <Info size={16} strokeWidth={1.75} aria-hidden="true" />
          Projection, not a prediction
        </p>
        <Link className="tile__link" href="/forecast">
          Open forecast
        </Link>
      </div>
      {result.kind === "forecast" ? (
        <FanChart
          compact
          asOf={result.asOf}
          startBalanceMinor={result.startBalanceMinor}
          series={result.series}
          currency={account.currency}
          title="Next 30 days"
          unit={`${account.label} balance, ${account.currency}, after ${formatIsoDate(result.asOf)}`}
          synthetic={synthetic}
        />
      ) : (
        <div className="forecast-tile__empty">
          <h2 className="tile__title">Next 30 days</h2>
          <p className="muted">
            {result.reason === "no_history"
              ? `A projection appears here once ${account.label} has ${MIN_HISTORY_DAYS} days of history.`
              : `A projection needs ${MIN_HISTORY_DAYS} days of history; ${account.label} has ${result.daysOfHistory} so far.`}
          </p>
        </div>
      )}
    </section>
  );
}
