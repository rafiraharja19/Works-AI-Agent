import { ApiError, apiFetch, apiJson } from "@/lib/api";

type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type ConversationRow = {
  id: string;
  title: string | null;
  archived: boolean;
  pinned: boolean;
  unread: boolean;
  ai_status: string;
  ai_status_at: string;
  /** Hanya saat `awaiting_input`: kartu yang ditunggu. */
  waiting_kind?: "question" | "approval";
  running_summary: string | null;
  summary_upto: string | null;
  last_message_at: string | null;
  created_at: string;
  updated_at: string;
  /** Chat berbintang yang ikut dimuat di luar halaman terbaru (hanya untuk bagian Starred). */
  beyond_recent?: boolean;
  active_leaf_id?: string | null;
  /** Hanya dari `GET /api/conversations/{id}`: hasil belajar per id pesan asisten (mentah, `parseLearned`). */
  learned?: Record<string, unknown>;
  forked_from_id?: string | null;
  forked_from_title?: string | null;
  team_id?: string | null;
  bot_id?: string | null;
  work_mode?: string | null;
  /** Hanya chat Bot: mode yang berlaku menurut kebijakan Bot, untuk peminta ini. */
  effective_work_mode?: string | null;
  origin_channel?: "desktop" | "web-remote" | "telegram" | "whatsapp" | "email" | "scheduler" | "webhook";
};

export type MessageRow = {
  id: string;
  conversation_id: string;
  parent_id?: string | null;
  role: string;
  content: string;
  artifacts: Json | null;
  attachments: Json | null;
  images: Json | null;
  image_url: string | null;
  model: string | null;
  response_protocol_version: number;
  route: string | null;
  segments: Json | null;
  sources: Json | null;
  stages: Json | null;
  /** 14b.B4a: daftar aktivitas tool tersimpan (hanya pesan asisten yang memakai tool). */
  tool_activity?: Json | null;
  /** R4a: teks reasoning, durasi berpikir, dan posisi sisip. */
  reasoning?: string | null;
  reasoning_duration_ms?: number | null;
  reasoning_text_offset?: number | null;
  /** R4a: durasi giliran dari backend. */
  duration_ms?: number | null;
  /** L5.1: pemakaian giliran (B3g). */
  input_tokens?: number | null;
  output_tokens?: number | null;
  cost_usd?: number | null;
  web_sources: Json | null;
  /** Fase 34.2: "From side chat" card (D-6). */
  side_card?: Json | null;
  /** Migration 0061: "owner", "channel_untrusted" or "tool". */
  origin?: string | null;
  created_at: string;
};

const enc = encodeURIComponent;

export const CONVERSATION_LIST_LIMIT = 30;

export async function listConversations(limit = CONVERSATION_LIST_LIMIT, includePinned = false): Promise<ConversationRow[]> {
  const body = await apiJson<{ conversations: ConversationRow[] }>(`/api/conversations?limit=${limit}${includePinned ? "&include_pinned=true" : ""}`);
  return body.conversations;
}

/** Percakapan paling baru dipakai untuk resume saat /bot dibuka. */
export async function getLatestConversation(): Promise<ConversationRow | null> {
  return (await apiJson<{ conversation: ConversationRow | null }>("/api/conversations/latest")).conversation;
}

export type ConversationTitleMatch = {
  conversationId: string;
  title: string | null;
  updatedAt: string;
  archived: boolean;
};

export async function searchConversationTitles(query: string, limit = 20): Promise<ConversationTitleMatch[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const body = await apiJson<{ results: Array<{ id: string; title: string | null; updated_at: string; archived: boolean }> }>(
    `/api/conversations/titles?q=${enc(trimmed)}&limit=${limit}`,
  );
  return body.results.map((row) => ({ conversationId: row.id, title: row.title, updatedAt: row.updated_at, archived: row.archived }));
}

export type MessageContentMatch = {
  conversationId: string;
  messageId: string;
  title: string | null;
  content: string;
  snippet?: string;
  role?: string;
  createdAt: string;
  archived: boolean;
};

export async function searchMessageContents(query: string, limit = 20): Promise<MessageContentMatch[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const body = await apiJson<{
    results: Array<{ conversation_id: string; message_id: string; title: string | null; content: string; snippet?: string; role?: string; created_at: string; archived: boolean }>;
  }>(`/api/search?q=${enc(trimmed.slice(0, 200))}&limit=${limit}`);
  return body.results.map((row) => ({
    conversationId: row.conversation_id,
    messageId: row.message_id,
    title: row.title,
    content: row.content,
    snippet: row.snippet,
    role: row.role,
    createdAt: row.created_at,
    archived: Boolean(row.archived),
  }));
}

