import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronLeft, ChevronRight, Copy, Pin } from "lucide-react";
import { KIND_ICON, KIND_LABEL } from "@/components/chat-explain-kinds";
import { ExplainRichText } from "@/components/explain-rich-text";
import { IconButton } from "@/components/icon-button";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type { ExplainResult } from "@/lib/explain-notes-api";
import { explainAge, type ExplainNote } from "@/lib/explain-notes";
import { fitMarginCard, MARGIN_CARD_MAX_HEIGHT, MARGIN_CARD_WIDTH, MARGIN_GUIDE, MARGIN_RAIL_CLEARANCE, stackMarginCards } from "@/lib/margin-explain";
import { stripInlineMarkdown } from "@/lib/math-text";

/**
 * Kartu catatan Explain di margin kanan kolom chat (30.8b, mockup-margin-explain.html). Kartu `absolute` di lapisan anak scroller
 * (bukan di dalam kolom), jadi tidak mengubah ukuran kolom (K3) dan tidak masuk `lastElementChild` kolom. Posisi dihitung di SATU
 * efek tata letak dari rect frasa/penanda saja lalu ditulis langsung ke `style` (tanpa setState): kartu tidak memengaruhi apa pun
 * yang diukur, sehingga tidak ada siklus umpan balik (crash #185 pada gutter lama). Pemicu hitung ulang: perubahan target, ukuran
 * kolom (ResizeObserver pada kolom, bukan pada kartu), dan resize jendela; semuanya dikumpulkan satu kali per frame.
 */
export type MarginTarget = { key: string; messageId: string; note: ExplainNote; host: HTMLElement; range: Range | null };

type Props = {
  contentRef: RefObject<HTMLDivElement | null>;
  targets: MarginTarget[];
  onPin: (target: MarginTarget) => Promise<ExplainResult>;
  onAgain: (target: MarginTarget) => Promise<ExplainResult>;
  onDelete: (target: MarginTarget) => Promise<void>;
};

const SVG_NS = "http://www.w3.org/2000/svg";

function anchorRect(target: MarginTarget): DOMRect | null {
  try {
    const rect = target.range?.getClientRects()[0] ?? target.range?.getBoundingClientRect();
    if (rect && (rect.width > 0 || rect.height > 0)) return rect;
  } catch {
    /* range terlepas dari dokumen: pakai penanda */
  }
  const host = target.host.getBoundingClientRect();
  return host.height > 0 || host.width > 0 ? host : null;
}

