/**
 * Daftar font sistem dan font bundel untuk Settings > Appearance (Fase 28.3).
 * Sumber utama: IPC proses utama Electron (`window.works.desktop.listSystemFonts()`), aman karena hanya mengembalikan
 * nama keluarga font tanpa path/berkas. Cadangan non-Electron: `window.queryLocalFonts()`.
 * Daftar font bundel dapat diperluas dari konfigurasi BUNDLED_FONTS tanpa mengubah styles.css (selaras irisan paralel 28.2).
 */

import { CODE_FONT_PATTERN } from "./appearance";

export type BundledFontConfig = {
  family: string;
  label: string;
  kind: "ui" | "code";
  /** True bila sudah tersedia pada build dasar; bila false, aktif otomatis setelah @font-face (28.2) termuat di document.fonts. */
  alwaysAvailable?: boolean;
};

/** Konfigurasi font bundel (termasuk paket lokal Fase 28.2) yang bisa diperluas tanpa menyentuh styles.css. */
export const BUNDLED_FONTS: readonly BundledFontConfig[] = [
  { family: "Inter Variable", label: "Inter", kind: "ui", alwaysAvailable: true },
  { family: "Geist", label: "Geist", kind: "ui", alwaysAvailable: true },
  { family: "Source Serif 4", label: "Source Serif 4", kind: "ui", alwaysAvailable: true },
  { family: "JetBrains Mono", label: "JetBrains Mono", kind: "code", alwaysAvailable: true },
  { family: "Geist Mono", label: "Geist Mono", kind: "code", alwaysAvailable: true },
  { family: "Fira Code", label: "Fira Code", kind: "code", alwaysAvailable: true },
];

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

/** Deteksi apakah family sudah terdaftar di document.fonts (mis. dari paket 28.2). */
function isRegisteredInDocumentFonts(family: string): boolean {
  if (typeof document === "undefined" || !document.fonts) return false;
  const target = family.toLowerCase();
  try {
    for (const face of document.fonts) {
      const normalized = face.family.replace(/^["']|["']$/g, "").trim().toLowerCase();
      if (normalized === target) return true;
    }
  } catch {
    return false;
  }
  return false;
}

/** Daftar font bundel aktif untuk kategori ui/code, dapat diperluas lewat BUNDLED_FONTS atau daftar tambahan. */
export function getBundledFonts(kind: "ui" | "code", config: readonly BundledFontConfig[] = BUNDLED_FONTS): BundledFontConfig[] {
  return config.filter((entry) => entry.kind === kind && (entry.alwaysAvailable || isRegisteredInDocumentFonts(entry.family)));
}

/** Bersihkan daftar nama keluarga font: lolos CODE_FONT_PATTERN, unik (case-insensitive), terurut abjad. */
export function normalizeFontList(families: Iterable<string>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of families) {
    if (typeof raw !== "string") continue;
    const name = raw.trim();
    if (!name || name.length > 80 || !CODE_FONT_PATTERN.test(name)) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out.sort((a, b) => a.localeCompare(b));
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

let systemFontsCache: Promise<string[]> | null = null;
let monoFontsCache: Promise<string[]> | null = null;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Muat seluruh nama keluarga font OS lewat IPC Electron (utama) atau window.queryLocalFonts() (cadangan web). */
export function loadSystemFonts(): Promise<string[]> {
  if (typeof window === "undefined") return Promise.resolve([]);
  const ipcList = window.works?.desktop?.listSystemFonts;
  if (typeof ipcList === "function") {
    systemFontsCache ??= Promise.resolve()
      .then(() => ipcList())
      .then((fonts) => (Array.isArray(fonts) ? normalizeFontList(fonts) : []))
      .catch(() => {
        systemFontsCache = null;
        return [];
      });
    return systemFontsCache;
  }

  const query = (window as LocalFontsWindow).queryLocalFonts;
  if (typeof query !== "function") return Promise.resolve([]);
  const run = () => query.call(window).then((fonts) => normalizeFontList(fonts.map((font) => font.family)));
  // Satu kali ulang: panggilan pertama kadang ditolak saat jendela belum fokus. Gagal juga -> daftar kosong dan tidak di-cache.
  systemFontsCache ??= run()
    .catch(() => sleep(1500).then(run))
    .catch(() => {
      systemFontsCache = null;
      return [];
    });
  return systemFontsCache;
}

/** Muat daftar font monospace terpasang (menyaring hasil loadSystemFonts memakai heuristik canvas). */
export function loadMonospaceFonts(): Promise<string[]> {
  const measure = canvasMeasure();
  if (!measure) return Promise.resolve([]);
  monoFontsCache ??= loadSystemFonts()
    .then((families) => {
      if (families.length === 0) {
        monoFontsCache = null;
        return [];
      }
      return filterMonospaceFamilies(families, measure);
    })
    .catch(() => {
      monoFontsCache = null;
      return [];
    });
  return monoFontsCache;
}

/** Hanya untuk tes. */
export const resetLocalFontsCache = () => {
  systemFontsCache = null;
  monoFontsCache = null;
};
