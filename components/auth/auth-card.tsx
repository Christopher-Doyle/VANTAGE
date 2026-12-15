import Link from "next/link";
import type { ReactNode } from "react";
import { Brand } from "@/components/shell/brand";

export function AuthCard({
  title,
  lede,
  children,
  footer,
}: {
  title: string;
  lede: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <main className="auth-page aurora">
      <div className="auth-card">
        <Link href="/" className="auth-card__brand" aria-label="Vantage home">
          <Brand />
        </Link>
        <h1 className="auth-card__title">{title}</h1>
        <p className="auth-card__lede">{lede}</p>
        {children}
        {footer && <div className="auth-card__footer">{footer}</div>}
      </div>
    </main>
  );
}
