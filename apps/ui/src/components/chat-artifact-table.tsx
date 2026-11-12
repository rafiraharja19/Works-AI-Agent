import { useId, useMemo, useState } from "react";
import {
  type ColumnDef,
  type SortingState,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Loader2, Search } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useI18n } from "@/lib/i18n";
import { assignAxes, formatAxisNumber, formatTooltipNumber, hasRightAxis } from "@/lib/chart-scale";
import { parseNumericCell } from "@/lib/parse-number";
import { SaveMenu } from "@/components/files/save-menu";
import { toCsv } from "@/lib/download-file";
import { fetchTableExport } from "@/lib/chat-sse";
import { UnstyledButton } from "@/components/ui/unstyled";

type TableArtifactData = {
  title: string;
  columns: string[];
  rows: string[][];
  chart?: { kind: string; x: string; series: string[] } | null;
};

function isTableArtifact(artifact: Record<string, unknown>): artifact is TableArtifactData {
  return (
    typeof artifact.title === "string" &&
    Array.isArray(artifact.columns) &&
    Array.isArray(artifact.rows) &&
    artifact.columns.every((column) => typeof column === "string") &&
    artifact.rows.every(
      (row) => Array.isArray(row) && row.every((cell) => typeof cell === "string"),
    )
  );
}

function isTableChart(chart: unknown): chart is NonNullable<TableArtifactData["chart"]> {
  if (typeof chart !== "object" || chart === null) return false;
  const value = chart as Record<string, unknown>;
  return (
    typeof value.kind === "string" &&
    typeof value.x === "string" &&
    Array.isArray(value.series) &&
    value.series.every((series) => typeof series === "string")
  );
}

const SERIES_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
const EMPTY_COLUMNS: string[] = [];
const EMPTY_ROWS: string[][] = [];
/** Tabel lebih panjang dari ini dilipat dengan "Show more" (K5), bukan gulir bersarang. */
export const TABLE_COLLAPSED_ROWS = 12;

/** sortingFn kustom: kalau KEDUA sel bisa dibaca sebagai angka (setelah
 * dikupas format di atas), bandingkan numerik -- bukan leksikografik
 * (yang salah urutkan "Rp 10.500.000" sebelum "Rp 3.799.000" karena "1" <
 * "3" per karakter). Kalau bukan, jatuh ke perbandingan teks biasa. */
function smartSortingFn(rowA: { getValue: (id: string) => unknown }, rowB: { getValue: (id: string) => unknown }, columnId: string) {
  const a = String(rowA.getValue(columnId) ?? "");
  const b = String(rowB.getValue(columnId) ?? "");
  const numA = parseNumericCell(a);
  const numB = parseNumericCell(b);
  if (numA !== null && numB !== null) return numA - numB;
  return a.localeCompare(b, "id");
}

