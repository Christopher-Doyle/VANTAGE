/** Wordmark: a ledger-rule monogram and the name set in the display face. */
export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="brand">
      <svg className="brand__mark" viewBox="0 0 28 28" aria-hidden="true">
        <rect
          x="1"
          y="1"
          width="26"
          height="26"
          rx="8"
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.35"
        />
        <path
          d="M8 9 L14 20 L20 9"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M8 22.5 H20" stroke="var(--accent-text)" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      {!compact && <span className="brand__name">Vantage</span>}
    </span>
  );
}
