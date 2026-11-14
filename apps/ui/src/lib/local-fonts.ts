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

/**
 * Monospace = "iiii" selebar "WWWW" (heuristik canvas). Diukur dengan dua fallback: font yang tak punya glyph huruf (ikon, simbol)
 * jatuh ke fallback, jadi lebarnya ikut fallback dan dibuang.
 */
export function isMonospace(family: string, measure: Measure): boolean {
  const widths = (fallback: string) => [measure(`16px "${family}", ${fallback}`, "iiii"), measure(`16px "${family}", ${fallback}`, "WWWW")] as const;
  const [narrow, wide] = widths("monospace");
  const [narrowAlt, wideAlt] = widths("serif");
  return narrow > 0 && Math.abs(narrow - wide) < 0.01 && Math.abs(narrow - narrowAlt) < 0.01 && Math.abs(wide - wideAlt) < 0.01;
}

/** Family unik yang monospace dan lolos CODE_FONT_PATTERN, terurut abjad. */
export function filterMonospaceFamilies(families: Iterable<string>, measure: Measure): string[] {
  const unique = new Set<string>();
  for (const family of families) if (family && CODE_FONT_PATTERN.test(family) && isMonospace(family, measure)) unique.add(family);
  return [...unique].sort((a, b) => a.localeCompare(b));
}

let cache: Promise<string[]> | null = null;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function loadMonospaceFonts(): Promise<string[]> {
  const query = (window as LocalFontsWindow).queryLocalFonts;
  const measure = canvasMeasure();
  if (typeof query !== "function" || !measure) return Promise.resolve([]);
  const run = () => query.call(window).then((fonts) => filterMonospaceFamilies(fonts.map((font) => font.family), measure));
  // Satu kali ulang: panggilan pertama kadang ditolak saat jendela belum fokus. Gagal juga -> daftar kosong dan tidak di-cache (dicoba lagi saat Settings dibuka berikutnya).
  cache ??= run()
    .catch(() => sleep(1500).then(run))
    .catch(() => {
      cache = null;
      return [];
    });
  return cache;
}

/** Hanya untuk tes. */
export const resetLocalFontsCache = () => {
  cache = null;
};
