import type { CSSProperties, ReactNode } from "react";

export function Skeleton({
  width,
  height = 16,
  radius,
  className,
}: {
  width?: CSSProperties["width"];
  height?: CSSProperties["height"];
  radius?: CSSProperties["borderRadius"];
  className?: string;
}) {
  return (
    <span
      className={["skeleton", className].filter(Boolean).join(" ")}
      style={{ width, height, borderRadius: radius }}
      aria-hidden="true"
    />
  );
}

/** Announces loading to assistive technology while skeletons hold the layout. */
export function LoadingRegion({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="loading-region">
      <span className="visually-hidden">{label}</span>
      {children}
    </div>
  );
}
