import { appSupabase } from "@/lib/db/app-supabase";
import { listMessages, type MessageRow } from "@/lib/conversations";
import { CHAT_API_BASE, getAuthHeaders } from "@/lib/chat-sse";
import { withExplainNotes } from "@/lib/explain-notes-api";
import { mapRow } from "./persistence";
import { withLoadRetry } from "./load-retry";
import { treePath, type ConversationTree, type TreeNode } from "./tree";

export function treeOptIn(): boolean {
  return (
    ["tree", "research", "canary"].includes(import.meta.env["VITE_TASKU_RELEASE_STAGE"] ?? "") &&
    import.meta.env["VITE_CONVERSATION_TREE"] === "true"
  );
}

export class TreeUnavailableError extends Error {}

/** Fallback hanya untuk skema/RPC yang belum ada; auth, jaringan dan graf rusak tetap gagal aman. */
export function missingTreeSchema(error: { code?: string; message?: string }): boolean {
  return (
    error.code === "PGRST202" ||
    ((error.code === "42703" || error.code === "PGRST204") &&
      /parent_id|active_leaf_id|conversation_active_path/.test(error.message ?? ""))
  );
}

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
  // Pembacaan RLS tanpa mutasi untuk mendeteksi kapabilitas.
  const { data: path, error } = await appSupabase.rpc("conversation_active_path", {
    p_conversation_id: conversationId,
  });
  if (error) {
    if (missingTreeSchema(error)) {
      const rows = await listMessages(conversationId);
      // RPC hilang pada skema yang sudah memiliki graph bukan bukti mode linear.
      if (rows.some((row) => row.parent_id !== undefined))
        throw new TreeUnavailableError("Incomplete tree schema");
      return { messages: rows.map(mapRow), tree: null };
    }
    throw error;
  }
  const rows: MessageRow[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error: listError } = await appSupabase
      .from("messages")
      .select("*")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + 499);
    if (listError) throw listError;
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < 500) break;
  }
  const nodes: TreeNode[] = rows.map((row) => {
    if (row.parent_id !== null && typeof row.parent_id !== "string")
      throw new Error("Missing tree metadata");
    return { ...mapRow(row), conversationId: row.conversation_id, parentId: row.parent_id };
  });
  const tree: ConversationTree = { conversationId, nodes, activeLeafId: path?.at(-1)?.id ?? null };
  const messages = treePath(tree);
  if (
    messages.length !== path?.length ||
    messages.some((node, index) => node.id !== path?.[index]?.id)
  )
    throw new Error(INCONSISTENT_PATH);
  return { messages, tree };
}

async function treeRequest(
  conversationId: string,
  operation: "active-branch" | "fork",
  messageId: string,
) {
  const response = await fetch(
    `${CHAT_API_BASE}/api/conversations/${encodeURIComponent(conversationId)}/${operation}`,
    {
      method: "POST",
      headers: { ...(await getAuthHeaders()), "Content-Type": "application/json" },
      body: JSON.stringify({ message_id: messageId }),
    },
  );
  if (response.status === 409) throw new TreeUnavailableError("Tree unavailable");
  if (!response.ok) throw new Error(`Tree request failed: ${response.status}`);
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
