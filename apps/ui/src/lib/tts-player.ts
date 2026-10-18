/**
 * Singleton kecil supaya HANYA SATU audio TTS yang boleh main dalam satu
 * waktu di seluruh aplikasi -- saat audio baru mulai, audio lama (di
 * pesan lain) otomatis di-pause. Pola sama seperti `chat-store.ts`
 * (module-level state + listeners + useSyncExternalStore), tapi berdiri
 * sendiri (tidak bergantung ke chat-store).
 */

type Listener = () => void;

let activeMessageId: string | null = null;
let activeAudio: HTMLAudioElement | null = null;
const listeners = new Set<Listener>();

function notify() {
  listeners.forEach((listener) => listener());
}

/** Mulai memutar `audio` untuk `messageId`, menghentikan audio aktif lain (jika ada). */
export function playTts(messageId: string, audio: HTMLAudioElement) {
  if (activeAudio && activeAudio !== audio) {
    activeAudio.pause();
  }
  activeMessageId = messageId;
  activeAudio = audio;
  notify();
}

/** Hentikan audio yang sedang aktif (dipanggil dari pesan mana pun, atau saat audio selesai/error). */
export function stopTts(messageId?: string) {
  if (messageId && activeMessageId !== messageId) return;
  activeAudio?.pause();
  activeMessageId = null;
  activeAudio = null;
  notify();
}

export function isTtsActive(messageId: string): boolean {
  return activeMessageId === messageId;
}

export function subscribeTts(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
