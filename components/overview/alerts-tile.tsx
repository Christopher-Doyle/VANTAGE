import { CircleAlert, Info, TriangleAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

export type Alert = {
  id: string;
  tone: "danger" | "warning" | "info";
  text: ReactNode;
  href?: string;
  action?: string;
};

const ICONS = { danger: CircleAlert, warning: TriangleAlert, info: Info } as const;

/** Things worth acting on this month, most serious first. */
export function AlertsTile({ alerts, span = 12 }: { alerts: Alert[]; span?: 4 | 12 }) {
  return (
    <section className="tile" data-span={span} aria-labelledby="alerts-title">
      <header className="tile__header">
        <div>
          <h2 className="tile__title" id="alerts-title">
            Needs attention
          </h2>
        </div>
      </header>
      {alerts.length === 0 ? (
        <p className="muted">Nothing needs attention this month.</p>
      ) : (
        <ul className="alert-list">
          {alerts.map((alert) => {
            const Icon = ICONS[alert.tone];
            return (
              <li key={alert.id} className="alert-item" data-tone={alert.tone}>
                <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
                <span className="alert-item__text">{alert.text}</span>
                {alert.href && alert.action && (
                  <Link className="tile__link" href={alert.href as never}>
                    {alert.action}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
