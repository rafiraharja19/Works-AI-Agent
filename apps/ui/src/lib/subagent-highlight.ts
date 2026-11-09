import { useSyncExternalStore } from "react";

/** Sorotan dua arah (14b 6.6): klik baris subagen di chat menyorot kartunya di rail. Kuncinya id run; hilang sendiri setelah 1,2 detik (mockup). */
let highlighted: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

export function setHighlightedSubagent(runId: string | null): void {
  clearTimeout(timer);
  if (runId) timer = setTimeout(() => setHighlightedSubagent(null), 1200);
  if (highlighted === runId) return;
  highlighted = runId;
  listeners.forEach((listener) => listener());
}

export function useHighlightedSubagent(): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => highlighted,
    () => null,
  );
}
