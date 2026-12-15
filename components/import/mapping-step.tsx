"use client";

import { CircleAlert, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/field";
import { formatIsoDate } from "@/lib/domain/dates";
import { formatMoney } from "@/lib/domain/money";
import {
  DATE_FORMATS,
  parseAmount,
  parseDate,
  type ColumnMapping,
  type DateFormat,
} from "@/lib/domain/statement";
import { DATE_FORMAT_LABELS } from "./messages";
import type { PreviewJson } from "./types";

type ColumnKey =
  | "dateColumn"
  | "descriptionColumn"
  | "amountColumn"
  | "debitColumn"
  | "creditColumn"
  | "referenceColumn";

function columnLabel(preview: PreviewJson, index: number): string {
  const name = preview.header?.[index]?.trim();
  return name ? `${name} (column ${index + 1})` : `Column ${index + 1}`;
}

function samples(preview: PreviewJson, index: number | null): string[] {
  if (index === null) return [];
  return preview.sample
    .map((row) => row[index] ?? "")
    .filter((value) => value.trim())
    .slice(0, 3);
}

/** Shows what the app reads from the chosen column, so mistakes are visible before preview. */
function SampleLine({
  values,
  interpret,
}: {
  values: string[];
  interpret?: (value: string) => string | null;
}) {
  if (values.length === 0) return <p className="mapping__sample">No values in the first rows.</p>;
  return (
    <ul className="mapping__sample" aria-label="Sample values">
      {values.map((value, i) => {
        const read = interpret ? interpret(value) : null;
        const failed = interpret && read === null;
        return (
          <li key={`${value}-${i}`} data-failed={failed || undefined}>
            <span className="mapping__raw">{value}</span>
            {interpret && (
              <span className="mapping__read">
                {failed ? (
                  <>
                    <CircleAlert size={12} strokeWidth={2} aria-hidden="true" /> can’t read
                  </>
                ) : (
                  <>reads as {read}</>
                )}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function MappingStep({
  preview,
  mapping,
  onChange,
  currency,
  onBack,
  onContinue,
  busy,
}: {
  preview: PreviewJson;
  mapping: ColumnMapping;
  onChange: (mapping: ColumnMapping) => void;
  currency: string;
  onBack: () => void;
  onContinue: () => void;
  busy: boolean;
}) {
  const width = Math.max(preview.header?.length ?? 0, ...preview.sample.map((r) => r.length));
  const columns = Array.from({ length: width }, (_, i) => i);
  const set = (patch: Partial<ColumnMapping>) => onChange({ ...mapping, ...patch });

  const readDate = (value: string) => {
    const iso = parseDate(value, mapping.dateFormat);
    return iso ? formatIsoDate(iso) : null;
  };
  const readAmount = (sign: 1n | -1n) => (value: string) => {
    const minor = parseAmount(value, mapping.decimalSeparator);
    if (minor === null) return null;
    const signed = sign === -1n ? -(minor < 0n ? -minor : minor) : minor;
    return formatMoney(mapping.invertSign ? -signed : signed, { currency }).replace("-", "\u2212");
  };

  const columnSelect = (key: ColumnKey, label: string, optional = false, hint?: string) => (
    <Field label={label} hint={hint}>
      {(props) => (
        <Select
          {...props}
          value={mapping[key] === null ? "" : String(mapping[key])}
          onChange={(event) =>
            set({
              [key]: event.target.value === "" ? null : Number(event.target.value),
            } as Partial<ColumnMapping>)
          }
        >
          {optional && <option value="">Not used</option>}
          {columns.map((i) => (
            <option key={i} value={i}>
              {columnLabel(preview, i)}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );

  return (
    <div className="stack">
      <p className="wizard__lede">
        We matched the columns automatically. Check how the sample values read next to each choice,
        and change anything that reads wrongly.
      </p>
      {preview.mappingSource === "previous_import" && (
        <p className="notice" data-tone="info" role="status">
          <History size={18} strokeWidth={1.75} aria-hidden="true" />
          This file has the same layout as one you imported before, so we reused the mapping you
          confirmed then.
        </p>
      )}
      {preview.mappingSource !== "previous_import" && preview.suggestion.unresolved.length > 0 && (
        <p className="notice" data-tone="warning" role="status">
          We could not find the {preview.suggestion.unresolved.join(", ")} column
          {preview.suggestion.unresolved.length === 1 ? "" : "s"} on our own. Choose{" "}
          {preview.suggestion.unresolved.length === 1 ? "it" : "them"} below.
        </p>
      )}

      <label className="checkbox">
        <input
          type="checkbox"
          checked={mapping.hasHeader}
          onChange={(event) => set({ hasHeader: event.target.checked })}
        />
        <span>The first row contains column names</span>
      </label>

      <div className="mapping">
        <div className="mapping__row">
          {columnSelect("dateColumn", "Date")}
          <SampleLine values={samples(preview, mapping.dateColumn)} interpret={readDate} />
        </div>
        <div className="mapping__row">
          <Field
            label="Date format"
            hint={
              preview.suggestion.dateAlternatives.length > 0
                ? "Some dates could be read either way. Check the samples."
                : undefined
            }
          >
            {(props) => (
              <Select
                {...props}
                value={mapping.dateFormat}
                onChange={(event) => set({ dateFormat: event.target.value as DateFormat })}
              >
                {DATE_FORMATS.map((format) => (
                  <option key={format} value={format}>
                    {DATE_FORMAT_LABELS[format]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <span aria-hidden="true" />
        </div>
        <div className="mapping__row">
          {columnSelect("descriptionColumn", "Description")}
          <SampleLine values={samples(preview, mapping.descriptionColumn)} />
        </div>

        <fieldset className="mapping__fieldset">
          <legend>How amounts are laid out</legend>
          <div className="segmented">
            <label>
              <input
                type="radio"
                name="amountMode"
                checked={mapping.amountMode === "signed"}
                onChange={() =>
                  set({
                    amountMode: "signed",
                    amountColumn: mapping.amountColumn ?? mapping.debitColumn ?? 0,
                  })
                }
              />
              <span>One amount column</span>
            </label>
            <label>
              <input
                type="radio"
                name="amountMode"
                checked={mapping.amountMode === "debit_credit"}
                onChange={() =>
                  set({
                    amountMode: "debit_credit",
                    debitColumn: mapping.debitColumn ?? mapping.amountColumn ?? 0,
                    creditColumn: mapping.creditColumn ?? mapping.amountColumn ?? 0,
                  })
                }
              />
              <span>Separate money out and money in</span>
            </label>
          </div>
        </fieldset>

        {mapping.amountMode === "signed" ? (
          <div className="mapping__row">
            {columnSelect("amountColumn", "Amount", false, "Spending should read as negative.")}
            <SampleLine
              values={samples(preview, mapping.amountColumn)}
              interpret={readAmount(1n)}
            />
          </div>
        ) : (
          <>
            <div className="mapping__row">
              {columnSelect("debitColumn", "Money out")}
              <SampleLine
                values={samples(preview, mapping.debitColumn)}
                interpret={readAmount(-1n)}
              />
            </div>
            <div className="mapping__row">
              {columnSelect("creditColumn", "Money in")}
              <SampleLine
                values={samples(preview, mapping.creditColumn)}
                interpret={readAmount(1n)}
              />
            </div>
          </>
        )}

        <div className="mapping__row">
          <Field label="Decimal separator">
            {(props) => (
              <Select
                {...props}
                value={mapping.decimalSeparator}
                onChange={(event) => set({ decimalSeparator: event.target.value as "." | "," })}
              >
                <option value=".">Dot: 1 234.56</option>
                <option value=",">Comma: 1 234,56</option>
              </Select>
            )}
          </Field>
          <label className="checkbox mapping__invert">
            <input
              type="checkbox"
              checked={mapping.invertSign}
              onChange={(event) => set({ invertSign: event.target.checked })}
            />
            <span>Flip signs (my bank shows spending as positive)</span>
          </label>
        </div>

        <div className="mapping__row">
          {columnSelect(
            "referenceColumn",
            "Reference",
            true,
            "Optional. Helps tell identical rows apart.",
          )}
          <SampleLine values={samples(preview, mapping.referenceColumn)} />
        </div>
      </div>

      <div className="wizard__actions">
        <Button variant="ghost" onClick={onBack}>
          Back
        </Button>
        <Button variant="primary" onClick={onContinue} loading={busy}>
          Preview rows
        </Button>
      </div>
    </div>
  );
}
