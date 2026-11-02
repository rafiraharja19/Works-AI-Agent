import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, GripVertical, Loader2, MessageCircleMore, Paperclip, Pin, PinOff, Send, X } from "lucide-react";
import { toast } from "sonner";
import { ChatMarkdown } from "@/components/chat-markdown";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { IconButton } from "@/components/icon-button";
import { setChatPrefill, setConversationLeaveGuard } from "@/lib/chat-store";
import { useI18n } from "@/lib/i18n";
import { needsLeaveWarning, type SideChatMessage, type SideChatSession } from "@/lib/side-chat/model";
import {
  answerSideChatConfirm,
  closeSideChat,
  guardConversationLeave,
  pinSideChat,
  restoreSideChat,
  dismissSideChatLocally,
  sendSideChat,
  setSideChatHeight,
  setSideChatPosition,
  toggleSideChatFold,
  unpinSideChat,
  useSideChat,
  useSideChatConfirm,
} from "@/lib/side-chat/store";
import { cn } from "@/lib/utils";
import { UnstyledButton } from "@/components/ui/unstyled";

const WINDOW_WIDTH = 400;
/** Tinggi minimum/maksimum (px) saat diubah pengguna; maksimum = `max-h` jendela (36rem) bila layar cukup tinggi. */
const MIN_HEIGHT = 224;
const MAX_HEIGHT = 576;
const DEFAULT_MIN_HEIGHT = "20rem";
const DEFAULT_MIN_HEIGHT_PX = 320;
const WINDOW_MARGIN = 16;
const MAX_FILES = 3;

function clampPosition(x: number, y: number, width: number, height: number) {
  return {
    x: Math.min(Math.max(WINDOW_MARGIN, x), Math.max(WINDOW_MARGIN, window.innerWidth - width - WINDOW_MARGIN)),
    y: Math.min(Math.max(WINDOW_MARGIN, y), Math.max(WINDOW_MARGIN, window.innerHeight - height - WINDOW_MARGIN)),
  };
}

/**
 * Host Side Chat /btw (Phase 308): jendela mengambang di kanan, pil saat dilipat, dialog konfirmasi, dan penjaga pindah
 * percakapan/penutupan tab. Dipasang sekali di halaman chat; sesi hidup di `lib/side-chat/store`.
 */
