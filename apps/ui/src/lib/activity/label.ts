import type { Translate, TranslationKey } from "@/lib/i18n";
import type { GroupSummary, ToolActivityItem, ToolKind } from "@/lib/activity/model";

const ORDER: ToolKind[] = ["shell", "read", "edit", "write", "search", "fetch", "mcp", "browser", "memory", "preference", "other"];

/** Label grup berupa kalimat kerja: progresif saat berjalan ("Running a command…"), lampau saat selesai ("Edited 2 files +4 −1 · 1 failed"). */
export function groupLabel(items: readonly ToolActivityItem[], summary: GroupSummary, t: Translate): string {
  if (summary.status === "waiting") return t("act.waiting");
  if (summary.status === "running") {
    const running = [...items].reverse().find((item) => item.status === "running");
    return t(`act.running.${running?.kind ?? "other"}` as TranslationKey);
  }
  const parts = ORDER.filter((kind) => summary.counts[kind]).map((kind) => {
    const n = summary.counts[kind] ?? 0;
    const text = t(`act.past.${kind}${n === 1 ? "One" : "Many"}` as TranslationKey, { n });
    return kind === "edit" && (summary.added || summary.removed) ? `${text} +${summary.added} −${summary.removed}` : text;
  });
  const label = parts.join(", ");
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
