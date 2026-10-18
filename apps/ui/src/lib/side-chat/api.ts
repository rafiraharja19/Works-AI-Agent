/** API pin Side Chat (`GET|PUT|DELETE /api/conversations/{id}/side-chat`, Phase 303). */

import { CHAT_API_BASE, getAuthHeaders } from "@/lib/chat-sse";
import type { PinMessage } from "./model";

export type SideChatPin = {
  conversationId: string;
  anchorMessageId: string | null;
  messages: unknown;
};

function endpoint(conversationId: string): string {
  return `${CHAT_API_BASE}/api/conversations/${encodeURIComponent(conversationId)}/side-chat`;
}

function toPin(raw: unknown): SideChatPin | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  if (typeof row.conversation_id !== "string") return null;
  return {
    conversationId: row.conversation_id,
    anchorMessageId: typeof row.anchor_message_id === "string" ? row.anchor_message_id : null,
    messages: row.messages,
  };
}

/** Pin milik pengguna untuk percakapan ini, atau null. Server lama/galat → null (tanpa pin, bukan error UI). */
export async function fetchSideChatPin(conversationId: string, signal?: AbortSignal): Promise<SideChatPin | null> {
  try {
    const response = await fetch(endpoint(conversationId), { headers: await getAuthHeaders(), signal });
    if (!response.ok) return null;
    const data = (await response.json()) as { side_chat?: unknown };
    return toPin(data.side_chat);
  } catch {
    return null;
  }
}

export async function saveSideChatPin(
  conversationId: string,
  anchorMessageId: string,
  messages: PinMessage[],
): Promise<boolean> {
  try {
    const response = await fetch(endpoint(conversationId), {
      method: "PUT",
      headers: { ...(await getAuthHeaders()), "Content-Type": "application/json" },
      body: JSON.stringify({ anchor_message_id: anchorMessageId, messages }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function deleteSideChatPin(conversationId: string): Promise<boolean> {
  try {
    const response = await fetch(endpoint(conversationId), {
      method: "DELETE",
      headers: await getAuthHeaders(),
    });
    return response.ok;
  } catch {
    return false;
  }
}
