/**
 * Collapse all / Expand all untuk Agentic Activity (14b.5g, N14b-28). Menu ⋯ toolbar mengeluarkan satu perintah; tiap grup dan
 * baris aktivitas yang sedang tampil mendengarkan nomor urutnya dan menyetel pilihan manualnya. Komponen yang baru muncul
 * sesudah perintah tidak terpengaruh (mereka mencatat nomor urut saat dipasang), jadi aktivitas baru tetap memakai aturan buka-tutup biasa.
 */
export type ActivityCommand = "collapse" | "expand";

let seq = 0;
let last: ActivityCommand | null = null;
const listeners = new Set<() => void>();

export function issueActivityCommand(mode: ActivityCommand): void {
  seq += 1;
  last = mode;
  for (const listener of [...listeners]) listener();
}

export const activityCommandSeq = (): number => seq;
export const currentActivityCommand = (): ActivityCommand | null => last;

export function subscribeActivityCommand(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
