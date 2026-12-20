/**
 * Steer (14c-6, AS-42): catatan yang diketik selagi giliran berjalan. Server menyisipkannya setelah langkah tool berikutnya;
 * sampai saat itu catatan "menunggu" di sini (strip "1 note waiting", Edit/Remove). Setelah disisipkan server mengirim item aktivitas
 * `steer` (tampil di transkrip dan hilang dari daftar menunggu); bila giliran selesai lebih dulu server mengirim `steer_unused`;
 * Stop membuat catatan yang belum disisipkan menjadi "tidak terkirim". Mesin lain (Fase 23) memakai tampilan yang sama.
 */
import { useSyncExternalStore } from "react";
import { ApiError, apiJson } from "@/lib/api";

export type SteerNote = { id: string; text: string; state: "waiting" | "stopped" };

let notes: Record<string, readonly SteerNote[]> = {};
const listeners = new Set<() => void>();
const EMPTY: readonly SteerNote[] = [];

function set(conversationId: string, next: readonly SteerNote[]) {
  notes = { ...notes, [conversationId]: next };
  for (const listener of listeners) listener();
}

export function useSteerNotes(conversationId: string | null): readonly SteerNote[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => (conversationId ? (notes[conversationId] ?? EMPTY) : EMPTY),
    () => EMPTY,
  );
}

/** true = diterima server (menunggu disisipkan); false = tidak ada giliran berjalan atau antrean penuh, pemanggil mengantre biasa. */
export async function sendSteer(conversationId: string, text: string): Promise<boolean> {
  try {
    const item = await apiJson<{ id: string; text: string }>(`/api/conversations/${encodeURIComponent(conversationId)}/steer`, { method: "POST", json: { text } });
    set(conversationId, [...(notes[conversationId] ?? EMPTY).filter((note) => note.state === "waiting"), { id: item.id, text: item.text, state: "waiting" }]);
    return true;
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) return false;
    throw error;
  }
}

/** Hapus catatan yang belum disisipkan. false = sudah disisipkan (atau tidak ada), jadi tidak bisa dihapus lagi. */
export async function removeSteer(conversationId: string, id: string): Promise<boolean> {
  try {
    await apiJson(`/api/conversations/${encodeURIComponent(conversationId)}/steer/${encodeURIComponent(id)}`, { method: "DELETE" });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return false;
    throw error;
  }
  set(conversationId, (notes[conversationId] ?? EMPTY).filter((note) => note.id !== id));
  return true;
}

/** Server menyisipkan catatan ini: pindah dari "menunggu" ke transkrip. */
export function settleSteer(conversationId: string | null, id: string) {
  if (!conversationId || !(notes[conversationId] ?? EMPTY).some((note) => note.id === id)) return;
  set(conversationId, (notes[conversationId] ?? EMPTY).filter((note) => note.id !== id));
}

/** Giliran selesai sebelum disisipkan: catatan keluar dari daftar dan dikembalikan supaya dikirim sebagai pesan biasa. */
export function takeUnusedSteer(conversationId: string | null, items: readonly { id: string; text: string }[]): string[] {
  if (conversationId) set(conversationId, (notes[conversationId] ?? EMPTY).filter((note) => !items.some((item) => item.id === note.id)));
  return items.map((item) => item.text);
}

/** Stop atau galat: yang belum disisipkan dibuang server; di sini ditandai "tidak terkirim". */
export function markSteerStopped(conversationId: string | null) {
  if (!conversationId) return;
  const current = notes[conversationId] ?? EMPTY;
  if (current.some((note) => note.state === "waiting")) set(conversationId, current.map((note) => (note.state === "waiting" ? { ...note, state: "stopped" as const } : note)));
}

/** Giliran baru dimulai: catatan "tidak terkirim" milik giliran lama dilepas. */
export function clearSteer(conversationId: string | null) {
  if (conversationId && (notes[conversationId] ?? EMPTY).length > 0) set(conversationId, EMPTY);
}

/** Pendengar `steer_unused`: tiap pane chat memasukkan teks milik percakapannya ke antrean kirim-sesudah-giliran (AS-32). */
type SteerUnusedListener = (texts: string[], conversationId: string | null) => void;
const unusedListeners = new Set<SteerUnusedListener>();
let legacyUnusedListener: SteerUnusedListener | null = null;

export function subscribeSteerUnused(listener: SteerUnusedListener): () => void {
  unusedListeners.add(listener);
  return () => {
    unusedListeners.delete(listener);
  };
}

export function onSteerUnused(listener: SteerUnusedListener | null) {
  if (legacyUnusedListener) unusedListeners.delete(legacyUnusedListener);
  legacyUnusedListener = listener;
  if (listener) unusedListeners.add(listener);
}

export function emitSteerUnused(texts: string[], conversationId: string | null = null) {
  if (texts.length === 0) return;
  for (const listener of unusedListeners) listener(texts, conversationId);
}

export function resetSteerForTests() {
  notes = {};
  unusedListeners.clear();
  legacyUnusedListener = null;
}
