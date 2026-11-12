import { CHAT_API_BASE, getAuthHeaders, sanitizeAskUserQuestions } from "@/lib/chat-sse";
import type { AskUserQuestionItem } from "@/lib/chat-sse";
import { treePath, type ConversationTree } from "./tree";

export type PendingTreeQuestion = {
  id: string;
  conversationId: string;
  parentMessageId: string;
  expectedLeafId: string;
  questions: AskUserQuestionItem[];
};

const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
const identifier = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= 200;

/** Scope and branch binding are checked again client-side; private checkpoint fields are never retained. */
export function parsePendingTreeQuestion(
  raw: unknown,
  tree: ConversationTree,
): PendingTreeQuestion | null {
  const envelope = record(raw);
  if (!envelope || envelope.conversation_id !== tree.conversationId)
    throw new Error("Invalid pending question scope");
  if (envelope.pending_question === null) return null;
  const row = record(envelope.pending_question);
  if (
    !row ||
    row.conversation_id !== tree.conversationId ||
    row.tool_name !== "ask_user_question" ||
    !identifier(row.id) ||
    !identifier(row.parent_message_id) ||
    !identifier(row.expected_leaf_id)
  )
    throw new Error("Invalid pending question metadata");
  if (
    !Array.isArray(row.questions) ||
    row.questions.length > 4 ||
    row.questions.some((value) => {
      const item = record(value);
      return (
        !item ||
        typeof item.question !== "string" ||
        item.question.length > 4000 ||
        (Array.isArray(item.options) &&
          (item.options.length > 4 ||
            item.options.some((value) => {
              const option = record(value);
              return (
                !option ||
                typeof option.label !== "string" ||
                option.label.length > 500 ||
                (typeof option.description === "string" && option.description.length > 2000) ||
                (typeof option.preview === "string" && option.preview.length > 4000)
              );
            })))
      );
    })
  )
    throw new Error("Invalid pending question bounds");
  const questions = sanitizeAskUserQuestions(row.questions).map((question) => ({
    ...question,
    options: question.options.map((option) => ({
      label: option.label,
      ...(typeof option.id === "string" ? { id: option.id } : {}),
      ...(option.tone === "primary" || option.tone === "danger" || option.tone === "neutral" ? { tone: option.tone } : {}),
      ...(typeof option.description === "string" ? { description: option.description } : {}),
      ...(typeof option.preview === "string" ? { preview: option.preview } : {}),
    })),
  }));
  if (!questions.length) throw new Error("Invalid pending question content");
  if (
    row.expected_leaf_id !== tree.activeLeafId ||
    !treePath(tree).some((node) => node.id === row.parent_message_id && node.role === "user")
  )
    throw new Error("Pending question branch changed");
  return {
    id: row.id,
    conversationId: tree.conversationId,
    parentMessageId: row.parent_message_id,
    expectedLeafId: row.expected_leaf_id,
    questions,
  };
}

export const PENDING_QUESTION_TIMEOUT_MS = 60_000;

export async function getPendingTreeQuestion(
  tree: ConversationTree,
): Promise<PendingTreeQuestion | null> {
  // Backend lokal mungkin masih memulai; beri waktu, tetapi jangan menggantung selamanya.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PENDING_QUESTION_TIMEOUT_MS);
  try {
    const response = await fetch(
      `${CHAT_API_BASE}/api/conversations/${encodeURIComponent(tree.conversationId)}/pending-question`,
      { headers: await getAuthHeaders(), signal: controller.signal },
    );
    if (!response.ok) throw new Error("Pending question unavailable");
    return parsePendingTreeQuestion(await response.json(), tree);
  } finally {
    clearTimeout(timer);
  }
}
