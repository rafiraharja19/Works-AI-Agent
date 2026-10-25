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
  const priced = (id: string) => entries.find((entry) => entry.model_id === id && entry.input_usd_per_mtok !== null);
  const indexed = models.map((id, index) => ({ id, index, entry: priced(id) }));
  return [...indexed]
    .sort((a, b) => {
      if (a.entry && b.entry) return (a.entry.input_usd_per_mtok as number) - (b.entry.input_usd_per_mtok as number) || (a.entry.output_usd_per_mtok ?? Infinity) - (b.entry.output_usd_per_mtok ?? Infinity) || a.index - b.index;
      if (a.entry) return -1;
      if (b.entry) return 1;
      return a.index - b.index;
    })
    .map((item) => item.id);
}
