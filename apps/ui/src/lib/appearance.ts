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
  textSize: { attr: "data-text-size", values: ["md", "xs", "sm", "lg"] },
  chatWidth: { attr: "data-chat-width", values: ["medium", "narrow", "wide"] },
  settingsSize: { attr: "data-settings-size", values: ["medium", "small", "large"] },
  uiFont: { attr: "data-ui-font", values: ["default", "system", "serif"] },
  responseFont: { attr: "data-response-font", values: ["serif", "match", "sans", "system"] },
  motion: { attr: "data-motion", values: ["system", "reduced", "full"] },
  codeFontSize: { attr: "data-code-size", values: ["13", "11", "12", "14", "15", "16"] },
  cardSize: { attr: "data-card-size", values: ["default", "small", "large"] },
} as const;

type Fields = typeof APPEARANCE_FIELDS;
export type Appearance = { [K in keyof Fields]: Fields[K]["values"][number] } & {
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

/** "Fira Code, Menlo" -> `"Fira Code", "Menlo"`: tiap nama dikutip agar nama berawalan angka tetap sah di font-family. */
export function codeFontCss(value: string): string {
  return value
    .split(",")
    .map((part) => part.trim().replace(/^["']|["']$/g, ""))
    .filter(Boolean)
    .map((name) => `"${name}"`)
    .join(", ");
}

const LEGACY_TEXT_SIZE: Record<string, Appearance["textSize"]> = { small: "sm", default: "md", large: "lg" };

export const DEFAULT_APPEARANCE = Object.fromEntries(
  Object.entries(APPEARANCE_FIELDS).map(([key, f]) => [key, f.values[0]]),
) as Omit<Appearance, "codeFont" | "showLineNumbers" | "codeThemeLight" | "codeThemeDark"> as Appearance;
DEFAULT_APPEARANCE.codeFont = "";
DEFAULT_APPEARANCE.showLineNumbers = true;
DEFAULT_APPEARANCE.codeThemeLight = DEFAULT_CODE_THEME.light;
DEFAULT_APPEARANCE.codeThemeDark = DEFAULT_CODE_THEME.dark;

const keys = Object.keys(APPEARANCE_FIELDS) as (keyof typeof APPEARANCE_FIELDS)[];

/** Ubah masukan apa pun menjadi Appearance valid: kunci atau nilai tak dikenal jatuh ke bawaan. */
export function normalizeAppearance(raw: unknown): Appearance {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out = { ...DEFAULT_APPEARANCE } as Record<string, unknown>;
  for (const key of keys) {
    const values: readonly unknown[] = APPEARANCE_FIELDS[key].values;
    if (values.includes(src[key])) out[key] = src[key];
  }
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
    if (legacy !== null) return { ...DEFAULT_APPEARANCE, textSize: LEGACY_TEXT_SIZE[legacy] ?? "md" };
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

/** Dikirim setelah setAppearance; dipakai `useMotionPreference` agar MotionConfig ikut berubah. */
export const APPEARANCE_EVENT = "works:appearance";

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

/** Sinkronkan tema, ukuran antarmuka, dan preferensi Appearance antar-jendela lewat event `storage`. Mengembalikan fungsi pelepas. */
export function subscribeAppearanceStorage(): () => void {
  if (storageSubscribers === 0) window.addEventListener("storage", handleAppearanceStorage);
  storageSubscribers += 1;
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    storageSubscribers -= 1;
    if (storageSubscribers === 0) window.removeEventListener("storage", handleAppearanceStorage);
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
