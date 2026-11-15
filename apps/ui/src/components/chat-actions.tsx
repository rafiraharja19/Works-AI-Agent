import { useRef, useState, useSyncExternalStore } from "react";
import { Bookmark, Check, Copy, GitFork, Loader2, MoreHorizontal, Pause, RotateCcw, Volume2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { notify } from "@/lib/notify";
import { IconButton } from "@/components/icon-button";
import { plainCalcText } from "@/lib/calc/plain";
import { MessageTimestamp } from "@/lib/format-message-time";
import { useI18n } from "@/lib/i18n";
import { fetchTtsAudioInfo } from "@/lib/chat-sse";
import { formatTokens } from "@/lib/context-usage";
import { useChapters } from "@/components/chat-chapters";
import { isTtsActive, playTts, stopTts, subscribeTts } from "@/lib/tts-player";

const btn = "hover:bg-surface-2 hover:text-foreground";

/** Action bar rendered *below* every AI answer (never inside the copied text). */
export function ChatActionBar({
  messageId,
  createdAt,
  text,
  canRetry,
  onRetry,
  onFork,
  forkDisabled = false,
  alwaysVisible = false,
  model,
  inputTokens,
  outputTokens,
  costUsd,
}: {
  messageId: string;
  createdAt: number;
  text: string;
  canRetry: boolean;
  onRetry: () => Promise<boolean>;
  /** Fork pindah ke menu More (14b 7.5); tanpa handler, itemnya tidak tampil. */
  onFork?: () => void;
  forkDisabled?: boolean;
  /** Jawaban terakhir selalu menampilkan aksi; jawaban lain baru saat hover atau fokus (14b.10a-4). */
  alwaysVisible?: boolean;
  /** L5.1: pemakaian giliran untuk tooltip `.usage`; tanpa token, bagian usage tidak tampil. */
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const speaking = useSyncExternalStore(subscribeTts, () => isTtsActive(messageId));
  const [loadingAudio, setLoadingAudio] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [retrying, setRetrying] = useState(false);
  const chapters = useChapters();
  const pinned = chapters?.byMessage.has(messageId) ?? false;

  const copy = async () => {
    try {
      // Tanpa blok ```calc dan token [[val:..]]/[[calc:..]]: angka dan rumus jadi teks biasa.
      await navigator.clipboard.writeText(plainCalcText(text, { equations: "latex" }));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      notify.error(t("bot.copyFailed"));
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
        notify.error(t("bot.ttsFailed"));
      };
      playTts(messageId, audio);
      await audio.play();
    } catch {
      notify.error(t("bot.ttsFailed"));
    } finally {
      setLoadingAudio(false);
    }
  };

  const retry = async () => {
    setRetrying(true);
    const ok = await onRetry();
    setRetrying(false);
    if (!ok) notify.error(t("bot.retryFailed"));
  };

  return (
    <div className="space-y-1.5">
      {/* Mockup `.acts`: gap 2, margin 4px 0 6px -8px; tombol 28px (IconButton sm), ikon 15px. */}
      <div
        data-message-actions=""
        className={`mt-1 mr-0 mb-1.5 -ml-2 flex max-w-full flex-wrap items-center gap-0.5 transition-opacity duration-(--duration-fast) ${
          alwaysVisible ? "" : "[@media(hover:hover)]:opacity-0 focus-within:opacity-100 group-hover/message:opacity-100"
        }`}
      >
        {/* Urutan mockup: Copy, Retry, Pin as chapter, Read aloud, More. */}
        <IconButton
          data-hit
          size="sm"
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
        {canRetry && (
          <IconButton
            data-hit
            size="sm"
            label={t("bot.retry")}
            showTooltip
            disabled={retrying}
            onClick={() => void retry()}
            className={`${btn} ${retrying ? "bg-surface-2 text-foreground" : ""}`}
          >
            <RotateCcw className={retrying ? "animate-spin" : ""} aria-hidden />
          </IconButton>
        )}
        {/* Kelas `.pinned` (--text-accent) saat pesan sudah jadi chapter; klik lagi melepas. */}
        <IconButton
          data-hit
          size="sm"
          label={pinned ? t("bot.unpinChapter") : t("bot.pinChapter")}
          showTooltip
          disabled={!chapters}
          aria-pressed={pinned}
          onClick={() => void chapters?.toggle(messageId)}
          className={`${btn} ${pinned ? "text-accent-link" : ""}`}
        >
          <Bookmark aria-hidden />
        </IconButton>
        <IconButton
          data-hit
          size="sm"
          label={loadingAudio ? t("bot.ttsLoading") : speaking ? t("bot.pause") : t("bot.listen")}
          showTooltip
          onClick={() => void speak()}
          disabled={loadingAudio}
          aria-pressed={speaking}
          className={`${btn} ${speaking ? "bg-primary/10 text-primary" : ""}`}
        >
          {loadingAudio ? <Loader2 className="animate-spin" aria-hidden /> : speaking ? <Pause aria-hidden /> : <Volume2 aria-hidden />}
        </IconButton>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton data-hit size="sm" label={t("bot.moreActions")} showTooltip className={btn}>
              <MoreHorizontal aria-hidden />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {onFork && (
              <DropdownMenuItem disabled={forkDisabled} onSelect={() => onFork()}>
                <GitFork className="icon-md" aria-hidden />
                {t("bot.treeFork")}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        {/* `.usage` (mockup): model · token · biaya, tooltip rincian saat hover atau fokus. cost_usd kosong = "$0" + keterangan harga. */}
        {inputTokens !== undefined && outputTokens !== undefined && (
          <span data-usage="" tabIndex={0} className="group/usage relative ml-1.5 cursor-default rounded-md px-1.5 py-0.5 text-caption hover:bg-surface hover:text-foreground focus-visible:bg-surface">
            {[model, t("usage.tokens", { n: formatTokens(inputTokens + outputTokens) }), `$${costUsd === undefined ? "0" : costUsd < 0.001 ? costUsd.toPrecision(2) : costUsd.toFixed(3)}`].filter(Boolean).join(" · ")}
            <span
              data-usage-tip=""
              role="tooltip"
              className="pointer-events-none absolute bottom-6 left-0 z-(--z-menu) hidden w-52 rounded-lg border-hairline-strong bg-surface-2 px-2.5 py-2 text-caption leading-relaxed text-muted-foreground group-hover/usage:block group-focus-visible/usage:block"
            >
              {t("usage.input", { n: formatTokens(inputTokens) })}
              <br />
              {t("usage.output", { n: formatTokens(outputTokens) })}
              {costUsd === undefined && (
                <>
                  <br />
                  {t("usage.priceNotSet")}
                </>
              )}
            </span>
          </span>
        )}
        {/* Waktu relatif 11px muted di kanan, selalu tampil selama baris terlihat. */}
        <span data-message-time="" className="ml-auto">
          <MessageTimestamp createdAt={createdAt} className="text-caption" />
        </span>
      </div>
    </div>
  );
}
