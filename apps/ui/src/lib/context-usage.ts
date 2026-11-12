import { apiJson } from "@/lib/api";

/** `GET /api/conversations/{id}/context` (14b.B3a): perkiraan token konteks jalur aktif, batas model (`null` bila tidak dikenal), dan modelnya. */
export type ContextUsage = { used_tokens: number; limit_tokens: number | null; model: string | null };

export const contextApi = {
  get: (conversationId: string) => apiJson<ContextUsage>(`/api/conversations/${encodeURIComponent(conversationId)}/context`),
};

export type ContextLevel = "ok" | "warn" | "high";

/** Ambang warna bar Context (R-A5): di bawah 60% aman, 60-85% waspada, 85% ke atas hampir penuh. */
export function contextLevel(ratio: number): ContextLevel {
  if (ratio >= 0.85) return "high";
  if (ratio >= 0.6) return "warn";
  return "ok";
}

/** 950 -> "950", 12340 -> "12.3k", 128000 -> "128k", 1048576 -> "1.0M". */
export function formatTokens(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_048_576).toFixed(1)}M`;
  if (count >= 100_000) return `${Math.round(count / 1000)}k`;
  if (count >= 1000) return `${(count / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(count);
}
