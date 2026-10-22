import { useSyncExternalStore } from "react";

/**
 * Catatan sesaat setelah pesan pengguna disunting di mode pohon: versi lama tetap tersimpan dan bisa dikembalikan.
 * Hanya menyimpan id versi sebelum suntingan; catatan tampil di versi baru selama versi lama masih ada di sibling-nya.
 */
let previousId: string | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function setEditNotice(id: string) {
  previousId = id;
  emit();
}

export function clearEditNotice() {
  if (previousId === null) return;
  previousId = null;
  emit();
}

export function useEditNotice(): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => previousId,
    () => null,
  );
}
