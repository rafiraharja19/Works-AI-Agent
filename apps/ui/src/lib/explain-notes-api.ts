/** Catatan Explain per pesan lewat backend lokal (`GET /api/messages/explain-notes`); parser murni ada di `explain-notes.ts`. */

import { ApiError, apiJson } from "@/lib/api";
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

export type ExplainResult = { ok: true; note: ExplainNote } | { ok: false; code: string };

async function postNote(path: string, json?: unknown): Promise<ExplainResult> {
  try {
    const { note } = await apiJson<{ note: unknown }>(path, { method: "POST", json });
    const [parsed] = parseExplainNotes([note]);
    return parsed ? { ok: true, note: parsed } : { ok: false, code: "invalid_response" };
  } catch (error) {
    return { ok: false, code: error instanceof ApiError ? (error.code ?? error.kind) : "offline" };
  }
}

/** Explain dari teks terpilih (7.9b): catatan baru `origin: selection`. Galat dikembalikan sebagai kode, tidak dilempar. */
export const createExplainNote = (messageId: string, quote: string) => postNote(`/api/messages/${encodeURIComponent(messageId)}/explain-notes`, { quote });

/** Explain again: versi baru (maks 5) untuk catatan yang ada. */
export const againExplainNote = (messageId: string, noteId: string) =>
  postNote(`/api/messages/${encodeURIComponent(messageId)}/explain-notes/${encodeURIComponent(noteId)}/again`);

/** Pin/unpin (30.8a): `PATCH …/explain-notes/{id}` body `{pinned}` -> catatan terbarui; 404 `explain_note_not_found`. */
export async function pinExplainNote(messageId: string, noteId: string, pinned: boolean): Promise<ExplainResult> {
  try {
    const body = await apiJson<{ note?: unknown } & Record<string, unknown>>(`/api/messages/${encodeURIComponent(messageId)}/explain-notes/${encodeURIComponent(noteId)}`, { method: "PATCH", json: { pinned } });
    const [parsed] = parseExplainNotes([body.note ?? body]);
    return parsed ? { ok: true, note: parsed } : { ok: false, code: "invalid_response" };
  } catch (error) {
    return { ok: false, code: error instanceof ApiError ? (error.code ?? error.kind) : "offline" };
  }
}
