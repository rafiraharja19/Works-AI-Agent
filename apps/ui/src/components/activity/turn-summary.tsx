import { turnSummaryLabel } from "@/lib/activity/label";
import { formatToolDuration, summarizeGroup, type ToolActivityItem } from "@/lib/activity/model";
import { useI18n } from "@/lib/i18n";

/**
 * Ringkasan giliran di bawah jawaban (14b.9e): "Worked for 1m 12s · edited 1 file +4 −1 · read 3 files · ran 4 commands".
 * Durasi hanya dari `duration_ms` backend (R4d, N14b-93): tanpa jam dinding klien dan tanpa jumlah durasi tool.
 * Tidak tampil bila giliran tidak memakai tool atau masih ada yang berjalan.
 */
export function TurnSummary({ items, durationMs }: { items?: readonly ToolActivityItem[]; durationMs?: number }) {
  const { t } = useI18n();
  if (!items || items.length === 0) return null;
  const summary = summarizeGroup(items);
  if (summary.status !== "done") return null;
  const duration = formatToolDuration(durationMs ?? 0);
  const label = turnSummaryLabel(summary, t);
  return (
    <p data-turn-summary="" className="px-1 text-footnote text-muted-foreground">
      {duration ? `${t("act.workedFor", { duration })} · ${label}` : label}
    </p>
  );
}
