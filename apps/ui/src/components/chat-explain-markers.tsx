import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, Lightbulb, Puzzle, Sparkles, SquareCode } from "lucide-react";
import { ExplainRichText } from "@/components/explain-rich-text";
import { IconButton } from "@/components/icon-button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { matchNoteToBlock } from "@/lib/explain-anchor";
import { stripInlineMarkdown } from "@/lib/math-text";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import type { ChatMessage } from "@/lib/chat/types";
import type { ExplainKind, ExplainNote } from "@/lib/explain-notes";

/**
 * Mode Explain (14b.5a, menutup I9.1/crash #185): setiap catatan menjadi penanda kecil di ujung paragraf asalnya dan isinya
 * muncul sebagai popover. Tidak ada overlay, tidak ada pergeseran kolom chat, dan tidak ada state yang bergantung pada
 * geometri layout: penanda dipasang ke blok DOM lewat portal, dan pemasangan ulang hanya mengubah state bila himpunan
 * (kunci, elemen) benar-benar berbeda.
 */
const KIND_ICON: Record<ExplainKind, typeof Lightbulb> = { reason: Lightbulb, fun_fact: Sparkles, code_breakdown: SquareCode, context: Puzzle };
const COPIED_MS = 1600;

type Target = { key: string; note: ExplainNote; host: HTMLElement };

function collectBlocks(messageEl: Element): HTMLElement[] {
  return Array.from(messageEl.querySelectorAll(".chat-prose")).flatMap((root) => Array.from(root.children).filter((child): child is HTMLElement => child instanceof HTMLElement));
}

function sameTargets(a: Target[], b: Target[]): boolean {
  return a.length === b.length && a.every((item, index) => item.key === b[index]!.key && item.host === b[index]!.host);
}

function Marker({ note }: { note: ExplainNote }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const Icon = KIND_ICON[note.kind];
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), COPIED_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const kind = t(`bot.explainKind.${note.kind}` as TranslationKey);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <IconButton label={`${kind}: ${stripInlineMarkdown(note.title)}`} size="sm" variant="plain" className="ml-1 inline-flex size-6 align-text-bottom text-accent-link" data-explain-marker={note.id}>
          <Icon aria-hidden="true" />
        </IconButton>
      </PopoverTrigger>
      <PopoverContent
        ref={contentRef}
        align="start"
        className="w-80 max-w-[90vw] p-3"
        data-explain-card={note.id}
        // Fokus awal ke kartu, bukan tombol Copy: fokus di Copy membuka tooltip-nya dan Esc pertama hanya menutup tooltip itu.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          contentRef.current?.focus();
        }}
      >
        <header className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-footnote font-semibold text-muted-foreground">
            <Icon className="icon-sm" aria-hidden="true" />
            {kind}
          </span>
          <IconButton
            label={t("bot.explainCopy")}
            size="sm"
            showTooltip
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(`${stripInlineMarkdown(note.title)}\n${stripInlineMarkdown(note.body)}`);
                setCopied(true);
              } catch {
                /* clipboard tidak tersedia: tanpa umpan balik palsu */
              }
            }}
          >
            {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          </IconButton>
        </header>
        <h3 className="mt-1 text-body font-semibold leading-snug">{stripInlineMarkdown(note.title)}</h3>
        <ExplainRichText text={note.body} />
        <span className="sr-only" role="status" aria-live="polite">
          {copied ? t("bot.explainCopied") : ""}
        </span>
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
        next.push({ key, note, host });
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

  return <>{targets.map(({ key, note, host }) => createPortal(<Marker note={note} />, host, key))}</>;
}
