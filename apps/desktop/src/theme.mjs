/**
 * Tema jendela desktop. Pilihan (System / Light / Dark / Tasku light) berasal dari renderer lewat IPC `desktop:set-theme`, disimpan di
 * `desktop-state.json`, dan dipakai proses utama sebelum UI dimuat: warna latar jendela, splash, dan `nativeTheme`.
 * Nilai warna harus sama dengan token di apps/ui/src/styles.css (docs/design/apple-design.md §2.1).
 */

export const THEME_CHOICES = Object.freeze(["system", "light", "dark", "tasku-light"]);

export const THEME_COLORS = Object.freeze({
  dark: Object.freeze({ background: "#1c1c1e", foreground: "#ffffff", muted: "rgba(235,235,245,0.6)" }),
  light: Object.freeze({ background: "#ffffff", foreground: "#000000", muted: "rgba(60,60,67,0.75)" }),
  "tasku-light": Object.freeze({ background: "#f3ecdc", foreground: "#1a1610", muted: "#6b6358" }),
});

export function normalizeThemeChoice(value) {
  return THEME_CHOICES.includes(value) ? value : "system";
}

/** @returns {"light" | "dark" | "tasku-light"} */
export function resolveTheme(choice, osPrefersDark) {
  const normalized = normalizeThemeChoice(choice);
  if (normalized === "system") return osPrefersDark ? "dark" : "light";
  return normalized;
}

/** Tinggi toolbar halaman (AppToolbar `min-h-12`) = tinggi wilayah tombol jendela asli. */
export const TOOLBAR_HEIGHT = 48;

/** Alfa lapisan redup; sama dengan `--overlay` di styles.css (hitam 0,4 terang / 0,6 gelap), dikunci tes. */
export const DIM_ALPHA = Object.freeze({ light: 0.4, "tasku-light": 0.5, dark: 0.6 });

/** `nativeTheme.themeSource` hanya mengenal system/light/dark; Tasku light adalah tema terang. */
export const nativeThemeSource = (choice) => (normalizeThemeChoice(choice) === "tasku-light" ? "light" : normalizeThemeChoice(choice));

/** Kunci THEME_COLORS untuk tema terselesaikan. */
const themeKey = (resolved) => (resolved === "light" || resolved === "tasku-light" ? resolved : "dark");

/** Campur warna "#rrggbb" dengan hitam beralfa `alpha`; hasilnya solid karena `titleBarOverlay.color` tidak dipakai berasalfa. */
function dimColor(hex, alpha) {
  const channel = (offset) => Math.round(parseInt(hex.slice(offset, offset + 2), 16) * (1 - alpha));
  return "#" + [1, 3, 5].map((offset) => channel(offset).toString(16).padStart(2, "0")).join("");
}

/** Warna tombol jendela asli (minimize/maximize/close) di atas toolbar: latar = latar toolbar, simbol = warna teks; `dim` = ada lapisan redup. */
export function titleBarOverlay(resolved, dim = false) {
  const theme = themeKey(resolved);
  const { background, foreground } = THEME_COLORS[theme];
  if (!dim) return { color: background, symbolColor: foreground, height: TOOLBAR_HEIGHT };
  return { color: dimColor(background, DIM_ALPHA[theme]), symbolColor: dimColor(foreground, DIM_ALPHA[theme]), height: TOOLBAR_HEIGHT };
}

/** Opsi BrowserWindow untuk krom jendela. Windows saja yang didukung; platform lain tetap memakai bilah judul bawaan. */
export function windowChrome(platform, resolved) {
  if (platform !== "win32") return {};
  return { titleBarStyle: "hidden", titleBarOverlay: titleBarOverlay(resolved) };
}

export function windowBackground(choice, osPrefersDark) {
  return THEME_COLORS[resolveTheme(choice, osPrefersDark)].background;
}

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

/** Halaman splash (data URL) berwarna sesuai tema; pesan di-escape karena dapat memuat teks galat. */
export function splashHtml(message, detail = "", resolved = "dark") {
  const { background, foreground, muted } = THEME_COLORS[themeKey(resolved)];
  return (
    "data:text/html;charset=utf-8," +
    encodeURIComponent(
      `<!doctype html><meta charset="utf-8"><title>Works</title><style>body{margin:0;height:100vh;display:grid;place-items:center;background:${background};color:${foreground};font:15px system-ui,sans-serif}main{max-width:32rem;padding:2rem;text-align:center}h1{font-size:1.4rem;margin:0 0 .5rem}p{color:${muted};white-space:pre-wrap;word-break:break-word}</style><div style="position:fixed;top:0;left:0;right:0;height:${TOOLBAR_HEIGHT}px;-webkit-app-region:drag"></div><main><h1>${escapeHtml(message)}</h1><p>${escapeHtml(detail)}</p></main>`,
    )
  );
}
