/**
 * Preferensi tampilan (Settings > Appearance), satu objek JSON di localStorage `works.appearance`. Diterapkan sebagai atribut
 * `data-*` pada <html>; styles.css menimpa token untuk atribut itu. Nilai bawaan = tanpa atribut. Tema (System/Light/Dark) tetap
 * di `theme.ts`. `public/theme-init.js` memasang atribut yang sama sebelum CSS dimuat; logikanya harus setara dengan
 * `applyAppearance` di sini (dijaga appearance.test.ts).
 */

import { DEFAULT_CODE_THEME, resolveCodeThemeMeta } from "./code-themes";
import { THEME_STORAGE_KEY, applyTheme, getThemeChoice } from "./theme";
import { UI_SIZE_STORAGE_KEY, applyUiSize } from "./ui-size";

export const APPEARANCE_STORAGE_KEY = "works.appearance";
/** Kunci lama (Small/Default/Large) milik text-size.ts; dimigrasi sekali lalu dihapus. */
export const LEGACY_TEXT_SIZE_KEY = "works.textSize";

/** Nilai pertama = bawaan. Atribut `data-<attr>` dipasang hanya bila nilainya bukan bawaan. */
export const APPEARANCE_FIELDS = {
  chatWidth: { attr: "data-chat-width", values: ["medium", "narrow", "wide"] },
  settingsSize: { attr: "data-settings-size", values: ["medium", "small", "large", "fullscreen"] },
  uiFont: { attr: "data-ui-font", values: ["default", "system", "serif"] },
  responseFont: { attr: "data-response-font", values: ["serif", "match", "sans", "system"] },
  motion: { attr: "data-motion", values: ["system", "reduced", "full"] },
  codeFontSize: { attr: "data-code-size", values: ["13", "11", "12", "14", "15", "16"] },
  cardSize: { attr: "data-card-size", values: ["default", "small", "large"] },
} as const;

export const TEXT_SIZE_MIN = 10;
export const TEXT_SIZE_MAX = 28;
export const DEFAULT_TEXT_SIZE = 16;
export const TEXT_SIZE_ATTR = "data-text-size";
export const TEXT_SIZE_VAR = "--chat-body-size";

export const TEXT_SIZE_PRESETS = { xs: 12, sm: 14, md: 16, lg: 18 } as const;
export type TextSizePreset = keyof typeof TEXT_SIZE_PRESETS;

const LEGACY_TEXT_SIZE_MAP: Record<string, number> = {
  xs: TEXT_SIZE_PRESETS.xs,
  sm: TEXT_SIZE_PRESETS.sm,
  md: TEXT_SIZE_PRESETS.md,
  lg: TEXT_SIZE_PRESETS.lg,
  small: TEXT_SIZE_PRESETS.sm,
  default: TEXT_SIZE_PRESETS.md,
  large: TEXT_SIZE_PRESETS.lg,
};

const FULLSCREEN_SETTINGS_VARS: readonly (readonly [string, string])[] = [
  ["--settings-w", "100vw"],
  ["--settings-h", "100vh"],
  ["--settings-top", "calc(var(--window-controls-h) + 8px)"],
  ["--settings-shift", "0px"],
  ["--settings-room", "calc(var(--window-controls-h) + 16px)"],
];

type Fields = typeof APPEARANCE_FIELDS;
export type Appearance = { [K in keyof Fields]: Fields[K]["values"][number] } & {
  /** Ukuran teks baca transkrip dalam px (10–28, bawaan 16). */
  textSize: number;
  /** Nama font antarmuka OS/bundel pilihan pengguna ("" = ikuti preset uiFont). Hanya nilai lolos CODE_FONT_PATTERN yang disimpan. */
  uiFontFamily: string;
  /** Nama font kode pilihan pengguna ("" = bawaan JetBrains Mono). Hanya nilai lolos CODE_FONT_PATTERN yang disimpan. */
  codeFont: string;
  /** Nomor baris di CodeView (Settings > Appearance > Show line numbers); bawaan menyala. Tanpa atribut <html>. */
  showLineNumbers: boolean;
  /** Tema kode terang dan gelap dipilih terpisah (id dari `CODE_THEMES`); id tak dikenal atau bermode salah jatuh ke bawaan. Tanpa atribut <html>. */
  codeThemeLight: string;
  codeThemeDark: string;
};

