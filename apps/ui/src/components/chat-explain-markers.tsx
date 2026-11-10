import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Lightbulb, Puzzle, Sparkles, SquareCode } from "lucide-react";
import { ChatSelectionToolbar } from "@/components/chat-selection-toolbar";
import { ExplainRichText } from "@/components/explain-rich-text";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/icon-button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { findPhraseRange, matchNoteToBlock } from "@/lib/explain-anchor";
import { deleteExplainNote } from "@/lib/explain-notes-api";
import { removeExplainNote } from "@/lib/chat-store";
import { stripInlineMarkdown } from "@/lib/math-text";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import type { ChatMessage } from "@/lib/chat/types";
import type { ExplainKind, ExplainNote } from "@/lib/explain-notes";

/**
 * Mode Explain (14b.5a + 7.9a, menutup I9.1/crash #185): frasa `anchorQuote` ber-catatan digaris-bawahi dengan CSS Highlight
 * API (DOM teks tidak diubah); klik pada frasa membuka popover. Bila frasa tidak ketemu, dipakai ikon penanda di ujung blok. Tidak ada overlay, tidak ada pergeseran kolom chat, dan tidak ada state yang bergantung pada
 * geometri layout: penanda dipasang ke blok DOM lewat portal, dan pemasangan ulang hanya mengubah state bila himpunan
 * (kunci, elemen) benar-benar berbeda.
 */
const KIND_ICON: Record<ExplainKind, typeof Lightbulb> = { reason: Lightbulb, fun_fact: Sparkles, code_breakdown: SquareCode, context: Puzzle };
const HIGHLIGHT = "explain-note";

type Target = { key: string; messageId: string; note: ExplainNote; host: HTMLElement; range: Range | null };

function collectBlocks(messageEl: Element): HTMLElement[] {
  return Array.from(messageEl.querySelectorAll(".chat-prose")).flatMap((root) => Array.from(root.children).filter((child): child is HTMLElement => child instanceof HTMLElement));
}

function sameRange(a: Range | null, b: Range | null): boolean {
  if (!a || !b) return a === b;
  return a.startContainer === b.startContainer && a.startOffset === b.startOffset && a.endContainer === b.endContainer && a.endOffset === b.endOffset;
}

function sameTargets(a: Target[], b: Target[]): boolean {
  return a.length === b.length && a.every((item, index) => item.key === b[index]!.key && item.host === b[index]!.host && sameRange(item.range, b[index]!.range));
}

type OpenAt = { key: string; at: { x: number; y: number } | HTMLElement };

/** Titik klik -> posisi teks (Chromium: caretRangeFromPoint; standar: caretPositionFromPoint). */
function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  const doc = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null; caretRangeFromPoint?: (x: number, y: number) => Range | null };
  const position = doc.caretPositionFromPoint?.(x, y);
  if (position) return { node: position.offsetNode, offset: position.offset };
  const range = doc.caretRangeFromPoint?.(x, y);
  return range ? { node: range.startContainer, offset: range.startOffset } : null;
}

/** Penanda tombol: dipakai bila frasa tidak ketemu (terlihat) atau sebagai jalur keyboard untuk frasa bergaris (tersembunyi sampai fokus). */
function Marker({ note, visible, onOpen }: { note: ExplainNote; visible: boolean; onOpen: (el: HTMLElement) => void }) {
  const { t } = useI18n();
  const Icon = KIND_ICON[note.kind];
  const kind = t(`bot.explainKind.${note.kind}` as TranslationKey);
  return (
    <IconButton
      label={`${kind}: ${stripInlineMarkdown(note.title)}`}
      size="sm"
      variant="plain"
      className={visible ? "ml-1 inline-flex size-6 align-text-bottom text-accent-link" : "sr-only focus-visible:not-sr-only focus-visible:ml-1 focus-visible:inline-flex focus-visible:size-6 focus-visible:align-text-bottom focus-visible:text-accent-link"}
      data-explain-marker={note.id}
      onClick={(event) => onOpen(event.currentTarget)}
    >
      <Icon aria-hidden="true" />
    </IconButton>
  );
}

