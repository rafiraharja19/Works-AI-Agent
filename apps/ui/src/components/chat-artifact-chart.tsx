import { useState } from "react";
import { UnstyledButton } from "@/components/ui/unstyled";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useI18n } from "@/lib/i18n";
import { assignAxes, formatAxisNumber, formatTooltipNumber, hasRightAxis } from "@/lib/chart-scale";
import { parseNumericCell } from "@/lib/parse-number";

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

const SERIES_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

const TOOLTIP_STYLE = {
  borderRadius: 12,
  background: "var(--color-card)",
  border: "1px solid var(--color-border)",
  fontSize: 12,
};

/** Legenda lebih dari ini dilipat dengan "Show more" (K5); sampai batas ini tetap legenda Recharts. */
export const LEGEND_FOLD = 8;

export function ChatArtifactChart({ artifact }: { artifact: Record<string, unknown> }) {
  const { t, lang } = useI18n();
  // Nama series yang di-nonaktifkan lewat klik legend (line/bar saja --
  // pie merepresentasikan satu series lintas kategori, "toggle series"
  // tidak relevan di situ).
  const [hiddenSeries, setHiddenSeries] = useState<Set<string>>(new Set());
  const [legendOpen, setLegendOpen] = useState(false);

  if (!isChartArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{t("bot.artifactInvalid")}</p>;
  }

  const kind = artifact.chart_kind ?? "bar";
  const seriesNames = artifact.series.map(
    (series, index) => series.name ?? `${t("bot.artifactTypeChart")} ${index + 1}`,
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

  const customLegend = seriesNames.length > LEGEND_FOLD && kind !== "pie";
  const legendFormatter = (value: string) => (
    <span
      style={{
        opacity: hiddenSeries.has(value) ? 0.4 : 1,
        textDecoration: hiddenSeries.has(value) ? "line-through" : "none",
      }}
    >
      {value}
    </span>
  );

  return (
    <div className="space-y-2">
    <div className="h-64 w-full">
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
          <LineChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
            <XAxis dataKey="x" tick={{ fill: "var(--chart-axis)", fontSize: 12 }} />
            <YAxis yAxisId="left" tick={{ fill: "var(--chart-axis)", fontSize: 12 }} tickFormatter={(value) => formatAxisNumber(value, lang)} width={56} />
            {rightAxis && (
              <YAxis yAxisId="right" orientation="right" tick={{ fill: "var(--chart-axis)", fontSize: 12 }} tickFormatter={(value) => formatAxisNumber(value, lang)} width={48} />
            )}
            <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value) => formatTooltipNumber(value, lang)} />
            {seriesNames.length > 1 && !customLegend && (
              <Legend
                wrapperStyle={{ fontSize: 12, cursor: "pointer" }}
                formatter={legendFormatter}
                onClick={(entry) => toggleSeries(String(entry.dataKey))}
              />
            )}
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
          <BarChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
            <XAxis dataKey="x" tick={{ fill: "var(--chart-axis)", fontSize: 12 }} />
            <YAxis yAxisId="left" tick={{ fill: "var(--chart-axis)", fontSize: 12 }} tickFormatter={(value) => formatAxisNumber(value, lang)} width={56} />
            {rightAxis && (
              <YAxis yAxisId="right" orientation="right" tick={{ fill: "var(--chart-axis)", fontSize: 12 }} tickFormatter={(value) => formatAxisNumber(value, lang)} width={48} />
            )}
            <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value) => formatTooltipNumber(value, lang)} />
            {seriesNames.length > 1 && !customLegend && (
              <Legend
                wrapperStyle={{ fontSize: 12, cursor: "pointer" }}
                formatter={legendFormatter}
                onClick={(entry) => toggleSeries(String(entry.dataKey))}
              />
            )}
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
      {customLegend && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-footnote">
          {(legendOpen ? seriesNames : seriesNames.slice(0, LEGEND_FOLD)).map((name) => (
            <UnstyledButton
              key={name}
              type="button"
              aria-pressed={!hiddenSeries.has(name)}
              onClick={() => toggleSeries(name)}
              className="min-h-6"
            >
              {legendFormatter(name)}
            </UnstyledButton>
          ))}
          <UnstyledButton
            type="button"
            aria-expanded={legendOpen}
            onClick={() => setLegendOpen((value) => !value)}
            className="min-h-6 text-accent-link hover:underline"
          >
            {legendOpen ? t("bot.artifactShowLess") : t("bot.artifactShowMore")}
          </UnstyledButton>
        </div>
      )}
    </div>
  );
}
