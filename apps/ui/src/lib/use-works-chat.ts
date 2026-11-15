import { useEffect } from "react";
import { useI18n } from "@/lib/i18n";
import { pluginCommandsApi } from "@/lib/plugin-commands-api";
import { MAX_FILES_PER_MESSAGE } from "@/lib/upload-limits";
import {
  cancelStream,
  closeActiveQuestion,
  editAndResend,
  initChat,
  respondToAction,
  respondToAskUserQuestion,
  retryChatMessage,
  repairDiagramInPlace,
  sendChatMessage,
  setChatOpen,
  setUploadErrorMessages,
  startNewConversation,
  toggleIncognito,
  useChatStore,
  selectConversationBranch,
  forkConversationAt,
} from "@/lib/chat-store";

/** Satu pengguna lokal: penanda tetap untuk sesi riset. */
const LOCAL_USER = "local";

/** Shared chat behaviour for the full-page bot and the floating widget. */
export function useWorksChat() {
  const { t } = useI18n();
  const {
    messages,
    conversations,
    conversationId,
    pending: streamingPending,
    tree,
    treeBusy,
    treeStale,
    attachments,
    prefill,
    lastRequest,
    incognito,
    activeQuestion,
    fileReferences,
    openingConversationId,
  } = useChatStore();
  const pending = streamingPending || treeBusy || treeStale;

  useEffect(() => {
    void initChat();
  }, []);

  const userName = t("common.user");

  useEffect(() => {
    setUploadErrorMessages({
      file_too_large: t("bot.fileTooLarge"),
      too_many_files: t("bot.tooManyFiles", { n: MAX_FILES_PER_MESSAGE }),
      file_empty: t("bot.fileEmpty"),
      request_too_large: t("bot.requestTooLarge"),
    });
  }, [t]);

  const send = async (raw: string) => {
    const expanded = await pluginCommandsApi.expand(raw); // 15.8-f: /plugin:perintah argumen -> prompt command plugin; selain itu apa adanya
    return sendChatMessage({
      text: expanded ?? raw,
      userName,
      errorText: t("bot.error"),
    });
  };

  const retry = (messageId: string) =>
    retryChatMessage({
      messageId,
      userName,
      errorText: t("bot.error"),
    });

  const repairDiagram = (messageId: string, failedCode: string, error?: string) =>
    repairDiagramInPlace({ messageId, failedCode, error, userName, errorText: t("bot.error") });

  const resendEditedMessage = (messageId: string, newText: string) =>
    editAndResend({
      messageId,
      newText,
      userName,
      errorText: t("bot.error"),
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
    openingConversation: openingConversationId !== null,
    tree,
    selectConversationBranch,
    forkConversationAt,
    messages,
    conversations,
    conversationId,
    pending,
    send,
    retry,
    repairDiagram,
    attachments,
    prefill,
    lastRequest,
    editAndResend: resendEditedMessage,
    canEditMessage,
    editBlockedReason,
    respondToAction,
    activeQuestion,
    respondToAskUserQuestion,
    closeActiveQuestion,
    cancelStream,
    canStop,
    incognito,
    toggleIncognito,
    startNewConversation,
  };
}
