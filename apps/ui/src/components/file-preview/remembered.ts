/** Keadaan tab berkas yang bertahan saat tab dilepas dari DOM (34.18b-1). */
import type { FileMedia } from "@/lib/api";

export const PAGE_CHARS = 200_000;
const MAX_REMEMBERED = 20;
// shortcut: byte gambar/PDF/Office semua tab berbagi satu jatah; di atasnya tab terlama kehilangan "versi terakhir".
export const MAX_REMEMBERED_BYTES = 100 * 1024 * 1024;

export type Data = {
  path: string;
  size: number;
  mtimeMs: number;
  binary: boolean;
  content: string | null;
  media?: FileMedia;
  bytes?: Uint8Array<ArrayBuffer>;
  granted?: boolean;
};
export type Banner = "deleted" | "stale";
export type Mode = "source" | "preview" | "table" | "changes";
type Saved = { data?: Data; banner?: Banner; mode?: Mode; scrollTop?: number; limit?: number; zoom?: number | null; sheet?: number; lineSeq?: number; outline?: boolean };

// Tab tersembunyi dilepas dari DOM: isi terakhir, pilihan tampilan, dan posisi gulir disimpan di sini.
export const remembered = new Map<string, Saved>();
export function remember(key: string, patch: Saved) {
  const next = { ...remembered.get(key), ...patch };
  remembered.delete(key);
  remembered.set(key, next);
  if (remembered.size > MAX_REMEMBERED) remembered.delete(remembered.keys().next().value!);
  let total = 0;
  for (const [other, saved] of [...remembered].reverse()) {
    total += saved.data?.bytes?.byteLength ?? 0;
    if (other !== key && total > MAX_REMEMBERED_BYTES && saved.data?.bytes) remembered.set(other, { ...saved, data: undefined });
  }
}