function NoteCard({ target, at, onClose, onDelete }: { target: Target; at: OpenAt["at"]; onClose: () => void; onDelete: (target: Target) => Promise<void> }) {
  const { t } = useI18n();
  const cardRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const { note } = target;
  const kind = t(`bot.explainKind.${note.kind}` as TranslationKey);
  return (
    <Popover open onOpenChange={(open) => !open && onClose()}>
      {at instanceof HTMLElement ? (
        <PopoverAnchor virtualRef={{ current: at }} />
      ) : (
        <PopoverAnchor asChild>
          <span aria-hidden="true" className="pointer-events-none fixed size-0" style={{ left: at.x, top: at.y }} />
        </PopoverAnchor>
      )}
      <PopoverContent
        ref={cardRef}
        align="start"
        role="dialog"
        aria-label={stripInlineMarkdown(note.title)}
        className="w-[300px] max-w-[90vw] rounded-xl border-hairline-strong bg-surface-2 px-3.5 pb-[13px] pt-3 text-callout leading-[1.55] text-foreground shadow-none"
        data-explain-card={note.id}
        // Fokus awal ke kartu, bukan tombol: Esc pertama langsung menutup popover.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          cardRef.current?.focus();
        }}
      >
        <h3 className="mb-1 flex items-center gap-1.5 text-callout font-semibold">{stripInlineMarkdown(note.title)}</h3>
        <ExplainRichText text={note.body} />
        <div className="mt-2 text-footnote text-muted-foreground">{kind}</div>
        <div className="mt-2.5 flex gap-1.5">
          <Button
            type="button"
            variant="plain"
            size="sm"
            disabled={busy}
            className="border-hairline-strong font-normal"
            onClick={async () => {
              setBusy(true);
              await onDelete(target);
              setBusy(false);
            }}
          >
            {t("bot.explainDelete")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function ChatExplainMarkers({ messages, contentRef }: { messages: ChatMessage[]; contentRef: RefObject<HTMLDivElement | null> }) {
  const [targets, setTargets] = useState<Target[]>([]);
  const hosts = useRef(new Map<string, HTMLElement>());

  const notes = useMemo(
    () => messages.flatMap((message) => (message.role === "bot" && !message.streaming && message.explainNotes?.length ? message.explainNotes.map((note) => ({ key: `${message.id}:${note.id}`, messageId: message.id, note })) : [])),
    [messages],
  );

  useEffect(() => {
    const column = contentRef.current;
    if (notes.length === 0 || !column) {
      setTargets((current) => (current.length === 0 ? current : []));
      return;
    }
    let frame = 0;
    const resolve = () => {
      frame = 0;
      const next: Target[] = [];
      for (const { key, messageId, note } of notes) {
        const messageEl = document.getElementById(`msg-${messageId}`);
        if (!messageEl) continue;
        const blocks = collectBlocks(messageEl);
        const index = matchNoteToBlock(note, blocks.map((element) => element.textContent ?? ""));
        const block = index >= 0 ? blocks[index] : undefined;
        if (!block) continue;
        let host = hosts.current.get(key);
        if (!host || !block.contains(host)) {
          host = document.createElement("span");
          host.setAttribute("data-explain-host", "");
          block.appendChild(host);
          hosts.current.set(key, host);
        }
        next.push({ key, messageId, note, host, range: findPhraseRange(block, note.anchorQuote) });
      }
      setTargets((current) => (sameTargets(current, next) ? current : next));
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(resolve);
    };
    resolve();
    // Pesan di luar layar bisa baru dirender belakangan: pasang ulang bila isi kolom berubah (maksimal satu kali per frame).
    const observer = typeof MutationObserver === "undefined" ? null : new MutationObserver(schedule);
    observer?.observe(column, { childList: true, subtree: true });
    return () => {
      observer?.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [contentRef, notes]);

  // Percakapan berganti: buang host milik catatan yang sudah tidak ada.
  useEffect(() => {
    const live = new Set(notes.map((item) => item.key));
    for (const [key, host] of hosts.current) {
      if (!live.has(key)) {
        host.remove();
        hosts.current.delete(key);
      }
    }
  }, [notes]);

  // Garis bawah frasa lewat CSS Highlight API: tidak menyentuh DOM teks.
  useEffect(() => {
    const registry = typeof CSS === "undefined" ? undefined : (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
    const HighlightCtor = (window as unknown as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight;
    if (!registry || !HighlightCtor) return;
    const ranges = targets.flatMap((target) => (target.range ? [target.range] : []));
    if (ranges.length > 0) registry.set(HIGHLIGHT, new HighlightCtor(...ranges));
    else registry.delete(HIGHLIGHT);
    return () => {
      registry.delete(HIGHLIGHT);
    };
  }, [targets]);

  const [open, setOpen] = useState<OpenAt | null>(null);
  const openTarget = open ? targets.find((target) => target.key === open.key) : undefined;

  // Klik pada frasa bergaris membuka catatannya; klik yang mengakhiri seleksi teks diabaikan.
  useEffect(() => {
    const column = contentRef.current;
    if (!column) return;
    const onClick = (event: MouseEvent) => {
      if (!window.getSelection()?.isCollapsed) return;
      const caret = caretAt(event.clientX, event.clientY);
      if (!caret) return;
      const hit = targets.find((target) => {
        try {
          return target.range?.isPointInRange(caret.node, caret.offset);
        } catch {
          return false;
        }
      });
      if (hit) setOpen({ key: hit.key, at: { x: event.clientX, y: event.clientY } });
    };
    column.addEventListener("click", onClick);
    return () => column.removeEventListener("click", onClick);
  }, [contentRef, targets]);

  const onDelete = async (target: Target) => {
    if (!(await deleteExplainNote(target.messageId, target.note.id))) return;
    removeExplainNote(target.messageId, target.note.id);
    setOpen(null);
  };

  return (
    <>
      {targets.map(({ key, note, host, range }) => createPortal(<Marker note={note} visible={!range} onOpen={(el) => setOpen({ key, at: el })} />, host, key))}
      {open && openTarget ? <NoteCard key={open.key} target={openTarget} at={open.at} onClose={() => setOpen(null)} onDelete={onDelete} /> : null}
      <ChatSelectionToolbar contentRef={contentRef} />
    </>
  );
}
