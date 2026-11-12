import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  MessageCircleQuestion,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { IconButton } from "@/components/icon-button";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import type { ResponseVersion, StreamStatus } from "@/lib/stream-status";
import { UnstyledButton } from "@/components/ui/unstyled";

const STATUS_LABEL: Record<StreamStatus, TranslationKey> = {
  generating: "bot.status.generating",
  partial: "bot.status.partial",
  awaiting_input: "bot.status.awaiting",
  interrupted: "bot.status.interrupted",
  cancelled: "bot.status.cancelled",
  failed: "bot.status.failed",
  final: "bot.status.final",
};

/** Simbol + teks (bukan warna saja) dan warna kontras AA untuk setiap status yang tidak berjalan/tidak final. */
const STATUS_STYLE: Record<
  "interrupted" | "cancelled" | "failed" | "awaiting_input",
  { icon: typeof AlertTriangle; box: string; iconClass: string }
> = {
  // Teks selalu text-foreground (kontras >= 4.5:1); warna status hanya pada border dan ikon (komponen non-teks >= 3:1).
  interrupted: {
    icon: AlertTriangle,
    box: "border-status-warning bg-status-warning-bg text-foreground",
    iconClass: "text-status-warning-text",
  },
  // Mockup G4b: banner merah tanpa ikon, "You stopped this response." + tombol Retry kecil.
  cancelled: {
    icon: Ban,
    box: "border-status-danger bg-status-danger-bg text-status-danger-text",
    iconClass: "",
  },
  failed: {
    icon: XCircle,
    box: "border-status-danger bg-status-danger-bg text-foreground",
    iconClass: "text-status-danger-text",
  },
  awaiting_input: {
    icon: MessageCircleQuestion,
    box: "border-border-strong bg-surface-2 text-foreground",
    iconClass: "text-foreground",
  },
};

/**
 * Status jawaban yang dapat dibedakan secara visual (ikon+teks+warna) dan semantik (role alert untuk gagal/terputus,
 * status untuk lainnya). "Selesai" TIDAK pernah ditampilkan di sini: hanya pengumuman sr-only satu kali saat jawaban
 * baru saja menjadi final; token yang datang tidak diumumkan.
 */
export function ChatStreamStatus({
  status,
  errorMessage,
  canRetry,
  onRetry,
  versionNumber,
}: {
  status: StreamStatus | undefined;
  errorMessage?: string;
  canRetry: boolean;
  onRetry: () => void;
  versionNumber?: number;
}) {
  const { t } = useI18n();
  const previous = useRef<StreamStatus | undefined>(status);
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    const before = previous.current;
    previous.current = status;
    // Umumkan sekali hanya untuk transisi berjalan -> final; riwayat yang dimuat tidak diumumkan.
    if (status === "final" && (before === "generating" || before === "partial")) {
      setAnnouncement(t("bot.status.final"));
      const timer = window.setTimeout(() => setAnnouncement(""), 4000);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [status, t]);

  const style =
    status === "interrupted" ||
    status === "cancelled" ||
    status === "failed"
      ? STATUS_STYLE[status]
      : null;

  return (
    <>
      <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </span>
      {status && style && (
        <div
          role={status === "failed" || status === "interrupted" ? "alert" : "status"}
          data-stream-status={status}
          className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-body ${style.box}`}
        >
          {status !== "cancelled" ? <style.icon className={`size-4 shrink-0 ${style.iconClass}`} aria-hidden="true" /> : null}
          <span className="min-w-0 flex-1">
            <span className={status === "cancelled" ? "text-footnote" : "font-semibold"}>{t(STATUS_LABEL[status])}</span>
            {typeof versionNumber === "number" && versionNumber > 1 && (
              <span className="ml-2 text-footnote opacity-80">
                {t("bot.version.current", { n: String(versionNumber) })}
              </span>
            )}
            {errorMessage && <span className="block text-footnote opacity-90">{errorMessage}</span>}
          </span>
          {canRetry && status !== "awaiting_input" && (
            <UnstyledButton
              type="button"
              onClick={onRetry}
              className={status === "cancelled" ? "inline-flex min-h-8 items-center rounded-md border border-current px-3 text-footnote transition-colors hover:bg-background/60" : "inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-current px-3 text-body font-semibold transition-colors hover:bg-background/60 "}
            >
              {status !== "cancelled" ? <RotateCcw className="size-4" aria-hidden="true" /> : null}
              {t(status === "cancelled" ? "bot.status.retryStopped" : "bot.status.retry")}
            </UnstyledButton>
          )}
        </div>
      )}
    </>
  );
}

const VERSION_STATUS_ICON: Record<StreamStatus, typeof AlertTriangle> = {
  generating: Loader2,
  partial: Loader2,
  awaiting_input: MessageCircleQuestion,
  interrupted: AlertTriangle,
  cancelled: Ban,
  failed: XCircle,
  final: CheckCircle2,
};

/** Navigator versi retry. Tombol native tetap dapat dioperasikan dengan keyboard dan perubahan diumumkan. */
export function ChatVersionNavigator({
  versions,
  position,
  onChange,
}: {
  versions: ResponseVersion[];
  position: number;
  onChange: (position: number) => void;
}) {
  const { t } = useI18n();
  if (versions.length === 0) return null;
  const safePosition = Math.min(Math.max(position, 0), versions.length - 1);
  const selected = versions[safePosition];
  const StatusIcon = VERSION_STATUS_ICON[selected.status];
  const announcement = t("bot.versions.announcement", {
    current: String(safePosition + 1),
    total: String(versions.length),
  });
  return (
    <div
      className="flex flex-wrap items-center gap-x-2 gap-y-1 text-body text-muted-foreground"
      data-version-navigator=""
      data-version-status={selected.status}
    >
      <div className="flex items-center gap-1">
        <IconButton
          label={t("bot.versions.previous")}
          size="sm"
          disabled={safePosition === 0}
          onClick={() => onChange(safePosition - 1)}
        >
          <ChevronLeft aria-hidden="true" />
        </IconButton>
        <span className="min-w-12 text-center font-mono text-footnote text-foreground" aria-hidden="true">
          {safePosition + 1} / {versions.length}
        </span>
        <IconButton
          label={t("bot.versions.next")}
          size="sm"
          disabled={safePosition === versions.length - 1}
          onClick={() => onChange(safePosition + 1)}
        >
          <ChevronRight aria-hidden="true" />
        </IconButton>
      </div>
      <span className="inline-flex items-center gap-1.5 text-footnote">
        <StatusIcon
          className={`icon-sm ${selected.status === "generating" || selected.status === "partial" ? "motion-safe:animate-spin" : ""}`}
          aria-hidden="true"
        />
        {t(STATUS_LABEL[selected.status])}
      </span>
      <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </span>
    </div>
  );
}