export function ChatArtifactTable({ artifact }: { artifact: Record<string, unknown> }) {
  const { t, lang } = useI18n();
  const valid = isTableArtifact(artifact);
  const columns = valid ? artifact.columns : EMPTY_COLUMNS;
  const rows = valid ? artifact.rows : EMPTY_ROWS;
  const chart = valid && isTableChart(artifact.chart) ? artifact.chart : null;
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [expanded, setExpanded] = useState(false);
  const searchId = useId();

  const columnDefs = useMemo<ColumnDef<string[]>[]>(
    () =>
      columns.map((label, colIndex) => ({
        id: `col-${colIndex}`,
        header: label,
        accessorFn: (row: string[]) => row[colIndex] ?? "",
        sortingFn: smartSortingFn,
      })),
    [columns],
  );

  const table = useReactTable({
    data: rows,
    columns: columnDefs,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });
  const filteredRowCount = table.getFilteredRowModel().rows.length;

  const chartData = useMemo(() => {
    if (!chart || (chart.kind !== "bar" && chart.kind !== "line")) return null;
    const xIndex = columns.indexOf(chart.x);
    if (xIndex === -1) return null;
    const seriesIndexes = chart.series
      .map((name) => ({ name, index: columns.indexOf(name) }))
      .filter((entry) => entry.index !== -1);
    if (seriesIndexes.length === 0) return null;
    return rows.map((row) => {
      const point: Record<string, string | number> = { x: row[xIndex] ?? "" };
      for (const { name, index } of seriesIndexes) {
        point[name] = parseNumericCell(row[index] ?? "") ?? 0;
      }
      return point;
    });
  }, [chart, columns, rows]);

  const axisSides = useMemo(
    () => (chartData && chart ? assignAxes(chartData, chart.series) : {}),
    [chartData, chart],
  );
  const rightAxis = hasRightAxis(axisSides);
  const allRows = table.getRowModel().rows;
  // Saat mencari, semua baris yang cocok tampil; lipatan hanya untuk tampilan awal.
  const foldable = !globalFilter && allRows.length > TABLE_COLLAPSED_ROWS;
  const visibleRows = foldable && !expanded ? allRows.slice(0, TABLE_COLLAPSED_ROWS) : allRows;

  if (!valid) {
    return <p className="text-footnote text-muted-foreground">{t("bot.artifactInvalid")}</p>;
  }

  const csvBlob = async () =>
    new Blob([toCsv(columns, rows)], { type: "text/csv;charset=utf-8;" });
  const xlsxBlob = () => fetchTableExport({ title: artifact.title, columns, rows });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {rows.length > 1 ? (
          <div className="relative">
            <label htmlFor={searchId} className="sr-only">
              {t("bot.artifactTableSearchLabel")}
            </label>
            <Search
              className="pointer-events-none absolute left-2 top-1/2 icon-sm -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              id={searchId}
              type="search"
              value={globalFilter}
              onChange={(event) => setGlobalFilter(event.target.value)}
              placeholder={t("bot.artifactTableSearchPlaceholder")}
              className="w-40 rounded-lg border border-border bg-surface py-1 pl-7 pr-2 text-footnote text-foreground placeholder:text-muted-foreground focus:border-accent sm:w-56"
            />
          </div>
        ) : (
          <span />
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <SaveMenu getBlob={csvBlob} name={`${artifact.title}.csv`}>
            {() => (
              <UnstyledButton
                type="button"
                className="flex min-h-8 items-center gap-1.5 rounded-lg border border-border px-2 py-1 text-footnote text-muted-foreground transition-colors hover:border-accent hover:text-foreground disabled:cursor-default disabled:opacity-50"
              >
                <Download className="icon-sm" aria-hidden="true" />
                {t("bot.artifactSaveAs", { format: "CSV" })}
              </UnstyledButton>
            )}
          </SaveMenu>
          <SaveMenu getBlob={xlsxBlob} name={`${artifact.title}.xlsx`}>
            {({ busy }) => (
              <UnstyledButton
                type="button"
                className="flex min-h-8 items-center gap-1.5 rounded-lg border border-border px-2 py-1 text-footnote text-muted-foreground transition-colors hover:border-accent hover:text-foreground disabled:cursor-default disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="icon-sm animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="icon-sm" aria-hidden="true" />
                )}
                {t("bot.artifactSaveAs", { format: "Excel" })}
              </UnstyledButton>
            )}
          </SaveMenu>
        </div>
      </div>
      {globalFilter && (
        <p className="text-footnote text-muted-foreground" aria-live="polite">
          {t("bot.artifactTableFilteredRows", { filtered: filteredRowCount, total: rows.length })}
        </p>
      )}
      {chartData && chart && (
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            {chart.kind === "bar" ? (
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                <XAxis dataKey="x" tick={{ fill: "var(--chart-axis)", fontSize: 12 }} />
                <YAxis yAxisId="left" tick={{ fill: "var(--chart-axis)", fontSize: 12 }} tickFormatter={(value) => formatAxisNumber(value, lang)} width={56} />
                {rightAxis && (
                  <YAxis yAxisId="right" orientation="right" tick={{ fill: "var(--chart-axis)", fontSize: 12 }} tickFormatter={(value) => formatAxisNumber(value, lang)} width={48} />
                )}
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    background: "var(--color-card)",
                    border: "1px solid var(--color-border)",
                    fontSize: 12,
                  }}
                  formatter={(value) => formatTooltipNumber(value, lang)}
                />
                {chart.series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
                {chart.series.map((name, index) => (
                  <Bar
                    key={name}
                    yAxisId={axisSides[name] ?? "left"}
                    dataKey={name}
                    fill={SERIES_COLORS[index % SERIES_COLORS.length]}
                    radius={[4, 4, 0, 0]}
                  />
                ))}
              </BarChart>
            ) : (
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                <XAxis dataKey="x" tick={{ fill: "var(--chart-axis)", fontSize: 12 }} />
                <YAxis yAxisId="left" tick={{ fill: "var(--chart-axis)", fontSize: 12 }} tickFormatter={(value) => formatAxisNumber(value, lang)} width={56} />
                {rightAxis && (
                  <YAxis yAxisId="right" orientation="right" tick={{ fill: "var(--chart-axis)", fontSize: 12 }} tickFormatter={(value) => formatAxisNumber(value, lang)} width={48} />
                )}
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    background: "var(--color-card)",
                    border: "1px solid var(--color-border)",
                    fontSize: 12,
                  }}
                  formatter={(value) => formatTooltipNumber(value, lang)}
                />
                {chart.series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
                {chart.series.map((name, index) => (
                  <Line
                    key={name}
                    yAxisId={axisSides[name] ?? "left"}
                    type="monotone"
                    dataKey={name}
                    stroke={SERIES_COLORS[index % SERIES_COLORS.length]}
                    strokeWidth={2}
                    dot={false}
                  />
                ))}
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
      <div className="relative overflow-x-auto rounded-xl border border-border">
        <table className="w-full border-collapse text-callout">
          <thead>
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  const sortDirection = header.column.getIsSorted();
                  return (
                    <th
                      key={header.id}
                      aria-sort={
                        sortDirection === "asc"
                          ? "ascending"
                          : sortDirection === "desc"
                            ? "descending"
                            : "none"
                      }
                      className="border-b border-border bg-surface-2/50 px-2 py-1.5 text-left font-semibold"
                    >
                      <UnstyledButton
                        type="button"
                        onClick={header.column.getToggleSortingHandler()}
                        className="flex min-h-6 items-center gap-1 hover:text-accent-link"
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        <span className="sr-only">
                          {sortDirection === "asc"
                            ? t("bot.artifactTableSortAsc")
                            : sortDirection === "desc"
                              ? t("bot.artifactTableSortDesc")
                              : t("bot.artifactTableSortNone")}
                        </span>
                        {sortDirection === "asc" ? (
                          <ArrowUp className="icon-sm" aria-hidden="true" />
                        ) : sortDirection === "desc" ? (
                          <ArrowDown className="icon-sm" aria-hidden="true" />
                        ) : (
                          <ArrowUpDown className="icon-sm opacity-30" aria-hidden="true" />
                        )}
                      </UnstyledButton>
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {allRows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-2 py-4 text-center text-muted-foreground"
                >
                  {globalFilter ? t("bot.artifactTableEmpty") : t("bot.artifactTableNoRows")}
                </td>
              </tr>
            ) : (
              visibleRows.map((row) => (
                <tr key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="border-b border-border px-2 py-1.5 align-top">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {foldable && (
        <UnstyledButton
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
          className="min-h-6 text-footnote text-accent-link hover:underline"
        >
          {expanded
            ? t("bot.artifactShowLess")
            : t("bot.artifactShowMoreRows", { count: allRows.length - TABLE_COLLAPSED_ROWS })}
        </UnstyledButton>
      )}
    </div>
  );
}
