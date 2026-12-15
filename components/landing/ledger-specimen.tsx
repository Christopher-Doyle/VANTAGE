import { Money } from "@/components/ui/money";

const ROWS = [
  { date: "01 Nov", label: "Salary — Kestrel Logistics", minor: 3_450_000n },
  { date: "02 Nov", label: "Rent — Willowbrook Lettings", minor: -1_150_000n },
  { date: "05 Nov", label: "Groceries — FreshCo Market", minor: -142_385n },
  { date: "09 Nov", label: "Fuel — Meridian Fuels", minor: -85_000n },
  { date: "12 Nov", label: "Mobile data — Skylink", minor: -29_900n },
];

/**
 * Static, clearly labelled illustration of a ledger excerpt. All names and figures are
 * invented and hard-coded; nothing here is read from any database.
 */
export function LedgerSpecimen() {
  return (
    <figure
      className="specimen"
      aria-label="Illustration of a ledger excerpt with invented figures"
    >
      <div className="specimen__head">
        <span className="specimen__account">Everyday account</span>
        <span className="badge" data-tone="synthetic">
          Illustration
        </span>
      </div>
      <p className="specimen__label">Net cash flow, November</p>
      <p className="specimen__figure">
        <span className="specimen__symbol">R</span>
        <span>20 427</span>
        <span className="specimen__cents">,15</span>
      </p>
      <ol className="specimen__rows">
        {ROWS.map((row) => (
          <li key={row.label}>
            <span className="specimen__date">{row.date}</span>
            <span className="specimen__desc">{row.label}</span>
            <Money minor={row.minor} tone signed />
          </li>
        ))}
      </ol>
      <figcaption className="specimen__caption">Invented merchants and amounts.</figcaption>
    </figure>
  );
}
