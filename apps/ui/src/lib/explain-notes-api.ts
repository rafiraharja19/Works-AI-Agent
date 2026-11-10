/** Catatan Explain per pesan lewat backend lokal (`GET /api/messages/explain-notes`); parser murni ada di `explain-notes.ts`. */

import { apiJson } from "@/lib/api";
import { parseExplainNotes, type ExplainNote } from "./explain-notes";

const BATCH = 100;

/** Ambil catatan untuk sekumpulan pesan. Kegagalan apa pun (jaringan, backend mati) menghasilkan peta kosong: riwayat tetap terbuka tanpa kartu. */
export async function fetchExplainNotes(messageIds: string[]): Promise<Map<string, ExplainNote[]>> {
  const result = new Map<string, ExplainNote[]>();
  const unique = [...new Set(messageIds.filter(Boolean))];
  try {
    for (let offset = 0; offset < unique.length; offset += BATCH) {
      const ids = unique.slice(offset, offset + BATCH).map(encodeURIComponent).join(",");
      const { notes } = await apiJson<{ notes: Record<string, unknown> }>(`/api/messages/explain-notes?ids=${ids}`);
      for (const [messageId, raw] of Object.entries(notes)) {
        const parsed = parseExplainNotes(raw);
        if (parsed.length > 0) result.set(messageId, parsed);
      }
    }
  } catch {
    return result;
  }
  return result;
}

/** Tambahkan `explainNotes` ke pesan bot di daftar; objek lain dikembalikan apa adanya. */
export async function withExplainNotes<T extends { id: string; role: string; explainNotes?: ExplainNote[] }>(
  items: T[],
): Promise<T[]> {
  const ids = items.filter((item) => item.role === "bot").map((item) => item.id);
  const notes = await fetchExplainNotes(ids);
  if (notes.size === 0) return items;
  return items.map((item) => (notes.has(item.id) ? { ...item, explainNotes: notes.get(item.id) } : item));
}

/** Hapus satu catatan di backend; true bila berhasil (404 = sudah tidak ada, dianggap gagal agar UI tidak berbohong). */
export async function deleteExplainNote(messageId: string, noteId: string): Promise<boolean> {
  try {
    await apiJson(`/api/messages/${encodeURIComponent(messageId)}/explain-notes/${encodeURIComponent(noteId)}`, { method: "DELETE" });
    return true;
  } catch {
    return false;
  }
}
