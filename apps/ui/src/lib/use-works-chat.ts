import { useEffect } from "react";
import { useI18n } from "@/lib/i18n";
import { MAX_FILES_PER_MESSAGE } from "@/lib/upload-limits";
import { researchSession, useResearchSession } from "./research/session";
import { EMPTY_RESEARCH_STATE } from "./research/controller";
import {
  cancelStream,
  closeActiveQuestion,
  editAndResend,
  initChat,
  pinActiveQuestion,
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
  prepareResearchConversation,
  refreshResearchConversation,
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
  } = useChatStore();
  const researchSnapshot = useResearchSession();
  const research = researchSession.matches(LOCAL_USER, conversationId, incognito)
    ? researchSnapshot
    : EMPTY_RESEARCH_STATE;
  const researchBusy = researchSession.isBusy(conversationId);
  const pending = streamingPending || treeBusy || treeStale || researchBusy;
  const researchBlocked =
    streamingPending ||
    treeBusy ||
    treeStale ||
    incognito ||
    Boolean(activeQuestion) ||
    attachments.length > 0 ||
    fileReferences.length > 0;

  const researchUserId = LOCAL_USER;
  useEffect(() => {
    researchSession.setContext(
      researchUserId ? { userId: researchUserId, conversationId, incognito } : null,
      {
        prepare: prepareResearchConversation,
        refresh: refreshResearchConversation,
      },
    );
  }, [researchUserId, conversationId, incognito]);

  const sendResearch = async (text: string) => !researchBlocked && researchSession.start(text);

  useEffect(() => {
    void initChat();
  }, []);

  const userName = t("common.student");

  useEffect(() => {
    setUploadErrorMessages({
      file_too_large: t("bot.fileTooLarge"),
      too_many_files: t("bot.tooManyFiles", { n: MAX_FILES_PER_MESSAGE }),
      file_empty: t("bot.fileEmpty"),
      request_too_large: t("bot.requestTooLarge"),
    });
  }, [t]);

  const send = (raw: string) => {
    return sendChatMessage({
      text: raw,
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
    research,
    researchBusy,
    researchBlocked,
    chatStreaming: streamingPending,
    sendResearch,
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
    pinActiveQuestion,
    closeActiveQuestion,
    cancelStream,
    canStop,
    incognito,
    toggleIncognito,
    startNewConversation,
  };
}
