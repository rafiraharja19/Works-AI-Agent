import { useState } from "react";
import { Button } from "@/components/ui/button";
import { UnstyledButton } from "@/components/ui/unstyled";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { assignAxes, formatAxisNumber, formatTooltipNumber, hasRightAxis } from "@/lib/chart-scale";
import { parseNumericCell } from "@/lib/parse-number";
import { cn } from "@/lib/utils";

type ChartSeriesData = { name?: string; values: Array<number | string> };
type ChartArtifactData = {
  chart_kind?: "line" | "bar" | "pie";
  categories: string[];
  series: ChartSeriesData[];
};

function isChartSeries(value: unknown, expectedLength: number): value is ChartSeriesData {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    Array.isArray(v.values) &&
    v.values.length === expectedLength &&
    v.values.every((n) => typeof n === "number" || typeof n === "string")
  );
}

function isChartArtifact(artifact: Record<string, unknown>): artifact is ChartArtifactData {
  if (!Array.isArray(artifact.categories) || artifact.categories.length === 0) return false;
  if (!artifact.categories.every((c) => typeof c === "string")) return false;
  if (!Array.isArray(artifact.series) || artifact.series.length === 0) return false;
  const expectedLength = artifact.categories.length;
  return artifact.series.every((s) => isChartSeries(s, expectedLength));
}

export const SERIES_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

/** Tooltip bergaya popover radius 12 (25b.6), dipakai juga grafik parametrik. */
export const TOOLTIP_STYLE = {
  borderRadius: 12,
  background: "var(--pop)",
  border: "0.5px solid var(--border-strong)",
  boxShadow: "var(--shadow-popover)",
  fontSize: 12,
};

export const AXIS_PROPS = { tick: { fill: "var(--chart-axis)", fontSize: 12 }, axisLine: false, tickLine: false } as const;
export const GRID_PROPS = { stroke: "var(--chart-grid)", strokeWidth: 0.5, vertical: false } as const;
/** Baris label sumbu X di bawah area 200 (mockup: 4 + baris 12px). */
export const X_AXIS_HEIGHT = 22;
export const PLOT_MARGIN = { top: 6, right: 12, bottom: 0, left: 0 };

/** Grafik menempel kartu: padding isi bingkai dibatalkan, tiap bagian memberi paddingnya sendiri (25b.6). */
export const CHART_ROOT = "in-data-chat-block-body:-mx-(--card-pad-x) in-data-chat-block-body:-my-(--card-pad-y)";
export const CHART_BOX = "px-(--card-pad-x) pt-3 pb-2";

/** Legenda lebih dari ini dilipat dengan "Show more". */
export const LEGEND_FOLD = 6;

/** Legenda bawah grafik: garis warna 10x3 + nama; klik menyembunyikan seri. */
export function ChartLegend({ names, hidden, onToggle }: { names: string[]; hidden: Set<string>; onToggle: (name: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div data-chart-legend="" className="flex flex-wrap items-center gap-x-3.5 gap-y-1 px-(--card-pad-x) pb-2.5 text-footnote text-muted-foreground">
      {(open ? names : names.slice(0, LEGEND_FOLD)).map((name, index) => (
        <UnstyledButton
          key={name}
          type="button"
          aria-pressed={!hidden.has(name)}
          onClick={() => onToggle(name)}
          className={cn("inline-flex items-center gap-1.5", hidden.has(name) && "line-through opacity-40")}
        >
          <i aria-hidden="true" className="h-[3px] w-2.5 rounded-xs" style={{ backgroundColor: SERIES_COLORS[index % SERIES_COLORS.length] }} />
          {name}
        </UnstyledButton>
      ))}
      {names.length > LEGEND_FOLD && (
        <Button variant="plain" size={24} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? "Show less" : "Show more"}
        </Button>
      )}
    </div>
  );
}

