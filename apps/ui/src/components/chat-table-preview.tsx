import { useMemo } from "react";
import { MAX_COLS, MAX_ROWS, parseDelimited } from "@/lib/delimited";

const NUMBER_CELL = /^[-+(]?(?:Rp|[$€£¥])?\s?[\d.,\s]+[%)]?$/;
const fmt = (n: number) => n.toLocaleString("en-US");

/** Viewer CSV/TSV (34.10b): tabel baca-saja, sel SELALU teks polos (rumus tidak dievaluasi), dipotong 200 baris x 50 kolom. `text` undefined = berkas terlalu besar. */
export function ChatTablePreview({ text, name }: { text: string | undefined; name: string }) {
  const table = useMemo(() => (text === undefined ? null : parseDelimited(text, name)), [text, name]);
  if (!table) {
    return <p role="alert" className="p-6 text-center text-body text-muted-foreground">This file is too large to show as a table. Download it or open it in an app.</p>;
  }
  if (table.header.length === 0) {
    return <p className="p-6 text-center text-body text-muted-foreground">There is no data to show.</p>;
  }
  const numeric = table.header.map((_, c) => table.rows.length > 0 && table.rows.every((r) => !r[c] || NUMBER_CELL.test(r[c])));
  const cut = table.totalRows > table.shownRows || table.totalCols > table.shownCols;
  return (
    <div data-table-preview="" className="flex h-full min-h-0 flex-col rounded-lg border-hairline bg-background">
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-left text-callout">
          <thead>
            <tr>
              {table.header.map((cell, index) => (
                <th key={index} className={`sticky top-0 z-(--z-raised) min-w-28 whitespace-nowrap border-t-[0.5px] border-border bg-background px-3.5 py-[7px] text-footnote font-semibold text-muted-foreground ${numeric[index] ? "text-right" : ""}`}>
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="align-top hover:bg-surface">
                {table.header.map((_, cellIndex) => (
                  <td key={cellIndex} className={`min-w-28 whitespace-pre-wrap break-words border-t-[0.5px] border-border px-3.5 py-[7px] ${numeric[cellIndex] ? "text-right tabular-nums" : ""}`}>
                    {row[cellIndex] ?? ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="shrink-0 border-t-[0.5px] border-border px-3.5 py-2.5 text-footnote text-muted-foreground">
        {cut
          ? `Showing the first ${fmt(Math.min(table.shownRows, MAX_ROWS))} of ${fmt(table.totalRows)} rows and ${fmt(Math.min(table.shownCols, MAX_COLS))} of ${fmt(table.totalCols)} columns. Cells are plain text; formulas are never evaluated.`
          : `${fmt(table.totalRows)} rows × ${fmt(table.totalCols)} columns. Cells are plain text; formulas are never evaluated.`}
      </p>
    </div>
  );
}
