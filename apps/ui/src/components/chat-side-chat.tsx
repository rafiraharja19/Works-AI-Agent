import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeftToLine, ArrowRightToLine, CornerUpLeft, Copy, Eye, Loader2, Plus, X } from "lucide-react";
import { notify } from "@/lib/notify";
import { ActivityStreamHeader } from "@/components/activity/activity-stream-header";
import { ChatMarkdown } from "@/components/chat-markdown";
import { ChatComposer } from "@/components/chat-composer";
import { IconButton } from "@/components/icon-button";
import { UnstyledButton } from "@/components/ui/unstyled";
import { MessageTimestamp } from "@/lib/format-message-time";
import { canAddTab, MAX_SIDE_CHAT_TABS, tabTitle, type SideChatMessage, type SideChatTab } from "@/lib/side-chat/model";
import { EXPANDED_WIDTH, setSideChatLayout, useSideChatLayout, DEFAULT_LAYOUT } from "@/lib/side-chat/layout";
import {
  activateSideChatTab,
  closeSideChatTab,
  dismissSideChatLocally,
  loadSideChats,
  reopenSideChatTab,
  sendSideChat,
  setSideChatPanelOpen,
  useSideChat,
} from "@/lib/side-chat/store";
import { cn } from "@/lib/utils";
import { gateAttachFiles } from "@/lib/upload-limits";

/** Muat tab percakapan yang dibuka (panel tetap tertutup); percakapan baru/tanpa id/incognito membuang tampilan lokal. */
export function useSideChatLifecycle(conversationId: string | null) {
  useEffect(() => {
    if (conversationId) void loadSideChats(conversationId);
    else dismissSideChatLocally();
  }, [conversationId]);
}

/**
 * Panel side chat bertab (14b.10c, pola Side Tab Claude.ai): strip tab seperti browser, baris "Reads … · nothing here is added to it",
 * daftar jawaban, dan composer. Tata letak (posisi, ukuran, Fill, mengapung) dipegang `SideChatLayout`; panel hanya mengisi ruangnya.
 */
export function SideChatPanel({
  conversationTitle,
  userName,
  onNewTab,
  onSendToMain,
  onFocusMain,
  actions,
  className,
}: {
  conversationTitle: string;
  userName: string;
  /** Membuat tab baru untuk jawaban final terakhir main chat. */
  onNewTab: () => void;
  onSendToMain: (text: string) => void;
  onFocusMain: () => void;
  /** Tombol tambahan sebelum tutup panel (menu tata letak). */
  actions?: ReactNode;
  className?: string;
}) {
  const state = useSideChat();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  if (!state) return null;
  const active = state.tabs.find((tab) => tab.id === state.activeTabId) ?? null;

  const closeTab = (tab: SideChatTab) => {
    const removed = closeSideChatTab(tab.id);
    if (removed && removed.messages.length > 0) {
      notify.undo("Side chat closed", { label: "Undo", onClick: () => reopenSideChatTab(removed) });
    }
  };

  return (
    <section
      aria-label="Side chat"
      data-side-chat=""
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onFocusMain();
        } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "w" && active) {
          event.preventDefault();
          closeTab(active);
        }
      }}
      // Teks side chat 2 px lebih kecil dari chat utama (Markdown membaca token ini).
      style={{ "--chat-body-size": "calc(1rem - 2px)", "--chat-body-leading": "1.6" } as React.CSSProperties}
      className={cn("flex min-h-0 min-w-0 flex-col bg-background text-card-foreground", className)}
    >
      <div className="flex h-11.5 shrink-0 items-center gap-1 pl-2 pr-1.5">
        <SideChatTabStrip label="Side chats" onKeyDown={(event) => moveTabFocus(event, state.tabs, state.activeTabId)}>
          {state.tabs.map((tab) => (
            <SideChatTabButton key={tab.id} tab={tab} active={tab.id === state.activeTabId} onSelect={() => activateSideChatTab(tab.id)} onClose={() => closeTab(tab)} />
          ))}
        </SideChatTabStrip>
        <IconButton
          label={canAddTab(state) ? "New side chat" : `Up to ${MAX_SIDE_CHAT_TABS} side chats per conversation`}
          size={28}
          showTooltip
          tooltipSide="bottom"
          disabled={!canAddTab(state)}
          onClick={onNewTab}
        >
          <Plus aria-hidden="true" />
        </IconButton>
        <SideChatExpandButton />
        {actions}
        <IconButton label="Close Side Chat panel" size={28} showTooltip tooltipSide="bottom" onClick={() => setSideChatPanelOpen(false)}>
          <X aria-hidden="true" />
        </IconButton>
      </div>
      <p className="mx-4 mb-2.5 mt-1 flex shrink-0 items-center gap-1.5 text-caption text-muted-foreground" data-side-chat-reads="">
        <Eye className="icon-sm shrink-0" aria-hidden="true" />
        <span className="truncate">{`Reads ${conversationTitle} · nothing here is added to it`}</span>
      </p>
      {active ? (
        <SideChatTabBody
          key={active.id}
          tab={active}
          userName={userName}
          draft={drafts[active.id] ?? ""}
          onDraft={(value) => setDrafts((current) => ({ ...current, [active.id]: value }))}
          onSendToMain={onSendToMain}
        />
      ) : (
        <p className="px-6 py-8 text-center text-footnote text-muted-foreground">No side chats yet. Use New side chat to start one.</p>
      )}
    </section>
  );
}