export function ChatArtifactChart({ artifact }: { artifact: Record<string, unknown> }) {
  // Nama series yang di-nonaktifkan lewat klik legend (line/bar saja --
  // pie merepresentasikan satu series lintas kategori, "toggle series"
  // tidak relevan di situ).
  const [hiddenSeries, setHiddenSeries] = useState<Set<string>>(new Set());

  if (!isChartArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{"This artifact's data is incomplete or malformed."}</p>;
  }

  const kind = artifact.chart_kind ?? "bar";
  const seriesNames = artifact.series.map(
    (series, index) => series.name ?? `${"Chart"} ${index + 1}`,
  );
  const data = artifact.categories.map((category, index) => {
    const point: Record<string, string | number> = { x: category };
    artifact.series.forEach((series, seriesIndex) => {
      point[seriesNames[seriesIndex]] = parseNumericCell(series.values[index]) ?? 0;
    });
    return point;
  });
  const axisSides = assignAxes(data, seriesNames);
  const rightAxis = hasRightAxis(axisSides);

  const toggleSeries = (name: string) => {
    setHiddenSeries((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  return (
    <div className={CHART_ROOT}>
      <div data-chart-box="" className={CHART_BOX}>
        <div className={cn("w-full", kind === "pie" ? "h-50" : "h-55.5")}>
          <ResponsiveContainer width="100%" height="100%">
            {kind === "pie" ? (
              <PieChart>
                <Pie
                  data={data}
                  dataKey={seriesNames[0]}
                  nameKey="x"
                  cx="50%"
                  cy="50%"
                  outerRadius="80%"
                  label
                >
                  {data.map((_, index) => (
                    <Cell key={index} fill={SERIES_COLORS[index % SERIES_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={TOOLTIP_STYLE} />
              </PieChart>
            ) : kind === "line" ? (
              <LineChart data={data} margin={PLOT_MARGIN}>
                <CartesianGrid {...GRID_PROPS} />
                <XAxis dataKey="x" height={X_AXIS_HEIGHT} {...AXIS_PROPS} />
                <YAxis yAxisId="left" {...AXIS_PROPS} tickFormatter={(value) => formatAxisNumber(value)} width={56} />
                {rightAxis && (
                  <YAxis yAxisId="right" orientation="right" {...AXIS_PROPS} tickFormatter={(value) => formatAxisNumber(value)} width={48} />
                )}
                <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value) => formatTooltipNumber(value)} />
                {seriesNames.map((name, index) => (
                  <Line
                    key={name}
                    yAxisId={axisSides[name] ?? "left"}
                    type="monotone"
                    dataKey={name}
                    stroke={SERIES_COLORS[index % SERIES_COLORS.length]}
                    strokeWidth={2}
                    dot={false}
                    hide={hiddenSeries.has(name)}
                  />
                ))}
              </LineChart>
            ) : (
              <BarChart data={data} margin={PLOT_MARGIN}>
                <CartesianGrid {...GRID_PROPS} />
                <XAxis dataKey="x" height={X_AXIS_HEIGHT} {...AXIS_PROPS} />
                <YAxis yAxisId="left" {...AXIS_PROPS} tickFormatter={(value) => formatAxisNumber(value)} width={56} />
                {rightAxis && (
                  <YAxis yAxisId="right" orientation="right" {...AXIS_PROPS} tickFormatter={(value) => formatAxisNumber(value)} width={48} />
                )}
                <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value) => formatTooltipNumber(value)} />
                {seriesNames.map((name, index) => (
                  <Bar
                    key={name}
                    yAxisId={axisSides[name] ?? "left"}
                    dataKey={name}
                    fill={SERIES_COLORS[index % SERIES_COLORS.length]}
                    radius={[4, 4, 0, 0]}
                    hide={hiddenSeries.has(name)}
                  />
                ))}
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>
      {seriesNames.length > 1 && kind !== "pie" && (
        <ChartLegend names={seriesNames} hidden={hiddenSeries} onToggle={toggleSeries} />
      )}
    </div>
  );
}
