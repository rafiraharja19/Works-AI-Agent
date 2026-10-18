import { canUseSectionFollowup } from "@/lib/chat/sections";
import { useCallback, useState } from "react";
import { AgendaResultCard } from "@/components/agenda-result-card";
import { ChatActionBar } from "@/components/chat-actions";
import { ChatActivityStrip } from "@/components/chat-activity-strip";
import { MessageAttachmentTiles } from "@/components/chat-attachment-tile";
import { ChatBotResponse } from "@/components/chat-bot-response";
import { ChatReadingMode, type ReadingMessage } from "@/components/chat-reading-mode";
import { ChatFollowUpChips } from "@/components/chat-follow-up-chips";
import { ChatSourcePanel } from "@/components/chat-source-panel";
import { ChatSuggestionChips } from "@/components/chat-suggestions";
import { ChatUserMessage } from "@/components/chat-user-message";
import { ChatBranchControls, ChatForkButton } from "./chat-branch-controls";
import { forkPlacement } from "@/lib/chat/fork-placement";
import { useChatStore, selectConversationBranch, forkConversationAt } from "@/lib/chat-store";
import { ChatWebSourcePanel } from "@/components/chat-web-source-panel";
import type { ActionDecisionInput } from "@/lib/chat-sse";
import type { ChatMessage } from "@/lib/chat-store";
import { isFinalMessage, type ResponseVersion } from "@/lib/stream-status";

const EMPTY_USED_PROMPTS = new Set<string>();

