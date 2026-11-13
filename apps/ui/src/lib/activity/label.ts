import type { Translate, TranslationKey } from "@/lib/i18n";
import { resultCount, type GroupSummary, type ToolActivityItem, type ToolKind } from "@/lib/activity/model";

const ORDER: ToolKind[] = ["shell", "read", "edit", "write", "search", "fetch", "mcp", "browser", "memory", "preference", "other"];

export type LabelPart = { text: string; added?: number; removed?: number; note?: string };

/** Judul tool MCP untuk satu baris: "GitHub · create_pull_request" (target backend sudah "server · tool"; data lain digabung dengan server). */
export function mcpTitle(item: ToolActivityItem): string {
  const target = item.target ?? item.name;
  return item.server && !target.includes(" · ") ? `${item.server} · ${target}` : target;
}

/** Jumlah entri hasil `list_dir` untuk baris "Listed D:/Docs · 14 items" (mockup chat-stream); null bila tak ada pratinjau. */
export function listedCount(item: ToolActivityItem): number | null {
  const lines = (item.result_preview ?? "").split(/\r?\n/).filter((line) => line.trim().length > 0).length;
  return lines > 0 ? lines : null;
}

/**
 * Label grup (mockup G4a): bagian per jenis "hitungan + jenis" + statistik + catatan, mis. "Edited 1 file" +4 −1, "Searched the web" · 2 results.
 * Berjalan: kalimat progresif ("Running a command…"). Satu tool MCP: "GitHub · create_pull_request".
 */
export function groupLabelParts(items: readonly ToolActivityItem[], summary: GroupSummary, t: Translate): LabelPart[] {
  if (summary.status === "waiting") return [{ text: t("act.waiting") }];
  if (summary.status === "running") {
    const running = [...items].reverse().find((item) => item.status === "running");
    return [{ text: t(`act.running.${running?.kind ?? "other"}` as TranslationKey) }];
  }
  if (items.length === 1 && items[0]!.kind === "mcp") return [{ text: mcpTitle(items[0]!) }];
  return ORDER.filter((kind) => summary.counts[kind]).map((kind) => {
    const n = summary.counts[kind] ?? 0;
    const inKind = items.filter((item) => item.kind === kind);
    if (kind === "search" && inKind.every((item) => item.name === "web_search")) {
      const results = inKind.reduce((sum, item) => sum + resultCount(item), 0);
      return { text: t("act.past.searchWeb"), note: results > 0 ? t(results === 1 ? "act.results.one" : "act.results.many", { n: results }) : undefined };
    }
    const text = t(`act.past.${kind}${n === 1 ? "One" : "Many"}` as TranslationKey, { n });
    return kind === "edit" ? { text, added: summary.added, removed: summary.removed } : { text };
  });
}

/** Teks datar label grup (gabungan bagian + "· N failed" + "· Stopped"), dipakai tes dan nama aksesibel. */
export function groupLabel(items: readonly ToolActivityItem[], summary: GroupSummary, t: Translate): string {
  const parts = groupLabelParts(items, summary, t);
  if (summary.status !== "done") return parts[0]!.text;
  const label = parts
    .map((part) => [part.text, part.added || part.removed ? `+${part.added ?? 0} −${part.removed ?? 0}` : "", part.note ? `· ${part.note}` : ""].filter(Boolean).join(" "))
    .join(", ");
  const suffix = [summary.failed > 0 ? t("act.failed", { n: summary.failed }) : "", summary.cancelled > 0 ? t("act.stopped") : ""].filter(Boolean);
  return suffix.length > 0 ? `${label} · ${suffix.join(" · ")}` : label;
}

// Urutan ringkasan giliran mengikuti mockup: perubahan dulu, lalu baca, lalu perintah.
const TURN_ORDER: ToolKind[] = ["edit", "write", "read", "shell", "search", "fetch", "mcp", "browser", "memory", "preference", "other"];

/** Ringkasan giliran selesai (14b.9e/G3), huruf kecil dipisah " · ": "edited 1 file +4 −1 · read 3 files · ran 4 commands · 1 failed". */
export function turnSummaryLabel(summary: GroupSummary, t: Translate): string {
  const parts = TURN_ORDER.filter((kind) => summary.counts[kind]).map((kind) => {
    const n = summary.counts[kind] ?? 0;
    const text = t(`act.turn.${kind}${n === 1 ? "One" : "Many"}` as TranslationKey, { n });
    return kind === "edit" && (summary.added || summary.removed) ? `${text} +${summary.added} −${summary.removed}` : text;
  });
  if (summary.failed > 0) parts.push(t("act.failed", { n: summary.failed }));
  if (summary.cancelled > 0) parts.push(t("act.stopped").toLowerCase());
  return parts.join(" · ");
}
