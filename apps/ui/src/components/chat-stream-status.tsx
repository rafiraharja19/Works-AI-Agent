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
import { describeCode } from "@/lib/describe-error";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import type { ResponseVersion, StreamStatus } from "@/lib/stream-status";
import { WarningCard, type WarningTone } from "@/components/warning-card";

const STATUS_LABEL: Record<StreamStatus, TranslationKey> = {
  generating: "bot.status.generating",
  partial: "bot.status.partial",
  awaiting_input: "bot.status.awaiting",
  interrupted: "bot.status.interrupted",
  cancelled: "bot.status.cancelled",
  failed: "bot.status.failed",
  final: "bot.status.final",
};

/** Nada + ikon per status (kartu peringatan L2.5); "dihentikan pengguna" memakai nada danger tanpa ikon. */
const CARD: Record<"interrupted" | "cancelled" | "failed", { tone: WarningTone; icon?: typeof AlertTriangle }> = {
  interrupted: { tone: "warning", icon: AlertTriangle },
  cancelled: { tone: "danger" },
  failed: { tone: "danger", icon: XCircle },
};

/**
 * Status jawaban yang dapat dibedakan secara visual (ikon+teks+warna) dan semantik (role alert untuk gagal/terputus,
 * status untuk lainnya). "Selesai" TIDAK pernah ditampilkan di sini: hanya pengumuman sr-only satu kali saat jawaban
 * baru saja menjadi final; token yang datang tidak diumumkan.
 */
export function ChatStreamStatus({
  status,
  errorMessage,
  errorCode,
  canRetry,
  onRetry,
  versionNumber,
}: {
  status: StreamStatus | undefined;
  errorMessage?: string;
  errorCode?: string;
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

  // L6.3: galat berkode dikenal → judul + saran dari describeError; timeout punya judul sendiri; kode tak dikenal tetap judul generik.
  const known = status === "failed" && errorCode ? describeCode(errorCode) : null;
  const cause = known?.known ? known : null;
  const failTitle = errorCode === "timeout" ? t("bot.status.timeout") : cause?.title;
  const detail = cause?.hint ?? errorMessage;

  const card = status === "interrupted" || status === "cancelled" || status === "failed" ? CARD[status] : null;

  return (
    <>
      <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </span>
      {status && card && (
        <WarningCard
          tone={card.tone}
          icon={card.icon}
          role={status === "failed" || status === "interrupted" ? "alert" : "status"}
          data-stream-status={status}
          title={
            <>
              {failTitle ?? t(STATUS_LABEL[status])}
              {typeof versionNumber === "number" && versionNumber > 1 && (
                <span className="ml-2 text-footnote font-normal opacity-80">
                  {t("bot.version.current", { n: String(versionNumber) })}
                </span>
              )}
            </>
          }
          detail={detail}
          action={
            canRetry
              ? { label: t(status === "cancelled" ? "bot.status.retryStopped" : "bot.status.retry"), onClick: onRetry, icon: RotateCcw }
              : undefined
          }
        />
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
