/** Teks nilai variabel untuk chip, angka terikat, dan tabel skenario. Murni (tanpa React). */

import { formatCalcNumber, formatWithUnit } from "./format.ts";
import type { CalcInputs, CalcModel, CalcResult } from "./types.ts";

const SERIES_PREVIEW = 3;

/** Ringkasan deret untuk chip: tiga nilai pertama, lalu "… (n data)". */
export function seriesText(values: Array<number | null>, unit: string | null): string {
  const shown = values.slice(0, SERIES_PREVIEW).map((value) => (value === null ? "—" : formatCalcNumber(value)));
  const more = values.length > SERIES_PREVIEW ? `, … (${values.length} data)` : ` (${values.length} data)`;
  return `[${shown.join(", ")}${more}]${unit ? ` ${unit}` : ""}`;
}

/** Nilai + satuan terpilih untuk tampilan ("9 J", "Rp 1.234"); "—" bila belum bisa dihitung. */
export function valueText(model: CalcModel, id: string, inputs: CalcInputs, result: CalcResult | undefined): string {
  const variable = model.variables.find((item) => item.id === id);
  if (variable?.shape) return `matriks ${variable.shape[0]}×${variable.shape[1]}`;
  if (variable?.values) return seriesText(inputs[id]?.values ?? [], inputs[id]?.unit ?? variable.unit ?? null);
  if (result?.status !== "ok" || result.display === null) return "—";
  return formatWithUnit(result.display, inputs[id]?.unit ?? variable?.unit ?? null);
}
