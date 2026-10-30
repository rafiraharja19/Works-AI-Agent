import type { CatalogItem } from "@/lib/knowledge-api";

export const RISK: Record<CatalogItem["risk"], { label: string; tone: "good" | "warn" | "bad" }> = {
  low: { label: "Low risk", tone: "good" },
  medium: { label: "Medium risk", tone: "warn" },
  high: { label: "High risk", tone: "bad" },
};

/** Teks kartu persetujuan: apa yang dilakukan skill menurut analisis kode, bukan menurut README. */
export function catalogApprovalText(item: CatalogItem, replaces: number | null, installAs?: string | null): string {
  const lines = [installAs ? `"${item.name}" will be installed as "${installAs}" (the name "${item.name}" is used by another source) and the agent can use it.` : `"${item.name}" will be installed and the agent can use it.`, "", `${RISK[item.risk].label}: ${item.summary}`];
  if (item.api_hosts.length > 0) lines.push("", `Network (only after this approval, inside the sandbox): ${item.api_hosts.join(", ")}`);
  if (item.env_names.length > 0) lines.push(`Reads: ${item.env_names.join(", ")}`);
  if (replaces !== null) lines.push("", `This replaces the installed version (revision ${replaces}); the old one is kept for roll back.`);
  return lines.join("\n");
}
