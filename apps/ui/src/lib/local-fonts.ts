/**
 * Daftar font monospace terpasang untuk Settings > Appearance > Code font. Memakai `window.queryLocalFonts()` (Electron memberi
 * izin `local-fonts` hanya ke origin aplikasi; di web/ditolak -> daftar kosong dan pemilih hanya menampilkan Default + nilai tersimpan).
 * Satu kali per sesi (cache janji).
 */

import { CODE_FONT_PATTERN } from "./appearance";

type FontData = { family: string };
type LocalFontsWindow = Window & { queryLocalFonts?: () => Promise<FontData[]> };

type Measure = (font: string, text: string) => number;

function canvasMeasure(): Measure | null {
  const ctx = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (!ctx) return null;
  return (font, text) => {
    ctx.font = font;
    return ctx.measureText(text).width;
  };
}

/** Monospace = "iiii" selebar "WWWW" (heuristik canvas; font proporsional hampir selalu berbeda jauh). */
export function isMonospace(family: string, measure: Measure): boolean {
  const font = `16px "${family}", monospace`;
  const narrow = measure(font, "iiii");
  const wide = measure(font, "WWWW");
  return narrow > 0 && Math.abs(narrow - wide) < 0.01;
}

/** Family unik yang monospace dan lolos CODE_FONT_PATTERN, terurut abjad. */
export function filterMonospaceFamilies(families: Iterable<string>, measure: Measure): string[] {
  const unique = new Set<string>();
  for (const family of families) if (family && CODE_FONT_PATTERN.test(family) && isMonospace(family, measure)) unique.add(family);
  return [...unique].sort((a, b) => a.localeCompare(b));
}

let cache: Promise<string[]> | null = null;

export function loadMonospaceFonts(): Promise<string[]> {
  const query = (window as LocalFontsWindow).queryLocalFonts;
  const measure = canvasMeasure();
  if (typeof query !== "function" || !measure) return Promise.resolve([]);
  cache ??= query
    .call(window)
    .then((fonts) => filterMonospaceFamilies(fonts.map((font) => font.family), measure))
    .catch(() => []); // izin ditolak atau API gagal: cadangan tanpa daftar
  return cache;
}

/** Hanya untuk tes. */
export const resetLocalFontsCache = () => {
  cache = null;
};
