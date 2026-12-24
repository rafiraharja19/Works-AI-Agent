/** Keadaan tab berkas yang bertahan saat tab dilepas dari DOM (34.18b-1). */
export const PAGE_CHARS = 200_000;
const MAX_REMEMBERED = 20;

export type Data = { path: string; size: number; binary: boolean; content: string | null };
export type Banner = "deleted" | "stale";
export type Mode = "source" | "preview" | "table";
type Saved = { data?: Data; banner?: Banner; mode?: Mode; scrollTop?: number; limit?: number };

// Tab tersembunyi dilepas dari DOM: isi terakhir, pilihan tampilan, dan posisi gulir disimpan di sini.
export const remembered = new Map<string, Saved>();
export function remember(key: string, patch: Saved) {
  const next = { ...remembered.get(key), ...patch };
  remembered.delete(key);
  remembered.set(key, next);
  if (remembered.size > MAX_REMEMBERED) remembered.delete(remembered.keys().next().value!);
}
