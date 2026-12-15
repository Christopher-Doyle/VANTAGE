import { absMinor, formatMoney, moneyParts, type Minor } from "@/lib/domain/money";

type Props = {
  minor: Minor;
  currency?: string;
  /** Show "+" for positive values (income, deltas). */
  signed?: boolean;
  /** Tint income/expense. The sign is always present too, so colour is never the only cue. */
  tone?: boolean;
  className?: string;
};

function toneOf(minor: Minor) {
  return minor < 0n ? "negative" : minor > 0n ? "positive" : "zero";
}

/** Inline amount for tables and lists: tabular figures, true minus sign. */
export function Money({ minor, currency, signed = false, tone = false, className }: Props) {
  const p = moneyParts(minor, { currency, signDisplay: signed ? "exceptZero" : "auto" });
  const sign = p.sign === "-" ? "−" : p.sign;
  return (
    <span
      className={["money", className].filter(Boolean).join(" ")}
      data-tone={tone ? toneOf(minor) : undefined}
      data-numeric
    >
      {sign}
      {p.symbol}
      {" "}
      {p.integer}
      {p.decimal}
      {p.fraction}
    </span>
  );
}

/** Editorial hero figure: large serif digits with a small muted currency symbol. */
export function HeroFigure({ minor, currency, signed = false, tone = true, className }: Props) {
  const p = moneyParts(minor, { currency, signDisplay: signed ? "exceptZero" : "auto" });
  const sign = p.sign === "-" ? "−" : p.sign;
  // Spoken in the same words as every other amount, with the sign said aloud.
  const spoken = `${p.sign === "-" ? "minus " : p.sign === "+" ? "plus " : ""}${formatMoney(absMinor(minor), { currency })}`;
  return (
    <span
      className={["hero-figure", className].filter(Boolean).join(" ")}
      data-tone={tone ? toneOf(minor) : undefined}
      data-numeric
    >
      <span className="visually-hidden">{spoken}</span>
      <span aria-hidden="true">
        {sign && <span className="hero-figure__sign">{sign}</span>}
        <span className="hero-figure__symbol">{p.symbol}</span>
        <span className="hero-figure__integer">{p.integer}</span>
        <span className="hero-figure__fraction">
          {p.decimal}
          {p.fraction}
        </span>
      </span>
    </span>
  );
}
