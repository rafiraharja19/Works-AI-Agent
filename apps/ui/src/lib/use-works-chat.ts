import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { categoryKeys, categoryMeta } from "@/lib/works-data";
import { remindersQuery, searchReminders } from "@/lib/reminders";
import { useI18n } from "@/lib/i18n";
import { MAX_FILES_PER_MESSAGE } from "@/lib/upload-limits";
import { useAuth } from "@/lib/auth-context";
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

export const chatSuggestions = [...categoryKeys.map((c) => categoryMeta[c].keyword), "!semua"];

/** Shared chat behaviour for the full-page bot and the floating widget. */
export function useWorksChat() {
  const { t } = useI18n();
  const { user, profile } = useAuth();
  const { data: events = [] } = useQuery(remindersQuery);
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
  const research = researchSession.matches(user?.id, conversationId, incognito)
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

  const researchUserId = user?.id;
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

  const userName = profile?.full_name?.trim() || user?.email || t("common.student");

  useEffect(() => {
    setUploadErrorMessages({
      file_too_large: t("bot.fileTooLarge"),
      too_many_files: t("bot.tooManyFiles", { n: MAX_FILES_PER_MESSAGE }),
      file_empty: t("bot.fileEmpty"),
      request_too_large: t("bot.requestTooLarge"),
    });
  }, [t]);

  const localAnswer = (raw: string) => {
    const q = raw.trim();
    if (!q.startsWith("!")) return null;
    const results = searchReminders(q, events);
    if (results.length === 0) {
      return { text: t("bot.noResult", { q, list: chatSuggestions.join(", ") }) };
    }
    return { text: t("bot.found", { n: results.length, q }), results };
  };

  const send = (raw: string) => {
    return sendChatMessage({
      text: raw,
      userName,
      errorText: t("bot.error"),
      localAnswer: () => localAnswer(raw),
    });
  };

  const retry = (messageId: string) =>
    retryChatMessage({
      messageId,
      userName,
      errorText: t("bot.error"),
      localAnswer,
    });

  const repairDiagram = (messageId: string, failedCode: string, error?: string) =>
    repairDiagramInPlace({ messageId, failedCode, error, userName, errorText: t("bot.error") });

  const resendEditedMessage = (messageId: string, newText: string) =>
    editAndResend({
      messageId,
      newText,
      userName,
      errorText: t("bot.error"),
      localAnswer,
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
