import { useSyncExternalStore } from "react";

/** Buka/tutup sidebar Items di chat Boss (35.5b), terpisah dari rail sesi. Tanpa pilihan: terbuka hanya di jendela lebar. */
const KEY = "works.botItemsPanel";
const listeners = new Set<() => void>();
let blocked: boolean | null = null;

function read(): boolean {
  try {
    const stored = window.localStorage.getItem(KEY);
    if (stored !== null) return stored === "1";
  } catch {
    // penyimpanan diblokir: pakai pilihan di memori
  }
  return blocked ?? window.matchMedia("(min-width: 1280px)").matches;
}

export function setItemsPanelOpen(open: boolean): void {
  try {
    window.localStorage.setItem(KEY, open ? "1" : "0");
  } catch {
    blocked = open;
  }
  listeners.forEach((listener) => listener());
}

export const openItemsPanel = () => setItemsPanelOpen(true);
export const toggleItemsPanel = () => setItemsPanelOpen(!read());

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function useItemsPanelOpen(): boolean {
  return useSyncExternalStore(subscribe, read);
}
