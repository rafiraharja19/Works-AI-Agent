import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Check, Copy, Lightbulb, Pin, PinOff, Puzzle, Sparkles, SquareCode } from "lucide-react";
import { ExplainRichText } from "@/components/explain-rich-text";
import { IconButton } from "@/components/icon-button";
import { stripInlineMarkdown } from "@/lib/math-text";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import type { ChatMessage } from "@/lib/chat/types";
import type { ExplainKind, ExplainNote } from "@/lib/explain-notes";
import {
  compactKeys,
  fitCards,
  gutterGeometry,
  requiredShift,
  matchNoteToBlock,
  pickCardIds,
  stageOf,
  visibility,
} from "@/lib/explain-gutter";
import { cn } from "@/lib/utils";
import { UnstyledButton } from "@/components/ui/unstyled";

/**
 * Mode Explain (Phase 306): kartu penjelas di kanan kolom chat, tersambung garis ke paragraf asalnya.
 * Hanya kartu paragraf yang dekat tengah layar tampil penuh (maks 3); yang di tepi masih berupa garis yang memanjang
 * sesuai progres scroll. Murni overlay: tidak mengubah tata letak chat dan tidak menangkap pointer di luar kartu.
 * Perhitungan memakai event scroll langsung (bukan rAF) agar tetap sinkron dan dapat diverifikasi.
 */

const KIND_ICON: Record<ExplainKind, typeof Lightbulb> = {
  reason: Lightbulb,
  fun_fact: Sparkles,
  code_breakdown: SquareCode,
  context: Puzzle,
};
const DEFAULT_CARD_HEIGHT = 150;
const PINNED_TOP = 16;
const COPIED_MS = 1600;

type Placement = {
  key: string;
  note: ExplainNote;
  /** Berbagi blok jangkar dengan catatan lain: isi dipangkas 4 baris sampai dibuka. */
  compact: boolean;
  /** Titik awal garis di tepi kanan blok, relatif ke overlay. */
  x0: number;
  y: number;
  /** Visibilitas 0..1 (lihat `visibility`): 1 di zona terang, 0 di tepi layar. */
  progress: number;
  /** Jarak jangkar ke tengah layar (pecahan tinggi viewport), untuk urutan bila beberapa kartu sama terang. */
  distance: number;
  line: number;
  card: number;
};

type Measure = {
  left: number;
  width: number;
  height: number;
  /** Batas atas kartu: di bawah tombol panel file (yang melayang di pojok kanan atas). */
  topInset: number;
  placements: Placement[];
} | null;

/** Jarak aman antara tombol panel file dan kartu pertama. */
const TOGGLE_CLEARANCE = 12;

function collectBlocks(messageEl: Element): HTMLElement[] {
  return Array.from(messageEl.querySelectorAll(".chat-prose")).flatMap((root) =>
    Array.from(root.children).filter((child): child is HTMLElement => child instanceof HTMLElement),
  );
}

function sameMeasure(a: Measure, b: Measure): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (a.left !== b.left || a.width !== b.width || a.height !== b.height || a.topInset !== b.topInset) return false;
  if (a.placements.length !== b.placements.length) return false;
  return a.placements.every((item, index) => {
    const other = b.placements[index];
    return (
      item.key === other.key &&
      item.compact === other.compact &&
      item.x0 === other.x0 &&
      item.y === other.y &&
      Math.abs(item.progress - other.progress) < 0.01
    );
  });
}

