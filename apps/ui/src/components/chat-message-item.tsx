import { canUseSectionFollowup } from "@/lib/chat/sections";
import { Fragment, useCallback, useMemo, useState } from "react";
import { GoalDivider } from "@/components/activity/goal-divider";
import { ChatActionBar } from "@/components/chat-actions";
import { ActivityGroup } from "@/components/activity/activity-group";
import { ReasoningRow, ThinkingIndicator } from "@/components/activity/reasoning-row";
import { DelegationRows } from "@/components/activity/delegation-rows";
import { ApprovalRow } from "@/components/activity/approval-row";
import { ContextNote, SteerNote } from "@/components/activity/steer-note";
import { TurnSummary } from "@/components/activity/turn-summary";
import { LearningRows } from "@/components/activity/learning-rows";
import { ChatFileChanges } from "@/components/chat-file-changes";
import { MessageAttachmentTiles } from "@/components/chat-attachment-tile";
import { ChatBotResponse } from "@/components/chat-bot-response";
import { FileLinkScope } from "@/components/chat-file-link";
import { ChatSuggestionChips } from "@/components/chat-suggestions";
import { ChatUserMessage } from "@/components/chat-user-message";
import { ChatBranchControls, ChatForkButton } from "./chat-branch-controls";
import { forkPlacement } from "@/lib/chat/fork-placement";
import { useChatStore, useConversationRuntime, selectConversationBranch, forkConversationAt } from "@/lib/chat-store";
import { MAIN_CHAT_BUSY_FOLDER } from "@/lib/side-chat/model";
import type { ActionDecisionInput } from "@/lib/chat-sse";
import type { ChatMessage } from "@/lib/chat-store";
import { splitByTextOffset } from "@/lib/activity/model";
import type { SegmentInsert } from "@/components/chat-segment-list";
import { isSelectableAnswer, setSelectedAnswer, useSelectedAnswer } from "@/lib/source-answer";
import { cn } from "@/lib/utils";
import { isFinalMessage, type ResponseVersion } from "@/lib/stream-status";


