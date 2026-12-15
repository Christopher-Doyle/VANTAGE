import type { ReactNode } from "react";

export function PageHeader({
  title,
  lede,
  actions,
}: {
  title: string;
  lede?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div className="page-header__intro">
        <h1>{title}</h1>
        {lede && <p className="page-header__lede">{lede}</p>}
      </div>
      {actions && <div className="cluster">{actions}</div>}
    </header>
  );
}
