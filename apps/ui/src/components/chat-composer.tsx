import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { changeLevel, continueList, indentOnDetect, type ListEdit } from "@/lib/composer-list";
import { Link } from "@tanstack/react-router";
import { Mic, Plus, Send, Square, Telescope, X } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { useShortcut } from "@/hooks/use-shortcut";
import { removeChatAttachment, setChatPrefill, type ChatAttachment } from "@/lib/chat-store";
import { attachChatFile } from "@/components/chat-dropzone";
import {
  ComposerEditor,
  type ComposerChange,
  type ComposerEditorHandle,
} from "@/components/composer-editor";
import { ComposerAttachmentTile } from "@/components/chat-attachment-tile";
import { researchLabels } from "@/lib/research/labels";
import { AttachMenu } from "@/components/files/attach-menu";
import { researchModeState } from "@/lib/files/attach-modes";
import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  artifactDraftAction,
  subscribeArtifactDraft,
  type ArtifactDraft,
} from "@/lib/chat-foundation/artifact-draft";
import { getChatDraftScope, useChatStore } from "@/lib/chat-store";
import {
  CHAT_ATTACHMENT_ACCEPT,
  MAX_FILES_PER_MESSAGE,
  MAX_PROCESS_FILE_BYTES,
  MB,
  formatMB,
} from "@/lib/upload-limits";

type SpeechResultLike = { transcript?: string };
type SpeechRecognitionEventLike = { results: ArrayLike<ArrayLike<SpeechResultLike>> };
type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  start: () => void;
  stop: () => void;
};
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

