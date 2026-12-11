import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, CircleAlert, Sparkles } from "lucide-react";
import { KIND_ICON, KIND_LABEL } from "@/components/chat-explain-kinds";
import { ChatSelectionToolbar, type ExplainRequest, type ExplainStatus } from "@/components/chat-selection-toolbar";
import { ExplainRichText } from "@/components/explain-rich-text";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/icon-button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { findPhraseRange, matchNoteToBlock } from "@/lib/explain-anchor";
import { ChatExplainMargin } from "@/components/chat-explain-margin";
import { againExplainNote, createExplainNote, deleteExplainNote, pinExplainNote, type ExplainResult } from "@/lib/explain-notes-api";
import { removeExplainNote, upsertExplainNote } from "@/lib/chat-store";
import { stripInlineMarkdown } from "@/lib/math-text";
import type { ChatMessage } from "@/lib/chat/types";
import { explainAge, MAX_EXPLAIN_NOTES, type ExplainNote } from "@/lib/explain-notes";

/**
 * Mode Explain (14b.5a + 7.9a + 7.9b, menutup I9.1/crash #185): frasa `anchorQuote` (atau `quote` untuk catatan dari seleksi)
 * ber-catatan digaris-bawahi dengan CSS Highlight API (DOM teks tidak diubah); klik pada frasa membuka popover. Bila frasa tidak
 * ketemu, dipakai ikon penanda di ujung blok. Tidak ada overlay, tidak ada pergeseran kolom chat, dan tidak ada state yang
 * bergantung pada geometri layout: penanda dipasang ke blok DOM lewat portal, dan pemasangan ulang hanya mengubah state bila
 * himpunan (kunci, elemen) benar-benar berbeda. Titik popover memuat/galat Explain dari seleksi dibaca sekali oleh toolbar.
 */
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
  return a.length === b.length && a.every((item, index) => item.key === b[index]!.key && item.note === b[index]!.note && item.host === b[index]!.host && sameRange(item.range, b[index]!.range));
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
  const Icon = KIND_ICON[note.kind];
  const kind = KIND_LABEL[note.kind];
  return (
    <IconButton
      label={`${kind}: ${stripInlineMarkdown(note.title)}`}
      size={28}
      variant="plain"
      className={visible ? "ml-1 inline-flex size-6 align-text-bottom text-accent-link" : "sr-only focus-visible:not-sr-only focus-visible:ml-1 focus-visible:inline-flex focus-visible:size-6 focus-visible:align-text-bottom focus-visible:text-accent-link"}
      data-explain-marker={note.id}
      onClick={(event) => onOpen(event.currentTarget)}
    >
      <Icon aria-hidden="true" className={note.pinned ? "fill-current" : undefined} />
    </IconButton>
  );
}

/** Bingkai popover bersama (catatan, memuat, galat): satu `.pop` di mockup 7.9b-m. */
function CardShell({ at, label, id, onClose, children }: { at: OpenAt["at"]; label: string; id: string; onClose: () => void; children: ReactNode }) {
  const cardRef = useRef<HTMLDivElement>(null);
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
        aria-label={label}
        aria-live="polite"
        className="w-[300px] max-w-[90vw] rounded-xl border-hairline-strong bg-surface-2 px-3.5 pb-[13px] pt-3 text-callout leading-[1.55] text-foreground shadow-none"
        data-explain-card={id}
        // Fokus awal ke kartu, bukan tombol: Esc pertama langsung menutup popover.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          cardRef.current?.focus();
        }}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}

/** Galat yang masuk akal dicoba lagi; kode lain (anggaran, kutipan, batas, pesan hilang) tidak berubah dengan Retry. */
const RETRYABLE = new Set(["explain_model_failed", "explain_invalid_output", "explain_timeout", "offline", "unavailable", "invalid_response"]);
const ERROR_KEY: Record<string, string> = {
  budget_exceeded: "The token limit for a task is too low for this. You can change it in Settings.",
  quote_not_in_message: "Couldn’t match that selection to the answer. Select plain text and try again.",
  invalid_quote: "Couldn’t match that selection to the answer. Select plain text and try again.",
  explain_limit_reached: "This answer already has 20 notes. Delete one to add another.",
  message_not_found: "This answer can no longer be explained.",
  explain_note_not_found: "This answer can no longer be explained.",
};

function Skeleton() {
  return (
    <div aria-hidden="true">
      <div className="my-[7px] h-[9px] w-full animate-pulse rounded-full bg-surface" />
      <div className="my-[7px] h-[9px] w-[92%] animate-pulse rounded-full bg-surface" />
      <div className="my-[7px] h-[9px] w-[60%] animate-pulse rounded-full bg-surface" />
    </div>
  );
}

function Working({ onCancel }: { onCancel: () => void }) {
  return (
    <>
      <Skeleton />
      <div className="mt-2 flex items-center justify-between gap-2 text-footnote text-muted-foreground">
        <span role="status">Explaining…</span>
        <Button type="button" variant="plain" size={24} className="border-hairline-strong font-normal" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </>
  );
}

