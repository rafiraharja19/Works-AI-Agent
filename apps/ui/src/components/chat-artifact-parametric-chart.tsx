import { useMemo, useState } from "react";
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
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useI18n } from "@/lib/i18n";
import { parseNumericCell } from "@/lib/parse-number";
import {
  compileSafeExpression,
  deriveSafeExpression,
  findZeroCrossings,
  type SafeExpressionResult,
} from "@/lib/safe-math";
import { UnstyledButton } from "@/components/ui/unstyled";

type ParametricSeriesData = { name: string; expression: string };
type ParametricParamData = {
  name: string;
  label?: string;
  min: number | string;
  max: number | string;
  default: number | string;
  step?: number | string;
};
type ParametricChartArtifactData = {
  series: ParametricSeriesData[];
  chart_kind?: "line" | "bar" | "pie";
  x_min?: number | string;
  x_max?: number | string;
  categories?: string[];
  params?: ParametricParamData[];
};

function isParametricChartArtifact(
  artifact: Record<string, unknown>,
): artifact is ParametricChartArtifactData {
  return (
    Array.isArray(artifact.series) &&
    artifact.series.length > 0 &&
    artifact.series.every(
      (s) =>
        typeof s === "object" &&
        s !== null &&
        typeof (s as Record<string, unknown>).name === "string" &&
        typeof (s as Record<string, unknown>).expression === "string",
    )
  );
}

/** Jumlah titik sampel sepanjang [x_min, x_max] utk mode "line" -- cukup
 * halus utk kurva mulus tanpa membebani recompute tiap slider digeser. */
const SAMPLE_COUNT = 200;

const SERIES_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

const TOOLTIP_STYLE = {
  borderRadius: 12,
  background: "var(--color-card)",
  border: "1px solid var(--color-border)",
  fontSize: 12,
};

