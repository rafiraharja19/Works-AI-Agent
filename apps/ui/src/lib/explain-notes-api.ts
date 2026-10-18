/** Akses tabel `message_explain_notes` (Phase 301) untuk riwayat percakapan; parser murni ada di `explain-notes.ts`. */

import { appSupabase } from "@/lib/db/app-supabase";
import { parseExplainNotes, type ExplainNote } from "./explain-notes";

type NotesRow = { message_id: string; notes: unknown };

/**
 * Ambil catatan untuk sekumpulan pesan (RLS membatasi ke pemilik). Kegagalan apa pun (tabel belum ada, jaringan)
 * menghasilkan peta kosong: riwayat tetap terbuka tanpa kartu.
 */
export async function fetchExplainNotes(messageIds: string[]): Promise<Map<string, ExplainNote[]>> {
  const result = new Map<string, ExplainNote[]>();
  const unique = [...new Set(messageIds.filter(Boolean))];
  if (unique.length === 0) return result;
  try {
    // Tabel baru belum ada di tipe yang dihasilkan Lovable; akses dibatasi di sini. Semua kegagalan = tanpa kartu.
    const table = (
      appSupabase as unknown as {
        from(name: "message_explain_notes"): {
          select(columns: string): {
            in(column: string, values: string[]): PromiseLike<{ data: NotesRow[] | null; error: unknown }>;
          };
        };
      }
    ).from("message_explain_notes");
    for (let offset = 0; offset < unique.length; offset += 100) {
      const { data, error } = await table.select("message_id, notes").in("message_id", unique.slice(offset, offset + 100));
      if (error) return result;
      for (const row of data ?? []) {
        const notes = parseExplainNotes(row.notes);
        if (notes.length > 0) result.set(row.message_id, notes);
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
