/**
 * Tema jendela desktop. Pilihan (System / Light / Dark / Tasku light) berasal dari renderer lewat IPC `desktop:set-theme`, disimpan di
 * `desktop-state.json`, dan dipakai proses utama sebelum UI dimuat: warna latar jendela, splash, dan `nativeTheme`.
 * Nilai warna harus sama dengan token di apps/ui/src/styles.css (docs/design/works-design.md §2).
 */

import { SPLASH_CSP } from "./csp.mjs";

export const THEME_CHOICES = Object.freeze(["system", "light", "dark", "tasku-light"]);

export const THEME_COLORS = Object.freeze({
  dark: Object.freeze({ background: "#0a0a0a", foreground: "#f0f0f0", muted: "#acacac" }),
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

/** Zoom UI (36.0d), rumus Orca `ui-zoom-level.ts`: faktor 1,2 per level, langkah 0,5, batas -3..5 (58%..249%). */
export const ZOOM_MIN = -3;
export const ZOOM_MAX = 5;
export const ZOOM_STEP = 0.5;

/** Nilai rusak jatuh ke 0 (100%); selain itu dibulatkan ke langkah 0,5 dan dijepit ke batas. */
export function normalizeZoomLevel(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value / ZOOM_STEP) * ZOOM_STEP));
}

export const zoomFactor = (level) => 1.2 ** level;

/** Alfa lapisan redup; sama dengan `--overlay` di styles.css (hitam 0,4 terang / 0,72 gelap), dikunci tes. */
export const DIM_ALPHA = Object.freeze({ light: 0.4, "tasku-light": 0.5, dark: 0.72 });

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
export function titleBarOverlay(resolved, dim = false, zoom = 0) {
  const height = Math.round(TOOLBAR_HEIGHT * zoomFactor(zoom)); // strip 48 px CSS ikut zoom; tombol OS memakai piksel jendela
  const theme = themeKey(resolved);
  const { background, foreground } = THEME_COLORS[theme];
  if (!dim) return { color: background, symbolColor: foreground, height };
  return { color: dimColor(background, DIM_ALPHA[theme]), symbolColor: dimColor(foreground, DIM_ALPHA[theme]), height };
}

/** Opsi BrowserWindow untuk krom jendela. Windows saja yang didukung; platform lain tetap memakai bilah judul bawaan. */
export function windowChrome(platform, resolved, zoom = 0) {
  if (platform !== "win32") return {};
  return { titleBarStyle: "hidden", titleBarOverlay: titleBarOverlay(resolved, false, zoom) };
}

export function windowBackground(choice, osPrefersDark) {
  return THEME_COLORS[resolveTheme(choice, osPrefersDark)].background;
}

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

/** Lama fade keluar splash (ms); sama dengan mockup 14b-L L0.5 dan `--duration` transisi keluar. */
export const SPLASH_FADE_MS = 250;

/** Logo W: ubin biru + huruf putih. Path dan gradien harus sama dengan assets/icon.svg (dikunci tes). */
export const LOGO_W_PATH = "M250 290 L380 730 L512 440 L644 730 L774 290";
const LOGO_SVG =
  '<svg viewBox="0 0 1024 1024" aria-hidden="true"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a84ff"/><stop offset="1" stop-color="#0066d6"/></linearGradient></defs>' +
  `<rect width="1024" height="1024" rx="230" fill="url(#g)"/><path d="${LOGO_W_PATH}" fill="none" stroke="#ffffff" stroke-width="112" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/**
 * Halaman splash (data URL) berwarna sesuai tema; pesan di-escape karena dapat memuat teks galat.
 * Logo berputar 360° + lompat 14 px + bayangan (1,2 dtk); reduced motion = denyut opasitas. `failed`: logo redup dan diam.
 * Kelas `out` pada body (ditambah proses utama saat UI siap) memudarkan isi 250 ms; latar tetap, jadi tanpa kilatan.
 */
export function splashHtml(message, detail = "", resolved = "dark", failed = false) {
  const { background, foreground, muted } = THEME_COLORS[themeKey(resolved)];
  const css =
    `body{margin:0;height:100vh;display:grid;place-items:center;background:${background};color:${foreground};font:15px system-ui,sans-serif}` +
    `.drag{position:fixed;top:0;left:0;right:0;height:${TOOLBAR_HEIGHT}px;-webkit-app-region:drag}` +
    `main{max-width:32rem;padding:2rem;text-align:center;perspective:400px;transition:opacity ${SPLASH_FADE_MS}ms cubic-bezier(.2,0,0,1)}` +
    `body.out main{opacity:0}` +
    `.logo{width:64px;height:64px;margin:0 auto;${failed ? "opacity:.5" : "animation:wspin 1.2s cubic-bezier(.2,0,0,1) infinite"}}.logo svg{width:100%;height:100%;display:block}` +
    `.sh{width:48px;height:7px;border-radius:50%;background:#000;margin:8px auto 0;opacity:${failed ? 0 : 0.25};${failed ? "" : "animation:wshadow 1.2s cubic-bezier(.2,0,0,1) infinite"}}` +
    `h1{font-size:1.4rem;margin:1rem 0 .5rem}p{color:${muted};white-space:pre-wrap;word-break:break-word}` +
    `@keyframes wspin{0%{transform:translateY(0) rotateY(0)}50%{transform:translateY(-14px) rotateY(180deg)}100%{transform:translateY(0) rotateY(360deg)}}` +
    `@keyframes wshadow{0%,100%{transform:scale(1);opacity:.25}50%{transform:scale(.6);opacity:.12}}` +
    `@keyframes wpulse{50%{opacity:.45}}` +
    `@media (prefers-reduced-motion:reduce){.logo{animation:${failed ? "none" : "wpulse 1.2s ease-in-out infinite"}}.sh{animation:none}}`;
  return (
    "data:text/html;charset=utf-8," +
    encodeURIComponent(
      `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${SPLASH_CSP}"><title>Works</title><style>${css}</style><div class="drag"></div><main><div class="logo">${LOGO_SVG}</div><div class="sh"></div><h1>${escapeHtml(message)}</h1><p>${escapeHtml(detail)}</p></main>`,
    )
  );
}