function MarginCard({ target, onPin, onAgain, onDelete }: { target: MarginTarget } & Pick<Props, "onPin" | "onAgain" | "onDelete">) {
  const { note } = target;
  const Icon = KIND_ICON[note.kind];
  const [shown, setShown] = useState(note.current);
  const { current, versions } = note;
  useEffect(() => setShown(current), [current, versions.length]);
  const version = versions[Math.min(shown, versions.length - 1)]!;
  const age = explainAge(version.createdAt);
  const [copied, setCopied] = useState(false);
  const [tipOpen, setTipOpen] = useState(false);
  const [busy, setBusy] = useState<"pin" | "again" | "delete" | null>(null);
  const [failed, setFailed] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const pinned = note.pinned === true;
  const title = stripInlineMarkdown(version.title);

  const copy = () => {
    void navigator.clipboard?.writeText(`${title}\n\n${stripInlineMarkdown(version.body)}`).then(
      () => {
        setCopied(true);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setCopied(false), 1500);
      },
      () => undefined,
    );
  };
  const run = async (kind: "pin" | "again", action: () => Promise<ExplainResult>) => {
    setBusy(kind);
    setFailed(false);
    const result = await action();
    setBusy(null);
    if (!result.ok) setFailed(true);
  };

  return (
    <aside
      role="note"
      aria-label={`${KIND_LABEL[note.kind]}: ${title}`}
      data-explain-margin-card={note.id}
      className={`group flex flex-col rounded-xl border-[0.5px] bg-surface-2 px-3 pb-2.5 pt-1.5 text-callout text-foreground ${pinned ? "border-accent" : "border-hairline-strong"}`}
      style={{ maxHeight: MARGIN_CARD_MAX_HEIGHT }}
    >
      <header className="flex h-7 shrink-0 items-center gap-1.5 text-footnote text-muted-foreground">
        <span className="flex flex-1 items-center gap-1.5">
          <Icon className="icon-sm" aria-hidden="true" />
          {KIND_LABEL[note.kind]}
        </span>
        <TooltipProvider>
          <Tooltip open={copied || tipOpen} onOpenChange={setTipOpen}>
            <TooltipTrigger asChild>
              <IconButton label="Copy note" size={24} variant="plain" className={copied ? "text-success-text" : undefined} onClick={copy}>
                {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              </IconButton>
            </TooltipTrigger>
            <TooltipContent side="bottom">{copied ? "Copied" : "Copy"}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
        <IconButton
          label={pinned ? "Unpin note" : "Pin note"}
          size={24}
          variant="plain"
          aria-pressed={pinned}
          disabled={busy === "pin"}
          className={pinned ? "text-accent-link" : undefined}
          tooltip={pinned ? "Unpin" : "Pin"}
          tooltipSide="bottom"
          onClick={() => void run("pin", () => onPin(target))}
        >
          <Pin aria-hidden="true" className={pinned ? "fill-current" : undefined} />
        </IconButton>
      </header>
      <h3 className="mb-0.5 mt-0.5 shrink-0 text-callout font-semibold leading-[1.35]">{title}</h3>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain text-muted-foreground [scrollbar-width:thin]">
        <ExplainRichText text={version.body} />
      </div>
      <div className="mt-1.5 shrink-0 text-footnote text-muted-foreground">{age ? `Explained by Works · ${age}` : "Explained by Works"}</div>
      {/* Baris aksi menyimpan ruangnya (hanya tampil saat hover/fokus) agar tinggi kartu tetap dan tumpukan tidak bergeser. */}
      <div className="mt-1.5 flex shrink-0 flex-wrap items-center gap-1.5 opacity-0 transition-opacity duration-(--duration-fast) group-focus-within:opacity-100 group-hover:opacity-100">
        <Button type="button" variant="plain" size={24} disabled={busy !== null} className="border-hairline-strong font-normal" onClick={() => void run("again", () => onAgain(target))}>
          {busy === "again" ? "Explaining…" : "Explain again"}
        </Button>
        <Button
          type="button"
          variant="plain"
          size={24}
          disabled={busy !== null}
          className="border-hairline-strong font-normal"
          onClick={async () => {
            setBusy("delete");
            await onDelete(target);
            setBusy(null);
          }}
        >
          Delete note
        </Button>
        {versions.length > 1 ? (
          <span className="ml-auto flex items-center whitespace-nowrap text-footnote text-muted-foreground" data-explain-versions>
            <IconButton label="Previous version" size={24} variant="plain" disabled={shown <= 0} onClick={() => setShown(shown - 1)}>
              <ChevronLeft aria-hidden="true" />
            </IconButton>
            <span>{`${shown + 1} of ${versions.length}`}</span>
            <IconButton label="Next version" size={24} variant="plain" disabled={shown >= versions.length - 1} onClick={() => setShown(shown + 1)}>
              <ChevronRight aria-hidden="true" />
            </IconButton>
          </span>
        ) : null}
      </div>
      {failed ? (
        <div role="alert" className="mt-1 shrink-0 text-footnote text-destructive-text">
          Couldn’t update this note. Try again.
        </div>
      ) : null}
    </aside>
  );
}

