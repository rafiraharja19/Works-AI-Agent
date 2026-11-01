import { apiJson } from "@/lib/api";

/** `/compact` atau `/compact <fokus>` yang diketik di composer. Bukan perintah bila ada teks lain di depannya atau nama perintah berbeda (`/compactor`). */
export function parseCompactCommand(text: string): { focus?: string } | null {
  const match = /^\/compact(?:\s+([\s\S]*))?$/i.exec(text.trim());
  if (!match) return null;
  const focus = match[1]?.trim();
  return focus ? { focus: focus.slice(0, 200) } : {};
}

export type CompactResult = {
  compacted: boolean;
  reason?: "nothing_to_compact" | "busy" | "summary_rejected" | "summary_disabled";
  messages_summarized?: number;
  memories_saved?: number;
  summary_chars?: number;
};

export function compactConversation(conversationId: string, focus?: string): Promise<CompactResult> {
  return apiJson<CompactResult>(`/api/conversations/${encodeURIComponent(conversationId)}/compact`, { method: "POST", json: focus ? { focus } : {} });
}