function Failure({ code, onRetry }: { code: string; onRetry: () => void }) {
  return (
    <>
      <div role="alert" className="flex items-center gap-1.5 text-callout text-destructive-text">
        <CircleAlert className="icon-sm shrink-0" aria-hidden="true" />
        {ERROR_KEY[code] ?? "Couldn’t explain this. Try again."}
      </div>
      {RETRYABLE.has(code) || !(code in ERROR_KEY) ? (
        <div className="mt-2.5 flex gap-1.5">
          <Button type="button" variant="plain" size={24} className="border-hairline-strong font-normal" onClick={onRetry}>
            Retry
          </Button>
        </div>
      ) : null}
    </>
  );
}

function CardTitle() {
  return (
    <h3 className="mb-1 flex items-center gap-1.5 text-callout font-semibold">
      <Sparkles className="icon-sm" aria-hidden="true" />
      Explain
    </h3>
  );
}

type Phase = { kind: "idle" } | { kind: "loading" } | { kind: "error"; code: string };

function NoteCard({ target, at, onClose, onDelete, onAgain }: { target: Target; at: OpenAt["at"]; onClose: () => void; onDelete: (target: Target) => Promise<void>; onAgain: (target: Target) => Promise<ExplainResult> }) {
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const { note } = target;
  const [shown, setShown] = useState(note.current);
  // Versi baru (Explain again) atau catatan berganti: tampilkan versi aktif.
  const { current, versions: versionList } = note;
  const versionCount = versionList.length;
  useEffect(() => setShown(current), [current, versionCount]);
  const version = note.versions[Math.min(shown, note.versions.length - 1)]!;
  const age = explainAge(version.createdAt);
  const again = async () => {
    setPhase({ kind: "loading" });
    const result = await onAgain(target);
    // Cancel selama menunggu: hasil tetap disimpan oleh pemanggil, tampilan tidak berubah lagi.
    setPhase((current) => (current.kind !== "loading" ? current : result.ok ? { kind: "idle" } : { kind: "error", code: result.code }));
  };
  const idle = phase.kind === "idle";
  return (
    <CardShell at={at} label={idle ? stripInlineMarkdown(version.title) : "Explain"} id={note.id} onClose={onClose}>
      {idle ? <h3 className="mb-1 flex items-center gap-1.5 text-callout font-semibold">{stripInlineMarkdown(version.title)}</h3> : <CardTitle />}
      {phase.kind === "loading" ? <Working onCancel={() => setPhase({ kind: "idle" })} /> : null}
      {phase.kind === "error" ? <Failure code={phase.code} onRetry={again} /> : null}
      {idle ? (
        <>
          <ExplainRichText text={version.body} />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 text-footnote text-muted-foreground">
            {note.versions.length > 1 ? (
              <span className="flex items-center whitespace-nowrap" data-explain-versions>
                <IconButton label="Previous version" size={24} variant="plain" disabled={shown <= 0} onClick={() => setShown(shown - 1)}>
                  <ChevronLeft aria-hidden="true" />
                </IconButton>
                <span>{`${shown + 1} of ${note.versions.length}`}</span>
                <IconButton label="Next version" size={24} variant="plain" disabled={shown >= note.versions.length - 1} onClick={() => setShown(shown + 1)}>
                  <ChevronRight aria-hidden="true" />
                </IconButton>
              </span>
            ) : null}
            <span className="whitespace-nowrap">{age ? `${"Explained by Works"} · ${age}` : "Explained by Works"}</span>
          </div>
        </>
      ) : null}
      {phase.kind !== "loading" ? (
        <div className="mt-2.5 flex gap-1.5">
          {idle ? (
            <Button type="button" variant="plain" size={24} disabled={busy} className="border-hairline-strong font-normal" onClick={again}>
              Explain again
            </Button>
          ) : null}
          <Button
            type="button"
            variant="plain"
            size={24}
            disabled={busy}
            className="border-hairline-strong font-normal"
            onClick={async () => {
              setBusy(true);
              await onDelete(target);
              setBusy(false);
            }}
          >
            Delete note
          </Button>
        </div>
      ) : null}
    </CardShell>
  );
}

type Pending = { id: number; messageId: string; quote: string; at: { x: number; y: number }; phase: Exclude<Phase, { kind: "idle" }> };

function PendingCard({ pending, onClose, onRetry }: { pending: Pending; onClose: () => void; onRetry: () => void }) {
  return (
    <CardShell at={pending.at} label="Explain" id="pending" onClose={onClose}>
      <CardTitle />
      {pending.phase.kind === "loading" ? <Working onCancel={onClose} /> : <Failure code={pending.phase.code} onRetry={onRetry} />}
    </CardShell>
  );
}

