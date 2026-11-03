import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";

const SLOW_AFTER_MS = 15_000;

function formatClock(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * Header stream agentic (14b.9b-2, menggantikan kartu aktivitas lama): satu baris "Working… 0:23" selama jawaban berjalan,
 * "Waiting for you" saat kartu terbuka menunggu pengguna. Tanpa tombol Cancel/Retry: Stop ada di composer (dan Esc).
 * Pesan jujur untuk server lambat dan percobaan ulang provider tetap tampil; "Reconnecting…" selama stream putus dan disambung ulang (14b.9a).
 */
export function ActivityStreamHeader({ startedAt, stage, awaiting = false, reconnecting = false, attempt, plan = false }: { startedAt: number; stage?: string; awaiting?: boolean; reconnecting?: boolean; attempt?: number; plan?: boolean }) {
  const { t } = useI18n();
  const [elapsed, setElapsed] = useState(() => Math.max(0, Date.now() - startedAt));
  useEffect(() => {
    if (awaiting) return;
    const id = window.setInterval(() => setElapsed(Math.max(0, Date.now() - startedAt)), 1000);
    return () => window.clearInterval(id);
  }, [startedAt, awaiting]);
  const label = awaiting ? t("act.waitingForYou") : reconnecting ? t("act.reconnecting") : stage === "retrying" ? (attempt ? t("act.retryingAttempt", { n: attempt }) : t("bot.stageRetrying")) : elapsed >= SLOW_AFTER_MS ? t("bot.stageSlow") : t("act.working");
  return (
    <div data-activity-header="" role="status" className="flex items-center gap-2 px-1 text-footnote text-muted-foreground">
      <span className={`size-1.5 shrink-0 rounded-full bg-accent ${awaiting ? "" : "animate-pulse motion-reduce:animate-none"}`} aria-hidden />
      <span className="truncate">{label}</span>
      {plan ? <span data-plan-badge="" className="shrink-0 rounded-full border border-border px-1.5 text-caption">{t("act.plan")}</span> : null}
      {awaiting ? null : <span className="shrink-0 font-mono tabular-nums">{formatClock(elapsed)}</span>}
    </div>
  );
}
