import { useEffect } from "react";
import { pluginCommandsApi } from "@/lib/plugin-commands-api";
import type { ChosenSkills } from "@/lib/composer-commands";
import { MAX_FILES_PER_MESSAGE } from "@/lib/upload-limits";
import {
  cancelStream,
  clearConversationBusyError,
  closeActiveQuestion,
  editAndResend,
  initChat,
  respondToAction,
  respondToAskUserQuestion,
  retryChatMessage,
  repairDiagramInPlace,
  sendChatMessage,
  setUploadErrorMessages,
  startNewConversation,
  toggleIncognito,
  useChatStore,
  useConversationRuntime,
  selectConversationBranch,
  forkConversationAt,
} from "@/lib/chat-store";

/** Shared chat behaviour for each chat pane (when `runtimeKey` is passed) and legacy global callers. */
export function useWorksChat(options?: {
  runtimeKey?: string | null;
  skipInit?: boolean;
  onConversationCreated?: (conversationId: string) => void;
  ensureConversation?: (model: string | null) => Promise<string | null>;
}) {
  const runtimeKey = options?.runtimeKey ?? null;
  const store = useChatStore();
  const runtime = useConversationRuntime(runtimeKey);
  const scoped = runtimeKey !== null;

  const messages = scoped ? runtime.messages : store.messages;
  const conversationId = scoped ? runtime.conversationId : store.conversationId;
  const activeConversation = scoped ? runtime.conversation : store.activeConversation;
  const streamingPending = scoped ? runtime.pending : store.pending;
  const tree = scoped ? runtime.tree : store.tree;
  const treeBusy = scoped ? runtime.treeBusy : store.treeBusy;
  const treeStale = scoped ? runtime.treeStale : store.treeStale;
  const treeRecoveryExhausted = scoped ? runtime.treeRecoveryExhausted : store.treeRecoveryExhausted;
  const attachments = scoped ? runtime.attachments : store.attachments;
  const prefill = scoped ? runtime.prefill : store.prefill;
  const draft = scoped ? runtime.draft : "";
  const lastRequest = scoped ? runtime.lastRequest : store.lastRequest;
  const incognito = scoped ? runtime.incognito : store.incognito;
  const activeQuestion = scoped ? runtime.activeQuestion : store.activeQuestion;
  const busyError = scoped ? runtime.busyError : null;
  const openingConversation = scoped ? runtime.opening : store.openingConversationId !== null;
  const conversations = store.conversations;
  const pending = streamingPending || treeBusy || treeStale;

  useEffect(() => {
    if (!options?.skipInit) void initChat();
  }, [options?.skipInit]);

  const userName = "User";

  useEffect(() => {
    setUploadErrorMessages({
      file_too_large: "File is too large to process",
      too_many_files: `At most ${MAX_FILES_PER_MESSAGE} files per message.`,
      file_empty: "An empty file cannot be sent.",
      request_too_large: "The total size of files in one message is too large.",
    });
  }, []);

  const send = async (raw: string, skills?: ChosenSkills) => {
    const expanded = await pluginCommandsApi.expand(raw); // 15.8-f: /plugin:perintah argumen -> prompt command plugin; selain itu apa adanya
    return sendChatMessage({
      runtimeKey,
      text: expanded ?? raw,
      skills: skills?.names.length ? skills.names : undefined,
      draft: skills?.draft,
      applied: skills?.applied,
      userName,
      errorText: "Sorry, the local AI server is offline.",
      onConversationCreated: options?.onConversationCreated,
      ensureConversation: options?.ensureConversation,
    });
  };

  const retry = (messageId: string) =>
    retryChatMessage({
      runtimeKey,
      messageId,
      userName,
      errorText: "Sorry, the local AI server is offline.",
    });

  const repairDiagram = (messageId: string, failedCode: string, error?: string) =>
    repairDiagramInPlace({
      runtimeKey,
      messageId,
      failedCode,
      error,
      userName,
      errorText: "Sorry, the local AI server is offline.",
    });

  const resendEditedMessage = (messageId: string, newText: string) =>
    editAndResend({
      runtimeKey,
      messageId,
      newText,
      userName,
      errorText: "Sorry, the local AI server is offline.",
    });

  const canEditMessage = (messageId: string) => {
    const message = messages.find((candidate) => candidate.id === messageId);
    return Boolean(
      message &&
      message.role === "user" &&
      !pending &&
      (!tree || (!activeQuestion && tree.nodes.some((node) => node.id === messageId))),
    );
  };
  const editBlockedReason = (messageId: string): "unrestorable_attachments" | null => {
    const message = messages.find((candidate) => candidate.id === messageId);
    return message?.attachments?.some((attachment) => !attachment.fileId)
      ? "unrestorable_attachments"
      : null;
  };
  const canStop = messages.some((message) => message.role === "bot" && message.streaming);

  return {
    userName,
    chatStreaming: streamingPending,
    openingConversation,
    activeConversation,
    tree,
    treeBusy,
    treeStale,
    treeRecoveryExhausted,
    selectConversationBranch: (messageId: string) => selectConversationBranch(messageId, runtimeKey),
    forkConversationAt: (messageId: string) => forkConversationAt(messageId, runtimeKey),
    messages,
    conversations,
    conversationId,
    pending,
    send,
    retry,
    repairDiagram,
    attachments,
    prefill,
    draft,
    lastRequest,
    editAndResend: resendEditedMessage,
    canEditMessage,
    editBlockedReason,
    respondToAction: (opts: { messageId: string; decisions: Parameters<typeof respondToAction>[0]["decisions"] }) =>
      respondToAction({ ...opts, runtimeKey }),
    activeQuestion,
    busyError,
    clearBusyError: () => clearConversationBusyError(runtimeKey),
    respondToAskUserQuestion: (
      answers: Parameters<typeof respondToAskUserQuestion>[0],
      rule?: Parameters<typeof respondToAskUserQuestion>[1],
      onRuleSaved?: Parameters<typeof respondToAskUserQuestion>[2],
    ) => respondToAskUserQuestion(answers, rule, onRuleSaved, runtimeKey),
    closeActiveQuestion: () => closeActiveQuestion(runtimeKey),
    cancelStream: () => cancelStream(runtimeKey),
    canStop,
    incognito,
    toggleIncognito: (value: boolean) => toggleIncognito(value, runtimeKey),
    startNewConversation,
  };
}
