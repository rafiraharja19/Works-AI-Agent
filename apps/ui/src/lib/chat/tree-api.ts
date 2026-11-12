import { ApiError, apiFetch, apiJson } from "@/lib/api";
import { listMessages, type MessageRow } from "@/lib/conversations";
import { withExplainNotes } from "@/lib/explain-notes-api";
import { parseLearned } from "../activity/learned";
import { mapRow } from "./persistence";
import { withLoadRetry } from "./load-retry";
import { treePath, type ConversationTree, type TreeNode } from "./tree";

export function treeOptIn(): boolean {
  return import.meta.env["VITE_CONVERSATION_TREE"] !== "false"; // menyala bawaan (Fase 12); "false" mematikan
}

export class TreeUnavailableError extends Error {}

export type LoadedChat = { messages: ReturnType<typeof mapRow>[]; tree: ConversationTree | null };

const INCONSISTENT_PATH = "Inconsistent active path";

/**
 * Dua pembacaan non-atomik (RPC path lalu daftar pesan) bisa berselisih bila ada penulisan di antaranya;
 * baca ulang sekali sebelum menyerah.
 */
export async function readConversationChat(conversationId: string): Promise<LoadedChat> {
  const loaded = await readConversationChatRaw(conversationId);
  // Phase 305: kartu Explain tersimpan di tabel terpisah; gagal membaca = riwayat tetap tampil tanpa kartu.
  const messages = await withExplainNotes(loaded.messages);
  return messages === loaded.messages ? loaded : { ...loaded, messages };
}

async function readConversationChatRaw(conversationId: string): Promise<LoadedChat> {
  if (!treeOptIn())
    return { messages: (await listMessages(conversationId)).map(mapRow), tree: null };
  return withLoadRetry(() => readTreeChat(conversationId), {
    delayMs: 250,
    isRetryable: (error) => error instanceof Error && error.message === INCONSISTENT_PATH,
  });
}

async function readTreeChat(conversationId: string): Promise<LoadedChat> {
  const enc = encodeURIComponent(conversationId);
  const { messages: path } = await apiJson<{ messages: Array<{ id: string; learned?: unknown }> }>(`/api/conversations/${enc}/active-path`);
  const rows: MessageRow[] = await listMessages(conversationId);
  const nodes: TreeNode[] = rows.map((row) => {
    if (row.parent_id !== null && typeof row.parent_id !== "string")
      throw new Error("Missing tree metadata");
    return { ...mapRow(row), learned: parseLearned(path.find((entry) => entry.id === row.id)?.learned), conversationId: row.conversation_id, parentId: row.parent_id };
  });
  const tree: ConversationTree = { conversationId, nodes, activeLeafId: path.at(-1)?.id ?? null };
  const messages = treePath(tree);
  if (messages.length !== path.length || messages.some((node, index) => node.id !== path[index]?.id))
    throw new Error(INCONSISTENT_PATH);
  return { messages, tree };
}

async function treeRequest(
  conversationId: string,
  operation: "active-branch" | "fork",
  messageId: string,
) {
  let response: Response;
  try {
    response = await apiFetch(`/api/conversations/${encodeURIComponent(conversationId)}/${operation}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message_id: messageId }),
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) throw new TreeUnavailableError("Tree unavailable");
    if (error instanceof ApiError && error.status !== undefined) throw new Error(`Tree request failed: ${error.status}`);
    throw error;
  }
  const data = (await response.json()) as {
    conversation_id?: unknown;
    active_leaf_id?: unknown;
    attachments_copied?: unknown;
  };
  if (typeof data.conversation_id !== "string") throw new Error("Invalid tree response");
  if (
    operation === "active-branch" &&
    (data.conversation_id !== conversationId || typeof data.active_leaf_id !== "string")
  )
    throw new Error("Invalid branch response");
  if (operation === "fork" && typeof data.attachments_copied !== "boolean")
    throw new Error("Invalid fork response");
  return {
    conversationId: data.conversation_id,
    attachmentsCopied: data.attachments_copied === true,
  };
}

export const activateTreeBranch = (conversationId: string, messageId: string) =>
  treeRequest(conversationId, "active-branch", messageId);
export const forkTreeConversation = (conversationId: string, messageId: string) =>
  treeRequest(conversationId, "fork", messageId);