export function ChatComposer({
  pending = false,
  streaming = pending,
  awaitingAnswer = false,
  canStop = false,
  onStop,
  attachments,
  prefill,
  onSend,
  variant = "chat",
  placeholder,
  researchAvailable = false,
  researchSelected = false,
  researchDisabled = false,
  onResearchToggle,
  researchJobId,
  onSideChat,
}: {
  pending?: boolean;
  streaming?: boolean;
  awaitingAnswer?: boolean;
  canStop?: boolean;
  onStop?: () => void;
  attachments: ChatAttachment[];
  prefill: string | null;
  onSend: (text: string) => Promise<boolean>;
  variant?: "chat" | "landing";
  placeholder?: string;
  researchAvailable?: boolean;
  researchSelected?: boolean;
  researchDisabled?: boolean;
  onResearchToggle?: (selected: boolean) => void;
  researchJobId?: string | null;
  /** Phase 308: perintah slash `/btw` (membuka Side Chat); tanpa prop ini perintahnya tidak muncul. */
  onSideChat?: () => void;
}) {
  const { t, lang } = useI18n();
  const researchText = researchLabels(lang);
  const researchMode = researchModeState({
    available: researchAvailable,
    selected: researchSelected,
    disabled: researchDisabled,
    streaming,
  });
  const [input, setInput] = useState("");
  const [listening, setListening] = useState(false);
  const [keyboardInset, setKeyboardInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport || variant === "landing") return;
    const measure = () =>
      setKeyboardInset(
        window.innerWidth < 768
          ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
          : 0,
      );
    measure();
    viewport.addEventListener("resize", measure);
    viewport.addEventListener("scroll", measure);
    window.addEventListener("resize", measure);
    return () => {
      viewport.removeEventListener("resize", measure);
      viewport.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [variant]);
  const [showSlashMenu, setShowSlashMenu] = useState(false);
  const [activeSlash, setActiveSlash] = useState(0);
  const editorRef = useRef<ComposerEditorHandle>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const dictationBaseRef = useRef("");
  useChatStore(); // Rerender saat lingkup store berubah; draft tetap lokal di composer.
  const draftScope = getChatDraftScope();
  const inputRef = useRef(input);
  inputRef.current = input;
  const researchDraftRef = useRef<{ text: string; scope: string } | null>(null);
  useEffect(() => {
    const draft = researchDraftRef.current;
    if (!researchJobId || !draft || draft.scope !== getChatDraftScope()) return;
    if (inputRef.current.trim() === draft.text) {
      inputRef.current = "";
      setInput("");
    }
    researchDraftRef.current = null;
  }, [researchJobId]);
  const [suggestion, setSuggestion] = useState<ArtifactDraft | null>(null);
  const [artifactHint, setArtifactHint] = useState(false);
  const insertedArtifactDraft = useRef<ArtifactDraft | null>(null);
  const applyArtifactDraft = (draft: ArtifactDraft) => {
    if (draft.scope !== getChatDraftScope()) return;
    inputRef.current = draft.text;
    insertedArtifactDraft.current = draft;
    setInput(draft.text);
    setShowSlashMenu(false);
    setArtifactHint(true);
    window.setTimeout(() => editorRef.current?.focus(), 0);
  };
  useEffect(
    () =>
      subscribeArtifactDraft((draft) => {
        if (draft.scope !== getChatDraftScope()) return;
        if (artifactDraftAction(inputRef.current) === "confirm") setSuggestion(draft);
        else {
          inputRef.current = draft.text;
          insertedArtifactDraft.current = draft;
          setInput(draft.text);
          setShowSlashMenu(false);
          setArtifactHint(true);
          window.setTimeout(() => editorRef.current?.focus(), 0);
        }
      }),
    [],
  );
  useEffect(() => {
    const inserted = insertedArtifactDraft.current;
    if (inserted && inserted.scope !== draftScope && inputRef.current === inserted.text) {
      inputRef.current = "";
      setInput("");
    }
    insertedArtifactDraft.current = null;
    setSuggestion(null);
    setArtifactHint(false);
  }, [draftScope]);
  useEffect(() => {
    if (prefill) {
      setInput(prefill);
      setChatPrefill(null);
    }
  }, [prefill]);
  const pendingCaretRef = useRef<number | null>(null);
  useLayoutEffect(() => {
    const caret = pendingCaretRef.current;
    if (caret === null) return;
    pendingCaretRef.current = null;
    editorRef.current?.setCaret(caret);
  }, [input]);
  useEffect(() => () => recognitionRef.current?.stop(), []);
  useShortcut("escape", () => onStop?.(), {
    enabled: canStop && !showSlashMenu,
    allowInInput: true,
    description: t("bot.stop"),
  });
  const blocked = attachments.some((attachment) => attachment.issue);
  const compressing = attachments.some((attachment) => attachment.compressing);
  const commands: Array<{ label: string; insertText?: string; run?: () => void }> = [
    { label: t("bot.slashCreateReminder"), insertText: t("bot.slashCreateReminderText") },
    { label: t("bot.slashMyReminders"), insertText: t("bot.slashMyRemindersText") },
    { label: t("bot.slashRoomTasks"), insertText: t("bot.slashRoomTasksText") },
    { label: t("bot.slashExplain"), insertText: t("bot.slashExplainText") },
    ...(onSideChat ? [{ label: t("bot.slashBtw"), run: onSideChat }] : []),
  ];
  const query = input.startsWith("/") ? input.slice(1).trim().toLocaleLowerCase() : "";
  const filtered = commands.filter((command) => command.label.toLocaleLowerCase().includes(query));
  const selectCommand = (command = filtered[activeSlash]) => {
    if (!command) return;
    if (command.run) {
      // Perintah nyata (bukan teks sisipan): jalankan dan kosongkan komposer.
      setInput("");
      inputRef.current = "";
      setShowSlashMenu(false);
      command.run();
      return;
    }
    setInput(command.insertText ?? "");
    setShowSlashMenu(false);
    editorRef.current?.focus();
  };
  const submit = async () => {
    const value = input.trim();
    if (awaitingAnswer || streaming || (!value && !attachments.length) || blocked || compressing)
      return;
    if (researchSelected) {
      const scope = getChatDraftScope();
      researchDraftRef.current = { text: value, scope };
      const accepted = await onSend(value);
      if (!accepted || scope !== getChatDraftScope() || inputRef.current.trim() !== value) return;
    }
    setInput("");
    inputRef.current = "";
    insertedArtifactDraft.current = null;
    setArtifactHint(false);
    setShowSlashMenu(false);
    if (!researchSelected) await onSend(value);
  };
  const handleChange = ({ value, caret, typedSpace }: ComposerChange) => {
    const detected = typedSpace ? indentOnDetect(value, caret) : null;
    if (detected) pendingCaretRef.current = detected.caret;
    const next = detected?.value ?? value;
    setInput(next);
    setShowSlashMenu(next.startsWith("/"));
    setActiveSlash(0);
  };
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (showSlashMenu && filtered.length) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        setActiveSlash((current) =>
          event.key === "ArrowDown"
            ? (current + 1) % filtered.length
            : (current - 1 + filtered.length) % filtered.length,
        );
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setShowSlashMenu(false);
        return;
      }
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        selectCommand();
        return;
      }
    }
    if (!event.nativeEvent.isComposing && event.keyCode !== 229) {
      const selection = editorRef.current?.getSelection();
      const selectionStart = selection?.start ?? input.length;
      const selectionEnd = selection?.end ?? input.length;
      let edit: ListEdit | null = null;
      if (selectionStart === selectionEnd) {
        if (event.key === "Enter" && event.shiftKey) edit = continueList(input, selectionStart);
        else if (event.key === "Tab" && !event.ctrlKey && !event.altKey && !event.metaKey)
          edit = changeLevel(input, selectionStart, event.shiftKey ? -1 : 1);
      }
      if (edit) {
        event.preventDefault();
        pendingCaretRef.current = edit.caret;
        setInput(edit.value);
        return;
      }
    }
    if (
      event.key !== "Enter" ||
      event.nativeEvent.isComposing ||
      event.keyCode === 229 ||
      event.shiftKey ||
      (typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches)
    )
      return;
    event.preventDefault();
    void submit();
  };
  const handlePaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    const items = event.clipboardData?.items;
    if (!items || awaitingAnswer) return;
    for (const item of Array.from(items))
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          event.preventDefault();
          attachChatFile(file, t);
        }
        return;
      }
  };
  const dictate = () => {
    if (listening) return void recognitionRef.current?.stop();
    const browser = window as unknown as {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const Recognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Recognition) return void toast.error(t("bot.micUnsupported"));
    const recognition = new Recognition();
    recognitionRef.current = recognition;
    dictationBaseRef.current = input;
    recognition.lang = lang === "en" ? "en-US" : "id-ID";
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      const text = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? "")
        .join("")
        .trim();
      if (text)
        setInput(`${dictationBaseRef.current}${dictationBaseRef.current ? " " : ""}${text}`);
    };
    recognition.onend = () => setListening(false);
    recognition.onerror = (event: { error?: string }) => {
      setListening(false);
      toast.error(
        event.error === "not-allowed" || event.error === "service-not-allowed"
          ? t("bot.micPermissionDenied")
          : t("bot.micError", { reason: event.error ?? "unknown" }),
      );
    };
    setListening(true);
    recognition.start();
  };
  const canSubmit =
    (input.trim().length > 0 || attachments.length > 0) &&
    !streaming &&
    !awaitingAnswer &&
    !blocked &&
    !compressing;
  const hint = awaitingAnswer ? t("bot.answerQuestionFirst") : null;
  const iconButton =
    "flex size-10 shrink-0 items-center justify-center rounded-lg text-composer-foreground transition-colors hover:bg-composer-foreground/10 disabled:cursor-not-allowed disabled:bg-composer-foreground/5 disabled:text-composer-muted disabled:opacity-100";
  return (
    <div
      data-chat-composer=""
      style={variant === "landing" ? undefined : { bottom: keyboardInset }}
      className={
        variant === "landing"
          ? "w-full"
          : "absolute inset-x-0 bottom-0 z-20 w-full px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2"
      }
    >
      <ConfirmDialog
        open={Boolean(suggestion && suggestion.scope === draftScope)}
        onOpenChange={(open) => {
          if (!open) setSuggestion(null);
        }}
        title={t("bot.artifactDraftReplace")}
        description={t("bot.artifactDraftReplaceDescription", { text: suggestion?.text ?? "" })}
        confirmLabel={t("bot.artifactDraftConfirm")}
        cancelLabel={t("common.cancel")}
        onConfirm={() => {
          if (suggestion) applyArtifactDraft(suggestion);
          setSuggestion(null);
        }}
      />
      <div
        className={`${variant === "landing" ? "max-w-2xl" : "max-w-[768px]"} relative mx-auto w-full rounded-2xl border border-emphasis bg-composer px-2 py-1.5 text-composer-foreground`}
      >
        {showSlashMenu && (
          <div
            id="slash-commands"
            role="listbox"
            aria-label={t("bot.slashHint")}
            aria-activedescendant={
              filtered[activeSlash] ? `slash-command-${activeSlash}` : undefined
            }
            className="absolute bottom-full left-0 mb-2 w-full rounded-xl border border-border bg-card p-1.5 shadow-lg"
          >
            {filtered.map((command, index) => (
              <button
                id={`slash-command-${index}`}
                key={command.label}
                type="button"
                role="option"
                aria-selected={index === activeSlash}
                onMouseEnter={() => setActiveSlash(index)}
                onClick={() => selectCommand(command)}
                className={`flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-foreground transition-colors ${index === activeSlash ? "bg-accent/10" : "hover:bg-accent/10"}`}
              >
                <span className="font-mono text-accent-link" aria-hidden>
                  /
                </span>
                {command.label}
              </button>
            ))}
          </div>
        )}
        {attachments.length > 0 && (
          <div className="px-1 pb-2 pt-1">
            <div className="flex max-h-[120px] flex-nowrap items-start gap-2 overflow-x-auto">
              {attachments.map((attachment, index) => (
                <ComposerAttachmentTile
                  key={`${attachment.name ?? "file"}-${index}`}
                  attachment={attachment}
                  onRemove={() => removeChatAttachment(index)}
                  removeLabel={t("bot.removeFile")}
                  busyLabel={t("bot.fileCompressing")}
                  compressionLabel={
                    attachment.file && attachment.originalSize
                      ? t("bot.compressionResult", {
                          before: formatMB(attachment.originalSize),
                          after: formatMB(attachment.file.size),
                        })
                      : undefined
                  }
                  errorLabel={
                    !attachment.issue
                      ? undefined
                      : attachment.file && attachment.file.size > MAX_PROCESS_FILE_BYTES
                        ? t("bot.fileSizeOver", {
                            size: formatMB(attachment.file.size),
                            max: MAX_PROCESS_FILE_BYTES / MB,
                          })
                        : t("bot.fileRejectedServer")
                  }
                />
              ))}
            </div>
            {blocked && (
              <p role="alert" className="mt-2 text-xs text-destructive-text">
                <span className="font-semibold">{t("bot.fileTooLarge")}.</span>{" "}
                {t("bot.fileTooLargeHint", { max: MAX_PROCESS_FILE_BYTES / MB })}{" "}
                <Link
                  to="/taskutools"
                  className="inline-flex min-h-6 items-center font-medium underline underline-offset-2"
                >
                  {t("bot.openCompress")}
                </Link>
              </p>
            )}
          </div>
        )}
        {listening && (
          <span
            role="status"
            className="mb-1 inline-flex items-center gap-1 rounded-full bg-accent/15 px-2 py-1 text-xs text-foreground"
          >
            <Mic className="size-3 motion-safe:animate-pulse" aria-hidden />
            {t("bot.micListening")}
          </span>
        )}
        {hint && (
          <p role="status" className="mb-1 px-1 text-xs text-composer-muted">
            {hint}
          </p>
        )}
        {artifactHint && (
          <p role="status" className="mb-1 px-1 text-xs text-composer-muted">
            {t("bot.artifactDraftHint")}
          </p>
        )}
        {researchSelected && (
          <div className="mb-2 px-1">
            <button
              type="button"
              onClick={() => onResearchToggle?.(false)}
              disabled={!researchMode.removable}
              aria-label={researchText.chipRemove}
              title={researchDisabled ? researchText.textOnly : researchText.modeHint}
              className="min-h-9 inline-flex items-center gap-2 rounded-lg border border-accent bg-accent/10 px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
            >
              <Telescope className="size-4" aria-hidden />
              {researchText.toggle}
              <X className="size-4" aria-hidden />
            </button>
          </div>
        )}
        {researchSelected && researchDisabled && (
          <p role="status" className="mb-1 px-1 text-xs text-composer-muted">
            {researchText.textOnly}
          </p>
        )}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
          className="flex items-end gap-1"
        >
          <AttachMenu
            onFiles={(files) => files.forEach((file) => attachChatFile(file, t))}
            accept={CHAT_ATTACHMENT_ACCEPT}
            maxFiles={Math.max(0, MAX_FILES_PER_MESSAGE - attachments.length)}
            disabled={awaitingAnswer}
            label={t("bot.attach")}
            describedBy="attachment-help"
            modes={
              researchMode.visible
                ? [
                    {
                      id: "deep-research",
                      label: researchText.toggle,
                      hint: researchText.modeHint,
                      icon: Telescope,
                      checked: researchMode.checked,
                      disabled: researchMode.disabled,
                      onToggle: (next) => onResearchToggle?.(next),
                    },
                  ]
                : undefined
            }
            modeSectionLabel={t("bot.attachModeSection")}
            title={t("bot.attachHelp", {
              max: MAX_PROCESS_FILE_BYTES / MB,
              n: MAX_FILES_PER_MESSAGE,
            })}
            className={iconButton}
          >
            <Plus className="size-4" aria-hidden />
          </AttachMenu>
          <span id="attachment-help" className="sr-only">
            {t("bot.attachHelp", { max: MAX_PROCESS_FILE_BYTES / MB, n: MAX_FILES_PER_MESSAGE })}
          </span>
          <ComposerEditor
            ref={editorRef}
            value={input}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            disabled={awaitingAnswer}
            placeholder={placeholder ?? t("bot.placeholder")}
            linkHint={t("bot.composerLinkHint")}
            aria-label={t("bot.placeholder")}
            aria-controls={showSlashMenu ? "slash-commands" : undefined}
            aria-expanded={showSlashMenu}
            aria-activedescendant={
              showSlashMenu && filtered[activeSlash] ? `slash-command-${activeSlash}` : undefined
            }
            className="composer-input flex-1 min-w-0 overflow-y-auto bg-transparent px-1 py-1.5 text-left text-base"
            style={{ minHeight: 36, maxHeight: 200, caretColor: "inherit" }}
          />
          <button
            type="button"
            onClick={dictate}
            disabled={awaitingAnswer}
            aria-label={t("bot.mic")}
            aria-pressed={listening}
            className={`${iconButton} ${listening ? "bg-send text-send-foreground" : ""}`}
          >
            <Mic className="size-4" aria-hidden />
          </button>
          {canStop ? (
            <button
              type="button"
              onClick={onStop}
              aria-label={t("bot.stop")}
              title={t("bot.stop")}
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-send text-send-foreground transition-colors hover:bg-send/90"
            >
              <Square className="size-4 fill-current" aria-hidden />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!canSubmit || (researchSelected && researchDisabled)}
              aria-label={t("bot.send")}
              title={blocked ? t("bot.sendBlocked") : undefined}
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-send text-send-foreground transition-colors hover:bg-send/90 disabled:cursor-not-allowed disabled:bg-composer-foreground/10 disabled:text-composer-muted"
            >
              <Send className="size-4" aria-hidden />
            </button>
          )}
        </form>
      </div>
      {variant === "landing" && (
        <p className="mx-auto mt-2 max-w-2xl text-center text-xs text-muted-foreground">
          {t("bot.composerFallible")}
        </p>
      )}
    </div>
  );
}
