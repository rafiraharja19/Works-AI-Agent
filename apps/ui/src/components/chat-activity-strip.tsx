import { useEffect, useId, useState } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { useI18n, type Translate, type TranslationKey } from "@/lib/i18n";
import type { StreamStatus } from "@/lib/stream-status";
import { UnstyledButton } from "@/components/ui/unstyled";

const STAGE_LABEL_KEYS: Record<string, TranslationKey> = {
  routing: "bot.stageRouting",
  context: "bot.stageContext",
  rag: "bot.stageRag",
  generating: "bot.stageGenerating",
  saving: "bot.stageSaving",
  tool_web_search: "bot.stageToolWebSearch",
  auto_run: "bot.stageAutoRun",
  retrying: "bot.stageRetrying",
  outlining: "bot.stageOutlining",
  expanding: "bot.stageExpanding",
  drawing_diagram: "bot.stageDrawingDiagram",
};

function stageLabel(stage: string, t: Translate): string {
  const key = STAGE_LABEL_KEYS[stage];
  return key ? t(key) : stage;
}

// Server di hosting hemat bisa tidur saat idle; bila belum ada tahap apa pun setelah ini, beri tahu pengguna alasannya.

const SLOW_AFTER_MS = 15_000;

function formatDurationSeconds(ms: number): string {
  return String(Math.max(1, Math.round(ms / 1000)));
}

export function ChatActivityStrip({
  stages,
  streaming,
  cancelled,
  durationMs,
  startedAt,
  onCancel,
  status,
}: {
  stages: string[];
  streaming: boolean;
  cancelled?: boolean;
  durationMs?: number;
  startedAt: number;
  /** Tanpa ini (side chat) tombol Cancel tidak ditampilkan. */
  onCancel?: () => void;
  /** Status siklus jawaban; label "Selesai" hanya untuk "final" (atau pesan lama tanpa status). */
  status?: StreamStatus;
}) {
  const { t } = useI18n();
  const stagesId = useId();
  const [expanded, setExpanded] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(() => Date.now() - startedAt);

  useEffect(() => {
    if (!streaming) return;
    const interval = window.setInterval(() => setElapsedMs(Date.now() - startedAt), 1000);
    return () => window.clearInterval(interval);
  }, [streaming, startedAt]);

  // Status gagal/terputus/batal sudah diwakili ChatStreamStatus; strip ini hanya
  // menceritakan progres aktif atau ringkasan tahap jawaban final.
  if (
    !streaming &&
    (cancelled ||
      status === "cancelled" ||
      status === "interrupted" ||
      status === "failed" ||
      status === "awaiting_input")
  )
    return null;
  if (!streaming && stages.length === 0) return null;

  const currentStage = stages[stages.length - 1];
  // Tanpa kemajuan >15 dtk (mis. server AI lambat atau mencoba ulang): beri tahu alasannya, bukan hanya penghitung waktu.
  const slow = streaming && elapsedMs >= SLOW_AFTER_MS && currentStage !== "retrying";
  const headerLabel = streaming
    ? slow
      ? t("bot.stageSlow")
      : currentStage
        ? stageLabel(currentStage, t)
        : t("bot.stageStarting")
    : cancelled || status === "cancelled"
      ? t("bot.stageCancelled")
      : status === "interrupted"
        ? t("bot.stageInterrupted")
        : status === "failed"
          ? t("bot.stageFailed")
          : status === "awaiting_input"
            ? t("bot.stageAwaiting")
            : typeof durationMs === "number"
              ? t("bot.stageDoneWithDuration", {
                  seconds: formatDurationSeconds(durationMs),
                  n: String(stages.length),
                })
              : t("bot.stageDone", { n: String(stages.length) });

  return (
    <div
      className={`space-y-1 text-footnote text-muted-foreground ${streaming ? "rounded-lg bg-surface/60 px-3 py-2" : "py-0.5"}`}
    >
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {headerLabel}
      </span>
      <div className="flex items-center justify-between gap-2">
        <UnstyledButton
          type="button"
          onClick={() => stages.length > 0 && setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-controls={stagesId}
          className="flex min-h-6 min-w-0 flex-1 items-center gap-1.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {streaming && (
            <span
              className="size-1.5 shrink-0 animate-pulse motion-reduce:animate-none rounded-full bg-accent"
              aria-hidden="true"
            />
          )}
          <span className="truncate">{headerLabel}</span>
          {streaming && (
            <span className="shrink-0 font-mono">{formatDurationSeconds(elapsedMs)}s</span>
          )}
          {stages.length > 0 &&
            (expanded ? (
              <ChevronUp className="icon-sm shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="icon-sm shrink-0" aria-hidden="true" />
            ))}
        </UnstyledButton>
        {streaming && onCancel && (
          <UnstyledButton
            type="button"
            onClick={onCancel}
            aria-label={t("bot.stageCancel")}
            className="flex min-h-9 shrink-0 items-center gap-1 rounded-md border border-border px-2 text-footnote transition-colors hover:border-destructive hover:text-destructive-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive"
          >
            <X className="icon-sm" aria-hidden="true" />
            {t("bot.stageCancel")}
          </UnstyledButton>
        )}
      </div>
      <ul id={stagesId} hidden={!expanded} className="space-y-0.5 pl-3">
        {stages.map((stage, index) => (
          <li key={index} className="font-mono text-footnote">
            {stageLabel(stage, t)}
          </li>
        ))}
      </ul>
    </div>
  );
}
