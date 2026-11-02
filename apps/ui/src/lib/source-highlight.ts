import { useSyncExternalStore } from "react";

/** Sorotan sitasi dua arah (14b.5f): menunjuk chip sitasi di jawaban atau barisnya di kartu Sources menyorot pasangannya. Kuncinya URL sumber. */
let highlighted: string | null = null;
const listeners = new Set<() => void>();

export function setHighlightedSource(url: string | null): void {
  if (highlighted === url) return;
  highlighted = url;
  listeners.forEach((listener) => listener());
}

export function useHighlightedSource(): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => highlighted,
    () => null,
  );
}
