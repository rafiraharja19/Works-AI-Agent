import { useSyncExternalStore } from "react";

/** Sorotan sitasi dua arah (14b.5f): menunjuk chip sitasi di jawaban atau barisnya di kartu Sources menyorot pasangannya. Kuncinya URL sumber. */
let highlighted: string | null = null;
const listeners = new Set<() => void>();

// Sorotan hasil klik sitasi bertahan 1,5 dtk walau pointer lepas (rail yang terbuka menggeser kolom dari bawah kursor).
let pinned = false;

export function setHighlightedSource(url: string | null): void {
  if (url === null && pinned) return;
  pinned = false;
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

/** Permintaan fokus sumber (14b 7.10): klik sitasi membuka rail dan kartu Sources, menggulir ke baris, dan menyorotnya 1,5 detik. */
export const SOURCE_FOCUS_MS = 1500;
export type SourceFocusRequest = { url: string; seq: number } | null;
let focusRequest: SourceFocusRequest = null;
let seq = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const focusListeners = new Set<() => void>();

export function focusSource(url: string): void {
  focusRequest = { url, seq: ++seq };
  focusListeners.forEach((listener) => listener());
  setHighlightedSource(url);
  pinned = true;
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (!pinned) return;
    pinned = false;
    setHighlightedSource(null);
  }, SOURCE_FOCUS_MS);
}

export function useSourceFocus(): SourceFocusRequest {
  return useSyncExternalStore(
    (listener) => {
      focusListeners.add(listener);
      return () => focusListeners.delete(listener);
    },
    () => focusRequest,
    () => null,
  );
}
