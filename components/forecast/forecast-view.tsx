"use client";

import { Info, Lock, Save } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CategoryOption } from "@/components/transactions/types";
import { Button } from "@/components/ui/button";
import { Money } from "@/components/ui/money";
import { api, ApiRequestError } from "@/lib/client/api";
import { formatIsoDate } from "@/lib/domain/dates";
import { AssumptionsPanel } from "./assumptions-panel";
import { FanChart } from "./fan-chart";
import { NoForecast } from "./no-forecast";
import { RecurringPanel } from "./recurring-panel";
import { EMPTY_SCENARIO, ScenarioPanel, type ScenarioState } from "./scenario-panel";
import type { ForecastResponseJson, RecurringJson } from "./types";

function toScenario(s: ScenarioState) {
  return {
    incomePct: s.incomePct,
    expensesPct: s.expensesPct,
    categoryPct: Object.fromEntries(s.overrides.map((o) => [o.categoryId, o.pct])),
  };
}

const savedFormatter = new Intl.DateTimeFormat("en-ZA", {
  dateStyle: "medium",
  timeStyle: "short",
});

/**
 * The forecast screen: projected balance with its range, the what-if controls, every
 * assumption, and the recurring items that land on their dates. Moving a control
 * recomputes after a short pause; nothing is stored unless the owner saves.
 */
export function ForecastView({
  initial,
  categories,
  recurring,
  latestRun,
  readOnly,
  synthetic,
  today,
}: {
  initial: ForecastResponseJson;
  categories: CategoryOption[];
  recurring: RecurringJson[];
  latestRun: { createdAt: string } | null;
  readOnly: boolean;
  synthetic: boolean;
  today: string;
}) {
  const { account } = initial;
  const [horizon, setHorizon] = useState<30 | 60 | 90>(
    initial.result.kind === "forecast" ? initial.result.horizonDays : 30,
  );
  const [scenario, setScenario] = useState<ScenarioState>(EMPTY_SCENARIO);
  const [items, setItems] = useState(recurring);
  const [response, setResponse] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(latestRun);
  const [savedNow, setSavedNow] = useState(false);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const { data } = await api<ForecastResponseJson>("/api/forecasts", {
          method: "POST",
          body: { accountId: account.id, horizonDays: horizon, scenario: toScenario(scenario) },
          signal: controller.signal,
        });
        setResponse(data);
        setError(null);
        setSavedNow(false);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setError(err instanceof ApiRequestError ? err.message : "Could not update the projection.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [account.id, horizon, scenario, items]);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const { data } = await api<ForecastResponseJson>("/api/forecasts", {
        method: "POST",
        body: {
          accountId: account.id,
          horizonDays: horizon,
          scenario: toScenario(scenario),
          save: true,
        },
      });
      setResponse(data);
      setSaved(data.savedRun);
      setSavedNow(true);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Could not save the projection.");
    } finally {
      setSaving(false);
    }
  }

  const result = response.result;
  if (result.kind === "no_forecast") {
    return (
      <NoForecast
        reason={result.reason}
        daysOfHistory={result.daysOfHistory}
        asOf={result.asOf}
        accountLabel={account.label}
      />
    );
  }
  const currency = account.currency;
  const endDate = result.series.at(-1)!.date;
  const expenseCategories = categories.filter((c) => c.type === "expense");

  return (
    <div className="bento forecast">
      {readOnly && (
        <p className="notice bento__full" data-tone="info">
          <Lock size={16} strokeWidth={1.75} aria-hidden="true" />
          This projection uses the synthetic demo’s own history. Try the scenario controls; saving
          and recurring items are turned off.
        </p>
      )}

      <dl className="summary-strip bento__full" aria-label="Projection summary">
        <div>
          <dt>Balance on {formatIsoDate(endDate)}</dt>
          <dd>
            <Money minor={BigInt(result.end.medianMinor)} currency={currency} />
          </dd>
          <dd className="forecast__range">
            Range <Money minor={BigInt(result.end.lowMinor)} currency={currency} /> to{" "}
            <Money minor={BigInt(result.end.highMinor)} currency={currency} />
          </dd>
        </div>
        <div data-tone={BigInt(result.lowest.medianMinor) < 0n ? "danger" : undefined}>
          <dt>Lowest point, {formatIsoDate(result.lowest.date)}</dt>
          <dd>
            <Money minor={BigInt(result.lowest.medianMinor)} currency={currency} />
          </dd>
        </div>
        <div>
          <dt>Net per month, before recurring items</dt>
          <dd>
            <Money minor={BigInt(result.baselineMonthlyMinor)} currency={currency} signed />
          </dd>
        </div>
      </dl>

      <section
        className="tile forecast__chart"
        data-span="8"
        data-busy={loading || undefined}
        aria-label="Projected balance chart"
      >
        <p className="projection-label">
          <Info size={16} strokeWidth={1.75} aria-hidden="true" />
          Projection, not a prediction
        </p>
        <FanChart
          asOf={result.asOf}
          startBalanceMinor={result.startBalanceMinor}
          series={result.series}
          currency={currency}
          title="Projected balance"
          unit={`${account.label}, ${currency}, ${result.horizonDays} days after ${formatIsoDate(result.asOf)}`}
          synthetic={synthetic}
        />
        <p className="visually-hidden" role="status" aria-live="polite">
          {loading ? "Updating the projection" : ""}
        </p>
        {error && (
          <p className="notice" data-tone="danger" role="alert">
            {error}
          </p>
        )}
        {!readOnly && (
          <div className="forecast__save">
            <Button
              size="sm"
              icon={<Save size={16} strokeWidth={1.75} aria-hidden="true" />}
              loading={saving}
              disabled={loading}
              onClick={save}
            >
              Save this projection
            </Button>
            <p className="muted" role="status">
              {saved ? (
                <>
                  {savedNow ? "Saved" : "Last saved"}{" "}
                  <span suppressHydrationWarning>
                    {savedFormatter.format(new Date(saved.createdAt))}
                  </span>
                  . Saved projections keep their assumptions and are part of your data export.
                </>
              ) : (
                "Saving keeps this projection and its assumptions as a record in your data export."
              )}
            </p>
          </div>
        )}
      </section>

      <ScenarioPanel
        horizon={horizon}
        onHorizon={setHorizon}
        scenario={scenario}
        onScenario={setScenario}
        categories={expenseCategories}
      />

      <AssumptionsPanel
        assumptions={result.assumptions}
        warnings={result.warnings}
        observations={result.observations}
        currency={currency}
      />

      <RecurringPanel
        accountId={account.id}
        items={items}
        categories={categories}
        currency={currency}
        today={today}
        readOnly={readOnly}
        onChanged={setItems}
      />
    </div>
  );
}