const DRAG_THRESHOLD = 4;
const FADE = "1.5rem";

/**
 * Strip tab (N14b-68): tanpa bilah gulir terlihat; roda vertikal menjadi gulir horizontal; klik-tahan-geser menggulir tanpa memicu klik tab;
 * tepi kiri/kanan memudar (mask) hanya bila ada tab tersembunyi di sisi itu. Gulir langsung (tanpa animasi), jadi aman untuk reduced motion.
 */
function SideChatTabStrip({ label, onKeyDown, children }: { label: string; onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ startX: number; startLeft: number; pointerId: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [fade, setFade] = useState({ start: false, end: false });

  const measure = () => {
    const el = ref.current;
    if (!el) return;
    const start = el.scrollLeft > 1;
    const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setFade((current) => (current.start === start && current.end === end ? current : { start, end }));
  };

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    const onWheel = (event: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth || event.ctrlKey) return;
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (delta === 0) return;
      event.preventDefault();
      el.scrollLeft += delta;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(el);
    return () => {
      el.removeEventListener("wheel", onWheel);
      observer?.disconnect();
    };
  });

  const mask = fade.start || fade.end ? `linear-gradient(to right, ${fade.start ? "transparent" : "black"}, black ${FADE}, black calc(100% - ${FADE}), ${fade.end ? "transparent" : "black"})` : undefined;

  return (
    <div
      ref={ref}
      role="tablist"
      aria-label={label}
      data-side-chat-strip=""
      data-fade-start={fade.start || undefined}
      data-fade-end={fade.end || undefined}
      style={{ maskImage: mask, WebkitMaskImage: mask }}
      className="side-chat-strip flex min-w-0 flex-1 items-center gap-1 overflow-x-auto"
      onKeyDown={onKeyDown}
      onScroll={measure}
      onPointerDown={(event) => {
        const el = ref.current;
        if (event.pointerType !== "mouse" || event.button !== 0 || !el || el.scrollWidth <= el.clientWidth) return;
        drag.current = { startX: event.clientX, startLeft: el.scrollLeft, pointerId: event.pointerId, moved: false };
      }}
      onPointerMove={(event) => {
        const el = ref.current;
        const d = drag.current;
        if (!el || !d || d.pointerId !== event.pointerId) return;
        const dx = event.clientX - d.startX;
        if (!d.moved) {
          if (Math.abs(dx) < DRAG_THRESHOLD) return;
          d.moved = true;
          el.setPointerCapture?.(event.pointerId);
        }
        el.scrollLeft = d.startLeft - dx;
      }}
      onPointerUp={(event) => {
        const d = drag.current;
        drag.current = null;
        if (d?.moved) {
          suppressClick.current = true;
          ref.current?.releasePointerCapture?.(event.pointerId);
          window.setTimeout(() => (suppressClick.current = false), 0);
        }
      }}
      onPointerCancel={() => (drag.current = null)}
      onClickCapture={(event) => {
        if (!suppressClick.current) return;
        suppressClick.current = false;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {children}
    </div>
  );
}

/** Panah kiri/kanan memindahkan tab aktif (pola tablist). */
function moveTabFocus(event: React.KeyboardEvent<HTMLDivElement>, tabs: SideChatTab[], activeId: string | null) {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  const index = tabs.findIndex((tab) => tab.id === activeId);
  if (index === -1) return;
  const next = tabs[(index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
  if (!next) return;
  event.preventDefault();
  activateSideChatTab(next.id);
  window.requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-side-chat-tab="${CSS.escape(next.id)}"]`)?.focus());
}

function SideChatTabButton({ tab, active, onSelect, onClose }: { tab: SideChatTab; active: boolean; onSelect: () => void; onClose: () => void }) {
  const title = tabTitle(tab);
  return (
    <div className={cn("group/tab flex h-7.5 min-w-0 max-w-37.5 shrink-0 items-center rounded-control border-hairline text-footnote", active ? "bg-surface text-foreground" : "border-transparent text-muted-foreground hover:bg-surface")}>
      <UnstyledButton
        type="button"
        role="tab"
        aria-selected={active}
        tabIndex={active ? 0 : -1}
        data-side-chat-tab={tab.id}
        title={title}
        onClick={onSelect}
        className="flex min-w-0 flex-1 items-center gap-1.5 rounded-control pl-2.5 pr-1.5 text-left"
      >
        {tab.pending ? <Loader2 className="icon-sm shrink-0 animate-spin" aria-hidden="true" /> : null}
        <span className="truncate">{title}</span>
      </UnstyledButton>
      <UnstyledButton
        type="button"
        aria-label={`Close ${title}`}
        onClick={onClose}
        className="mr-1.5 flex size-4.5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-surface-2 hover:text-foreground"
      >
        <X className="icon-sm" aria-hidden="true" />
      </UnstyledButton>
    </div>
  );
}

export function SideChatTabBody({
  tab,
  userName,
  draft,
  onDraft,
  onSendToMain,
}: {
  tab: SideChatTab;
  userName: string;
  draft: string;
  onDraft: (value: string) => void;
  onSendToMain: (text: string) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const lastText = tab.messages.at(-1)?.text;

  useLayoutEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [tab.messages.length, lastText]);

  useEffect(() => {
    if (!tab.saved) notify.error("Could not save this side chat. It will retry after your next question.");
  }, [tab.saved]);

  const attach = (picked: File[]) => {
    const { accepted, errors } = gateAttachFiles(files, picked);
    new Set(errors).forEach((message) => notify.error(message));
    if (accepted.length > 0) setFiles((current) => [...current, ...accepted]);
  };

  const send = async (text: string) => {
    if (tab.pending) return false;
    const attached = files;
    setFiles([]);
    await sendSideChat(tab.id, text, { userName, files: attached });
    return true;
  };

  return (
    <>
      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite">
        {tab.messages.length === 0 ? (
          <p className="px-1 py-2 text-footnote text-muted-foreground">Ask anything about the answer this tab was opened on. Nothing here is added to the main chat unless you send it.</p>
        ) : (
          tab.messages.map((message) => <SideChatBubble key={message.id} message={message} onSendToMain={onSendToMain} />)
        )}
      </div>
      <ChatComposer
        variant="side"
        pending={tab.pending}
        attachments={files.map((file) => ({ file, url: null, name: file.name }))}
        prefill={null}
        onSend={send}
        onAttachFiles={attach}
        onRemoveAttachment={(index) => setFiles((current) => current.filter((_, i) => i !== index))}
        initialDraft={draft}
        onDraftChange={onDraft}
        placeholder="Reply in side chat…"
      />
    </>
  );
}

const ACTION_ROW =
  "flex items-center gap-0.5 transition-opacity duration-(--duration-fast) focus-within:opacity-100 group-hover/side-message:opacity-100 [@media(hover:hover)]:opacity-0";

/** Waktu pesan dalam ms; null bila baris lama tidak punya waktu yang valid. */
function messageTime(message: SideChatMessage): number | null {
  const ms = Date.parse(message.createdAt);
  return Number.isFinite(ms) ? ms : null;
}

function SideChatBubble({ message, onSendToMain }: { message: SideChatMessage; onSendToMain: (text: string) => void }) {
  const time = message.streaming ? null : messageTime(message);
  if (message.role === "user") {
    return (
      <div className="group/side-message space-y-0.5">
        <div className="flex justify-end">
          <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-surface px-3 py-2 text-callout text-foreground [overflow-wrap:anywhere]">{message.text}</p>
        </div>
        {time !== null && (
          <div data-message-actions="" className={cn(ACTION_ROW, "justify-end")}>
            <MessageTimestamp createdAt={time} />
          </div>
        )}
      </div>
    );
  }
  const finished = !message.streaming && message.text.trim().length > 0 && !message.error;
  const showButtons = finished && !message.redirectQuestion;
  return (
    <div className="group/side-message space-y-1 text-body" style={{ fontFamily: "var(--font-response)" }} data-side-chat-answer="">
      {message.streaming && <ActivityStreamHeader startedAt={messageTime(message) ?? Date.now()} stage={message.stages?.at(-1)} />}
      {message.text ? <ChatMarkdown text={message.text} streaming={message.streaming} /> : null}
      {message.error && (
        <p role="alert" className="text-destructive-text">
          Could not answer. Try again.
        </p>
      )}
      {message.redirectQuestion && (
        <UnstyledButton
          type="button"
          onClick={() => onSendToMain(message.redirectQuestion!)}
          className="inline-flex min-h-8 items-center rounded-lg border border-border px-3 text-footnote font-semibold transition-colors hover:border-border-strong "
        >
          Ask in main chat
        </UnstyledButton>
      )}
      {(showButtons || time !== null) && (
        <div data-message-actions="" className={ACTION_ROW}>
          {showButtons && (
            <>
              <IconButton
                label="Copy answer"
                size={28}
                showTooltip
                onClick={() => void navigator.clipboard?.writeText(message.text)}
              >
                <Copy aria-hidden="true" />
              </IconButton>
              <IconButton label="Send to main chat" size={28} showTooltip onClick={() => onSendToMain(message.text)}>
                <CornerUpLeft aria-hidden="true" />
              </IconButton>
            </>
          )}
          {time !== null && <MessageTimestamp createdAt={time} />}
        </div>
      )}
    </div>
  );
}

/** Expand: lebar panel kanan/kiri 380 ↔ 640 px (mockup 5.8); hanya berlaku saat split kiri/kanan. */
function SideChatExpandButton() {
  const layout = useSideChatLayout();
  if (layout.fill || (layout.position !== "left" && layout.position !== "right")) return null;
  const expanded = layout.width >= EXPANDED_WIDTH;
  const Icon = expanded ? ArrowRightToLine : ArrowLeftToLine;
  return (
    <IconButton
      label={expanded ? "Collapse" : "Expand"}
      size={28}
      showTooltip
      tooltipSide="bottom"
      aria-pressed={expanded}
      onClick={() => setSideChatLayout({ width: expanded ? DEFAULT_LAYOUT.width : EXPANDED_WIDTH })}
    >
      <Icon aria-hidden="true" />
    </IconButton>
  );
}
