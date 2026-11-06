import { canUseSectionFollowup } from "@/lib/chat/sections";
import { Fragment, useCallback, useMemo, useState } from "react";
import { GoalDivider } from "@/components/activity/goal-divider";
import { ChatActionBar } from "@/components/chat-actions";
import { ActivityGroup } from "@/components/activity/activity-group";
import { ReasoningRow, ThinkingIndicator } from "@/components/activity/reasoning-row";
import { DelegationRows } from "@/components/activity/delegation-rows";
import { QuestionAnswered } from "@/components/question-card/question-card";
import { answeredApprovalFor } from "@/lib/answered-approvals";
import { TurnSummary } from "@/components/activity/turn-summary";
import { LearningRows } from "@/components/activity/learning-rows";
import { ChatFileChanges } from "@/components/chat-file-changes";
import { MessageAttachmentTiles } from "@/components/chat-attachment-tile";
import { ChatBotResponse } from "@/components/chat-bot-response";
import { ChatReadingMode, type ReadingMessage } from "@/components/chat-reading-mode";
import { ChatFollowUpChips } from "@/components/chat-follow-up-chips";
import { ChatSuggestionChips } from "@/components/chat-suggestions";
import { ChatUserMessage } from "@/components/chat-user-message";
import { ChatBranchControls, ChatForkButton } from "./chat-branch-controls";
import { forkPlacement } from "@/lib/chat/fork-placement";
import { useChatStore, selectConversationBranch, forkConversationAt } from "@/lib/chat-store";
import type { ActionDecisionInput } from "@/lib/chat-sse";
import type { ChatMessage } from "@/lib/chat-store";
import { splitByTextOffset } from "@/lib/activity/model";
import type { SegmentInsert } from "@/components/chat-segment-list";
import { isFinalMessage, type ResponseVersion } from "@/lib/stream-status";

const EMPTY_USED_PROMPTS = new Set<string>();

