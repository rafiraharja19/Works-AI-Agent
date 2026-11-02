import { type ReactNode, useRef, useState, useSyncExternalStore } from "react";
import { Check, Copy, Loader2, MessageCircleMore, Pause, RotateCcw, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { IconButton } from "@/components/icon-button";
import { plainCalcText } from "@/lib/calc/plain";
import { MessageTimestamp } from "@/lib/format-message-time";
import { useI18n } from "@/lib/i18n";
import { fetchTtsAudioInfo } from "@/lib/chat-sse";
import { isTtsActive, playTts, stopTts, subscribeTts } from "@/lib/tts-player";

const btn = "hover:bg-surface-2 hover:text-foreground";

/** Action bar rendered *below* every AI answer (never inside the copied text). */
export function ChatActionBar({
  messageId,
  createdAt,
  text,
  canRetry,
  onRetry,
  forkAction,
  readingAction,
  onSideChat,
  alwaysVisible = false,
}: {
  messageId: string;
  createdAt: number;
  text: string;
  canRetry: boolean;
  onRetry: () => Promise<boolean>;
  /** Tombol cabang (fork), dirender setelah Ulangi. */
  forkAction?: ReactNode;
  /** Ikon Mode baca (jawaban panjang); sudah berukuran/berstyle sejajar tombol aksi lain. */
  readingAction?: ReactNode;
  /** Phase 308: buka Side Chat /btw untuk jawaban ini; hanya diberikan untuk jawaban terakhir. */
  onSideChat?: () => void;
  /** Jawaban terakhir selalu menampilkan aksi; jawaban lain baru saat hover atau fokus (14b.10a-4). */
  alwaysVisible?: boolean;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const speaking = useSyncExternalStore(subscribeTts, () => isTtsActive(messageId));
  const [loadingAudio, setLoadingAudio] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [retrying, setRetrying] = useState(false);

  const copy = async () => {
    try {
      // Tanpa blok ```calc dan token [[val:..]]/[[calc:..]]: angka dan rumus jadi teks biasa.
      await navigator.clipboard.writeText(plainCalcText(text, { equations: "latex" }));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error(t("bot.copyFailed"));
    }
  };

  const speak = async () => {
    if (speaking) {
      stopTts(messageId);
      return;
    }
    if (loadingAudio) return;
    setLoadingAudio(true);
    try {
      const { blob, truncated } = await fetchTtsAudioInfo(plainCalcText(text, { equations: "omit" }));
      if (truncated) toast.info(t("bot.ttsTruncated"));
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => {
        stopTts(messageId);
        URL.revokeObjectURL(url);
      };
      audio.onerror = () => {
        stopTts(messageId);
        URL.revokeObjectURL(url);
        toast.error(t("bot.ttsFailed"));
      };
      playTts(messageId, audio);
      await audio.play();
    } catch {
      toast.error(t("bot.ttsFailed"));
    } finally {
      setLoadingAudio(false);
    }
  };

  const retry = async () => {
    setRetrying(true);
    const ok = await onRetry();
    setRetrying(false);
    if (!ok) toast.error(t("bot.retryFailed"));
  };

  return (
    <div className="space-y-1.5">
      <div
        data-message-actions=""
        className={`flex max-w-full flex-wrap items-center gap-1 pl-1 transition-opacity duration-(--duration-fast) ${
          alwaysVisible ? "" : "[@media(hover:hover)]:opacity-0 focus-within:opacity-100 group-hover/message:opacity-100"
        }`}
      >
        {/* Urutan: Salin, Bacakan, Ulangi, Cabang, Side Chat, Mode baca. Semua ikon bertooltip. */}
        <IconButton
          data-hit
          label={t("bot.copyText")}
          showTooltip
          onClick={() => void copy()}
          className={`${btn} ${copied ? "bg-primary/10 text-primary" : ""}`}
          aria-pressed={copied}
        >
          {copied ? <Check className="text-primary" aria-hidden /> : <Copy aria-hidden />}
        </IconButton>
        {copied && (
          <span aria-live="polite" className="text-footnote text-primary">
            {t("bot.copiedText")}
          </span>
        )}
        <IconButton
          data-hit
          label={loadingAudio ? t("bot.ttsLoading") : speaking ? t("bot.pause") : t("bot.listen")}
          showTooltip
          onClick={() => void speak()}
          disabled={loadingAudio}
          aria-pressed={speaking}
          className={`${btn} ${speaking ? "bg-primary/10 text-primary" : ""}`}
        >
          {loadingAudio ? <Loader2 className="animate-spin" aria-hidden /> : speaking ? <Pause aria-hidden /> : <Volume2 aria-hidden />}
        </IconButton>
        {canRetry && (
          <IconButton
          data-hit
            label={t("bot.retry")}
            showTooltip
            disabled={retrying}
            onClick={() => void retry()}
            className={`${btn} ${retrying ? "bg-surface-2 text-foreground" : ""}`}
          >
            <RotateCcw className={retrying ? "animate-spin" : ""} aria-hidden />
          </IconButton>
        )}
        {forkAction}
        {onSideChat && (
          <IconButton data-hit label={t("bot.sideChatOpen")} showTooltip onClick={onSideChat} className={btn}>
            <MessageCircleMore aria-hidden />
          </IconButton>
        )}
        {readingAction}
        <MessageTimestamp createdAt={createdAt} />
      </div>
    </div>
  );
}