/** `margin` = mode kartu margin (syarat tampil dihitung pemanggil lewat `marginCardsAllowed`); selain itu marker + popover. */
export function ChatExplainMarkers({ messages, contentRef, margin = false, underline = true }: { messages: ChatMessage[]; contentRef: RefObject<HTMLDivElement | null>; margin?: boolean; underline?: boolean }) {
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
        next.push({ key, messageId, note, host, range: findPhraseRange(block, note.quote ?? note.anchorQuote) });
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
    // Sakelar Margin Explain mati: tanpa garis bawah (marker tetap menjadi jalan masuk ke catatan).
    if (!underline) {
      registry.delete(HIGHLIGHT);
      return;
    }
    const ranges = targets.flatMap((target) => (target.range ? [target.range] : []));
    if (ranges.length > 0) registry.set(HIGHLIGHT, new HighlightCtor(...ranges));
    else registry.delete(HIGHLIGHT);
    return () => {
      registry.delete(HIGHLIGHT);
    };
  }, [targets, underline]);

  const [open, setOpen] = useState<OpenAt | null>(null);
  const openTarget = open ? targets.find((target) => target.key === open.key) : undefined;

  // Klik pada frasa bergaris membuka catatannya; klik yang mengakhiri seleksi teks diabaikan.
  useEffect(() => {
    const column = contentRef.current;
    if (!column) return;
    const onClick = (event: MouseEvent) => {
      if (margin || !underline || !window.getSelection()?.isCollapsed) return;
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
  }, [contentRef, targets, margin, underline]);

  // Explain dari seleksi (7.9b): kartu memuat/galat di titik seleksi, lalu popover catatan baru.
  const pendingSeq = useRef(0);
  const [pending, setPending] = useState<Pending | null>(null);
  const pendingRef = useRef<Pending | null>(null);
  pendingRef.current = pending;

  const run = useCallback(async (request: { messageId: string; quote: string; at: { x: number; y: number } }) => {
    const id = ++pendingSeq.current;
    setOpen(null);
    setPending({ id, ...request, phase: { kind: "loading" } });
    const result = await createExplainNote(request.messageId, request.quote);
    // Cancel/ditutup selama menunggu: catatan tetap disimpan (backend sudah menulisnya), popover tidak dibuka.
    const abandoned = pendingRef.current?.id !== id;
    if (!result.ok) {
      if (!abandoned) setPending((current) => (current?.id === id ? { ...current, phase: { kind: "error", code: result.code } } : current));
      return;
    }
    upsertExplainNote(request.messageId, result.note);
    if (abandoned) return;
    setPending(null);
    setOpen({ key: `${request.messageId}:${result.note.id}`, at: request.at });
  }, []);

  const onAgain = async (target: Target): Promise<ExplainResult> => {
    const result = await againExplainNote(target.messageId, target.note.id);
    if (result.ok) upsertExplainNote(target.messageId, result.note);
    return result;
  };

  const onPin = async (target: Target): Promise<ExplainResult> => {
    const result = await pinExplainNote(target.messageId, target.note.id, !target.note.pinned);
    if (result.ok) upsertExplainNote(target.messageId, result.note);
    return result;
  };

  const statusOf = useCallback(
    (messageId: string): ExplainStatus => {
      const message = messages.find((item) => item.id === messageId);
      if (!message || message.role !== "bot" || message.streaming) return "none";
      return (message.explainNotes?.length ?? 0) >= MAX_EXPLAIN_NOTES ? "full" : "ok";
    },
    [messages],
  );

  const onDelete = async (target: Target) => {
    if (!(await deleteExplainNote(target.messageId, target.note.id))) return;
    removeExplainNote(target.messageId, target.note.id);
    setOpen(null);
  };

  return (
    <>
      {/* Fallback: marker terlihat bila frasa tidak ketemu atau catatan dipin (keputusan 1); mode margin: kartu menggantikan marker dan klik frasa. */}
      {(margin ? [] : targets).map(({ key, note, host, range }) => createPortal(<Marker note={note} visible={!range || note.pinned === true || !underline} onOpen={(el) => setOpen({ key, at: el })} />, host, key))}
      {margin ? <ChatExplainMargin contentRef={contentRef} targets={targets} onPin={onPin} onAgain={onAgain} onDelete={onDelete} /> : null}
      {open && openTarget ? <NoteCard key={open.key} target={openTarget} at={open.at} onClose={() => setOpen(null)} onDelete={onDelete} onAgain={onAgain} /> : null}
      {pending ? <PendingCard key={pending.id} pending={pending} onClose={() => setPending(null)} onRetry={() => void run({ messageId: pending.messageId, quote: pending.quote, at: pending.at })} /> : null}
      <ChatSelectionToolbar
        contentRef={contentRef}
        statusOf={statusOf}
        onExplain={(request: ExplainRequest) => void run({ messageId: request.messageId, quote: request.quote, at: { x: request.x, y: request.y + 8 } })}
      />
    </>
  );
}