export function ChatMessageItem({
  message: m,
  pending,
  lastRequestMessageId,
  isLast,
  turnStartedAt,
  reduceMotion,
  usedPrompts = EMPTY_USED_PROMPTS,
  onRetry,
  onRepairDiagram,
  onSend,
  onOpenPanel,
  onRespondToAction,
}: {
  message: ChatMessage;
  pending: boolean;
  lastRequestMessageId?: string;
  /** Pesan terakhir di percakapan: hanya jawaban ini yang boleh diregenerasi di tempat. */
  isLast?: boolean;
  /** Waktu pesan pengguna yang memulai giliran ini; footer perubahan hanya memuat checkpoint sesudahnya (14b.9e). */
  turnStartedAt?: number;
  reduceMotion?: boolean | null;
  usedPrompts?: Set<string>;
  onRetry: (id: string) => Promise<boolean>;
  onRepairDiagram?: (messageId: string, failedCode: string, error?: string) => Promise<boolean>;
  onSend: (text: string) => void;
  onOpenPanel: (artifact: Record<string, unknown>) => void;
  onRespondToAction: (
    messageId: string,
    decisions: ActionDecisionInput[],
  ) => Promise<{ ok: boolean; results?: Array<{ id: string; status: string; detail?: string }> }>;
}) {
  const { tree, treeBusy, treeStale, activeQuestion, conversationId, incognito } = useChatStore();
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
  // N14b-80: narasi memutus grup. Grup di posisi 0 (atau riwayat tanpa posisi) tampil di atas teks; sisanya disisipkan di tengah teks.
  const activityBlocks = useMemo(() => (m.role === "bot" ? splitByTextOffset(m.toolActivity ?? []) : []), [m.role, m.toolActivity]);
  const streaming = Boolean(m.streaming);
  const topBlocks = activityBlocks.filter((block) => block.offset <= 0);
  // Baris "Allowed once …" di depan grup tool yang dulu menunggu izin (dicocokkan lewat target; tool otomatis tidak ikut); tanpa grup cocok: tidak tampil.
  const approvalBlock = m.role === "bot" ? activityBlocks.find((block) => block.items.some((item) => !item.auto && item.status !== "waiting_approval" && answeredApprovalFor(item.target))) : undefined;
  const answeredApproval = approvalBlock ? answeredApprovalFor(approvalBlock.items.find((item) => !item.auto && item.status !== "waiting_approval" && answeredApprovalFor(item.target))!.target) : undefined;
  const approvalRow = answeredApproval ? <QuestionAnswered key="approval-answered" questions={answeredApproval.questions} answers={answeredApproval.answers} /> : null;
  const withApproval = (block: (typeof activityBlocks)[number], node: React.ReactNode) =>
    block === approvalBlock ? (
      <>
        {approvalRow}
        {node}
      </>
    ) : (
      node
    );
  // R4c: baris reasoning ditaruh di posisinya (offset teks); sama dengan grup aktivitas, offset <= 0 tampil di atas teks.
  const reasoning = m.role === "bot" ? m.reasoning : undefined;
  const reasoningOffset = reasoning ? (reasoning.offset ?? 0) : 0;
  const reasoningTop = Boolean(reasoning) && reasoningOffset <= 0;
  const activityInserts = useMemo<SegmentInsert[]>(
    () => [
      ...(reasoning && reasoningOffset > 0 ? [{ key: "reasoning", offset: reasoningOffset, node: <ReasoningRow reasoning={reasoning} streaming={streaming} /> }] : []),
      ...activityBlocks
        .filter((block) => block.offset > 0)
        .map((block) => ({ key: `activity-${block.items[0]!.id}`, offset: block.offset, node: withApproval(block, <ActivityGroup items={block.items} streaming={streaming} />) })),
    ],
    [activityBlocks, streaming, reasoning, reasoningOffset, approvalRow, approvalBlock], // eslint-disable-line react-hooks/exhaustive-deps -- withApproval deriva dari keduanya
  );
  // "Thinking…" hanya sebelum konten pertama giliran (token, aktivitas, atau reasoning); header "Working…" menyingkir selama itu.
  const preContent = m.role === "bot" && streaming && m.text.trim().length === 0 && !(m.toolActivity && m.toolActivity.length > 0);
  const plainWait = preContent && !m.reconnecting && m.streamStatus !== "awaiting_input" && m.stages?.at(-1) !== "retrying";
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
    !m.suggestions &&
    !m.source &&
    !m.error &&
    m.streamStatus !== "failed" &&
    m.streamStatus !== "interrupted" &&
    m.streamStatus !== "cancelled";
  return (
    <div id={`msg-${m.id}`} className="group group/message scroll-mt-4 space-y-2">
      {m.role === "user" && (
        <MessageAttachmentTiles attachments={m.attachments} fileNames={m.fileNames} />
      )}
      {plainWait && !reasoning && <ThinkingIndicator />}
      {reasoning && reasoningTop && <ReasoningRow reasoning={reasoning} streaming={streaming} />}
      {m.role === "bot" && topBlocks.map((block) => <Fragment key={`activity-${block.items[0]!.id}`}>{withApproval(block, <ActivityGroup items={block.items} streaming={streaming} />)}</Fragment>)}
      {m.role === "bot" && <DelegationRows subagents={m.subagents} background={m.background} conversationId={conversationId} />}
      {m.role === "bot" && (
        <ChatBotResponse
          message={m}
          activityInserts={activityInserts}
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
      {m.role === "bot" && (final || m.streamStatus === "cancelled") && <TurnSummary items={m.toolActivity} durationMs={m.durationMs} />}
      {m.role === "bot" && <LearningRows preferences={m.savedPreferences} learned={m.learned} />}
      {m.role === "bot" && final && isLast && !incognito && turnStartedAt !== undefined && (
        <ChatFileChanges variant="footer" conversationId={conversationId} pending={pending} turnStartedAt={turnStartedAt} />
      )}
      {placement === "standalone" && <div className="flex pl-1">{forkButton}</div>}
      {botActionBarVisible && (
        <ChatActionBar
          messageId={m.id}
          createdAt={m.createdAt}
          text={displayedBotText}
          canRetry={canRetry}
          onRetry={() => onRetry(m.id)}
          forkAction={placement === "action-bar" ? forkButton : undefined}
          readingAction={readingMessage ? <ChatReadingMode message={readingMessage} /> : undefined}
          alwaysVisible={isLast}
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
      {m.role === "bot" && <GoalDivider goal={m.goal} />}
    </div>
  );
}
