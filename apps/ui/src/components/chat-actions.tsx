import { useRef, useState, useSyncExternalStore } from "react";
import { Bookmark, Check, Copy, GitFork, Loader2, MoreHorizontal, Pause, RotateCcw, Volume2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { notify } from "@/lib/notify";
import { IconButton } from "@/components/icon-button";
import { plainCalcText } from "@/lib/calc/plain";
import { MessageTimestamp } from "@/lib/format-message-time";
import { fetchTtsAudioInfo } from "@/lib/chat-sse";
import { useQuery } from "@tanstack/react-query";
import { formatTokens } from "@/lib/context-usage";
import { usageApi } from "@/lib/settings-api";
import { toolLabel } from "@/lib/tool-descriptions";
import { useChapters } from "@/components/chat-chapters";
import { isTtsActive, playTts, stopTts, subscribeTts } from "@/lib/tts-player";

const btn = "hover:bg-surface-2 hover:text-foreground";
const MAX_CALL_ROWS = 5;

/** 14c-3: daftar panggilan provider giliran ini di tooltip `.usage`. Dimuat saat tooltip dibuka; maksimal 5 baris, sisanya "+N more". */
function UsageCalls({ conversationId, turnNo }: { conversationId: string; turnNo: number }) {
  const query = useQuery({ queryKey: ["usage", "calls", conversationId, turnNo], queryFn: () => usageApi.calls(conversationId, turnNo), staleTime: 30_000 });
  const calls = query.data?.calls ?? [];
  if (calls.length === 0) return null;
  return (
    <span data-usage-calls="" className="mt-1.5 block border-t-[0.5px] border-border pt-1.5">
      {calls.slice(0, MAX_CALL_ROWS).map((call) => (
        <span key={call.call_no} className="flex justify-between gap-2 tabular-nums">
          <span className="min-w-0 truncate">{`${call.call_no}. ${toolLabel(call.tool, "(answer)")}`}</span>
          <span className="shrink-0">{`${formatTokens((call.input_tokens ?? 0) + (call.output_tokens ?? 0))} · ${call.cost_usd === null ? "no price" : `$${call.cost_usd < 0.001 ? call.cost_usd.toPrecision(2) : call.cost_usd.toFixed(3)}`}`}</span>
        </span>
      ))}
      {calls.length > MAX_CALL_ROWS ? <span className="block">{`+${calls.length - MAX_CALL_ROWS} more`}</span> : null}
    </span>
  );
}

/** Action bar rendered *below* every AI answer (never inside the copied text). */
export function ChatActionBar({
  messageId,
  createdAt,
  text,
  canRetry,
  onRetry,
  onFork,
  forkDisabled = false,
  model,
  inputTokens,
  outputTokens,
  costUsd,
  conversationId,
  turnNo,
}: {
  messageId: string;
  createdAt: number;
  text: string;
  canRetry: boolean;
  onRetry: () => Promise<boolean>;
  /** Fork pindah ke menu More (14b 7.5); tanpa handler, itemnya tidak tampil. */
  onFork?: () => void;
  forkDisabled?: boolean;
  /** L5.1: pemakaian giliran untuk tooltip `.usage`; tanpa token, bagian usage tidak tampil. */
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
  /** 14c-3: untuk rincian panggilan di tooltip; tanpa keduanya, rincian tidak tampil. */
  conversationId?: string | null;
  turnNo?: number;
}) {
  const [copied, setCopied] = useState(false);
  const [usageOpen, setUsageOpen] = useState(false);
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
      notify.error("Could not copy the text.");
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
        notify.error("Failed to play audio. Try again.");
      };
      playTts(messageId, audio);
      await audio.play();
    } catch {
      notify.error("Failed to play audio. Try again.");
    } finally {
      setLoadingAudio(false);
    }
  };

  const retry = async () => {
    setRetrying(true);
    const ok = await onRetry();
    setRetrying(false);
    if (!ok) notify.error("Could not regenerate the answer.");
  };

  return (
    <div className="space-y-1.5">
      {/* Mockup `.acts`: gap 2, margin 4px 0 6px 0 (B12: tanpa offset -8px, ikon kiri tidak terpotong); tombol 28px (IconButton sm), ikon 15px. */}
      <div
        data-message-actions=""
        className={`mt-1 mr-0 mb-1.5 ml-0 flex max-w-full flex-wrap items-center gap-0.5 transition-opacity duration-(--duration-fast) [@media(hover:hover)]:opacity-0 focus-within:opacity-100 group-hover/message:opacity-100`}
      >
        {/* Urutan mockup: Copy, Retry, Pin as chapter, Read aloud, More. */}
        <IconButton
          data-hit
          size={28}
          label="Copy answer"
          showTooltip
          onClick={() => void copy()}
          className={`${btn} ${copied ? "bg-primary/10 text-primary" : ""}`}
          aria-pressed={copied}
        >
          {copied ? <Check className="text-primary" aria-hidden /> : <Copy aria-hidden />}
        </IconButton>
        {copied && (
          <span aria-live="polite" className="text-footnote text-primary">
            {"✓ Copied"}
          </span>
        )}
        {canRetry && (
          <IconButton
            data-hit
            size={28}
            label="Regenerate answer"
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
          size={28}
          label={pinned ? "Unpin chapter" : "Pin as chapter"}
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
          size={28}
          label={loadingAudio ? "Generating audio…" : speaking ? "Pause audio" : "Read answer aloud"}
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
            <IconButton data-hit size={28} label="Answer actions" showTooltip className={btn}>
              <MoreHorizontal aria-hidden />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {onFork && (
              <DropdownMenuItem disabled={forkDisabled} onSelect={() => onFork()}>
                <GitFork aria-hidden />
                Continue in a new conversation
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        {/* `.usage` (mockup): model · token · biaya, tooltip rincian saat hover atau fokus. cost_usd kosong = "$0" + keterangan harga. */}
        {inputTokens !== undefined && outputTokens !== undefined && (
          <span data-usage="" tabIndex={0} onMouseEnter={() => setUsageOpen(true)} onFocus={() => setUsageOpen(true)} className="group/usage relative ml-1.5 cursor-default rounded-md px-1.5 py-0.5 text-caption hover:bg-surface hover:text-foreground focus-visible:bg-surface">
            {[model, `${formatTokens(inputTokens + outputTokens)} tokens`, `$${costUsd === undefined ? "0" : costUsd < 0.001 ? costUsd.toPrecision(2) : costUsd.toFixed(3)}`].filter(Boolean).join(" · ")}
            <span
              data-usage-tip=""
              role="tooltip"
              className="pointer-events-none absolute bottom-6 left-0 z-(--z-menu) hidden w-64 rounded-lg border-hairline-strong bg-surface-2 px-2.5 py-2 text-caption leading-relaxed text-muted-foreground group-hover/usage:block group-focus-visible/usage:block"
            >
              {`Input ${formatTokens(inputTokens)}`}
              <br />
              {`Output ${formatTokens(outputTokens)}`}
              {costUsd === undefined && (
                <>
                  <br />
                  Price not set for this model
                </>
              )}
              {usageOpen && conversationId && turnNo ? <UsageCalls conversationId={conversationId} turnNo={turnNo} /> : null}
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
