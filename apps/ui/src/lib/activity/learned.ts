import { apiJson } from "@/lib/api";

/** Hasil belajar otomatis per jawaban (14b.B4f): `memory` tersimpan (approved + memory_id) atau diusulkan (pending), atau `skill` usulan. */
export type LearnedItem = {
  proposalId: number;
  kind: "memory" | "skill";
  summary: string;
  status: "pending" | "approved";
  memoryId?: string;
  /** Teks ingatan lama yang digantikan. */
  replaced?: string;
  /** Sudah di-Undo (dicatat server), jadi tidak ditawarkan lagi. */
  undone?: boolean;
};

export function parseLearned(raw: unknown): LearnedItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const items: LearnedItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    if (typeof item.proposal_id !== "number" || (item.kind !== "memory" && item.kind !== "skill")) continue;
    if (item.status !== "pending" && item.status !== "approved") continue;
    items.push({
      proposalId: item.proposal_id,
      kind: item.kind,
      summary: typeof item.summary === "string" ? item.summary : "",
      status: item.status,
      ...(typeof item.memory_id === "string" && item.memory_id ? { memoryId: item.memory_id } : {}),
      ...(item.undone === true ? { undone: true } : {}),
      ...(typeof item.replaced === "string" && item.replaced ? { replaced: item.replaced } : {}),
    });
  }
  return items.length > 0 ? items : undefined;
}

/** `learned` per id pesan asisten dari jalur aktif percakapan; kosong bila gagal (belajar tidak boleh mengganggu chat). */
export async function fetchLearned(conversationId: string): Promise<Map<string, LearnedItem[]>> {
  const out = new Map<string, LearnedItem[]>();
  try {
    const { messages } = await apiJson<{ messages: Array<{ id?: unknown; learned?: unknown }> }>(`/api/conversations/${encodeURIComponent(conversationId)}/active-path`);
    for (const message of messages ?? []) {
      const items = parseLearned(message.learned);
      if (typeof message.id === "string" && items) out.set(message.id, items);
    }
  } catch {
    // diabaikan
  }
  return out;
}

/** Jeda percobaan menarik ulang `learned` setelah jawaban final: tinjauan belajar jalan di thread latar (9f-2). */
export const LEARNED_RETRY_DELAYS_MS = [2000, 4000, 8000] as const;

export const memoriesApi = {
  /** Undo: hanya versi ini; yang digantikannya berlaku lagi. Tanpa `undo`, DELETE melupakan seluruh riwayat. */
  undo: (memoryId: string) => apiJson(`/api/memories/${encodeURIComponent(memoryId)}?undo=true`, { method: "DELETE" }),
};