/** Huruf, angka, spasi, "-", "," dan tanda kutip saja (sama dengan pesan galat di Settings). Mencegah injeksi CSS. */
export const CODE_FONT_PATTERN = /^[A-Za-z0-9 ,"'-]*$/;
export const CODE_FONT_ATTR = "data-code-font";
export const CODE_FONT_VAR = "--font-code-user";
export const UI_FONT_USER_ATTR = "data-ui-font-custom";
export const UI_FONT_SANS_VAR = "--font-sans";
export const UI_FONT_DISPLAY_VAR = "--font-display";
export const DEFAULT_SANS_FALLBACK = '"Inter Variable", "Inter", ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

export function clampTextSize(px: number): number {
  return Math.min(TEXT_SIZE_MAX, Math.max(TEXT_SIZE_MIN, Math.round(px)));
}

/** Ubah nilai textSize (angka px, string angka/"14px", atau preset/kunci lama) menjadi angka px valid; tak dikenal -> bawaan. */
export function parseTextSize(raw: unknown): number {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_TEXT_SIZE;
    return clampTextSize(raw);
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim().toLowerCase();
    if (Object.hasOwn(LEGACY_TEXT_SIZE_MAP, trimmed)) return LEGACY_TEXT_SIZE_MAP[trimmed]!;
    const match = /^(\d+(?:\.\d+)?)\s*(?:px)?$/.exec(trimmed);
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > 0) return clampTextSize(parsed);
    }
  }
  return DEFAULT_TEXT_SIZE;
}

/** Cocokkan ukuran px dengan preset (xs/sm/md/lg), atau null bila ukuran Custom. */
export function textSizePresetFor(px: number): TextSizePreset | null {
  for (const [preset, size] of Object.entries(TEXT_SIZE_PRESETS) as [TextSizePreset, number][]) {
    if (size === px) return preset;
  }
  return null;
}