export function ChatExplainMargin({ contentRef, targets, onPin, onAgain, onDelete }: Props) {
  const [layer, setLayer] = useState<HTMLElement | null>(null);
  const slots = useRef(new Map<string, HTMLElement>());
  const targetsRef = useRef(targets);
  targetsRef.current = targets;

  // Lapisan = anak scroller (induk kolom): ikut tergulir bersama isi, di luar alur kolom.
  useLayoutEffect(() => {
    const scroller = contentRef.current?.parentElement;
    if (!scroller) return;
    const element = document.createElement("div");
    element.setAttribute("data-explain-margin-layer", "");
    element.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;overflow:visible";
    scroller.appendChild(element);
    setLayer(element);
    return () => {
      element.remove();
      setLayer(null);
    };
  }, [contentRef]);

  const place = useCallback(() => {
    const content = contentRef.current;
    const scroller = content?.parentElement;
    if (!content || !scroller) return;
    const bounds = scroller.getBoundingClientRect();
    const column = content.getBoundingClientRect();
    const { gap, width } = fitMarginCard(bounds.right - MARGIN_RAIL_CLEARANCE - column.right);
    const left = column.right - bounds.left + scroller.scrollLeft + gap;
    const entries = targetsRef.current.flatMap((target) => {
      const slot = slots.current.get(target.key);
      const rect = anchorRect(target);
      if (!slot) return [];
      slot.style.width = `${width}px`; // sebelum offsetHeight: kartu yang lebih sempit bisa lebih tinggi
      if (!rect) {
        slot.style.visibility = "hidden";
        return [];
      }
      return [{ slot, y: rect.top + rect.height / 2 - bounds.top + scroller.scrollTop, x: rect.left, height: slot.offsetHeight }];
    });
    entries.sort((a, b) => a.y - b.y || a.x - b.x);
    const placed = stackMarginCards(entries);
    entries.forEach((entry, index) => {
      const { top, elbow } = placed[index]!;
      entry.slot.style.left = `${left}px`;
      entry.slot.style.top = `${top}px`;
      entry.slot.style.visibility = "";
      const svg = entry.slot.querySelector("svg");
      if (!svg) return;
      svg.style.left = `-${gap}px`;
      svg.style.width = `${gap}px`;
      const dotY = entry.y - top;
      const cardY = dotY + elbow;
      svg.querySelector("path")?.setAttribute("d", Math.abs(elbow) < 2 ? `M4 ${dotY} H${gap}` : `M4 ${dotY} H${gap / 2} V${cardY} H${gap}`);
      svg.querySelector("circle")?.setAttribute("cy", String(dotY));
    });
  }, [contentRef]);

  // Satu efek tata letak per perubahan target; ResizeObserver mengamati kolom saja (kartu absolute tidak mengubah ukurannya).
  useLayoutEffect(() => {
    place();
    const content = contentRef.current;
    let frame = 0;
    const schedule = () => {
      if (!frame) {
        frame = window.requestAnimationFrame(() => {
          frame = 0;
          place();
        });
      }
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    if (content) observer?.observe(content);
    // Tinggi kartu berubah (pager versi, Explain again): hitung ulang; place hanya menulis left/top, ukuran kartu tidak berubah.
    slots.current.forEach((slot) => observer?.observe(slot));
    window.addEventListener("resize", schedule);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", schedule);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [contentRef, place, targets, layer]);

  if (!layer) return null;
  return createPortal(
    targets.map((target) => (
      <div
        key={target.key}
        ref={(element) => {
          if (element) slots.current.set(target.key, element);
          else slots.current.delete(target.key);
        }}
        className="absolute"
        style={{ left: 0, top: 0, visibility: "hidden", width: MARGIN_CARD_WIDTH }}
      >
        <svg aria-hidden="true" className="pointer-events-none absolute overflow-visible text-emphasis" style={{ left: -MARGIN_GUIDE, top: 0, width: MARGIN_GUIDE, height: 1 }} data-explain-guide="">
          <path d="" fill="none" stroke="currentColor" strokeWidth="1" />
          <circle cx="4" cy="0" r="3.5" fill="currentColor" xmlns={SVG_NS} />
        </svg>
        <MarginCard target={target} onPin={onPin} onAgain={onAgain} onDelete={onDelete} />
      </div>
    )),
    layer,
  );
}