export function ChatSideChatHost({
  conversationId,
  userName,
  onFocusMainComposer,
}: {
  conversationId: string | null;
  userName: string;
  onFocusMainComposer: () => void;
}) {
  const { t } = useI18n();
  const session = useSideChat();
  const confirm = useSideChatConfirm();

  // Pulihkan pin saat percakapan dibuka; percakapan baru/tanpa id membuang sesi lokal.
  useEffect(() => {
    if (conversationId) void restoreSideChat(conversationId);
    else dismissSideChatLocally();
  }, [conversationId]);

  useEffect(() => {
    setConversationLeaveGuard(guardConversationLeave);
    return () => setConversationLeaveGuard(null);
  }, []);

  const warnBeforeUnload = needsLeaveWarning(session);
  useEffect(() => {
    if (!warnBeforeUnload) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [warnBeforeUnload]);

  const askInMain = (question: string) => {
    setChatPrefill(question);
    onFocusMainComposer();
  };

  return (
    <>
      {session && (session.folded ? <SideChatPill /> : <SideChatWindow session={session} userName={userName} onAskInMain={askInMain} />)}
      <ConfirmDialog
        open={confirm?.kind === "replace"}
        onOpenChange={(open) => !open && confirm?.kind === "replace" && answerSideChatConfirm(false)}
        title={t("bot.sideChatReplaceTitle")}
        description={t("bot.sideChatReplaceDescription")}
        confirmLabel={t("bot.sideChatReplaceConfirm")}
        cancelLabel={t("bot.sideChatCancel")}
        destructive
        onConfirm={() => answerSideChatConfirm(true)}
      />
      <ConfirmDialog
        open={confirm?.kind === "leave"}
        onOpenChange={(open) => !open && confirm?.kind === "leave" && answerSideChatConfirm(false)}
        title={t("bot.sideChatLeaveTitle")}
        description={t("bot.sideChatLeaveDescription")}
        confirmLabel={t("bot.sideChatLeaveConfirm")}
        cancelLabel={t("bot.sideChatCancel")}
        destructive
        onConfirm={() => answerSideChatConfirm(true)}
      />
    </>
  );
}

function SideChatPill() {
  const { t } = useI18n();
  return (
    <UnstyledButton
      type="button"
      onClick={toggleSideChatFold}
      aria-label={t("bot.sideChatUnfold")}
      data-side-chat-pill=""
      className="fixed bottom-28 right-6 z-30 inline-flex min-h-10 items-center gap-2 rounded-full border border-border bg-surface px-4 text-body font-semibold text-foreground shadow-popover transition-colors hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <MessageCircleMore className="size-4" aria-hidden="true" />
      {t("bot.sideChatTitle")}
      <ChevronUp className="size-4 text-muted-foreground" aria-hidden="true" />
    </UnstyledButton>
  );
}

function SideChatWindow({
  session,
  userName,
  onAskInMain,
}: {
  session: SideChatSession;
  userName: string;
  onAskInMain: (question: string) => void;
}) {
  const { t } = useI18n();
  const windowRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [dragPosition, setDragPosition] = useState<{ x: number; y: number } | null>(null);
  const [pinning, setPinning] = useState(false);

  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const position = dragPosition ?? session.position;
  const height = dragHeight ?? session.height;
  const lastText = session.messages.at(-1)?.text;

  useLayoutEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [session.messages.length, lastText]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Menjaga jendela tetap terlihat saat viewport mengecil.
  useEffect(() => {
    const onResize = () => {
      const element = windowRef.current;
      if (!element || !session.position) return;
      const rect = element.getBoundingClientRect();
      const next = clampPosition(session.position.x, session.position.y, rect.width, rect.height);
      if (next.x !== session.position.x || next.y !== session.position.y) setSideChatPosition(next);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [session.position]);

  const startDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button")) return;
    const element = windowRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const offsetX = event.clientX - rect.left;
    const offsetY = event.clientY - rect.top;
    event.currentTarget.setPointerCapture(event.pointerId);
    const move = (moveEvent: PointerEvent) =>
      setDragPosition(clampPosition(moveEvent.clientX - offsetX, moveEvent.clientY - offsetY, rect.width, rect.height));
    const end = (endEvent: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      const final = clampPosition(endEvent.clientX - offsetX, endEvent.clientY - offsetY, rect.width, rect.height);
      setDragPosition(null);
      setSideChatPosition(final);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  // Tinggi saja yang bisa diubah (lebar tetap); batas atas sama dengan maksimum jendela (36rem / sisa layar).
  const clampHeight = (value: number) =>
    Math.round(Math.min(Math.max(MIN_HEIGHT, value), Math.min(MAX_HEIGHT, window.innerHeight - 160)));
  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    const element = windowRef.current;
    if (!element) return;
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = element.getBoundingClientRect().height;
    const move = (moveEvent: PointerEvent) => setDragHeight(clampHeight(startHeight + moveEvent.clientY - startY));
    const end = (endEvent: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      setDragHeight(null);
      setSideChatHeight(clampHeight(startHeight + endEvent.clientY - startY));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };
  const resizeWithKeyboard = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const current = windowRef.current?.getBoundingClientRect().height ?? DEFAULT_MIN_HEIGHT_PX;
    setSideChatHeight(clampHeight(current + (event.key === "ArrowDown" ? 24 : -24)));
  };

  const submit = () => {
    const text = draft.trim();
    if (session.pending || (!text && files.length === 0)) return;
    setDraft("");
    const attached = files;
    setFiles([]);
    void sendSideChat(text, { userName, files: attached });
  };

  const togglePin = async () => {
    if (pinning) return;
    setPinning(true);
    if (session.pinned) await unpinSideChat();
    else if (!(await pinSideChat())) toast.error(t("bot.sideChatPinFailed"));
    setPinning(false);
  };

  return (
    <section
      ref={windowRef}
      role="dialog"
      aria-modal="false"
      aria-label={t("bot.sideChatTitle")}
      data-side-chat=""
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          toggleSideChatFold();
        }
      }}
      style={{
        // Default di bawah tombol panel file (top-20 + tinggi 2.5rem) agar tidak tertutup.
        ...(position ? { left: position.x, top: position.y } : { right: 24, top: 136 }),
        width: `min(${WINDOW_WIDTH}px, calc(100vw - 2rem))`,
        ...(height !== null ? { height, minHeight: MIN_HEIGHT } : { minHeight: DEFAULT_MIN_HEIGHT }),
        // Teks Side Chat 2px lebih kecil dari chat utama (Markdown membaca token ini).
        "--chat-body-size": "calc(1rem - 2px)",
      } as unknown as React.CSSProperties}
      className="fixed z-30 flex max-h-[min(36rem,calc(100vh-10rem))] flex-col overflow-hidden rounded-2xl border border-border bg-surface text-card-foreground shadow-popover"
    >
      <div
        onPointerDown={startDrag}
        title={t("bot.sideChatMove")}
        className="flex cursor-grab touch-none select-none items-center gap-2 border-b border-border px-4 py-2 active:cursor-grabbing"
      >
        <GripVertical className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-body font-semibold leading-tight">{t("bot.sideChatTitle")}</h2>
          <p className="truncate text-footnote text-muted-foreground">{t("bot.sideChatSubtitle")}</p>
        </div>
        <IconButton
          label={session.pinned ? t("bot.sideChatUnpin") : t("bot.sideChatPin")}
          size="sm"
          showTooltip
          pressed={session.pinned}
          disabled={pinning || (session.pending && !session.pinned) || session.messages.length === 0}
          onClick={() => void togglePin()}
        >
          {session.pinned ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}
        </IconButton>
        <IconButton label={t("bot.sideChatFold")} size="sm" showTooltip onClick={toggleSideChatFold}>
          <ChevronDown aria-hidden="true" />
        </IconButton>
        <IconButton label={t("bot.sideChatClose")} size="sm" showTooltip onClick={closeSideChat}>
          <X aria-hidden="true" />
        </IconButton>
      </div>

      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4" aria-live="polite">
        {session.messages.length === 0 ? (
          <p className="px-1 py-6 text-center text-footnote leading-relaxed text-muted-foreground">{t("bot.sideChatEmpty")}</p>
        ) : (
          session.messages.map((message) => (
            <SideChatBubble key={message.id} message={message} onAskInMain={onAskInMain} />
          ))
        )}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="space-y-2 border-t border-border px-4 py-3"
      >
        {files.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {files.map((file, index) => (
              <li
                key={`${file.name}-${index}`}
                className="inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-surface-2 px-2 py-0.5 text-footnote"
              >
                <span className="truncate">{file.name}</span>
                <UnstyledButton
                  type="button"
                  aria-label={t("bot.sideChatRemoveFile", { name: file.name })}
                  onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}
                  className="rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <X className="icon-sm" aria-hidden="true" />
                </UnstyledButton>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-end gap-1.5">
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
          <IconButton
            label={t("bot.sideChatAttach")}
            size="sm"
            showTooltip
            disabled={session.pending || files.length >= MAX_FILES}
            onClick={() => fileRef.current?.click()}
          >
            <Paperclip aria-hidden="true" />
          </IconButton>
          <textarea
            ref={inputRef}
            value={draft}
            rows={1}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                submit();
              }
            }}
            placeholder={t("bot.sideChatPlaceholder")}
            aria-label={t("bot.sideChatPlaceholder")}
            className={cn(
              "max-h-32 min-h-9 flex-1 resize-none rounded-lg border border-border bg-background px-3 py-1.5 text-callout",
              // Tanpa cahaya/ring: fokus ditandai perubahan warna border saja.
              "focus-quiet outline-none transition-colors focus:border-accent",
            )}
          />
          <IconButton
            label={t("bot.sideChatSend")}
            size="sm"
            variant="primary"
            type="submit"
            disabled={session.pending || (!draft.trim() && files.length === 0)}
          >
            {session.pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Send aria-hidden="true" />}
          </IconButton>
        </div>
      </form>
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label={t("bot.sideChatResize")}
        tabIndex={0}
        onPointerDown={startResize}
        onKeyDown={resizeWithKeyboard}
        className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize touch-none transition-colors hover:bg-border/60 focus-visible:bg-border focus-visible:outline-none"
      />
    </section>
  );
}

function SideChatBubble({
  message,
  onAskInMain,
}: {
  message: SideChatMessage;
  onAskInMain: (question: string) => void;
}) {
  const { t } = useI18n();
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <p className="max-w-[88%] whitespace-pre-wrap break-words rounded-xl rounded-br-sm bg-primary px-3 py-2 text-footnote text-primary-foreground [overflow-wrap:anywhere]">
          {message.text}
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-2 text-footnote" data-side-chat-answer="">
      {message.text ? (
        <ChatMarkdown text={message.text} streaming={message.streaming} />
      ) : message.streaming ? (
        <p className="text-muted-foreground">{t("bot.sideChatThinking")}</p>
      ) : null}
      {message.error && (
        <p role="alert" className="text-destructive-text">
          {t("bot.sideChatFailed")}
        </p>
      )}
      {message.redirectQuestion && (
        <UnstyledButton
          type="button"
          onClick={() => onAskInMain(message.redirectQuestion!)}
          className="inline-flex min-h-8 items-center rounded-lg border border-border px-3 text-footnote font-semibold transition-colors hover:border-accent hover:text-accent-link focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {t("bot.sideChatRedirectAsk")}
        </UnstyledButton>
      )}
    </div>
  );
}
