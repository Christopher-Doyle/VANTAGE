"use client";

import { Plus, RotateCcw, X } from "lucide-react";
import { useId, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import type { CategoryOption } from "@/components/transactions/types";

export const MAX_OVERRIDES = 10;

export type Override = { categoryId: string; pct: number };
export type ScenarioState = { incomePct: number; expensesPct: number; overrides: Override[] };
export const EMPTY_SCENARIO: ScenarioState = { incomePct: 0, expensesPct: 0, overrides: [] };

export function isEmptyScenario(s: ScenarioState) {
  return s.incomePct === 0 && s.expensesPct === 0 && s.overrides.length === 0;
}

function describe(pct: number) {
  if (pct === 0) return "No change";
  return `${Math.abs(pct)}% ${pct > 0 ? "more" : "less"}`;
}

function signed(pct: number) {
  return pct === 0 ? "0%" : `${pct > 0 ? "+" : "−"}${Math.abs(pct)}%`;
}

/** A whole-percent shift from -100 to 100 that says its value in words, not only a number. */
function PercentSlider({
  label,
  value,
  onChange,
  onRemove,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  onRemove?: () => void;
}) {
  const id = useId();
  return (
    <div className="percent-slider">
      <div className="percent-slider__head">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} className="percent-slider__value" data-zero={value === 0 || undefined}>
          {signed(value)}
        </output>
        {onRemove && (
          <button
            type="button"
            className="icon-button icon-button--small"
            aria-label={`Stop adjusting ${label}`}
            onClick={onRemove}
          >
            <X size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
      </div>
      <input
        id={id}
        type="range"
        min={-100}
        max={100}
        step={1}
        value={value}
        // Where the thumb sits, 0 to 1: the fill runs from the centre (no change) to here.
        style={{ "--frac": (value + 100) / 200 } as CSSProperties}
        aria-valuetext={`${label}: ${describe(value)}`}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}

/** Horizon and what-if shifts. Changes recompute the projection; nothing is saved. */
export function ScenarioPanel({
  horizon,
  onHorizon,
  scenario,
  onScenario,
  categories,
}: {
  horizon: 30 | 60 | 90;
  onHorizon: (value: 30 | 60 | 90) => void;
  scenario: ScenarioState;
  onScenario: (value: ScenarioState) => void;
  categories: CategoryOption[];
}) {
  const [adding, setAdding] = useState("");
  const used = new Set(scenario.overrides.map((o) => o.categoryId));
  const available = categories.filter((c) => !used.has(c.id));
  const name = (id: string) => categories.find((c) => c.id === id)?.name ?? "Category";

  return (
    <section className="tile scenario" data-span="4" aria-labelledby="scenario-title">
      <header className="tile__header">
        <div>
          <h2 className="tile__title" id="scenario-title">
            What if
          </h2>
          <p className="tile__description">Shift money in or out and see the projection move</p>
        </div>
        {/* Always present, so the header keeps its shape when the first shift is made. */}
        <Button
          size="sm"
          variant="ghost"
          icon={<RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />}
          disabled={isEmptyScenario(scenario)}
          onClick={() => onScenario(EMPTY_SCENARIO)}
        >
          Reset
        </Button>
      </header>

      <fieldset className="scenario__horizon">
        <legend>Look ahead</legend>
        <div className="segmented">
          {([30, 60, 90] as const).map((days) => (
            <label key={days}>
              <input
                type="radio"
                name="forecast-horizon"
                checked={horizon === days}
                onChange={() => onHorizon(days)}
              />
              <span>{days} days</span>
            </label>
          ))}
        </div>
      </fieldset>

      <PercentSlider
        label="Money in"
        value={scenario.incomePct}
        onChange={(incomePct) => onScenario({ ...scenario, incomePct })}
      />
      <PercentSlider
        label="All spending"
        value={scenario.expensesPct}
        onChange={(expensesPct) => onScenario({ ...scenario, expensesPct })}
      />
      {scenario.overrides.map((override) => (
        <PercentSlider
          key={override.categoryId}
          label={name(override.categoryId)}
          value={override.pct}
          onChange={(pct) =>
            onScenario({
              ...scenario,
              overrides: scenario.overrides.map((o) =>
                o.categoryId === override.categoryId ? { ...o, pct } : o,
              ),
            })
          }
          onRemove={() =>
            onScenario({
              ...scenario,
              overrides: scenario.overrides.filter((o) => o.categoryId !== override.categoryId),
            })
          }
        />
      ))}

      {scenario.overrides.length < MAX_OVERRIDES && available.length > 0 && (
        <div className="scenario__add">
          <Select
            aria-label="Spending category to adjust on its own"
            value={adding}
            onChange={(event) => setAdding(event.target.value)}
          >
            <option value="">Adjust one category…</option>
            {available.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Button
            size="sm"
            icon={<Plus size={16} strokeWidth={1.75} aria-hidden="true" />}
            disabled={!adding}
            onClick={() => {
              onScenario({
                ...scenario,
                overrides: [...scenario.overrides, { categoryId: adding, pct: 0 }],
              });
              setAdding("");
            }}
          >
            Add
          </Button>
        </div>
      )}
      <p className="muted scenario__hint">
        A category adjusted on its own ignores the All spending shift. Transfers are never shifted.
      </p>
    </section>
  );
}
