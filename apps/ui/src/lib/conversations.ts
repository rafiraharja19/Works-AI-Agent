import { appSupabase as supabase } from "@/lib/db/app-supabase";
import type { Tables } from "@/lib/db/database.types";

export type ConversationRow = Tables<"conversations"> & { active_leaf_id?: string | null };
export type MessageRow = Tables<"messages"> & { parent_id?: string | null };

export async function listConversations(limit = 30): Promise<ConversationRow[]> {
  const { data, error } = await supabase
    .from("conversations")
    .select("*")
    .eq("archived", false)
    .order("updated_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data ?? [];
}

/** Percakapan paling baru dipakai untuk resume saat /bot dibuka. */
export async function getLatestConversation(): Promise<ConversationRow | null> {
  const { data, error } = await supabase
    .from("conversations")
    .select("*")
    .eq("archived", false)
    .order("last_message_at", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export type ConversationTitleMatch = {
  conversationId: string;
  title: string | null;
  updatedAt: string;
  archived: boolean;
};

export async function searchConversationTitles(
  query: string,
  limit = 20,
): Promise<ConversationTitleMatch[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const { data, error } = await supabase
    .from("conversations")
    .select("id, title, updated_at, archived")
    .ilike("title", `%${trimmed}%`)
    .order("updated_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map((row) => ({
    conversationId: row.id,
    title: row.title,
    updatedAt: row.updated_at,
    archived: row.archived,
  }));
}

export type MessageContentMatch = {
  conversationId: string;
  messageId: string;
  title: string | null;
  content: string;
  createdAt: string;
  archived: boolean;
};

export async function searchMessageContents(
  query: string,
  limit = 20,
): Promise<MessageContentMatch[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const { data, error } = await supabase.rpc("search_messages", {
    p_query: trimmed,
    p_limit: limit,
  });
  if (error) throw error;
  const ids = [...new Set((data ?? []).map((row) => row.conversation_id))];
  if (!ids.length) return [];
  // Satu kueri metadata untuk SEMUA hasil; tidak ada kueri per pesan.
  const { data: metadata, error: metadataError } = await supabase
    .from("conversations")
    .select("id, archived")
    .in("id", ids);
  if (metadataError) throw metadataError;
  const archiveById = new Map((metadata ?? []).map((row) => [row.id, row.archived]));
  return (data ?? [])
    .filter((row) => archiveById.has(row.conversation_id))
    .map((row) => ({
      conversationId: row.conversation_id,
      messageId: row.message_id,
      title: row.title,
      content: row.content,
      createdAt: row.created_at,
      archived: archiveById.get(row.conversation_id) ?? false,
    }));
}

export async function getConversation(id: string): Promise<ConversationRow | null> {
  const { data, error } = await supabase
    .from("conversations")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export const ARCHIVE_PAGE_SIZE = 30;
export async function listArchivedConversations(
  options: {
    offset?: number;
    query?: string;
    limit?: number;
  } = {},
): Promise<{ rows: ConversationRow[]; hasMore: boolean }> {
  const offset = Math.max(0, options.offset ?? 0);
  const limit = Math.min(100, Math.max(1, options.limit ?? ARCHIVE_PAGE_SIZE));
  let query = supabase.from("conversations").select("*").eq("archived", true);
  if (options.query?.trim()) query = query.ilike("title", `%${options.query.trim()}%`);
  const { data, error } = await query
    .order("updated_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, offset + limit);
  if (error) throw error;
  return { rows: (data ?? []).slice(0, limit), hasMore: (data?.length ?? 0) > limit };
}

export class ArchiveConflictError extends Error {
  constructor() {
    super("Conversation changed; refresh before retrying");
  }
}

/** Compare-and-set: undo tidak boleh menimpa perubahan yang lebih baru. */
export async function setConversationArchived(
  conversation: Pick<ConversationRow, "id" | "updated_at" | "archived">,
  archived: boolean,
): Promise<ConversationRow> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) throw new Error("Not authenticated");
  const { data, error } = await supabase
    .from("conversations")
    .update({ archived })
    .eq("id", conversation.id)
    .eq("user_id", userData.user.id)
    .eq("updated_at", conversation.updated_at)
    .eq("archived", conversation.archived)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new ArchiveConflictError();
  return data;
}

/** Intent massal eksplisit; tidak mengubah pinned atau membatalkan worker AI. */
export async function setAllConversationsArchived(archived: boolean): Promise<number> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) throw new Error("Not authenticated");
  const { count, data, error } = await supabase
    .from("conversations")
    .update({ archived }, { count: "exact" })
    .eq("user_id", userData.user.id)
    .eq("archived", !archived)
    .select("id");
  if (error) throw error;
  return count ?? data?.length ?? 0;
}

export type ChatFileDownloadError = "expired" | "forbidden" | "network" | "unknown";
export type ChatFileDownloadResult = { blob: Blob } | { error: ChatFileDownloadError };

