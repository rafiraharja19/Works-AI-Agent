import { formatToolDuration, summarizeGroup, type ToolActivityItem } from "@/lib/activity/model";
import { useI18n } from "@/lib/i18n";

/**
 * Ringkasan giliran di bawah jawaban (L5.1): hanya "Worked for 1m 12s" (label grup tidak diulang; token dan biaya ada di tooltip usage action row).
 * Durasi hanya dari `duration_ms` backend (R4d, N14b-93): tanpa jam dinding klien dan tanpa jumlah durasi tool.
 * Tidak tampil bila giliran tidak memakai tool, masih ada yang berjalan, atau backend tidak melaporkan durasi.
 */
export function TurnSummary({ items, durationMs }: { items?: readonly ToolActivityItem[]; durationMs?: number }) {
  const { t } = useI18n();
  if (!items || items.length === 0) return null;
  const summary = summarizeGroup(items);
  if (summary.status !== "done") return null;
  const duration = formatToolDuration(durationMs ?? 0);
  if (!duration) return null;
  return (
    <p data-turn-summary="" className="px-1 text-footnote text-muted-foreground">
      {t("act.workedFor", { duration })}
    </p>
  );
}
