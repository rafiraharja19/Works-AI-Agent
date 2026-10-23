/**
 * Tema aplikasi (docs/design/apple-design.md §2): pilihan System / Light / Dark, disimpan di localStorage `works.theme`,
 * diterapkan sebagai atribut `data-theme` pada <html>. Skrip `public/theme-init.js` memasang tema yang sama sebelum CSS dimuat
 * (tanpa kilatan); logikanya harus tetap setara dengan `applyTheme` di sini (dijaga theme.test.ts).
 */

export type ThemeChoice = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "works.theme";
const DARK_QUERY = "(prefers-color-scheme: dark)";

export function isThemeChoice(value: unknown): value is ThemeChoice {
  return value === "system" || value === "light" || value === "dark";
}

export function resolveTheme(choice: ThemeChoice, osPrefersDark: boolean): ResolvedTheme {
  if (choice === "system") return osPrefersDark ? "dark" : "light";
  return choice;
}

export function getThemeChoice(): ThemeChoice {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeChoice(stored) ? stored : "system";
  } catch {
    return "system";
  }
}

function osPrefersDark(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(DARK_QUERY).matches;
}

export function applyTheme(choice: ThemeChoice): ResolvedTheme {
  const resolved = resolveTheme(choice, osPrefersDark());
  const root = document.documentElement;
  root.setAttribute("data-theme", resolved);
  root.style.colorScheme = resolved;
  return resolved;
}

export function setThemeChoice(choice: ThemeChoice): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // penyimpanan diblokir: pilihan tetap berlaku untuk sesi ini
  }
  applyTheme(choice);
}

/** Pasang tema tersimpan dan ikuti perubahan tema OS selama pilihannya System. Mengembalikan fungsi pelepas. */
export function initTheme(): () => void {
  applyTheme(getThemeChoice());
  if (typeof window.matchMedia !== "function") return () => undefined;
  const query = window.matchMedia(DARK_QUERY);
  const onChange = () => {
    const choice = getThemeChoice();
    if (choice === "system") applyTheme(choice);
  };
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
