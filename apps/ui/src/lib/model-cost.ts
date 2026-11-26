import type { ModelEntry } from "@/lib/settings-api";

export type CostLabel = "free" | "cheap" | "paid" | "unpriced" | "default";

export const COST_TEXT: Record<CostLabel, { label: string; tone: "good" | "warn" | "neutral" }> = {
  free: { label: "Free", tone: "good" },
  cheap: { label: "Cheap", tone: "good" },
  paid: { label: "Paid", tone: "warn" },
  unpriced: { label: "No price set", tone: "neutral" },
  default: { label: "Built-in default", tone: "neutral" },
};

/** Label biaya sebuah model dalam rute. Nama yang tidak terdaftar adalah model Gemini bawaan (tanpa harga): "default". */
export function costOf(modelId: string, entries: ModelEntry[]): CostLabel {
  return entries.find((entry) => entry.model_id === modelId)?.cost_label ?? "default";
}

/** Urutan usulan dari termurah: harga input naik, lalu harga output. Model tanpa harga tetap di tempat relatifnya, di bagian akhir (tidak dianggap gratis). Tidak mengubah apa pun sendiri. */
export function orderByCost(models: string[], entries: ModelEntry[]): string[] {
  const inputOf = (entry: ModelEntry) => (entry.effective_input_usd_per_mtok !== undefined ? entry.effective_input_usd_per_mtok : entry.input_usd_per_mtok);
  const outputOf = (entry: ModelEntry) => (entry.effective_output_usd_per_mtok !== undefined ? entry.effective_output_usd_per_mtok : entry.output_usd_per_mtok);
  const priced = (id: string) => entries.find((entry) => entry.model_id === id && inputOf(entry) !== null);
  const indexed = models.map((id, index) => ({ id, index, entry: priced(id) }));
  return [...indexed]
    .sort((a, b) => {
      if (a.entry && b.entry) return (inputOf(a.entry) as number) - (inputOf(b.entry) as number) || (outputOf(a.entry) ?? Infinity) - (outputOf(b.entry) ?? Infinity) || a.index - b.index;
      if (a.entry) return -1;
      if (b.entry) return 1;
      return a.index - b.index;
    })
    .map((item) => item.id);
}