export function ChatMessageItem({
  message: m,
  runtimeKey,
  pending,
  lastRequestMessageId,
  isLast,
  turnStartedAt,
  turnNo,
  goalTurn,
  reduceMotion,
  onRetry,
  onRepairDiagram,
  onSend,
  onOpenPanel,
  onRespondToAction,
}: {
  message: ChatMessage;
  runtimeKey?: string | null;
  pending: boolean;
  lastRequestMessageId?: string;
  /** Pesan terakhir di percakapan: hanya jawaban ini yang boleh diregenerasi di tempat. */
  isLast?: boolean;
  /** Waktu pesan pengguna yang memulai giliran ini; footer perubahan hanya memuat checkpoint sesudahnya (14b.9e). */
  turnStartedAt?: number;
  /** Urutan giliran pengguna (1, 2, ...) untuk rincian biaya per panggilan (14c-3). */
  turnNo?: number;
  /** Pesan pemilik ini diikuti jawaban bergoal (38.2c). */
  goalTurn?: boolean;
  reduceMotion?: boolean | null;
  onRetry: (id: string) => Promise<boolean>;
  onRepairDiagram?: (messageId: string, failedCode: string, error?: string) => Promise<boolean>;
  onSend: (text: string) => void;
  onOpenPanel: (artifact: Record<string, unknown>) => void;
  onRespondToAction: (
    messageId: string,
    decisions: ActionDecisionInput[],
  ) => Promise<{ ok: boolean; results?: Array<{ id: string; status: string; detail?: string }> }>;
}) {
  const store = useChatStore();
  const runtime = useConversationRuntime(runtimeKey ?? null);
  const scoped = Boolean(runtimeKey);
  const tree = scoped ? runtime.tree : store.tree;
  const treeBusy = scoped ? runtime.treeBusy : store.treeBusy;
  const treeStale = scoped ? runtime.treeStale : store.treeStale;
  const activeQuestion = scoped ? runtime.activeQuestion : store.activeQuestion;
  const conversationId = scoped ? runtime.conversationId : store.conversationId;
  const incognito = scoped ? runtime.incognito : store.incognito;
  const [displayedBotText, setDisplayedBotText] = useState(m.text);
  const handleDisplayedVersionChange = useCallback((version: ResponseVersion) => {
    setDisplayedBotText(version.text);
  }, []);
  const final = m.role === "bot" && isFinalMessage(m);
  // N14b-80: narasi memutus grup. Grup di posisi 0 (atau riwayat tanpa posisi) tampil di atas teks; sisanya disisipkan di tengah teks.
  const activityBlocks = useMemo(() => (m.role === "bot" ? splitByTextOffset(m.toolActivity ?? []) : []), [m.role, m.toolActivity]);
  const streaming = Boolean(m.streaming);
  const topBlocks = activityBlocks.filter((block) => block.offset <= 0);
  // G4c: baris jawaban izin per tool call yang benar-benar dijawab (data dari backend), di depan grup yang memuatnya.
  const withApproval = (block: (typeof activityBlocks)[number], node: React.ReactNode) => {
    const answered = block.items.filter((item) => item.approval);
    return answered.length === 0 ? (
      node
    ) : (
      <>
        {answered.map((item) => (
          <ApprovalRow key={`approval-${item.id}`} item={item} />
        ))}
        {node}
      </>
    );
  };
  // 14c-6: blok steer = catatan pengguna di tengah giliran; blok lain = grup aktivitas.
  const renderBlock = (block: (typeof activityBlocks)[number]) =>
    block.items[0]!.kind === "steer" ? <SteerNote text={block.items[0]!.text ?? block.items[0]!.summary} state="added" /> : withApproval(block, <ActivityGroup items={block.items} streaming={streaming} />);
  // R4c: baris reasoning ditaruh di posisinya (offset teks); sama dengan grup aktivitas, offset <= 0 tampil di atas teks.
  const reasoning = m.role === "bot" ? m.reasoning : undefined;
  const reasoningOffset = reasoning ? (reasoning.offset ?? 0) : 0;
  const reasoningTop = Boolean(reasoning) && reasoningOffset <= 0;
  const activityInserts = useMemo<SegmentInsert[]>(
    () => [
      ...(reasoning && reasoningOffset > 0 ? [{ key: "reasoning", offset: reasoningOffset, node: <ReasoningRow reasoning={reasoning} streaming={streaming} /> }] : []),
      ...activityBlocks
        .filter((block) => block.offset > 0)
        .map((block) => ({ key: `activity-${block.items[0]!.id}`, offset: block.offset, node: renderBlock(block) })),
    ],
    [activityBlocks, streaming, reasoning, reasoningOffset], // eslint-disable-line react-hooks/exhaustive-deps -- withApproval hanya bergantung pada activityBlocks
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
      <ChatForkButton messageId={m.id} disabled={forkDisabled} onFork={(id) => forkConversationAt(id, runtimeKey)} />
    );
  const canRetry =
    !pending &&
    !treeBusy &&
    !treeStale &&
    !activeQuestion &&
    (tree
      ? treeMessage?.role === "bot" && Boolean(treeMessage.parentId)
      : lastRequestMessageId === m.id);
  // 14b 6.5 (mockup `.msel`): klik atau Enter/Space pada jawaban memilihnya; isi kartu Sources mengikuti.
  const selectable = isSelectableAnswer(m);
  const answerSelected = useSelectedAnswer() === m.id;
  const selectProps = selectable
    ? {
        role: "button" as const,
        tabIndex: 0,
        "aria-pressed": answerSelected,
        onClick: () => setSelectedAnswer(m.id),
        onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => {
          if ((event.key === "Enter" || event.key === " ") && event.target === event.currentTarget) {
            event.preventDefault();
            setSelectedAnswer(m.id);
          }
        },
      }
    : {};
  const canRepairDiagram = Boolean(onRepairDiagram) && Boolean(isLast) && final && !pending;
  const busyFolder =
    m.role === "bot" &&
    (m.errorCode === MAIN_CHAT_BUSY_FOLDER ||
      Boolean(m.toolActivity?.some((item) => item.error_code === MAIN_CHAT_BUSY_FOLDER)));
  return (
    <FileLinkScope conversationId={conversationId}>
      <div
        id={`msg-${m.id}`}
        data-answer-select={selectable ? "" : undefined}
        {...selectProps}
        className={cn(
          "group group/message scroll-mt-4 space-y-2",
          selectable && "cursor-pointer rounded-lg",
        )}
      >
        {m.role === "user" && (
          <MessageAttachmentTiles attachments={m.attachments} fileNames={m.fileNames} />
        )}
        {m.contextNote && <ContextNote text={m.contextNote} />}
        {plainWait && !reasoning && <ThinkingIndicator />}
        {reasoning && reasoningTop && <ReasoningRow reasoning={reasoning} streaming={streaming} />}
        {m.role === "bot" && topBlocks.map((block) => <Fragment key={`activity-${block.items[0]!.id}`}>{renderBlock(block)}</Fragment>)}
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
          />
        )}
        {busyFolder ? (
          <p role="status" data-chat-busy-folder="" className="text-footnote text-muted-foreground">
            Another chat is currently working in this folder, so file and command changes were blocked. Try again when it finishes.
          </p>
        ) : null}
        {m.role === "user" && userHasText && (
          <ChatUserMessage
            message={m}
            runtimeKey={runtimeKey}
            goalTurn={goalTurn}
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
            onSelect={(id) => selectConversationBranch(id, runtimeKey)}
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
            onFork={placement === "action-bar" ? () => void forkConversationAt(m.id, runtimeKey) : undefined}
            forkDisabled={forkDisabled}
            model={m.model}
            inputTokens={m.inputTokens}
            outputTokens={m.outputTokens}
            costUsd={m.costUsd}
            conversationId={incognito ? null : conversationId}
            turnNo={turnNo}
          />
        )}
        {m.suggestions && (
          <ChatSuggestionChips
            suggestions={m.suggestions}
            note={m.note}
            disabled={pending}
            onPick={onSend}
          />
        )}
        {m.role === "bot" && <GoalDivider goal={m.goal} />}
      </div>
    </FileLinkScope>
  );
}
