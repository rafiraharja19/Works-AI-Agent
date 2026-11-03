import { useLayoutEffect, useEffect, useRef } from "react";
import { ArrowUp, CornerDownLeft, Loader2, Plus } from "lucide-react";
import { ComposerAttachmentTile } from "@/components/chat-attachment-tile";
import { ComposerEditor, type ComposerChange, type ComposerEditorHandle } from "@/components/composer-editor";
import { AttachMenu } from "@/components/files/attach-menu";
import { UnstyledButton } from "@/components/ui/unstyled";
import { changeLevel, continueList, indentOnDetect } from "@/lib/composer-list";
import { useI18n } from "@/lib/i18n";
import { CHAT_ATTACHMENT_ACCEPT } from "@/lib/upload-limits";

const iconButton =
  "flex size-8 shrink-0 items-center justify-center rounded-md text-composer-foreground transition-colors hover:bg-composer-foreground/10 disabled:cursor-not-allowed disabled:bg-composer-foreground/5 disabled:text-composer-muted disabled:opacity-100";

/**
 * Composer side chat (14b.10e-6): tampilan dan perilaku sama dengan composer main chat (cangkang `composer-shell`,
 * `ComposerEditor`, baris kontrol, tile lampiran persegi, Enter kirim / Shift+Enter lanjut daftar); hanya lebarnya mengikuti panel.
 * Tanpa pemilih model/mode (side chat memakai model main chat) dan tanpa perintah slash.
 */
export function SideComposer({
  draft,
  onDraft,
  files,
  onAddFiles,
  onRemoveFile,
  maxFiles,
  pending,
  onSubmit,
  placeholder,
}: {
  draft: string;
  onDraft: (value: string) => void;
  files: File[];
  onAddFiles: (files: File[]) => void;
  onRemoveFile: (index: number) => void;
  maxFiles: number;
  pending: boolean;
  onSubmit: () => void;
  placeholder: string;
}) {
  const { t } = useI18n();
  const editorRef = useRef<ComposerEditorHandle>(null);
  const pendingCaretRef = useRef<number | null>(null);

  useEffect(() => {
    editorRef.current?.focus();
  }, []);
  useLayoutEffect(() => {
    const caret = pendingCaretRef.current;
    if (caret === null) return;
    pendingCaretRef.current = null;
    editorRef.current?.setCaret(caret);
  }, [draft]);

  const handleChange = ({ value, caret, typedSpace }: ComposerChange) => {
    const detected = typedSpace ? indentOnDetect(value, caret) : null;
    if (detected) pendingCaretRef.current = detected.caret;
    onDraft(detected?.value ?? value);
  };
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    const selection = editorRef.current?.getSelection();
    const start = selection?.start ?? draft.length;
    const end = selection?.end ?? draft.length;
    if (start === end) {
      const edit =
        event.key === "Enter" && event.shiftKey
          ? continueList(draft, start)
          : event.key === "Tab" && !event.ctrlKey && !event.altKey && !event.metaKey
            ? changeLevel(draft, start, event.shiftKey ? -1 : 1)
            : null;
      if (edit) {
        event.preventDefault();
        pendingCaretRef.current = edit.caret;
        onDraft(edit.value);
        return;
      }
    }
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    onSubmit();
  };

  const canSubmit = !pending && (draft.trim().length > 0 || files.length > 0);
  return (
    <div data-side-composer="" className="composer-shell @container/composer relative w-full rounded-2xl border border-border bg-composer px-2 py-1.5 text-composer-foreground">
      {files.length > 0 && (
        <div className="px-1 pb-2 pt-1">
          <div className="flex flex-nowrap items-start gap-2 overflow-x-auto">
            {files.map((file, index) => (
              <ComposerAttachmentTile
                key={`${file.name}-${index}`}
                attachment={{ file, name: file.name } as never}
                onRemove={() => onRemoveFile(index)}
                removeLabel={t("bot.removeFile")}
              />
            ))}
          </div>
        </div>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
        className="flex flex-col gap-1"
      >
        <div className="relative">
          <ComposerEditor
            ref={editorRef}
            value={draft}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            linkHint={t("bot.composerLinkHint")}
            aria-label={placeholder}
            className="composer-input min-w-0 overflow-y-auto bg-transparent py-1.5 pl-1 pr-7 text-left"
            style={{ minHeight: 36, maxHeight: 200, caretColor: "inherit", fontSize: "var(--chat-body-size, 1rem)", lineHeight: 1.5 }}
          />
          {draft.trim().length > 0 ? (
            <CornerDownLeft data-composer-enter-hint="" className="icon-sm pointer-events-none absolute bottom-2 right-1.5 text-composer-muted" aria-hidden />
          ) : null}
        </div>
        <div data-composer-controls="" className="flex items-center gap-1">
          <AttachMenu
            onFiles={onAddFiles}
            accept={CHAT_ATTACHMENT_ACCEPT}
            maxFiles={Math.max(0, maxFiles - files.length)}
            disabled={pending}
            label={t("bot.sideChatAttach")}
            className={iconButton}
          >
            <Plus className="size-4" aria-hidden />
          </AttachMenu>
          <span className="min-w-0 flex-1" aria-hidden />
          <UnstyledButton
            type="submit"
            data-hit
            disabled={!canSubmit}
            aria-label={t("bot.sideChatSend")}
            className="flex size-8 shrink-0 items-center justify-center rounded-md bg-send text-send-foreground transition-colors hover:bg-send/90 disabled:cursor-not-allowed disabled:bg-composer-foreground/10 disabled:text-composer-muted"
          >
            {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ArrowUp className="size-4" aria-hidden />}
          </UnstyledButton>
        </div>
      </form>
    </div>
  );
}
