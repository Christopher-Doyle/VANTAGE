import type { ReactNode } from "react";

type Tone = "neutral" | "accent" | "success" | "warning" | "danger" | "synthetic";

/** Status pill. Always carries text (and usually an icon), never colour alone. */
export function Badge({
  tone = "neutral",
  icon,
  children,
  className,
}: {
  tone?: Tone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={["badge", className].filter(Boolean).join(" ")} data-tone={tone}>
      {icon}
      {children}
    </span>
  );
}
