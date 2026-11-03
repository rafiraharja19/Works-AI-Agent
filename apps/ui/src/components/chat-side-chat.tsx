import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, Copy, CornerDownLeft, Loader2, Paperclip, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { ChatActivityStrip } from "@/components/chat-activity-strip";
import { ChatMarkdown } from "@/components/chat-markdown";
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
      toast(t("bot.sideChatTabClosed"), { action: { label: t("bot.sideChatUndo"), onClick: () => reopenSideChatTab(removed) } });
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
      className={cn("flex min-h-0 min-w-0 flex-col bg-surface text-card-foreground", className)}
    >
      <div className="flex shrink-0 items-center gap-1 border-b border-border px-2 py-1.5">
        <div role="tablist" aria-label={t("bot.sideChatTabs")} className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto" onKeyDown={(event) => moveTabFocus(event, state.tabs, state.activeTabId)}>
          {state.tabs.map((tab) => (
            <SideChatTabButton key={tab.id} tab={tab} active={tab.id === state.activeTabId} onSelect={() => activateSideChatTab(tab.id)} onClose={() => closeTab(tab)} />
          ))}
        </div>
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
        className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {tab.pending ? <Loader2 className="icon-sm shrink-0 animate-spin" aria-hidden="true" /> : null}
        <span className="truncate">{title}</span>
      </UnstyledButton>
      <UnstyledButton
        type="button"
        aria-label={t("bot.sideChatCloseTab", { title })}
        onClick={onClose}
        className="mr-1 flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-border hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const lastText = tab.messages.at(-1)?.text;

  useLayoutEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [tab.messages.length, lastText]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!tab.saved) toast.error(t("bot.sideChatSaveFailed"));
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
        {files.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {files.map((file, index) => (
              <li key={`${file.name}-${index}`} className="inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-surface-2 px-2 py-0.5 text-footnote">
                <span className="truncate">{file.name}</span>
                <UnstyledButton
                  type="button"
                  aria-label={t("bot.sideChatRemoveFile", { name: file.name })}
                  onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}
                  className="rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="icon-sm" aria-hidden="true" />
                </UnstyledButton>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-end gap-1.5 rounded-2xl border border-border bg-background px-2 py-1.5 focus-within:border-border-strong">
          <input
            ref={fileRef}
            type="file"
            multiple
            className="hidden"
            onChange={(event) => {
              const picked = Array.from(event.target.files ?? []);
              setFiles((current) => [...current, ...picked].slice(0, MAX_FILES));
              event.target.value = "";
            }}
          />
          <IconButton label={t("bot.sideChatAttach")} size="sm" showTooltip disabled={tab.pending || files.length >= MAX_FILES} onClick={() => fileRef.current?.click()}>
            <Paperclip aria-hidden="true" />
          </IconButton>
          <textarea
            ref={inputRef}
            value={draft}
            rows={1}
            onChange={(event) => onDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                submit();
              }
            }}
            placeholder={t("bot.sideChatPlaceholder")}
            aria-label={t("bot.sideChatPlaceholder")}
            className="max-h-32 min-h-8 flex-1 resize-none bg-transparent px-1 py-1 text-callout outline-none focus-quiet placeholder:text-muted-foreground"
          />
          <IconButton label={t("bot.sideChatSend")} size="sm" type="submit" disabled={tab.pending || (!draft.trim() && files.length === 0)}>
            {tab.pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <CornerDownLeft aria-hidden="true" />}
          </IconButton>
        </div>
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
  const showStrip = Boolean(message.streaming) || (message.stages?.length ?? 0) > 0;
  const showButtons = finished && !message.redirectQuestion;
  return (
    <div className="group/side-message space-y-1 text-footnote" data-side-chat-answer="">
      {showStrip && (
        <ChatActivityStrip
          stages={message.stages ?? []}
          streaming={Boolean(message.streaming)}
          durationMs={message.durationMs}
          startedAt={messageTime(message) ?? Date.now()}
        />
      )}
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
          className="inline-flex min-h-8 items-center rounded-lg border border-border px-3 text-footnote font-semibold transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                onClick={() => void navigator.clipboard?.writeText(message.text).then(() => toast.success(t("bot.sideChatCopied")))}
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
