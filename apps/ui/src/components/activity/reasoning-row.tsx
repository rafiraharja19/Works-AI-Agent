import { useEffect, useId, useState } from "react";
import { ChevronRight, Loader2, Sparkles } from "lucide-react";
import { useActivityCommand } from "@/components/activity/activity-group";
import { UnstyledButton } from "@/components/ui/unstyled";
import { useI18n } from "@/lib/i18n";
import { AUTO_CLOSE_MS } from "@/lib/activity/model";
import { thoughtSeconds, type ReasoningState } from "@/lib/activity/reasoning";

/** "Thinking…" sebelum token atau aktivitas pertama giliran (R4c); hilang begitu konten datang. */
export function ThinkingIndicator() {
  const { t } = useI18n();
  return (
    <div data-thinking="" role="status" className="flex min-h-8 items-center gap-2 px-1 activity-text text-muted-foreground">
      <Loader2 className="icon-sm shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />
      <span>{t("act.thinking")}</span>
    </div>
  );
}

/** "Reconnecting…" (R4d, N14b-86): baris aktivitas di kolom chat, sesudah konten jawaban yang sudah ada; desain sama dengan baris lain. */
export function ReconnectingRow() {
  const { t } = useI18n();
  return (
    <div data-reconnecting="" role="status" className="flex min-h-8 items-center gap-2 px-1 activity-text text-muted-foreground">
      <Loader2 className="icon-sm shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />
      <span>{t("act.reconnecting")}</span>
    </div>
  );
}

/**
 * Baris reasoning (R4c, N14b-44): desain sama dengan baris aksi R4b (chevron, ikon, teks `activity-text`).
 * Terbuka selama berpikir ("Thinking…"), menutup sendiri begitu selesai ("Thought for Ns"); pilihan pengguna menang.
 */
export function ReasoningRow({ reasoning, streaming }: { reasoning: ReasoningState; streaming: boolean }) {
  const { t } = useI18n();
  const live = streaming && !reasoning.done;
  const [held, setHeld] = useState(live);
  const [manual, setManual] = useState<boolean | null>(null);
  useActivityCommand(setManual);
  useEffect(() => {
    if (live) {
      setHeld(true);
      return;
    }
    const id = window.setTimeout(() => setHeld(false), AUTO_CLOSE_MS);
    return () => window.clearTimeout(id);
  }, [live]);
  const open = manual ?? held;
  const bodyId = useId();
  const seconds = thoughtSeconds(reasoning.durationMs);
  const label = live ? t("act.thinking") : seconds === null ? t("act.thought") : t("act.thoughtFor", { n: seconds });
  return (
    <section aria-label={label} data-reasoning-row="" data-status={live ? "running" : "ok"} className="space-y-1">
      <UnstyledButton
        type="button"
        onClick={() => setManual(!open)}
        aria-expanded={open}
        aria-controls={bodyId}
        className="flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-1 text-left activity-text text-muted-foreground hover:text-foreground"
      >
        <ChevronRight className={`icon-sm shrink-0 transition-transform duration-(--duration-fast) motion-reduce:transition-none ${open ? "rotate-90" : ""}`} aria-hidden />
        {live ? <Loader2 className="icon-sm shrink-0 animate-spin motion-reduce:animate-none" aria-hidden /> : <Sparkles className="icon-sm shrink-0" aria-hidden />}
        <span data-reasoning-label="">{label}</span>
      </UnstyledButton>
      {open ? (
        <div id={bodyId} data-reasoning-text="" className="ml-6 whitespace-pre-wrap break-words activity-detail-text text-muted-foreground">
          {reasoning.text}
        </div>
      ) : null}
    </section>
  );
}
