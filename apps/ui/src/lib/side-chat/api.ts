/** API side chat bertab (`/api/conversations/{id}/side-chats`, 14b.B3b). */

import { CHAT_API_BASE, getAuthHeaders } from "@/lib/chat-sse";
import type { StoredMessage } from "./model";

function base(conversationId: string): string {
  return `${CHAT_API_BASE}/api/conversations/${encodeURIComponent(conversationId)}/side-chats`;
}

async function send(url: string, method: string, body?: unknown): Promise<Response | null> {
  try {
    const response = await fetch(url, {
      method,
      headers: { ...(await getAuthHeaders()), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return response.ok ? response : null;
  } catch {
    return null;
  }
}

/** Baris mentah tab percakapan ini, berurutan. Server lama/galat → daftar kosong (bukan error UI). */
export async function listSideChatTabs(conversationId: string): Promise<unknown[]> {
  const response = await send(base(conversationId), "GET");
  if (!response) return [];
  const data = (await response.json()) as { side_chats?: unknown };
  return Array.isArray(data.side_chats) ? data.side_chats : [];
}

/** Buat tab di server; mengembalikan id server, atau null bila gagal (termasuk batas jumlah tab). */
export async function createSideChatTab(
  conversationId: string,
  anchorMessageId: string,
  messages: StoredMessage[],
  title: string | null,
): Promise<string | null> {
  const response = await send(base(conversationId), "POST", { anchor_message_id: anchorMessageId, messages, ...(title ? { title } : {}) });
  if (!response) return null;
  const data = (await response.json()) as { side_chat?: { id?: unknown } };
  return typeof data.side_chat?.id === "string" ? data.side_chat.id : null;
}

export async function updateSideChatTab(
  conversationId: string,
  serverId: string,
  patch: { messages?: StoredMessage[]; title?: string | null },
): Promise<boolean> {
  return (await send(`${base(conversationId)}/${encodeURIComponent(serverId)}`, "PATCH", patch)) !== null;
}

export async function deleteSideChatTab(conversationId: string, serverId: string): Promise<boolean> {
  return (await send(`${base(conversationId)}/${encodeURIComponent(serverId)}`, "DELETE")) !== null;
}
