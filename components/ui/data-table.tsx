import type { ReactNode } from "react";

export type Column<Row> = {
  key: string;
  header: ReactNode;
  cell: (row: Row) => ReactNode;
  align?: "start" | "end" | "center";
  /** Row header cells give screen readers context when navigating by cell. */
  rowHeader?: boolean;
  className?: string;
};

/**
 * Accessible table. On narrow screens the full table stays available through a
 * focusable horizontal-scroll region rather than hiding columns.
 */
export function DataTable<Row>({
  caption,
  captionHidden = false,
  columns,
  rows,
  rowKey,
  empty,
  footer,
  dense = false,
  label,
}: {
  caption: ReactNode;
  captionHidden?: boolean;
  columns: Column<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  empty?: ReactNode;
  footer?: ReactNode;
  dense?: boolean;
  label?: string;
}) {
  return (
    <div
      className="table-scroll"
      role="region"
      aria-label={label ?? (typeof caption === "string" ? caption : "Data table")}
      tabIndex={0}
    >
      <table className="data-table" data-dense={dense || undefined}>
        <caption className={captionHidden ? "visually-hidden" : "data-table__caption"}>
          {caption}
        </caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col" data-align={column.align ?? "start"}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="data-table__empty">
                {empty ?? "No rows to show."}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={rowKey(row)}>
                {columns.map((column) =>
                  column.rowHeader ? (
                    <th
                      key={column.key}
                      scope="row"
                      data-align={column.align ?? "start"}
                      className={column.className}
                    >
                      {column.cell(row)}
                    </th>
                  ) : (
                    <td
                      key={column.key}
                      data-align={column.align ?? "start"}
                      className={column.className}
                    >
                      {column.cell(row)}
                    </td>
                  ),
                )}
              </tr>
            ))
          )}
        </tbody>
        {footer && <tfoot>{footer}</tfoot>}
      </table>
    </div>
  );
}
