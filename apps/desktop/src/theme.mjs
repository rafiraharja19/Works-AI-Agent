/**
 * Tema jendela desktop. Pilihan (System / Light / Dark) berasal dari renderer lewat IPC `desktop:set-theme`, disimpan di
 * `desktop-state.json`, dan dipakai proses utama sebelum UI dimuat: warna latar jendela, splash, dan `nativeTheme`.
 * Nilai warna harus sama dengan token di apps/ui/src/styles.css (docs/design/apple-design.md §2.1).
 */

export const THEME_CHOICES = Object.freeze(["system", "light", "dark"]);

export const THEME_COLORS = Object.freeze({
  dark: Object.freeze({ background: "#1c1c1e", foreground: "#ffffff", muted: "rgba(235,235,245,0.6)" }),
  light: Object.freeze({ background: "#ffffff", foreground: "#000000", muted: "rgba(60,60,67,0.75)" }),
});

export function normalizeThemeChoice(value) {
  return THEME_CHOICES.includes(value) ? value : "system";
}

/** @returns {"light" | "dark"} */
export function resolveTheme(choice, osPrefersDark) {
  const normalized = normalizeThemeChoice(choice);
  if (normalized === "system") return osPrefersDark ? "dark" : "light";
  return normalized;
}

/** Tinggi toolbar halaman (AppToolbar `min-h-12`) = tinggi wilayah tombol jendela asli. */
export const TOOLBAR_HEIGHT = 48;

/** Warna tombol jendela asli (minimize/maximize/close) di atas toolbar: latar = latar toolbar, simbol = warna teks. */
export function titleBarOverlay(resolved) {
  const { background, foreground } = THEME_COLORS[resolved === "light" ? "light" : "dark"];
  return { color: background, symbolColor: foreground, height: TOOLBAR_HEIGHT };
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
  const { background, foreground, muted } = THEME_COLORS[resolved === "light" ? "light" : "dark"];
  return (
    "data:text/html;charset=utf-8," +
    encodeURIComponent(
      `<!doctype html><meta charset="utf-8"><title>Works</title><style>body{margin:0;height:100vh;display:grid;place-items:center;background:${background};color:${foreground};font:15px system-ui,sans-serif}main{max-width:32rem;padding:2rem;text-align:center}h1{font-size:1.4rem;margin:0 0 .5rem}p{color:${muted};white-space:pre-wrap;word-break:break-word}</style><div style="position:fixed;top:0;left:0;right:0;height:${TOOLBAR_HEIGHT}px;-webkit-app-region:drag"></div><main><h1>${escapeHtml(message)}</h1><p>${escapeHtml(detail)}</p></main>`,
    )
  );
}
