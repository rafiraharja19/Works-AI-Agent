/**
 * Interface text size (Settings > Appearance): Small / Default / Large, kunci `works.uiSize`, dipasang sebagai `data-ui-size` pada
 * <html> (Default = tanpa atribut). styles.css menimpa token `--text-*`. `public/theme-init.js` memasang atribut yang sama sebelum
 * CSS dimuat; logikanya harus setara dengan `applyUiSize` (dijaga ui-size.test.ts). Terpisah dari Transcript text size (appearance.ts).
 */

export const UI_SIZE_STORAGE_KEY = "works.uiSize";
export const UI_SIZE_VALUES = ["default", "small", "large"] as const;
export type UiSize = (typeof UI_SIZE_VALUES)[number];

/** Nilai tak dikenal atau penyimpanan diblokir jatuh ke Default. */
export function getUiSize(): UiSize {
  try {
    const stored = window.localStorage.getItem(UI_SIZE_STORAGE_KEY);
    return UI_SIZE_VALUES.find((v) => v === stored) ?? "default";
  } catch {
    return "default";
  }
}

export function applyUiSize(size: UiSize = getUiSize()): void {
  const root = document.documentElement;
  if (size === "default") root.removeAttribute("data-ui-size");
  else root.setAttribute("data-ui-size", size);
}

export function setUiSize(size: UiSize): void {
  try {
    window.localStorage.setItem(UI_SIZE_STORAGE_KEY, size);
  } catch {
    // penyimpanan diblokir: pilihan tetap berlaku untuk sesi ini
  }
  applyUiSize(size);
}