function chatFileDownloadError(error: unknown): ChatFileDownloadError {
  if (error instanceof TypeError) return "network";
  if (!error || typeof error !== "object") return "unknown";
  const details = error as {
    status?: unknown;
    statusCode?: unknown;
    code?: unknown;
    message?: unknown;
  };
  const status = Number(details.status ?? details.statusCode);
  const code = String(details.code ?? "");
  const message = String(details.message ?? "").toLowerCase();
  if (status === 401 || status === 403 || code === "42501") return "forbidden";
  if (status === 404 || code === "PGRST116" || message.includes("not found")) return "expired";
  if (message.includes("network") || message.includes("failed to fetch")) return "network";
  return "unknown";
}

/**
 * Unduh file lampiran tersimpan sebagai Blob lewat sesi login pengguna sendiri (RLS Storage yang menegakkan
 * akses; tidak ada signed URL). Kegagalan dibedakan agar UI dapat memberi jalan keluar yang tepat.
 */
export async function downloadChatFile(fileId: string): Promise<ChatFileDownloadResult> {
  // Tipe Supabase yang dihasilkan belum memuat `chat_files`; bentuk kueri dipersempit secara manual.
  const filesTable = (
    supabase as unknown as {
      from(table: "chat_files"): {
        select(columns: string): {
          eq(
            column: string,
            value: string,
          ): {
            maybeSingle(): PromiseLike<{
              data: { storage_path: string | null; status: string } | null;
              error: unknown;
            }>;
          };
        };
      };
    }
  ).from("chat_files");
  try {
    const { data: row, error } = await filesTable
      .select("storage_path, status")
      .eq("id", fileId)
      .maybeSingle();
    if (error) return { error: chatFileDownloadError(error) };
    if (!row || row.status !== "stored" || !row.storage_path) return { error: "expired" };
    const { data, error: downloadError } = await supabase.storage
      .from("chat-uploads")
      .download(row.storage_path);
    if (downloadError) return { error: chatFileDownloadError(downloadError) };
    return data ? { blob: data } : { error: "unknown" };
  } catch (error) {
    return { error: chatFileDownloadError(error) };
  }
}

export async function listMessages(conversationId: string): Promise<MessageRow[]> {
  const { data, error } = await supabase
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function createConversation(): Promise<ConversationRow> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) throw new Error("Not authenticated");
  const { data, error } = await supabase
    .from("conversations")
    .insert({ user_id: userData.user.id })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function renameConversation(conversationId: string, title: string): Promise<void> {
  const { error } = await supabase.from("conversations").update({ title }).eq("id", conversationId);
  if (error) throw error;
}

export async function setConversationPinned(
  conversationId: string,
  pinned: boolean,
): Promise<void> {
  const { error } = await supabase
    .from("conversations")
    .update({ pinned })
    .eq("id", conversationId);
  if (error) throw error;
}

export async function deleteConversation(conversationId: string): Promise<void> {
  const { data, error } = await supabase
    .from("conversations")
    .delete()
    .eq("id", conversationId)
    .select("id");
  if (error) throw error;
  if (!data?.length) throw new Error("Conversation not found or could not be deleted");
}

export async function deleteAllConversations(): Promise<void> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) throw new Error("Not authenticated");
  const { error } = await supabase
    .from("conversations")
    .delete()
    .eq("user_id", userData.user.id)
    .select("id");
  if (error) throw error;
}

/** Hapus baris dari timestamp ini (inklusif) saat edit/retry pesan. */
export async function deleteMessagesFrom(
  conversationId: string,
  fromCreatedAtIso: string,
): Promise<void> {
  const { error } = await supabase
    .from("messages")
    .delete()
    .eq("conversation_id", conversationId)
    .gte("created_at", fromCreatedAtIso);
  if (error) throw error;
}

/** Batalkan satu pending tool call (mis. ask_user_question yang ditutup
 * user) -- RLS di tabel ini memastikan hanya baris milik user sendiri
 * yang bisa dihapus. */
export async function deletePendingToolCall(pendingId: string): Promise<void> {
  const { error } = await supabase.from("pending_tool_calls").delete().eq("id", pendingId);
  if (error) throw error;
}

/**
 * Satu pending tool call milik percakapan (RLS membatasi ke baris pemilik); null bila tidak ada.
 * Hanya kolom yang diizinkan klien (Phase 271): `state` (system prompt, riwayat model) TIDAK terbaca dari browser;
 * daftar pertanyaan tersedia di kolom `questions` yang diisi backend.
 */
export async function getPendingToolCall(
  conversationId: string,
): Promise<{ id: string; tool_name: string; questions: unknown } | null> {
  const { data, error } = await supabase
    .from("pending_tool_calls")
    .select("id, tool_name, questions")
    .eq("conversation_id", conversationId)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data ?? null;
}

/** Tandai percakapan sudah/belum dibaca (lampu hijau menyala terus di sidebar). */
export async function setConversationUnread(
  conversationId: string,
  unread: boolean,
): Promise<void> {
  const { error } = await supabase
    .from("conversations")
    .update({ unread })
    .eq("id", conversationId);
  if (error) throw error;
}