export async function getConversation(id: string): Promise<ConversationRow | null> {
  try {
    return (await apiJson<{ conversation: ConversationRow }>(`/api/conversations/${enc(id)}`)).conversation;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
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
  const q = options.query?.trim() ? `&q=${enc(options.query.trim())}` : "";
  const body = await apiJson<{ conversations: ConversationRow[]; has_more: boolean }>(
    `/api/conversations?archived=true&limit=${limit}&offset=${offset}${q}`,
  );
  return { rows: body.conversations, hasMore: body.has_more };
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
  try {
    const body = await apiJson<{ conversation: ConversationRow }>(`/api/conversations/${enc(conversation.id)}/archive`, {
      method: "POST",
      json: { archived, expected_updated_at: conversation.updated_at, expected_archived: conversation.archived },
    });
    return body.conversation;
  } catch (error) {
    if (error instanceof ApiError && (error.status === 409 || error.status === 404)) throw new ArchiveConflictError();
    throw error;
  }
}

/** Intent massal eksplisit; tidak mengubah pinned atau membatalkan worker AI. */
export async function setAllConversationsArchived(archived: boolean): Promise<number> {
  const body = await apiJson<{ updated: number }>("/api/conversations/archive-all", { method: "POST", json: { archived } });
  return body.updated;
}

export type ChatFileDownloadError = "expired" | "forbidden" | "network" | "too_large" | "unsupported" | "unknown";
export type ChatFileDownloadResult = { blob: Blob } | { error: ChatFileDownloadError };

function chatFileDownloadError(error: unknown): ChatFileDownloadError {
  if (error instanceof ApiError) {
    if (error.kind === "offline") return "network";
    if (error.kind === "unauthorized" || error.status === 403) return "forbidden";
    if (error.status === 404 || error.status === 410) return "expired";
    if (error.status === 413) return "too_large";
    if (error.status === 415) return "unsupported";
  }
  return "unknown";
}

/** Unduh file lampiran tersimpan sebagai Blob lewat backend lokal. Kegagalan dibedakan agar UI dapat memberi jalan keluar yang tepat. */
export async function downloadChatFile(fileId: string): Promise<ChatFileDownloadResult> {
  try {
    const response = await apiFetch(`/api/chat-files/${enc(fileId)}/content`);
    return { blob: await response.blob() };
  } catch (error) {
    return { error: chatFileDownloadError(error) };
  }
}

/** Berkas buatan agen (`ai-generated/…`), disajikan `routers/files.py`. */
export async function downloadStoredFile(storagePath: string): Promise<ChatFileDownloadResult> {
  try {
    const response = await apiFetch(`/api/files/${storagePath.split("/").map(encodeURIComponent).join("/")}`);
    return { blob: await response.blob() };
  } catch (error) {
    return { error: chatFileDownloadError(error) };
  }
}

/** Isi berkas checkpoint di disk (baca-saja, A1), disajikan `routers/checkpoints.py`. */
export async function downloadCheckpointFile(
  checkpointId: number,
  conversationId: string,
): Promise<ChatFileDownloadResult> {
  try {
    const response = await apiFetch(
      `/api/checkpoints/${checkpointId}/content?conversation_id=${enc(conversationId)}`,
    );
    return { blob: await response.blob() };
  } catch (error) {
    return { error: chatFileDownloadError(error) };
  }
}

export async function listMessages(conversationId: string): Promise<MessageRow[]> {
  return (await apiJson<{ messages: MessageRow[] }>(`/api/conversations/${enc(conversationId)}/messages`)).messages;
}

export async function createConversation(): Promise<ConversationRow> {
  return (await apiJson<{ conversation: ConversationRow }>("/api/conversations", { method: "POST" })).conversation;
}

export async function renameConversation(conversationId: string, title: string): Promise<void> {
  await apiJson(`/api/conversations/${enc(conversationId)}`, { method: "PATCH", json: { title } });
}

export async function setConversationPinned(conversationId: string, pinned: boolean): Promise<void> {
  await apiJson(`/api/conversations/${enc(conversationId)}`, { method: "PATCH", json: { pinned } });
}

export async function deleteConversation(conversationId: string): Promise<void> {
  try {
    await apiJson(`/api/conversations/${enc(conversationId)}`, { method: "DELETE" });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) throw new Error("Conversation not found or could not be deleted");
    throw error;
  }
}

export async function deleteAllConversations(): Promise<void> {
  await apiJson("/api/conversations?confirm=all", { method: "DELETE" });
}

/** Hapus baris dari timestamp ini (inklusif) saat edit/retry pesan. */
export async function deleteMessagesFrom(conversationId: string, fromCreatedAtIso: string): Promise<void> {
  await apiJson(`/api/conversations/${enc(conversationId)}/messages?from_created_at=${enc(fromCreatedAtIso)}`, { method: "DELETE" });
}

/** Batalkan satu pending tool call (mis. ask_user_question yang ditutup user). */
export async function deletePendingToolCall(pendingId: string): Promise<void> {
  await apiJson(`/api/pending-tool-calls/${enc(pendingId)}`, { method: "DELETE" });
}

/**
 * Satu pending tool call milik percakapan; null bila tidak ada.
 * Hanya kolom yang diizinkan klien: `state` (system prompt, riwayat model) tidak pernah dikirim backend;
 * daftar pertanyaan tersedia di kolom `questions` yang diisi backend.
 */
export async function getPendingToolCall(
  conversationId: string,
): Promise<{ id: string; tool_name: string; questions: unknown } | null> {
  const body = await apiJson<{ pending: { id: string; tool_name: string; questions: unknown } | null }>(
    `/api/conversations/${enc(conversationId)}/pending-tool-call`,
  );
  return body.pending;
}

/** Tandai percakapan sudah/belum dibaca (lampu hijau menyala terus di sidebar). */
export async function setConversationUnread(conversationId: string, unread: boolean): Promise<void> {
  await apiJson(`/api/conversations/${enc(conversationId)}`, { method: "PATCH", json: { unread } });
}
