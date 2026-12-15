import type { ReactNode } from "react";

/** Bento tile. `span` maps to the 12-column dashboard grid. */
export function Tile({
  title,
  description,
  action,
  span = 4,
  rows,
  children,
  className,
  as: Tag = "section",
  labelledBy,
}: {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  span?: 3 | 4 | 5 | 6 | 7 | 8 | 12;
  rows?: 1 | 2;
  children: ReactNode;
  className?: string;
  as?: "section" | "article" | "div";
  labelledBy?: string;
}) {
  return (
    <Tag
      className={["tile", className].filter(Boolean).join(" ")}
      data-span={span}
      data-rows={rows}
      aria-labelledby={labelledBy}
    >
      {(title || action) && (
        <header className="tile__header">
          <div>
            {title && (
              <h2 className="tile__title" id={labelledBy}>
                {title}
              </h2>
            )}
            {description && <p className="tile__description">{description}</p>}
          </div>
          {action && <div className="tile__action">{action}</div>}
        </header>
      )}
      {children}
    </Tag>
  );
}
