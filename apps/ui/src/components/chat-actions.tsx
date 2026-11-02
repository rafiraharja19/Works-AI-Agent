import { type ReactNode, useRef, useState, useSyncExternalStore } from "react";
import { Check, Copy, Loader2, MessageCircleMore, Pause, RotateCcw, ThumbsDown, ThumbsUp, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { IconButton } from "@/components/icon-button";
import { plainCalcText } from "@/lib/calc/plain";
import { MessageTimestamp } from "@/lib/format-message-time";
import { useI18n } from "@/lib/i18n";
import {
  FEEDBACK_REASON_SLUGS,
  type FeedbackReason,
  useAiFeedback,
} from "@/lib/ai-feedback";
import { fetchTtsAudioInfo } from "@/lib/chat-sse";
import { isTtsActive, playTts, stopTts, subscribeTts } from "@/lib/tts-player";
import { UnstyledButton } from "@/components/ui/unstyled";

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
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const speaking = useSyncExternalStore(subscribeTts, () => isTtsActive(messageId));
  const [loadingAudio, setLoadingAudio] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [showCommentPrompt, setShowCommentPrompt] = useState(false);
  const [commentDraft, setCommentDraft] = useState("");
  const [reasons, setReasons] = useState<FeedbackReason[]>([]);
  const [savingComment, setSavingComment] = useState(false);
  const { value, submit, saveComment, saving, enabled } = useAiFeedback(messageId);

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

  const vote = async (next: "like" | "dislike") => {
    if (!enabled) {
      toast.error(t("bot.feedbackAuth"));
      return;
    }
    const wasDislike = value === "dislike";
    const ok = await submit(next);
    if (!ok) {
      toast.error(t("bot.feedbackFailed"));
      return;
    }
    if (next === "dislike" && !wasDislike) {
      setCommentDraft("");
      setReasons([]);
      setShowCommentPrompt(true);
    } else {
      setShowCommentPrompt(false);
    }
    if (next === "like") toast.success(t("bot.feedbackThanks"));
  };

  const submitComment = async () => {
    setSavingComment(true);
    const ok = await saveComment({ reasons, text: commentDraft });
    setSavingComment(false);
    setShowCommentPrompt(false);
    if (!ok) toast.error(t("bot.feedbackFailed"));
  };

  const toggleReason = (reason: FeedbackReason) => {
    setReasons((current) =>
      current.includes(reason) ? current.filter((item) => item !== reason) : [...current, reason],
    );
  };

  const retry = async () => {
    setRetrying(true);
    const ok = await onRetry();
    setRetrying(false);
    if (!ok) toast.error(t("bot.retryFailed"));
  };

  return (
    <div className="space-y-1.5">
      <div className="flex max-w-full flex-wrap items-center gap-1 pl-1">
        {/* Urutan: Salin, Suka, Tidak suka, Bacakan, Ulangi, Cabang, Side Chat, Mode baca. Semua ikon bertooltip. */}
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
          label={t("bot.like")}
          showTooltip
          disabled={saving}
          onClick={() => void vote("like")}
          aria-pressed={value === "like"}
          className={`${btn} ${value === "like" ? "bg-primary/10 text-primary" : ""}`}
        >
          <ThumbsUp aria-hidden />
        </IconButton>
        <IconButton
          data-hit
          label={t("bot.dislike")}
          showTooltip
          disabled={saving}
          onClick={() => void vote("dislike")}
          aria-pressed={value === "dislike"}
          className={`${btn} ${value === "dislike" ? "bg-destructive/10 text-destructive-text" : ""}`}
        >
          <ThumbsDown aria-hidden />
        </IconButton>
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
      {showCommentPrompt && (
        <div className="ml-1 w-full max-w-md space-y-3 rounded-xl border border-border bg-surface p-3.5">
          <p className="text-footnote leading-relaxed text-muted-foreground">
            {t("bot.feedbackQualityNote")}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {FEEDBACK_REASON_SLUGS.map((reason) => (
              <UnstyledButton
                key={reason}
                type="button"
                onClick={() => toggleReason(reason)}
                aria-pressed={reasons.includes(reason)}
                className={`inline-flex h-8 items-center rounded-full border px-3 text-footnote transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  reasons.includes(reason)
                    ? "border-accent bg-accent/10 font-semibold text-foreground"
                    : "border-border text-muted-foreground hover:bg-surface-2 hover:text-foreground"
                }`}
              >
                {t(`bot.feedbackReason.${reason}`)}
              </UnstyledButton>
            ))}
          </div>
          <input
            type="text"
            value={commentDraft}
            onChange={(e) => setCommentDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void submitComment();
              }
            }}
            placeholder={t("bot.feedbackCommentPlaceholder")}
            aria-label={t("bot.feedbackCommentPlaceholder")}
            className="h-9 w-full rounded-lg border border-border-control bg-background px-3 font-sans text-body text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
          <div className="flex items-center justify-end gap-1.5">
            <UnstyledButton
              type="button"
              onClick={() => setShowCommentPrompt(false)}
              className="inline-flex h-9 items-center rounded-lg px-3 text-body text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {t("bot.feedbackCommentSkip")}
            </UnstyledButton>
            <UnstyledButton
              type="button"
              disabled={savingComment}
              onClick={() => void submitComment()}
              className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-body font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t("bot.feedbackCommentSend")}
            </UnstyledButton>
          </div>
        </div>
      )}
    </div>
  );
}
