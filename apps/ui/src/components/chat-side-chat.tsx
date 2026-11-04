import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, Copy, Loader2, Plus, X } from "lucide-react";
import { notify } from "@/lib/notify";
import { ActivityStreamHeader } from "@/components/activity/activity-stream-header";
import { ChatMarkdown } from "@/components/chat-markdown";
import { SideComposer } from "@/components/chat-side-composer";
import { IconButton } from "@/components/icon-button";
import { UnstyledButton } from "@/components/ui/unstyled";
import { useI18n } from "@/lib/i18n";
import { MessageTimestamp } from "@/lib/format-message-time";
import { canAddTab, MAX_SIDE_CHAT_TABS, tabTitle, type SideChatMessage, type SideChatTab } from "@/lib/side-chat/model";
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

const MAX_FILES = 3;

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
  const { t } = useI18n();
  const state = useSideChat();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  if (!state) return null;
  const active = state.tabs.find((tab) => tab.id === state.activeTabId) ?? null;

  const closeTab = (tab: SideChatTab) => {
    const removed = closeSideChatTab(tab.id);
    if (removed && removed.messages.length > 0) {
      notify.undo(t("bot.sideChatTabClosed"), { label: t("bot.sideChatUndo"), onClick: () => reopenSideChatTab(removed) });
    }
  };

  return (
    <section
      aria-label={t("bot.sideChatTitle")}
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
      style={{ "--chat-body-size": "calc(1rem - 2px)" } as React.CSSProperties}
      className={cn("flex min-h-0 min-w-0 flex-col bg-background text-card-foreground", className)}
    >
      <div className="flex shrink-0 items-center gap-1 border-b border-border px-2 py-1.5">
        <SideChatTabStrip label={t("bot.sideChatTabs")} onKeyDown={(event) => moveTabFocus(event, state.tabs, state.activeTabId)}>
          {state.tabs.map((tab) => (
            <SideChatTabButton key={tab.id} tab={tab} active={tab.id === state.activeTabId} onSelect={() => activateSideChatTab(tab.id)} onClose={() => closeTab(tab)} />
          ))}
        </SideChatTabStrip>
        <IconButton
          label={canAddTab(state) ? t("bot.sideChatNewTab") : t("bot.sideChatNewTabLimit", { count: MAX_SIDE_CHAT_TABS })}
          size="sm"
          showTooltip
          disabled={!canAddTab(state)}
          onClick={onNewTab}
        >
          <Plus aria-hidden="true" />
        </IconButton>
        {actions}
        <IconButton label={t("bot.sideChatClosePanel")} size="sm" showTooltip onClick={() => setSideChatPanelOpen(false)}>
          <X aria-hidden="true" />
        </IconButton>
      </div>
      <p className="shrink-0 truncate px-4 pt-2 text-footnote text-muted-foreground">{t("bot.sideChatReads", { title: conversationTitle })}</p>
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
        <p className="px-6 py-8 text-center text-footnote text-muted-foreground">{t("bot.sideChatNoTabs")}</p>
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
  const { t } = useI18n();
  const title = tabTitle(tab);
  return (
    <div className={cn("group/tab flex h-8 min-w-0 max-w-44 shrink-0 items-center rounded-md border text-footnote", active ? "border-border bg-surface-2 text-foreground" : "border-transparent text-muted-foreground hover:bg-surface-2")}>
      <UnstyledButton
        type="button"
        role="tab"
        aria-selected={active}
        tabIndex={active ? 0 : -1}
        data-side-chat-tab={tab.id}
        title={title}
        onClick={onSelect}
        className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-2 text-left "
      >
        {tab.pending ? <Loader2 className="icon-sm shrink-0 animate-spin" aria-hidden="true" /> : null}
        <span className="truncate">{title}</span>
      </UnstyledButton>
      <UnstyledButton
        type="button"
        aria-label={t("bot.sideChatCloseTab", { title })}
        onClick={onClose}
        className="mr-1 flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-border hover:text-foreground "
      >
        <X className="icon-sm" aria-hidden="true" />
      </UnstyledButton>
    </div>
  );
}

function SideChatTabBody({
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
  const { t } = useI18n();
  const listRef = useRef<HTMLDivElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const lastText = tab.messages.at(-1)?.text;

  useLayoutEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [tab.messages.length, lastText]);

  useEffect(() => {
    if (!tab.saved) notify.error(t("bot.sideChatSaveFailed"));
  }, [tab.saved, t]);

  const submit = () => {
    const text = draft.trim();
    if (tab.pending || (!text && files.length === 0)) return;
    onDraft("");
    const attached = files;
    setFiles([]);
    void sendSideChat(tab.id, text, { userName, files: attached });
  };

  return (
    <>
      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite">
        {tab.messages.length === 0 ? (
          <p className="px-1 py-6 text-center text-footnote leading-relaxed text-muted-foreground">{t("bot.sideChatEmpty")}</p>
        ) : (
          tab.messages.map((message) => <SideChatBubble key={message.id} message={message} onSendToMain={onSendToMain} />)
        )}
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="shrink-0 space-y-2 px-3 pb-3 pt-1"
      >
        <SideComposer
          draft={draft}
          onDraft={onDraft}
          files={files}
          onAddFiles={(picked) => setFiles((current) => [...current, ...picked].slice(0, MAX_FILES))}
          onRemoveFile={(index) => setFiles((current) => current.filter((_, i) => i !== index))}
          maxFiles={MAX_FILES}
          pending={tab.pending}
          onSubmit={submit}
          placeholder={t("bot.sideChatPlaceholder")}
        />
      </form>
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
  const { t } = useI18n();
  const time = message.streaming ? null : messageTime(message);
  if (message.role === "user") {
    return (
      <div className="group/side-message space-y-0.5">
        <div className="flex justify-end">
          <p className="max-w-[88%] whitespace-pre-wrap break-words rounded-2xl bg-surface-2 px-3 py-2 text-footnote text-foreground [overflow-wrap:anywhere]">{message.text}</p>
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
    <div className="group/side-message space-y-1 text-footnote" data-side-chat-answer="">
      {message.streaming && <ActivityStreamHeader startedAt={messageTime(message) ?? Date.now()} stage={message.stages?.at(-1)} />}
      {message.text ? <ChatMarkdown text={message.text} streaming={message.streaming} /> : null}
      {message.error && (
        <p role="alert" className="text-destructive-text">
          {t("bot.sideChatFailed")}
        </p>
      )}
      {message.redirectQuestion && (
        <UnstyledButton
          type="button"
          onClick={() => onSendToMain(message.redirectQuestion!)}
          className="inline-flex min-h-8 items-center rounded-lg border border-border px-3 text-footnote font-semibold transition-colors hover:border-border-strong "
        >
          {t("bot.sideChatRedirectAsk")}
        </UnstyledButton>
      )}
      {(showButtons || time !== null) && (
        <div data-message-actions="" className={ACTION_ROW}>
          {showButtons && (
            <>
              <IconButton
                label={t("bot.sideChatCopy")}
                size="sm"
                showTooltip
                onClick={() => void navigator.clipboard?.writeText(message.text)}
              >
                <Copy aria-hidden="true" />
              </IconButton>
              <IconButton label={t("bot.sideChatSendToMain")} size="sm" showTooltip onClick={() => onSendToMain(message.text)}>
                <ArrowUpRight aria-hidden="true" />
              </IconButton>
            </>
          )}
          {time !== null && <MessageTimestamp createdAt={time} />}
        </div>
      )}
    </div>
  );
}
