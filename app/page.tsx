import { FlaskConical, HardDrive, KeyRound, LockKeyhole, Trash2, WifiOff } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "@/components/shell/brand";
import { LedgerSpecimen } from "@/components/landing/ledger-specimen";

export const metadata: Metadata = {
  title: { absolute: "Vantage: a private cash-flow ledger" },
};

const PROMISES = [
  {
    icon: HardDrive,
    title: "Stays on this machine",
    body: "Statements are parsed and stored in a local PostgreSQL database. The app listens on 127.0.0.1 only.",
  },
  {
    icon: KeyRound,
    title: "No bank logins, ever",
    body: "You import CSV files you downloaded yourself. Vantage never asks for or stores banking credentials.",
  },
  {
    icon: WifiOff,
    title: "No telemetry",
    body: "No analytics, no third-party fonts or scripts, no background uploads. Nothing leaves your computer.",
  },
  {
    icon: Trash2,
    title: "Yours to take or erase",
    body: "Export everything as CSV or JSON at any time, or delete every record with one confirmed action.",
  },
];

export default function Landing() {
  return (
    <div className="landing">
      <header className="landing__bar">
        <Brand />
        <nav aria-label="Account" className="cluster">
          <Link href="/sign-in" className="btn btn--ghost btn--md">
            Sign in
          </Link>
        </nav>
      </header>

      <section className="landing__hero aurora" aria-labelledby="hero-title">
        <div className="landing__copy">
          <h1 id="hero-title" className="landing__title">
            See where your money went, and where it is heading.
          </h1>
          <p className="landing__lede">
            Vantage turns the CSV statements you already download into a clean ledger, honest
            budgets and a 90-day cash-flow projection that shows every assumption behind it.
          </p>
          <div className="cluster landing__actions">
            <a href="/demo" className="btn btn--primary btn--lg">
              <FlaskConical aria-hidden="true" />
              <span>Explore the synthetic demo</span>
            </a>
            <Link href="/sign-in" className="btn btn--secondary btn--lg">
              <LockKeyhole aria-hidden="true" />
              <span>Open my ledger</span>
            </Link>
          </div>
          <p className="landing__note">
            The demo uses a separate database of invented transactions. It cannot see your data.
          </p>
        </div>
        <LedgerSpecimen />
      </section>

      <section className="landing__promises" aria-labelledby="privacy-title">
        <h2 id="privacy-title">Privacy, stated plainly</h2>
        <ul className="promise-grid">
          {PROMISES.map(({ icon: Icon, title, body }) => (
            <li key={title} className="promise">
              <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
              <h3>{title}</h3>
              <p>{body}</p>
            </li>
          ))}
        </ul>
        <p className="landing__disclaimer">
          Vantage is a personal record-keeping tool. Projections are arithmetic on your own history,
          not predictions, and nothing here is financial advice.
        </p>
      </section>
    </div>
  );
}
