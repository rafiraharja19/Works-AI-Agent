import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";

/**
 * Toolbar seleksi Explain (14b 7.9a, `.tb` di mockup): muncul di atas teks jawaban yang dipilih. Posisi dihitung sekali saat
 * seleksi berubah dan disimpan sebagai koordinat tetap; tidak ada observer ukuran, jadi tidak ada umpan balik layout (#185).
 * Hanya "Copy"; "Explain" menyusul di 7.9b.
 */
type Spot = { x: number; y: number; text: string };

export function ChatSelectionToolbar({ contentRef }: { contentRef: RefObject<HTMLDivElement | null> }) {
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
      setSpot({ x: rect.left, y: rect.top, text });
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
  return createPortal(
    <div
      role="toolbar"
      aria-label={t("bot.explainToolbar")}
      data-explain-toolbar
      className="border-hairline-strong fixed z-(--z-menu) flex gap-0.5 rounded-lg bg-surface-2 p-[3px]"
      style={{ left: Math.max(8, spot.x), top: Math.max(8, spot.y - 38) }}
      // Klik di toolbar tidak boleh menghapus seleksi sebelum teksnya disalin.
      onMouseDown={(event) => event.preventDefault()}
    >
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
    </div>,
    document.body,
  );
}
