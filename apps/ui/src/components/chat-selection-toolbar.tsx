import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Copy, Info, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";

/**
 * Toolbar seleksi Explain (14b 7.9a, `.tb` di mockup): muncul di atas teks jawaban yang dipilih. Posisi dihitung sekali saat
 * seleksi berubah dan disimpan sebagai koordinat tetap; tidak ada observer ukuran, jadi tidak ada umpan balik layout (#185).
 * 7.9b: tombol "Explain" di samping "Copy" (nonaktif dengan alasan bila jawaban sudah 20 catatan).
 */
type Spot = { x: number; y: number; bottom: number; text: string; messageId: string | null };

export type ExplainRequest = { messageId: string; quote: string; x: number; y: number };
/** `ok` = boleh, `full` = batas 20 catatan, `none` = pesan ini tidak bisa di-Explain (bukan jawaban bot, masih streaming, tak dikenal). */
export type ExplainStatus = "ok" | "full" | "none";

export const EXPLAIN_MAX_QUOTE = 1000; // explain_notes.MAX_QUOTE_CHARS
const EXPLAIN_MIN_QUOTE = 3;

export function ChatSelectionToolbar({
  contentRef,
  statusOf,
  onExplain,
}: {
  contentRef: RefObject<HTMLDivElement | null>;
  statusOf: (messageId: string) => ExplainStatus;
  onExplain: (request: ExplainRequest) => void;
}) {
  const { t } = useI18n();
  const [spot, setSpot] = useState<Spot | null>(null);
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);

  useEffect(() => {
    const read = () => {
      const selection = window.getSelection();
      const column = contentRef.current;
      const text = selection?.toString().trim() ?? "";
      const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
      const anchor = range?.commonAncestorContainer;
      const host = anchor instanceof Element ? anchor : anchor?.parentElement;
      if (!column || !range || selection?.isCollapsed || !text || !host?.closest(".chat-prose") || !column.contains(host)) {
        setSpot((current) => (current ? null : current));
        return;
      }
      const rect = range.getBoundingClientRect();
      const messageId = host.closest<HTMLElement>('[id^="msg-"]')?.id.slice(4) ?? null;
      setSpot({ x: rect.left, y: rect.top, bottom: rect.bottom, text, messageId });
    };
    const onUp = () => window.setTimeout(read, 0);
    const onChange = () => {
      if (window.getSelection()?.isCollapsed) setSpot((current) => (current ? null : current));
    };
    document.addEventListener("mouseup", onUp);
    document.addEventListener("keyup", onUp);
    document.addEventListener("selectionchange", onChange);
    return () => {
      document.removeEventListener("mouseup", onUp);
      document.removeEventListener("keyup", onUp);
      document.removeEventListener("selectionchange", onChange);
      window.clearTimeout(timer.current);
    };
  }, [contentRef]);

  if (!spot) return null;
  const quote = spot.text.split(/\s+/).join(" ").slice(0, EXPLAIN_MAX_QUOTE);
  const status = spot.messageId && quote.length >= EXPLAIN_MIN_QUOTE ? statusOf(spot.messageId) : "none";
  const full = status === "full";
  const left = Math.max(8, spot.x);
  const top = Math.max(8, spot.y - 38);
  return createPortal(
    <>
    <div
      role="toolbar"
      aria-label={t("bot.explainToolbar")}
      data-explain-toolbar
      className="border-hairline-strong fixed z-(--z-menu) flex gap-0.5 rounded-lg bg-surface-2 p-[3px]"
      style={{ left, top }}
      // Klik di toolbar tidak boleh menghapus seleksi sebelum teksnya disalin.
      onMouseDown={(event) => event.preventDefault()}
    >
      {status !== "none" ? (
        <Button
          type="button"
          variant="plain"
          size="sm"
          className={`h-[26px] gap-1 rounded-md px-2 font-normal ${full ? "opacity-40" : ""}`}
          aria-disabled={full || undefined}
          aria-describedby={full ? "explain-limit-tip" : undefined}
          data-explain-run
          onClick={() => {
            if (full || !spot.messageId) return;
            onExplain({ messageId: spot.messageId, quote, x: spot.x, y: spot.bottom });
            window.getSelection()?.removeAllRanges();
          }}
        >
          <Sparkles className="icon-sm" aria-hidden="true" />
          {t("bot.explainRun")}
        </Button>
      ) : null}
      <Button
        type="button"
        variant="plain"
        size="sm"
        className="h-[26px] gap-1 rounded-md px-2 font-normal"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(spot.text);
            setCopied(true);
            window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => setCopied(false), 1600);
          } catch {
            /* clipboard tidak tersedia: tanpa umpan balik palsu */
          }
        }}
      >
        <Copy className="icon-sm" aria-hidden="true" />
        {copied ? t("bot.explainCopied") : t("bot.explainCopy")}
      </Button>
    </div>
    {full ? (
      <div id="explain-limit-tip" role="status" className="border-hairline-strong fixed z-(--z-menu) max-w-[260px] rounded-lg bg-surface-2 px-2.5 py-1.5 text-footnote text-muted-foreground" style={{ left: Math.max(8, Math.min(left + 170, window.innerWidth - 268)), top }}>
        <Info className="icon-sm mr-1 inline align-text-bottom" aria-hidden="true" />
        {t("bot.explainFull")}
      </div>
    ) : null}
    </>,
    document.body,
  );
}