export function ChatMessageItem({
  message: m,
  pending,
  lastRequestMessageId,
  isLast,
  reduceMotion,
  usedPrompts = EMPTY_USED_PROMPTS,
  onRetry,
  onRepairDiagram,
  onSend,
  onCancel,
  onOpenPanel,
  onRespondToAction,
  onOpenSideChat,
}: {
  message: ChatMessage;
  pending: boolean;
  lastRequestMessageId?: string;
  /** Pesan terakhir di percakapan: hanya jawaban ini yang boleh diregenerasi di tempat. */
  isLast?: boolean;
  reduceMotion?: boolean | null;
  usedPrompts?: Set<string>;
  onRetry: (id: string) => Promise<boolean>;
  onRepairDiagram?: (messageId: string, failedCode: string, error?: string) => Promise<boolean>;
  onSend: (text: string) => void;
  onCancel: () => void;
  onOpenPanel: (artifact: Record<string, unknown>) => void;
  /** Phase 308: tombol /btw di action bar; hanya muncul pada jawaban terakhir. */
  onOpenSideChat?: (messageId: string) => void;
  onRespondToAction: (
    messageId: string,
    decisions: ActionDecisionInput[],
  ) => Promise<{ ok: boolean; results?: Array<{ id: string; status: string; detail?: string }> }>;
}) {
  const { tree, treeBusy, treeStale, activeQuestion } = useChatStore();
  const [displayedBotText, setDisplayedBotText] = useState(m.text);
  const [displayedVersion, setDisplayedVersion] = useState<ResponseVersion | null>(null);
  // Mode baca: ikon di baris aksi jawaban (dilaporkan ChatBotResponse hanya untuk jawaban panjang yang final).
  const [readingMessage, setReadingMessage] = useState<ReadingMessage | null>(null);
  const handleDisplayedVersionChange = useCallback((version: ResponseVersion) => {
    setDisplayedBotText(version.text);
    setDisplayedVersion(version);
  }, []);
  const showingLatest =
    !displayedVersion ||
    displayedVersion.version === (m.versionNumber ?? (m.versions?.length ?? 0) + 1);
  const chipMessage: ChatMessage = showingLatest
    ? m
    : {
        ...m,
        text: displayedBotText,
        segments: displayedVersion?.segments,
        artifacts: displayedVersion?.artifacts,
        webSources: undefined,
      };
  const final = m.role === "bot" && isFinalMessage(m);
  const treeMessage = tree?.nodes.find((node) => node.id === m.id);
  const botActionBarVisible = m.role === "bot" && final && !m.suggestions;
  const placement = forkPlacement({
    role: m.role,
    hasTreeMessage: Boolean(treeMessage),
    botActionBarVisible,
  });
  const userHasText = m.role === "user" && m.text.trim().length > 0;
  const forkDisabled = pending || treeBusy || treeStale || Boolean(activeQuestion);
  const forkButton =
    placement === "none" ? undefined : (
      <ChatForkButton messageId={m.id} disabled={forkDisabled} onFork={forkConversationAt} />
    );
  const canRetry =
    !pending &&
    !treeBusy &&
    !treeStale &&
    !activeQuestion &&
    (tree
      ? treeMessage?.role === "bot" && Boolean(treeMessage.parentId)
      : lastRequestMessageId === m.id);
  const canRepairDiagram = Boolean(onRepairDiagram) && Boolean(isLast) && final && !pending;
  const showFollowUps =
    final &&
    Boolean(isLast) &&
    m.role === "bot" &&
    !m.results &&
    !m.suggestions &&
    !m.source &&
    !m.error &&
    m.streamStatus !== "failed" &&
    m.streamStatus !== "interrupted" &&
    m.streamStatus !== "cancelled";
  return (
    <div id={`msg-${m.id}`} className="group scroll-mt-4 space-y-2">
      {m.role === "user" && (
        <MessageAttachmentTiles attachments={m.attachments} fileNames={m.fileNames} />
      )}
      {m.role === "bot" && (m.streaming || (m.stages?.length ?? 0) > 0) && (
        <ChatActivityStrip
          status={m.streamStatus}
          stages={m.stages ?? []}
          streaming={Boolean(m.streaming)}
          cancelled={m.cancelled}
          durationMs={m.durationMs}
          startedAt={m.createdAt}
          onCancel={onCancel}
        />
      )}
      {m.role === "bot" && (
        <ChatBotResponse
          message={m}
          pending={pending}
          canRetry={canRetry}
          allowSectionActions={!m.source}
          canSendSectionFollowup={canUseSectionFollowup({
            enabled: true,
            pending,
            treeBusy,
            treeStale,
            activeQuestion,
          })}
          reduceMotion={reduceMotion}
          onRetry={() => onRetry(m.id)}
          onSend={onSend}
          onRepairDiagram={
            canRepairDiagram
              ? (failedCode, error) => void onRepairDiagram?.(m.id, failedCode, error)
              : undefined
          }
          onOpenPanel={onOpenPanel}
          onRespondToAction={(decisions) => onRespondToAction(m.id, decisions)}
          onDisplayedVersionChange={handleDisplayedVersionChange}
          onReadingMessageChange={setReadingMessage}
        />
      )}
      {m.role === "user" && userHasText && (
        <ChatUserMessage
          message={m}
          leadingAction={placement === "user-row" ? forkButton : undefined}
        />
      )}
      {placement === "user-row" && !userHasText && (
        <div className="flex justify-end pr-1">{forkButton}</div>
      )}
      {tree && treeMessage && (
        <ChatBranchControls
          tree={tree}
          messageId={m.id}
          disabled={forkDisabled}
          onSelect={selectConversationBranch}
        />
      )}
      {placement === "standalone" && <div className="flex pl-1">{forkButton}</div>}
      {m.role === "bot" && m.sources?.length ? <ChatSourcePanel sources={m.sources} /> : null}
      {m.role === "bot" && m.webSources?.length ? (
        <ChatWebSourcePanel sources={m.webSources} />
      ) : null}
      {botActionBarVisible && (
        <ChatActionBar
          messageId={m.id}
          createdAt={m.createdAt}
          text={displayedBotText}
          canRetry={canRetry}
          onRetry={() => onRetry(m.id)}
          forkAction={placement === "action-bar" ? forkButton : undefined}
          readingAction={readingMessage ? <ChatReadingMode message={readingMessage} /> : undefined}
          onSideChat={isLast && onOpenSideChat ? () => onOpenSideChat(m.id) : undefined}
        />
      )}
      {showFollowUps && (
        <ChatFollowUpChips
          disabled={pending}
          message={chipMessage}
          displayedText={showingLatest ? m.text : displayedBotText}
          usedPrompts={usedPrompts}
          showingLatest={showingLatest}
          onPick={onSend}
        />
      )}
      {m.suggestions && (
        <ChatSuggestionChips
          suggestions={m.suggestions}
          note={m.note}
          fileName={m.fileNames?.[0]}
          disabled={pending}
          onPick={onSend}
        />
      )}
      {m.results && (
        <div className="space-y-2">
          {m.results.map((event) => (
            <AgendaResultCard key={event.id} event={event} />
          ))}
        </div>
      )}
    </div>
  );
}