export function ChatArtifactParametricChart({
  artifact,
}: {
  artifact: Record<string, unknown>;
}) {
  const { t } = useI18n();
  const valid = isParametricChartArtifact(artifact);
  const series = valid ? artifact.series : [];
  const chartKind = valid ? (artifact.chart_kind ?? "line") : "line";
  const params = useMemo(() => (valid ? (artifact.params ?? []) : []), [valid, artifact]);
  const xMin = valid ? (parseNumericCell(artifact.x_min ?? -10) ?? -10) : -10;
  const xMax = valid ? (parseNumericCell(artifact.x_max ?? 10) ?? 10) : 10;
  const categories = valid ? (artifact.categories ?? []) : [];

  const [paramValues, setParamValues] = useState<Record<string, number>>(() =>
    Object.fromEntries(params.map((param) => [param.name, parseNumericCell(param.default) ?? 0])),
  );
  // Nama series yang di-nonaktifkan lewat klik legend (line/bar saja --
  // sama seperti ChatArtifactChart, pie tidak relevan di situ dan
  // apalagi selalu 1 series).
  const [hiddenSeries, setHiddenSeries] = useState<Set<string>>(new Set());
  // Toggle marker analitik (akar & titik kritis) -- default off supaya
  // chart tetap bersih, dihitung on-demand lewat useMemo di bawah.
  const [showAnalysis, setShowAnalysis] = useState(false);

  const allowedVariables = useMemo(
    () => [...params.map((param) => param.name), "x"],
    [params],
  );

  // Compile SEKALI per series.expression -- parsing lebih mahal dari
  // evaluasi, jangan re-parse tiap slider digeser.
  const compiledSeries = useMemo(
    () =>
      series.map((s) => ({
        name: s.name,
        compiled: compileSafeExpression(s.expression, allowedVariables),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(series), JSON.stringify(allowedVariables)],
  );
  const firstError = compiledSeries.find(
    (s): s is { name: string; compiled: SafeExpressionResult & { ok: false } } =>
      !s.compiled.ok,
  );

  // Mode "line": domain kontinu, sampling SAMPLE_COUNT titik, satu key
  // per series (persis pola multi-series ChatArtifactChart).
  const curveData = useMemo(() => {
    if (chartKind !== "line" || firstError || xMax <= xMin) return [];
    const points: Record<string, number | null>[] = [];
    const step = (xMax - xMin) / SAMPLE_COUNT;
    for (let i = 0; i <= SAMPLE_COUNT; i++) {
      const x = xMin + i * step;
      const point: Record<string, number | null> = { x: Number(x.toFixed(6)) };
      for (const s of compiledSeries) {
        if (!s.compiled.ok) continue;
        try {
          point[s.name] = s.compiled.evaluate({ ...paramValues, x });
        } catch {
          point[s.name] = null;
        }
      }
      points.push(point);
    }
    return points;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chartKind, compiledSeries, firstError, xMin, xMax, JSON.stringify(paramValues)]);

  type CriticalPoint = { x: number; y: number; kind: "max" | "min" };
  type SeriesAnalysis = {
    name: string;
    color: string;
    roots: { x: number; y: number }[];
    criticalPoints: CriticalPoint[];
    derivativeAvailable: boolean;
  };

  // Marker analitik (akar & titik kritis) -- HANYA mode "line" (domain
  // kontinu, curveData tersampel merata di [x_min, x_max]). Akar dicari
  // lewat interpolasi zero-crossing pada curveData yang SUDAH ada (tidak
  // resample ulang). Titik kritis dicari lewat turunan simbolik mathjs
  // (deriveSafeExpression), dievaluasi di grid sample yang sama, lalu
  // zero-crossing turunan diklasifikasi maks/min dari tanda sebelum-sesudah.
  const seriesAnalysis = useMemo<SeriesAnalysis[]>(() => {
    if (chartKind !== "line" || !showAnalysis || firstError || curveData.length < 2) return [];
    const result: SeriesAnalysis[] = [];
    series.forEach((s, index) => {
      if (hiddenSeries.has(s.name)) return;
      const color = SERIES_COLORS[index % SERIES_COLORS.length];
      const roots = findZeroCrossings(
        curveData.map((point) => ({ x: point.x as number, y: point[s.name] as number | null })),
      ).slice(0, 6);

      const compiledEntry = compiledSeries.find((c) => c.name === s.name);
      if (!compiledEntry || !compiledEntry.compiled.ok) {
        result.push({ name: s.name, color, roots, criticalPoints: [], derivativeAvailable: false });
        return;
      }
      const evaluateY = compiledEntry.compiled.evaluate;

      const derivative = deriveSafeExpression(s.expression, "x", allowedVariables);
      if (!derivative.ok) {
        result.push({ name: s.name, color, roots, criticalPoints: [], derivativeAvailable: false });
        return;
      }
      const evaluateDerivative = derivative.evaluate;

      const derivativePoints = curveData.map((point) => {
        const x = point.x as number;
        try {
          return { x, y: evaluateDerivative({ ...paramValues, x }) };
        } catch {
          return { x, y: null };
        }
      });
      const criticalPoints: CriticalPoint[] = [];
      for (const crossing of findZeroCrossings(derivativePoints)) {
        try {
          const before = evaluateDerivative({ ...paramValues, x: crossing.x - 1e-3 });
          const after = evaluateDerivative({ ...paramValues, x: crossing.x + 1e-3 });
          const kind: "max" | "min" | null =
            before > 0 && after < 0 ? "max" : before < 0 && after > 0 ? "min" : null;
          if (!kind) continue;
          const y = evaluateY({ ...paramValues, x: crossing.x });
          criticalPoints.push({ x: crossing.x, y, kind });
        } catch {
          continue;
        }
      }
      result.push({
        name: s.name,
        color,
        roots,
        criticalPoints: criticalPoints.slice(0, 6),
        derivativeAvailable: true,
      });
    });
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chartKind, showAnalysis, firstError, curveData, series, hiddenSeries, compiledSeries, allowedVariables, JSON.stringify(paramValues)]);

  // Mode "bar"/"pie": domain diskrit, "x" = indeks 0-based tiap kategori.
  const categoryData = useMemo(() => {
    if (chartKind === "line" || firstError) return [];
    return categories.map((name, index) => {
      const point: Record<string, string | number | null> = { name };
      for (const s of compiledSeries) {
        if (!s.compiled.ok) continue;
        try {
          point[s.name] = s.compiled.evaluate({ ...paramValues, x: index });
        } catch {
          point[s.name] = null;
        }
      }
      return point;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chartKind, compiledSeries, firstError, JSON.stringify(categories), JSON.stringify(paramValues)]);

  if (!valid) {
    return <p className="text-footnote text-muted-foreground">{t("bot.artifactInvalid")}</p>;
  }
  if (firstError) {
    return (
      <p className="text-footnote text-destructive-text">
        {firstError.name}: {firstError.compiled.reason}
      </p>
    );
  }

  const toggleSeries = (name: string) => {
    setHiddenSeries((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };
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
    <div className="space-y-4">
      {chartKind === "line" && (
        <div className="flex justify-end">
          <UnstyledButton
            type="button"
            onClick={() => setShowAnalysis((prev) => !prev)}
            className={`rounded-md border px-2.5 py-1 text-footnote font-semibold transition-colors ${
              showAnalysis
                ? "border-accent bg-accent/10 text-accent-link"
                : "border-border text-muted-foreground hover:border-accent hover:text-foreground"
            }`}
          >
            {t("bot.artifactParametricToggleAnalysis")}
          </UnstyledButton>
        </div>
      )}
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {chartKind === "line" ? (
            <LineChart data={curveData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
              <XAxis
                dataKey="x"
                type="number"
                domain={[xMin, xMax]}
                tick={{ fill: "var(--chart-axis)", fontSize: 12 }}
                tickFormatter={(value: number) => value.toFixed(1)}
              />
              <YAxis tick={{ fill: "var(--chart-axis)", fontSize: 12 }} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              {series.length > 1 && (
                <Legend
                  wrapperStyle={{ fontSize: 12, cursor: "pointer" }}
                  formatter={legendFormatter}
                  onClick={(entry) => toggleSeries(String(entry.dataKey))}
                />
              )}
              {series.map((s, index) => (
                <Line
                  key={s.name}
                  type="monotone"
                  dataKey={s.name}
                  stroke={SERIES_COLORS[index % SERIES_COLORS.length]}
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                  connectNulls={false}
                  hide={hiddenSeries.has(s.name)}
                />
              ))}
              {showAnalysis &&
                seriesAnalysis.flatMap((analysis) => [
                  ...analysis.roots.map((root, i) => (
                    <ReferenceDot
                      key={`root-${analysis.name}-${i}`}
                      x={root.x}
                      y={root.y}
                      r={4}
                      fill="var(--color-card)"
                      stroke={analysis.color}
                      strokeWidth={2}
                      isFront
                    />
                  )),
                  ...analysis.criticalPoints.map((point, i) => (
                    <ReferenceDot
                      key={`crit-${analysis.name}-${i}`}
                      x={point.x}
                      y={point.y}
                      r={4}
                      fill={analysis.color}
                      stroke="var(--color-card)"
                      strokeWidth={1.5}
                      isFront
                      label={{
                        value: point.kind === "max" ? "▲" : "▼",
                        position: "top",
                        fontSize: 10,
                        fill: analysis.color,
                      }}
                    />
                  )),
                ])}
            </LineChart>
          ) : chartKind === "pie" ? (
            <PieChart>
              <Pie
                data={categoryData}
                dataKey={series[0].name}
                nameKey="name"
                cx="50%"
                cy="50%"
                outerRadius="80%"
                isAnimationActive={false}
                label
              >
                {categoryData.map((_, index) => (
                  <Cell key={index} fill={SERIES_COLORS[index % SERIES_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={TOOLTIP_STYLE} />
            </PieChart>
          ) : (
            <BarChart data={categoryData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
              <XAxis dataKey="name" tick={{ fill: "var(--chart-axis)", fontSize: 12 }} />
              <YAxis tick={{ fill: "var(--chart-axis)", fontSize: 12 }} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              {series.length > 1 && (
                <Legend
                  wrapperStyle={{ fontSize: 12, cursor: "pointer" }}
                  formatter={legendFormatter}
                  onClick={(entry) => toggleSeries(String(entry.dataKey))}
                />
              )}
              {series.map((s, index) => (
                <Bar
                  key={s.name}
                  dataKey={s.name}
                  fill={SERIES_COLORS[index % SERIES_COLORS.length]}
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                  hide={hiddenSeries.has(s.name)}
                />
              ))}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
      {params.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {params.map((param) => (
            <div key={param.name}>
              <div className="mb-1 flex items-center justify-between text-footnote">
                <span className="text-foreground">{param.label ?? param.name}</span>
                <span className="font-mono text-muted-foreground">
                  {paramValues[param.name]?.toFixed(2) ?? (parseNumericCell(param.default) ?? 0).toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                aria-label={param.label ?? param.name}
                min={parseNumericCell(param.min) ?? 0}
                max={parseNumericCell(param.max) ?? 100}
                step={parseNumericCell(param.step ?? 1) ?? 1}
                value={paramValues[param.name] ?? (parseNumericCell(param.default) ?? 0)}
                onChange={(event) =>
                  setParamValues((prev) => ({
                    ...prev,
                    [param.name]: Number(event.target.value),
                  }))
                }
                className="w-full accent-accent"
              />
            </div>
          ))}
        </div>
      )}
      {showAnalysis && seriesAnalysis.length > 0 && (
        <div className="space-y-2 border-t border-border pt-3 text-footnote">
          {seriesAnalysis.map((analysis) => (
            <div key={analysis.name}>
              <p className="mb-1 flex items-center gap-1.5 font-semibold text-foreground">
                <span
                  className="inline-block size-2 rounded-full"
                  style={{ backgroundColor: analysis.color }}
                  aria-hidden="true"
                />
                {analysis.name}
              </p>
              <p className="text-muted-foreground">
                {t("bot.artifactParametricRootsLabel")}:{" "}
                {analysis.roots.length > 0
                  ? analysis.roots.map((root) => `x≈${root.x.toFixed(2)}`).join(", ")
                  : t("bot.artifactParametricNoneFound")}
              </p>
              <p className="text-muted-foreground">
                {t("bot.artifactParametricCriticalLabel")}:{" "}
                {!analysis.derivativeAvailable
                  ? t("bot.artifactParametricDerivativeUnavailable")
                  : analysis.criticalPoints.length > 0
                    ? analysis.criticalPoints
                        .map(
                          (point) =>
                            `${point.kind === "max" ? t("bot.artifactParametricMaxLabel") : t("bot.artifactParametricMinLabel")} (${point.x.toFixed(2)}, ${point.y.toFixed(2)})`,
                        )
                        .join(", ")
                    : t("bot.artifactParametricNoneFound")}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
