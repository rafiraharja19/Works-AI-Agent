import { groupLabel } from "@/lib/activity/label";
import { formatToolDuration, summarizeGroup, type ToolActivityItem } from "@/lib/activity/model";
import { useI18n } from "@/lib/i18n";

/** Lama giliran: `durationMs` bila ada (giliran hidup), kalau tidak jumlah durasi tool (riwayat dimuat ulang). */
function turnDuration(items: readonly ToolActivityItem[], durationMs?: number): number {
  if (durationMs && durationMs > 0) return durationMs;
  return items.reduce((sum, item) => sum + (item.duration_ms ?? 0), 0);
}

/**
 * Ringkasan giliran di bawah jawaban (14b.9e): "Worked for 1m 12s · Ran 4 commands, Edited a file +4 −1".
 * Tidak tampil bila giliran tidak memakai tool atau masih ada yang berjalan.
 */
export function TurnSummary({ items, durationMs }: { items?: readonly ToolActivityItem[]; durationMs?: number }) {
  const { t } = useI18n();
  if (!items || items.length === 0) return null;
  const summary = summarizeGroup(items);
  if (summary.status !== "done") return null;
  const duration = formatToolDuration(turnDuration(items, durationMs));
  const label = groupLabel(items, summary, t);
  return (
    <p data-turn-summary="" className="px-1 text-footnote text-muted-foreground">
      {duration ? `${t("act.workedFor", { duration })} · ${label}` : label}
    </p>
  );
}
