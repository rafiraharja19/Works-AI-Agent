import type { ConversationRow } from "@/lib/conversations";

/** Status tampilan lampu di sidebar riwayat. */
export type ConversationLamp = "idle" | "generating" | "awaiting_input" | "unread";

/**
 * `generating` lebih lama dari ini dianggap basi (turn mati tanpa menulis idle; backend menyapu di 15 menit)
 * sehingga lampu tidak hijau berkedip selamanya bila sapuan terlambat.
 */
export const STALE_GENERATING_MS = 20 * 60 * 1000;

/**
 * Prioritas: stream lokal yang sedang jalan / generating segar (hijau berkedip) > menunggu jawaban (biru berkedip)
 * > belum dibaca (hijau menyala terus) > idle. Stream lokal didahulukan dari `awaiting_input` karena stream hidup
 * berarti jeda sebelumnya sudah dijawab (status server menyusul lewat Realtime).
 */
export function lampFor(
  row: Pick<ConversationRow, "id" | "ai_status" | "ai_status_at" | "unread">,
  context: { viewingId: string | null; liveIds: readonly string[]; now: number },
): ConversationLamp {
  if (context.liveIds.includes(row.id)) return "generating";
  if (row.ai_status === "generating") {
    const changedAt = Date.parse(row.ai_status_at);
    if (!Number.isFinite(changedAt) || context.now - changedAt < STALE_GENERATING_MS) return "generating";
  }
  if (row.ai_status === "awaiting_input") return "awaiting_input";
  if (row.unread && row.id !== context.viewingId) return "unread";
  return "idle";
}
