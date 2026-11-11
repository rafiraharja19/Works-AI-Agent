/**
 * Preferensi tampilan (Settings > Appearance), satu objek JSON di localStorage `works.appearance`. Diterapkan sebagai atribut
 * `data-*` pada <html>; styles.css menimpa token untuk atribut itu. Nilai bawaan = tanpa atribut. Tema (System/Light/Dark) tetap
 * di `theme.ts`. `public/theme-init.js` memasang atribut yang sama sebelum CSS dimuat; logikanya harus setara dengan
 * `applyAppearance` di sini (dijaga appearance.test.ts).
 */

export const APPEARANCE_STORAGE_KEY = "works.appearance";
/** Kunci lama (Small/Default/Large) milik text-size.ts; dimigrasi sekali lalu dihapus. */
export const LEGACY_TEXT_SIZE_KEY = "works.textSize";

/** Nilai pertama = bawaan. Atribut `data-<attr>` dipasang hanya bila nilainya bukan bawaan. */
export const APPEARANCE_FIELDS = {
  textSize: { attr: "data-text-size", values: ["md", "xs", "sm", "lg"] },
  chatWidth: { attr: "data-chat-width", values: ["medium", "narrow", "wide"] },
  uiFont: { attr: "data-ui-font", values: ["default", "system", "serif"] },
  responseFont: { attr: "data-response-font", values: ["serif", "match", "sans", "system"] },
  motion: { attr: "data-motion", values: ["system", "reduced", "full"] },
} as const;

type Fields = typeof APPEARANCE_FIELDS;
export type Appearance = { [K in keyof Fields]: Fields[K]["values"][number] };

const LEGACY_TEXT_SIZE: Record<string, Appearance["textSize"]> = { small: "sm", default: "md", large: "lg" };

export const DEFAULT_APPEARANCE = Object.fromEntries(
  Object.entries(APPEARANCE_FIELDS).map(([key, f]) => [key, f.values[0]]),
) as Appearance;

const keys = Object.keys(APPEARANCE_FIELDS) as (keyof Appearance)[];

/** Ubah masukan apa pun menjadi Appearance valid: kunci atau nilai tak dikenal jatuh ke bawaan. */
export function normalizeAppearance(raw: unknown): Appearance {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out = { ...DEFAULT_APPEARANCE } as Record<string, unknown>;
  for (const key of keys) {
    const values: readonly unknown[] = APPEARANCE_FIELDS[key].values;
    if (values.includes(src[key])) out[key] = src[key];
  }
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