/** "Fira Code, Menlo" -> `"Fira Code", "Menlo"`: tiap nama dikutip agar nama berawalan angka tetap sah di font-family. Tanda kutip di dalam nama dibuang (tak ada escape yang bisa merusak nilai). */
export function codeFontCss(value: string): string {
  return value
    .split(",")
    .map((part) => part.replace(/["']/g, "").trim())
    .filter(Boolean)
    .map((name) => `"${name}"`)
    .join(", ");
}

export const DEFAULT_APPEARANCE = Object.fromEntries(
  Object.entries(APPEARANCE_FIELDS).map(([key, f]) => [key, f.values[0]]),
) as Omit<Appearance, "textSize" | "uiFontFamily" | "codeFont" | "showLineNumbers" | "codeThemeLight" | "codeThemeDark"> as Appearance;
DEFAULT_APPEARANCE.textSize = DEFAULT_TEXT_SIZE;
DEFAULT_APPEARANCE.uiFontFamily = "";
DEFAULT_APPEARANCE.codeFont = "";
DEFAULT_APPEARANCE.showLineNumbers = true;
DEFAULT_APPEARANCE.codeThemeLight = DEFAULT_CODE_THEME.light;
DEFAULT_APPEARANCE.codeThemeDark = DEFAULT_CODE_THEME.dark;

/**
 * Validasi font tersimpan terhadap daftar font OS & bundel yang tersedia.
 * Bila daftar font OS belum tersedia (kosong), nilai tersimpan dipertahankan dan fallback CSS tetap bekerja.
 * Bila daftar font OS tersedia dan font tersimpan tidak lagi ada di OS maupun bundel, jatuh kembali ke bawaan ("").
 */
export function resolveAvailableFont(saved: string, installedFonts: readonly string[], bundledFonts: readonly string[] = []): string {
  const trimmed = saved.trim();
  if (!trimmed) return "";
  if (installedFonts.length === 0) return trimmed;
  const primary = trimmed.split(",")[0]?.trim().replace(/^["']|["']$/g, "").toLowerCase() ?? "";
  if (!primary) return "";
  for (const name of bundledFonts) if (name.toLowerCase() === primary) return trimmed;
  for (const name of installedFonts) if (name.toLowerCase() === primary) return trimmed;
  return "";
}

const keys = Object.keys(APPEARANCE_FIELDS) as (keyof typeof APPEARANCE_FIELDS)[];

/** Ubah masukan apa pun menjadi Appearance valid: kunci atau nilai tak dikenal jatuh ke bawaan. */
export function normalizeAppearance(raw: unknown): Appearance {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out = { ...DEFAULT_APPEARANCE } as Record<string, unknown>;
  for (const key of keys) {
    const values: readonly unknown[] = APPEARANCE_FIELDS[key].values;
    if (values.includes(src[key])) out[key] = src[key];
  }
  out.textSize = parseTextSize(src.textSize);
  if (typeof src.uiFontFamily === "string" && CODE_FONT_PATTERN.test(src.uiFontFamily) && src.uiFontFamily.length <= 120) out.uiFontFamily = src.uiFontFamily.trim();
  if (typeof src.codeFont === "string" && CODE_FONT_PATTERN.test(src.codeFont) && src.codeFont.length <= 120) out.codeFont = src.codeFont.trim();
  if (typeof src.showLineNumbers === "boolean") out.showLineNumbers = src.showLineNumbers;
  out.codeThemeLight = resolveCodeThemeMeta(src.codeThemeLight, "light").id;
  out.codeThemeDark = resolveCodeThemeMeta(src.codeThemeDark, "dark").id;
  return out as Appearance;
}

export function getAppearance(): Appearance {
  try {
    const stored = window.localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (stored !== null) return normalizeAppearance(JSON.parse(stored));
    const legacy = window.localStorage.getItem(LEGACY_TEXT_SIZE_KEY);
    if (legacy !== null) return { ...DEFAULT_APPEARANCE, textSize: parseTextSize(legacy) };
  } catch {
    // penyimpanan diblokir atau JSON rusak: bawaan
  }
  return { ...DEFAULT_APPEARANCE };
}

/** Terapkan preferensi (tersimpan bila tidak diberikan) ke <html>. */
export function applyAppearance(appearance: Appearance = getAppearance()): void {
  const root = document.documentElement;
  for (const key of keys) {
    const { attr, values } = APPEARANCE_FIELDS[key];
    if (appearance[key] === values[0]) root.removeAttribute(attr);
    else root.setAttribute(attr, appearance[key]);
  }
  if (appearance.textSize === DEFAULT_TEXT_SIZE) {
    root.removeAttribute(TEXT_SIZE_ATTR);
    root.style.removeProperty(TEXT_SIZE_VAR);
  } else {
    root.setAttribute(TEXT_SIZE_ATTR, String(appearance.textSize));
    root.style.setProperty(TEXT_SIZE_VAR, `${appearance.textSize}px`);
  }
  if (appearance.settingsSize === "fullscreen") {
    for (const [prop, val] of FULLSCREEN_SETTINGS_VARS) root.style.setProperty(prop, val);
  } else {
    for (const [prop] of FULLSCREEN_SETTINGS_VARS) root.style.removeProperty(prop);
  }
  const uiCss = codeFontCss(appearance.uiFontFamily);
  if (uiCss) {
    root.setAttribute(UI_FONT_USER_ATTR, "");
    root.style.setProperty(UI_FONT_SANS_VAR, `${uiCss}, ${DEFAULT_SANS_FALLBACK}`);
    root.style.setProperty(UI_FONT_DISPLAY_VAR, "var(--font-sans)");
  } else {
    root.removeAttribute(UI_FONT_USER_ATTR);
    root.style.removeProperty(UI_FONT_SANS_VAR);
    root.style.removeProperty(UI_FONT_DISPLAY_VAR);
  }
  const css = codeFontCss(appearance.codeFont);
  if (css) {
    root.setAttribute(CODE_FONT_ATTR, "");
    root.style.setProperty(CODE_FONT_VAR, css);
  } else {
    root.removeAttribute(CODE_FONT_ATTR);
    root.style.removeProperty(CODE_FONT_VAR);
  }
}

export function setAppearance(patch: Partial<Appearance>): Appearance {
  const next = normalizeAppearance({ ...getAppearance(), ...patch });
  try {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(next));
    window.localStorage.removeItem(LEGACY_TEXT_SIZE_KEY);
  } catch {
    // penyimpanan diblokir: pilihan tetap berlaku untuk sesi ini
  }
  applyAppearance(next);
  window.dispatchEvent(new Event(APPEARANCE_EVENT));
  return next;
}

/** Dikirim setelah setAppearance; dipakai `useMotionPreference` dan `AppearanceSection` agar ikut berubah live. */
export const APPEARANCE_EVENT = "works:appearance";

/** Geser ukuran teks baca ±1 px (terjepit ke [TEXT_SIZE_MIN, TEXT_SIZE_MAX]). */
export function stepTextSize(delta: number): number {
  const current = getAppearance().textSize;
  const next = clampTextSize(current + delta);
  if (next !== current) setAppearance({ textSize: next });
  return next;
}

/** Jeda minimum antar langkah Ctrl+Scroll (ms); pinch trackpad menembakkan puluhan event per detik. */
export const TEXT_SIZE_WHEEL_INTERVAL_MS = 50;
let lastWheelStep = Number.NEGATIVE_INFINITY;

/** Ctrl+Scroll mengubah ukuran teks per 1 px (maks satu langkah per TEXT_SIZE_WHEEL_INTERVAL_MS) tanpa mengganggu scroll biasa. */
export function handleTextSizeWheel(event: WheelEvent): void {
  if (!event.ctrlKey || event.altKey || event.metaKey || event.defaultPrevented || event.deltaY === 0) return;
  event.preventDefault();
  const now = performance.now();
  if (now - lastWheelStep < TEXT_SIZE_WHEEL_INTERVAL_MS) return;
  lastWheelStep = now;
  stepTextSize(event.deltaY < 0 ? 1 : -1);
}

let storageSubscribers = 0;

function handleAppearanceStorage(event: StorageEvent): void {
  if (event.storageArea && event.storageArea !== window.localStorage) return;
  const { key } = event;
  if (key === null || key === THEME_STORAGE_KEY) applyTheme(getThemeChoice());
  if (key === null || key === UI_SIZE_STORAGE_KEY) applyUiSize();
  if (key === null || key === APPEARANCE_STORAGE_KEY || key === LEGACY_TEXT_SIZE_KEY) {
    applyAppearance();
    window.dispatchEvent(new Event(APPEARANCE_EVENT));
  }
}

/** Sinkronkan tema, ukuran antarmuka, preferensi Appearance antar-jendela (event `storage`), dan Ctrl+Scroll ukuran teks. Mengembalikan fungsi pelepas. */
export function subscribeAppearanceStorage(): () => void {
  if (storageSubscribers === 0) {
    window.addEventListener("storage", handleAppearanceStorage);
    window.addEventListener("wheel", handleTextSizeWheel, { passive: false });
  }
  storageSubscribers += 1;
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    storageSubscribers -= 1;
    if (storageSubscribers === 0) {
      window.removeEventListener("storage", handleAppearanceStorage);
      window.removeEventListener("wheel", handleTextSizeWheel);
    }
  };
}

/** Kode di luar CSS/framer yang perlu tahu "kurangi gerak": pilihan Motion menang atas OS. */
export function prefersReducedMotion(): boolean {
  const { motion } = getAppearance();
  if (motion !== "system") return motion === "reduced";
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

/** Nilai `reducedMotion` untuk framer-motion `MotionConfig`: system = ikut OS, reduced = selalu, full = tidak pernah. */
export function motionConfigValue(motion: Appearance["motion"]): "user" | "always" | "never" {
  return motion === "reduced" ? "always" : motion === "full" ? "never" : "user";
}
