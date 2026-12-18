import type { ReactNode } from "react";

export function MetricTable({
  label,
  columns,
  rows,
}: {
  label: string;
  columns: readonly string[];
  rows: readonly { label: string; cells: readonly ReactNode[] }[];
}) {
  // These are static column positions and two players may share a display name.
  const headings = columns.map((text, index) => ({
    text,
    id: `${text}-${index}`,
  }));
  return (
    <section
      className="overflow-x-auto"
      aria-label={label}
      tabIndex={columns.length > 4 ? 0 : undefined}
    >
      <table
        className={`w-full border-collapse text-sm tabular-nums ${columns.length > 4 ? "min-w-[30rem]" : ""}`}
        aria-label={label}
      >
        <thead>
          <tr className="text-muted-foreground">
            {headings.map(({ text, id }, index) => (
              <th
                key={id}
                scope="col"
                className={
                  index === 0
                    ? "py-2 pr-2 text-left font-medium"
                    : "px-2 py-2 text-left font-medium"
                }
              >
                {text}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-t">
              <th scope="row" className="py-2 pr-2 text-left font-medium">
                {row.label}
              </th>
              {row.cells.map((cell, index) => (
                // Cells are keyed by their fixed column position.
                <td
                  key={headings[index + 1]?.id}
                  className="px-2 py-2 align-top"
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
