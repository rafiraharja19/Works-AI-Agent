/**
 * Ukuran teks baca (Settings > Appearance). Pilihan disimpan di localStorage `works.textSize` dan diterapkan sebagai atribut
 * `data-text-size` pada <html>; styles.css menimpa token `--chat-body-size` untuk atribut itu. Default = tanpa atribut.
 */

export type TextSize = "small" | "default" | "large";

export const TEXT_SIZE_STORAGE_KEY = "works.textSize";

export function isTextSize(value: unknown): value is TextSize {
  return value === "small" || value === "default" || value === "large";
}

export function getTextSize(): TextSize {
  try {
    const stored = window.localStorage.getItem(TEXT_SIZE_STORAGE_KEY);
    return isTextSize(stored) ? stored : "default";
  } catch {
    return "default";
  }
}

/** Terapkan ukuran tersimpan (atau yang diberikan) ke <html>. */
export function applyTextSize(size: TextSize = getTextSize()): void {
  const root = document.documentElement;
  if (size === "default") root.removeAttribute("data-text-size");
  else root.setAttribute("data-text-size", size);
}

export function setTextSize(size: TextSize): void {
  try {
    window.localStorage.setItem(TEXT_SIZE_STORAGE_KEY, size);
  } catch {
    // penyimpanan diblokir: pilihan tetap berlaku untuk sesi ini
  }
  applyTextSize(size);
}
