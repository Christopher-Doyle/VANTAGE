import { Download, ShieldCheck } from "lucide-react";
import { Money } from "@/components/ui/money";
import { DataTable } from "@/components/ui/data-table";
import { formatIsoDate } from "@/lib/domain/dates";

export type AccountRow = {
  id: string;
  label: string;
  currencyCode: string;
  openingBalanceMinor: string;
  transactions: number;
  firstPosted: string | null;
  lastPosted: string | null;
};

export function AccountsSection({ accounts }: { accounts: AccountRow[] }) {
  return (
    <section className="settings-section" aria-labelledby="accounts-title">
      <header className="settings-section__header">
        <div>
          <h2 id="accounts-title" className="section-title">
            Accounts
          </h2>
          <p className="muted settings-section__lede">
            Each account keeps its own ledger and currency. Totals add up accounts in the first
            account’s currency.
          </p>
        </div>
      </header>
      <DataTable<AccountRow>
        caption="Accounts"
        captionHidden
        rows={accounts}
        rowKey={(a) => a.id}
        columns={[
          { key: "label", header: "Account", rowHeader: true, cell: (a) => a.label },
          { key: "currency", header: "Currency", cell: (a) => a.currencyCode },
          {
            key: "opening",
            header: "Opening balance",
            align: "end",
            cell: (a) => <Money minor={BigInt(a.openingBalanceMinor)} currency={a.currencyCode} />,
          },
          {
            key: "transactions",
            header: "Transactions",
            align: "end",
            cell: (a) => a.transactions.toLocaleString("en-ZA"),
          },
          {
            key: "range",
            header: "History",
            cell: (a) =>
              a.firstPosted && a.lastPosted ? (
                `${formatIsoDate(a.firstPosted)} to ${formatIsoDate(a.lastPosted)}`
              ) : (
                <span className="muted">Nothing imported yet</span>
              ),
          },
        ]}
      />
    </section>
  );
}

export function ExportSection({ synthetic }: { synthetic: boolean }) {
  return (
    <section className="settings-section" aria-labelledby="export-title">
      <header className="settings-section__header">
        <div>
          <h2 id="export-title" className="section-title">
            Export your data
          </h2>
          <p className="muted settings-section__lede">
            {synthetic
              ? "Download the synthetic demo data in the same formats your own data would use."
              : "Download a copy of everything Vantage stores for you. The file is made on this computer and saved by your browser; nothing is sent anywhere else."}
          </p>
        </div>
      </header>
      <ul className="export-options">
        <li>
          <a className="btn btn--secondary btn--md" href="/api/export?format=json" download>
            <Download size={18} strokeWidth={1.75} aria-hidden="true" />
            <span>Download everything (JSON)</span>
          </a>
          <p className="muted">
            Accounts, transactions with splits, categories, budgets, rules, recurring items, saved
            projections, import records and your activity log. Amounts are whole cents.
          </p>
        </li>
        <li>
          <a className="btn btn--secondary btn--md" href="/api/export?format=csv" download>
            <Download size={18} strokeWidth={1.75} aria-hidden="true" />
            <span>Download transactions (CSV)</span>
          </a>
          <p className="muted">
            One row per split, ready for a spreadsheet. Cells that a spreadsheet could run as a
            formula are made safe.
          </p>
        </li>
      </ul>
    </section>
  );
}

const FACTS = [
  "Your data is kept in a PostgreSQL database on this computer. Vantage makes no calls to outside services, has no analytics and loads no fonts or scripts from elsewhere.",
  "Statement files are read in memory to import them and are never kept. An import record keeps only a fingerprint of the file and how its columns were read.",
  "Your password is stored only as an Argon2id hash. Sessions end after a period without use and when you sign out.",
  "The activity log records what changed and when, never amounts, descriptions or passwords.",
];

export function PrivacySection() {
  return (
    <section className="settings-section" aria-labelledby="privacy-title">
      <header className="settings-section__header">
        <div>
          <h2 id="privacy-title" className="section-title">
            Privacy
          </h2>
          <p className="muted settings-section__lede">What Vantage keeps, and where.</p>
        </div>
      </header>
      <ul className="privacy-facts">
        {FACTS.map((fact) => (
          <li key={fact}>
            <ShieldCheck size={18} strokeWidth={1.75} aria-hidden="true" />
            <span>{fact}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
