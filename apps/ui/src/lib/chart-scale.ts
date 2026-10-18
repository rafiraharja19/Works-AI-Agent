/**
 * Skala grafik artifact (audit visual 2026-10-08, V1/V2).
 *
 * - `assignAxes`: seri yang nilainya jauh lebih kecil (>= SCALE_RATIO kali) dari seri terbesar dipindah ke sumbu kanan,
 *   supaya tidak tergambar rata dengan nol (mis. "Target" ratusan di samping "Nilai" jutaan).
 * - `formatAxisNumber`: angka sumbu/tooltip memakai format lokal ringkas (12 jt / 12M) alih-alih "12000000".
 */
export type AxisSide = "left" | "right";

export const SCALE_RATIO = 20;

function seriesMax(rows: Array<Record<string, unknown>>, name: string): number {
  let max = 0;
  for (const row of rows) {
    const value = row[name];
    if (typeof value === "number" && Number.isFinite(value)) max = Math.max(max, Math.abs(value));
  }
  return max;
}

export function assignAxes(rows: Array<Record<string, unknown>>, series: string[]): Record<string, AxisSide> {
  const sides: Record<string, AxisSide> = {};
  const maxima = series.map((name) => seriesMax(rows, name));
  const top = Math.max(0, ...maxima);
  series.forEach((name, index) => {
    const max = maxima[index];
    sides[name] = top > 0 && max > 0 && top / max >= SCALE_RATIO ? "right" : "left";
  });
  // Semua seri di kanan berarti tidak ada pemisahan yang bermakna; kembalikan ke kiri.
  if (series.length > 0 && series.every((name) => sides[name] === "right")) {
    series.forEach((name) => (sides[name] = "left"));
  }
  return sides;
}

export function hasRightAxis(sides: Record<string, AxisSide>): boolean {
  return Object.values(sides).includes("right");
}

export function formatAxisNumber(value: unknown, lang: string): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return String(value ?? "");
  const locale = lang === "en" ? "en-US" : "id-ID";
  const abs = Math.abs(value);
  if (abs >= 1000) {
    return new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(value);
  }
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
}

export function formatTooltipNumber(value: unknown, lang: string): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return String(value ?? "");
  return new Intl.NumberFormat(lang === "en" ? "en-US" : "id-ID", { maximumFractionDigits: 2 }).format(value);
}
