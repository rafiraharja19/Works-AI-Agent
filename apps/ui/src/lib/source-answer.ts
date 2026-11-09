import { useSyncExternalStore } from "react";
import type { ChatMessage } from "@/lib/chat-store";

/** Jawaban terpilih di kolom chat (14b 6.5): menentukan isi kartu Sources. null = jawaban terbaru. */
let selected: string | null = null;
const listeners = new Set<() => void>();

export function setSelectedAnswer(id: string | null): void {
  if (selected === id) return;
  selected = id;
  listeners.forEach((listener) => listener());
}

export function useSelectedAnswer(): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => selected,
    () => null,
  );
}

/** Pesan bot yang dihitung sebagai "jawaban" (bisa dipilih), tanpa yang error atau kosong. */
export function isSelectableAnswer(message: ChatMessage): boolean {
  return message.role === "bot" && !message.error && message.text.trim().length > 0;
}
