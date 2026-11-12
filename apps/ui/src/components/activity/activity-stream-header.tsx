import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { useI18n } from "@/lib/i18n";

const SLOW_AFTER_MS = 15_000;

function formatClock(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * Keadaan giliran berjalan (14b.9b-2, G4b): "Working… 0:23" di samping judul percakapan (toolbar) dan di panel Side chat. Tanpa tombol Cancel/Retry: Stop ada di composer (dan Esc).
 * Pesan jujur untuk server lambat dan percobaan ulang provider tetap tampil. "Reconnecting…" (R4d) dan "Waiting for you" (R-dock) bukan lagi urusan header.
 */
export function ActivityStreamHeader({ startedAt, stage, attempt, plan = false }: { startedAt: number; stage?: string; attempt?: number; plan?: boolean }) {
  const { t } = useI18n();
  const [elapsed, setElapsed] = useState(() => Math.max(0, Date.now() - startedAt));
  useEffect(() => {
    const id = window.setInterval(() => setElapsed(Math.max(0, Date.now() - startedAt)), 1000);
    return () => window.clearInterval(id);
  }, [startedAt]);
  const label = stage === "retrying" ? (attempt ? t("act.retryingAttempt", { n: attempt }) : t("bot.stageRetrying")) : elapsed >= SLOW_AFTER_MS ? t("bot.stageSlow") : t("act.working");
  return (
    <div data-activity-header="" role="status" className="flex items-center gap-2 px-1 text-footnote text-muted-foreground">
      <Loader2 className="icon-sm shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />
      <span className="truncate">{label}</span>
      {plan ? <span data-plan-badge="" className="shrink-0 rounded-full border border-border px-1.5 text-caption">{t("act.plan")}</span> : null}
      <span className="shrink-0 font-mono tabular-nums">{formatClock(elapsed)}</span>
    </div>
  );
}