export function ChatExplainGutter({
  messages,
  scrollRef,
  contentRef,
  disabled,
  shift,
  onShiftChange,
}: {
  messages: ChatMessage[];
  scrollRef: RefObject<HTMLDivElement | null>;
  contentRef: RefObject<HTMLDivElement | null>;
  /** true saat panel kanan (file/artifact/preview) terbuka atau layar tidak lebar. */
  disabled: boolean;
  /** Pergeseran kolom chat (px, ke kiri) yang SEDANG diterapkan induk lewat transform. */
  shift: number;
  onShiftChange: (shift: number) => void;
}) {
  const { t } = useI18n();
  const overlayRef = useRef<HTMLDivElement>(null);
  const blockCache = useRef(new Map<string, HTMLElement>());
  const cardRefs = useRef(new Map<string, HTMLElement>());
  const [measure, setMeasure] = useState<Measure>(null);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [pinned, setPinned] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [copied, setCopied] = useState<string | null>(null);

  const notes = useMemo(
    () =>
      messages.flatMap((message) =>
        message.role === "bot" && !message.streaming && message.explainNotes?.length
          ? message.explainNotes.map((note) => ({ key: `${message.id}:${note.id}`, messageId: message.id, note }))
          : [],
      ),
    [messages],
  );
  const noteIndex = useMemo(() => new Map(notes.map((item) => [item.key, item])), [notes]);

  const recompute = useCallback(() => {
    const overlay = overlayRef.current;
    const scroller = scrollRef.current;
    const column = contentRef.current;
    let next: Measure = null;
    if (!disabled && notes.length > 0 && overlay && scroller && column) {
      const overlayRect = overlay.getBoundingClientRect();
      const scrollRect = scroller.getBoundingClientRect();
      const columnRect = column.getBoundingClientRect();
      onShiftChange(
        requiredShift(overlayRect.left, overlayRect.right, columnRect.left + shift, columnRect.right + shift),
      );
      const geometry = gutterGeometry(overlayRect.right, columnRect.right);
      if (geometry && scrollRect.height > 0) {
        const placements: Placement[] = [];
        const resolved: Array<{ key: string; note: ExplainNote; block: HTMLElement }> = [];
        for (const { key, messageId, note } of notes) {
          const messageEl = document.getElementById(`msg-${messageId}`);
          if (!messageEl) continue;
          const messageRect = messageEl.getBoundingClientRect();
          if (messageRect.bottom < scrollRect.top || messageRect.top > scrollRect.bottom) continue;
          let block = blockCache.current.get(key);
          if (!block || !block.isConnected || !messageEl.contains(block)) {
            const blocks = collectBlocks(messageEl);
            const index = matchNoteToBlock(note, blocks.map((element) => element.textContent ?? ""));
            block = index >= 0 ? blocks[index] : undefined;
            if (block) blockCache.current.set(key, block);
            else blockCache.current.delete(key);
          }
          if (!block) continue;
          resolved.push({ key, note, block });
        }
        // Dua catatan atau lebih pada satu blok jangkar (mis. dua butir satu daftar) memakai kartu ringkas.
        const compact = compactKeys(resolved.map(({ key, block }) => ({ key, block })));
        for (const { key, note, block } of resolved) {
          const rect = block.getBoundingClientRect();
          if (rect.height === 0) continue;
          const anchorY = rect.top + Math.min(rect.height / 2, 80);
          const progress = visibility(anchorY, scrollRect.top, scrollRect.height);
          if (progress <= 0) continue;
          const stage = stageOf(progress);
          placements.push({
            key,
            note,
            compact: compact.has(key),
            x0: Math.min(rect.right, column.getBoundingClientRect().right) - overlayRect.left,
            y: anchorY - overlayRect.top,
            progress,
            distance: Math.abs(anchorY - (scrollRect.top + scrollRect.height / 2)) / scrollRect.height,
            line: stage.line,
            card: stage.card,
          });
        }
        const toggle = document.querySelector<HTMLElement>("[data-files-toggle]");
        const topInset = toggle
          ? Math.max(PINNED_TOP, Math.round(toggle.getBoundingClientRect().bottom + TOGGLE_CLEARANCE - overlayRect.top))
          : PINNED_TOP;
        next = {
          left: geometry.left - overlayRect.left,
          width: geometry.width,
          height: overlayRect.height,
          topInset,
          placements,
        };
      }
    }
    else if (disabled || notes.length === 0) onShiftChange(0);
    setMeasure((previous) => (sameMeasure(previous, next) ? previous : next));
  }, [contentRef, disabled, notes, onShiftChange, scrollRef, shift]);

  // Pergeseran kolom memakai transisi CSS (tanpa event layout): ukur ulang setelah selesai.
  useEffect(() => {
    const timer = window.setTimeout(recompute, 360);
    return () => window.clearTimeout(timer);
  }, [recompute, shift]);

  useEffect(() => {
    recompute();
    const scroller = scrollRef.current;
    const column = contentRef.current;
    scroller?.addEventListener("scroll", recompute, { passive: true });
    window.addEventListener("resize", recompute);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(recompute);
    if (observer) {
      if (column) observer.observe(column);
      if (scroller) observer.observe(scroller);
    }
    return () => {
      scroller?.removeEventListener("scroll", recompute);
      window.removeEventListener("resize", recompute);
      observer?.disconnect();
    };
  }, [contentRef, recompute, scrollRef]);

  // Percakapan berganti: lepas cache DOM dan sematan milik pesan yang sudah tidak ada.
  useEffect(() => {
    blockCache.current.clear();
    setPinned((current) => current.filter((key) => noteIndex.has(key)));
  }, [noteIndex]);

  useLayoutEffect(() => {
    const measured: Record<string, number> = {};
    // offsetHeight: tinggi tata letak apa adanya (getBoundingClientRect ikut mengecil oleh transform scale saat fade-in).
    for (const [key, element] of cardRefs.current) measured[key] = element.offsetHeight;
    setHeights((previous) => {
      // Tinggi kartu yang sedang tidak tampil (ditolak `fitCards`) dipertahankan: tanpa itu tingginya kembali ke nilai
      // bawaan, kartu diterima lagi, terukur lebih tinggi, ditolak lagi, dan berkedip tanpa henti.
      const next = { ...previous, ...measured };
      const keys = Object.keys(next);
      return keys.length === Object.keys(previous).length && keys.every((key) => previous[key] === next[key])
        ? previous
        : next;
    });
  }); // sengaja tanpa dependensi: setiap render (kartu baru diterima/ekspansi) diukur; setHeights tak mengubah state bila sama

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), COPIED_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const toggleExpanded = (key: string) =>
    setExpanded((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]));
  const togglePin = (key: string) =>
    setPinned((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]));
  const copyNote = async (key: string, note: ExplainNote) => {
    try {
      await navigator.clipboard.writeText(`${stripInlineMarkdown(note.title)}\n${stripInlineMarkdown(note.body)}`);
      setCopied(key);
    } catch {
      /* clipboard tidak tersedia: abaikan, tanpa umpan balik palsu */
    }
  };

  const pinnedItems = pinned.flatMap((key) => {
    const item = noteIndex.get(key);
    return item ? [item] : [];
  });
  const pinnedKeys = new Set(pinned);
  if (!measure && pinnedItems.length === 0) {
    return <div ref={overlayRef} aria-hidden="true" className="pointer-events-none absolute inset-0" />;
  }

  const visible = measure?.placements ?? [];
  const unpinned = visible.filter((item) => !pinnedKeys.has(item.key));
  const showCards = pickCardIds(
    unpinned.map((item) => ({ id: item.key, progress: item.progress, distance: item.distance })),
  );
  const topInset = measure?.topInset ?? PINNED_TOP;
  const pinnedHeight = pinnedItems.reduce((sum, item) => sum + (heights[item.key] ?? DEFAULT_CARD_HEIGHT) + 12, 0);
  // Urutan `showCards` = prioritas (paling terang/dekat tengah dulu); kartu yang tidak muat TIDAK tampil (garisnya tetap).
  const tops = fitCards(
    unpinned
      .filter((item) => showCards.has(item.key))
      .sort((a, b) => b.progress - a.progress || a.distance - b.distance)
      .map((item) => ({ id: item.key, desiredTop: item.y - 18, height: heights[item.key] ?? DEFAULT_CARD_HEIGHT })),
    topInset + pinnedHeight,
    (measure?.height ?? 0) - 120,
  );
  const left = measure?.left ?? 0;
  const width = measure?.width ?? 0;

  const renderCard = (
    key: string,
    note: ExplainNote,
    style: React.CSSProperties,
    isPinned: boolean,
    interactive: boolean,
    compact = false,
  ) => {
    const Icon = KIND_ICON[note.kind];
    const canToggle = compact && !isPinned;
    const clamped = canToggle && !expanded.includes(key);
    return (
      <article
        key={key}
        ref={(element) => {
          if (element) cardRefs.current.set(key, element);
          else cardRefs.current.delete(key);
        }}
        data-explain-card={note.id}
        data-pinned={isPinned || undefined}
        aria-hidden={interactive ? undefined : true}
        style={{ left, width, ...style }}
        className={cn(
          "absolute rounded-xl border border-border bg-surface p-3 text-card-foreground",
          interactive ? "pointer-events-auto" : "pointer-events-none",
        )}
      >
        <header className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-footnote font-semibold text-muted-foreground">
            <Icon className="size-3.5" aria-hidden="true" />
            {t(`bot.explainKind.${note.kind}` as TranslationKey)}
          </span>
          <span className="flex items-center gap-0.5">
            <IconButton
              label={t("bot.explainCopy")}
              size="sm"
              showTooltip
              tabIndex={interactive ? 0 : -1}
              onClick={() => void copyNote(key, note)}
            >
              {copied === key ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            </IconButton>
            <IconButton
              label={isPinned ? t("bot.explainUnpin") : t("bot.explainPin")}
              size="sm"
              showTooltip
              pressed={isPinned}
              tabIndex={interactive ? 0 : -1}
              onClick={() => togglePin(key)}
            >
              {isPinned ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}
            </IconButton>
          </span>
        </header>
        <h3 className={cn("mt-1 text-body font-semibold leading-snug", clamped && "line-clamp-1")}>
          {stripInlineMarkdown(note.title)}
        </h3>
        <ExplainRichText text={note.body} clamp={clamped} />
        {canToggle && (
          <UnstyledButton
            type="button"
            tabIndex={interactive ? 0 : -1}
            aria-expanded={!clamped}
            onClick={() => toggleExpanded(key)}
            className="mt-1 text-footnote font-semibold text-primary hover:underline"
          >
            {t(clamped ? "bot.explainMore" : "bot.explainLess")}
          </UnstyledButton>
        )}
      </article>
    );
  };

  let pinnedTop = topInset;
  return (
    <div ref={overlayRef} className="pointer-events-none absolute inset-0 z-10 overflow-hidden" data-explain-gutter="">
      <svg className="absolute inset-0 size-full" aria-hidden="true">
        {unpinned.map((item) => {
          const top = tops.get(item.key);
          const cardShown = showCards.has(item.key) && top !== undefined;
          const targetY = cardShown && top !== undefined ? top + 18 : item.y;
          const x1 = left;
          const mid = item.x0 + (x1 - item.x0) * 0.55;
          return (
            <g key={item.key} className="text-muted-foreground" style={{ opacity: 0.35 + item.line * 0.5 }}>
              <circle cx={item.x0} cy={item.y} r={2.5} fill="currentColor" />
              <path
                d={`M ${item.x0} ${item.y} C ${mid} ${item.y}, ${mid} ${targetY}, ${x1} ${targetY}`}
                fill="none"
                stroke="currentColor"
                strokeWidth={1.25}
                strokeLinecap="round"
                pathLength={1}
                strokeDasharray={1}
                strokeDashoffset={1 - item.line}
              />
            </g>
          );
        })}
      </svg>
      <div role="complementary" aria-label={t("bot.explainRegion")}>
        {pinnedItems.map((item) => {
          const style = { top: pinnedTop };
          pinnedTop += (heights[item.key] ?? DEFAULT_CARD_HEIGHT) + 12;
          return renderCard(item.key, item.note, style, true, true);
        })}
        {unpinned
          .filter((item) => tops.has(item.key) && item.card > 0.02)
          .map((item) =>
            renderCard(
              item.key,
              item.note,
              {
                top: tops.get(item.key) ?? item.y,
                opacity: item.card,
                transform: `translateX(${Math.round((1 - item.card) * -14)}px) scale(${0.96 + item.card * 0.04})`,
                transformOrigin: "left center",
              },
              false,
              item.card > 0.5,
              item.compact,
            ),
          )}
      </div>
      <span className="sr-only" role="status" aria-live="polite">
        {copied ? t("bot.explainCopied") : ""}
      </span>
    </div>
  );
}
