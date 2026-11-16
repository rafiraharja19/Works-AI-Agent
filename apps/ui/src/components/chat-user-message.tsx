import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Check, Copy, FileText, Pencil } from "lucide-react";
import { notify } from "@/lib/notify";
import { ChatBubble } from "@/components/chat-markdown";
import { IconButton } from "@/components/icon-button";
import { LinkifiedText } from "@/components/inline-link";
import { MessageTimestamp } from "@/lib/format-message-time";
import type { ChatMessage, EditAndResendResult } from "@/lib/chat-store";
import { setEditNotice } from "@/lib/edit-notice";
import { useWorksChat } from "@/lib/use-works-chat";
import { UnstyledButton } from "@/components/ui/unstyled";
import { buttonVariants } from "@/components/ui/button";

type ChatUserMessageProps = {
  message: ChatMessage;
  leadingAction?: ReactNode;
  canEdit?: boolean;
  editBlockedReason?: "unrestorable_attachments" | null;
  initialEditing?: boolean;
  onEditAndResend?: (messageId: string, newText: string) => Promise<boolean | EditAndResendResult>;
};

/** Bubble pesan user beserta aksi salin dan alur edit-kirim ulang. */
export function ChatUserMessage({
  message,
  leadingAction,
  canEdit: canEditOverride,
  editBlockedReason: editBlockedReasonOverride,
  initialEditing = false,
  onEditAndResend,
}: ChatUserMessageProps) {
  const worksChat = useWorksChat();
  const [editing, setEditing] = useState(initialEditing);
  const [draft, setDraft] = useState(message.text);
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const editAttachmentDescriptionId = useId();
  const canEdit = canEditOverride ?? worksChat.canEditMessage(message.id);
  const editBlockedReason = editBlockedReasonOverride ?? worksChat.editBlockedReason(message.id);
  const attachmentEditBlocked = editBlockedReason === "unrestorable_attachments";
  const editDisabledLabel = "The attachment was not stored; send a new message with that file";
  const resend = onEditAndResend ?? worksChat.editAndResend;

  useEffect(() => {
    if (!editing) setDraft(message.text);
  }, [editing, message.text]);

  useEffect(() => {
    if (!editing) return;
    const element = textareaRef.current;
    if (!element) return;
    element.focus();
    element.setSelectionRange(element.value.length, element.value.length);
  }, [editing]);

  useEffect(() => {
    const element = textareaRef.current;
    if (!element || !editing) return;
    element.style.height = "auto";
    const height = Math.min(Math.max(element.scrollHeight, 88), 240);
    element.style.height = `${height}px`;
    element.style.overflowY = element.scrollHeight > 240 ? "auto" : "hidden";
  }, [draft, editing]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      notify.error("Could not copy the text.");
    }
  };

  const cancel = () => {
    setDraft(message.text);
    setEditError(null);
    setEditing(false);
    window.requestAnimationFrame(() => editButtonRef.current?.focus());
  };

  const submit = async () => {
    const nextText = draft.trim();
    if (!nextText || submitting) return;
    setEditError(null);
    setSubmitting(true);
    const result = await resend(message.id, nextText);
    setSubmitting(false);
    if (result === true || (typeof result === "object" && result.ok)) {
      setEditNotice(message.id);
      setEditing(false);
      return;
    }
    if (typeof result === "object" && result.reason === "attachment_expired" && result.name) {
      setEditError(`Attachment ${result.name} has expired; attach it again`);
      return;
    }
    if (
      typeof result === "object" &&
      (result.reason === "scope_changed" || result.reason === "delete_failed")
    ) {
      setEditError(
        result.reason === "scope_changed" ? "Edit cancelled because the conversation or mode changed." : "Could not delete history. Messages remain visible and the edit was not sent.",
      );
      return;
    }
    setEditError("The message could not be resent.");
  };

  if (editing) {
    return (
      <div className="ml-auto max-w-[80%] space-y-2" data-user-message-edit="">
        {message.attachments?.length ? (
          <div className="rounded-lg border border-border bg-surface/60 px-3 py-2">
            <p className="mb-1 text-footnote text-muted-foreground">
              This attachment will be sent again
            </p>
            <ul className="space-y-1" aria-label="This attachment will be sent again">
              {message.attachments.map((attachment, index) => (
                <li key={`${attachment.name}-${index}`} className="flex items-center gap-2 text-body">
                  <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="truncate">{attachment.name}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <textarea
          ref={textareaRef}
          rows={1}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setEditError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              cancel();
              return;
            }
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              void submit();
            }
          }}
          aria-label="Edited message text"
          className="input-field w-full resize-none text-[length:var(--chat-body-size)] motion-reduce:transition-none"
        />
        <p className="text-footnote text-muted-foreground">
          {worksChat.tree ? "This message creates a new branch. The previous version and continuation are preserved." : "Messages after this one will be replaced"}
        </p>
        {editError ? (
          <p className="text-body text-destructive-text" role="alert">
            {editError}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <UnstyledButton type="button" className={buttonVariants({ variant: "secondary", size: "sm", className: "min-h-10 rounded-lg px-3 text-body" })} onClick={cancel}>
            Cancel
          </UnstyledButton>
          <UnstyledButton
            type="button"
            className={buttonVariants({ variant: "primary", size: "sm", className: "min-h-10 rounded-lg px-3 text-body" })}
            disabled={!draft.trim() || submitting}
            onClick={() => void submit()}
          >
            {submitting ? "Processing…" : "Resend"}
          </UnstyledButton>
        </div>
      </div>
    );
  }

  return (
    <div className="group/user-message space-y-1">
      <ChatBubble role="user" error={message.error}>
        <LinkifiedText text={message.text} />
      </ChatBubble>
      <div className="flex max-w-full flex-wrap items-center justify-end gap-1">
        <div className="flex opacity-100 transition-opacity motion-reduce:transition-none [@media(hover:hover)]:opacity-0 group-hover/user-message:opacity-100 group-focus-within/user-message:opacity-100">
          {leadingAction}
          <IconButton
            label="Copy message"
            size="sm"
            pressed={copied}
            onClick={() => void copy()}
          >
            {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          </IconButton>
          {(canEdit || attachmentEditBlocked) && (
            <IconButton
              ref={editButtonRef}
              label="Edit message"
              size="sm"
              aria-disabled={attachmentEditBlocked || undefined}
              aria-describedby={attachmentEditBlocked ? editAttachmentDescriptionId : undefined}
              tooltip={attachmentEditBlocked ? editDisabledLabel : undefined}
              onClick={() => {
                if (!attachmentEditBlocked) setEditing(true);
              }}
            >
              <Pencil aria-hidden="true" />
            </IconButton>
          )}
        </div>
        <span data-message-time="" className="transition-opacity motion-reduce:transition-none [@media(hover:hover)]:opacity-0 group-hover/user-message:opacity-100 group-focus-within/user-message:opacity-100">
          <MessageTimestamp createdAt={message.createdAt} />
        </span>
      </div>
      {attachmentEditBlocked ? (
        <span id={editAttachmentDescriptionId} className="sr-only">
          {editDisabledLabel}
        </span>
      ) : null}
      <span className="sr-only" role="status" aria-live="polite">
        {copied ? "✓ Copied" : ""}
      </span>
    </div>
  );
}
