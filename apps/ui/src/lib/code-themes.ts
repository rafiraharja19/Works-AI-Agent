/**
 * Tema kode (Settings > Appearance > Code theme): 30 tema = 28 tema Shiki + Claude Light/Dark buatan Works.
 * Daftar (id, label, mode) statis dan ringan; data tema dimuat malas per tema lewat `import()` oleh `loadCodeTheme`,
 * jadi hanya tema yang dipakai ikut diunduh. Claude Light/Dark ditulis di sini (palet dari mockup 14b) dan ikut chunk awal.
 * Pierre Light/Dark dikeluarkan (keputusan pemilik 2026-11-11: tidak ada di Shiki 4.6.0).
 */
import type { ThemeRegistrationRaw } from "shiki/core";
import { ensureContrast, mix, parseHex, toHex, type Rgb } from "./code-color";

export type CodeThemeMode = "light" | "dark";

export interface CodeThemeMeta {
  id: string;
  label: string;
  mode: CodeThemeMode;
  /** true = tema buatan Works (tidak ada di pustaka); selain itu id = nama modul `shiki/themes/<id>.mjs`. */
  custom: boolean;
}

export const DEFAULT_CODE_THEME: Record<CodeThemeMode, string> = { light: "claude-light", dark: "claude-dark" };

const L = (id: string, label: string, custom = false): CodeThemeMeta => ({ id, label, mode: "light", custom });
const D = (id: string, label: string, custom = false): CodeThemeMeta => ({ id, label, mode: "dark", custom });

export const CODE_THEMES: readonly CodeThemeMeta[] = [
  L("claude-light", "Claude Light", true),
  L("github-light", "GitHub Light"),
  L("github-light-high-contrast", "GitHub Light High Contrast"),
  L("light-plus", "VS Code Light"),
  L("one-light", "One Light"),
  L("catppuccin-latte", "Catppuccin Latte"),
  L("solarized-light", "Solarized Light"),
  L("vitesse-light", "Vitesse Light"),
  L("min-light", "Min Light"),
  L("rose-pine-dawn", "Rosé Pine Dawn"),
  L("slack-ochin", "Slack Ochin"),
  D("claude-dark", "Claude Dark", true),
  D("github-dark", "GitHub Dark"),
  D("github-dark-dimmed", "GitHub Dark Dimmed"),
  D("github-dark-high-contrast", "GitHub Dark High Contrast"),
  D("dark-plus", "VS Code Dark"),
  D("one-dark-pro", "One Dark Pro"),
  D("dracula", "Dracula"),
  D("dracula-soft", "Dracula Soft"),
  D("catppuccin-mocha", "Catppuccin Mocha"),
  D("nord", "Nord"),
  D("solarized-dark", "Solarized Dark"),
  D("vitesse-dark", "Vitesse Dark"),
  D("min-dark", "Min Dark"),
  D("monokai", "Monokai"),
  D("tokyo-night", "Tokyo Night"),
  D("night-owl", "Night Owl"),
  D("rose-pine", "Rosé Pine"),
  D("ayu-dark", "Ayu Dark"),
  D("slack-dark", "Slack Dark"),
];

const BY_ID = new Map(CODE_THEMES.map((t) => [t.id, t]));

/** Tema untuk id; tak dikenal atau mode salah -> bawaan mode itu. */
export function resolveCodeThemeMeta(id: unknown, mode: CodeThemeMode): CodeThemeMeta {
  const t = typeof id === "string" ? BY_ID.get(id) : undefined;
  return t && t.mode === mode ? t : BY_ID.get(DEFAULT_CODE_THEME[mode])!;
}

/** Tema siap pakai: warna permukaan + registrasi Shiki yang sudah dipastikan kontrasnya. */
export interface CodeTheme extends CodeThemeMeta {
  bg: string;
  fg: string;
  gutterFg: string;
  lineHighlightBg: string;
  selectionBg: string;
  diffAddBg: string;
  diffRemoveBg: string;
  /** Warna tanda +/− di kolom tanda diff (≥ 3:1 terhadap latar). */
  diffAddMark: string;
  diffRemoveMark: string;
  searchMatchBg: string;
  /** Warna komentar setelah dipastikan ≥ 3:1 terhadap latar. */
  tokens: { comment: string };
  /** Untuk `highlighter.loadTheme`; `name` = id. */
  registration: ThemeRegistrationRaw;
}

export const MIN_TEXT_CONTRAST = 4.5;
export const MIN_MUTED_CONTRAST = 3;

/** Claude Light/Dark: palet dari mockup 14b (`docs/design/mockup-14b-spec/settings.md`, kelas `.cl` dan `.cd2`). */
const CLAUDE = {
  light: { bg: "#ffffff", fg: "#14181f", no: "#666666", k: "#8100c2", f: "#0051c2", s: "#007900", p: "#b34a00", c: "#666666", ad: "#e7f4e7", rm: "#feeeef", mka: "#208635", mkr: "#b7214c" },
  dark: { bg: "#191919", fg: "#eaecf0", no: "#999999", k: "#d28cf6", f: "#70b8ff", s: "#9be963", p: "#fbad60", c: "#999999", ad: "#253a24", rm: "#2e1f1e", mka: "#36ad42", mkr: "#ff707b" },
} as const;

function claudeRaw(mode: CodeThemeMode): ThemeRegistrationRaw {
  const c = CLAUDE[mode];
  const rule = (scope: string[], foreground: string) => ({ scope, settings: { foreground } });
  return {
    name: `claude-${mode}`,
    type: mode,
    colors: { "editor.background": c.bg, "editor.foreground": c.fg, "editorLineNumber.foreground": c.no },
    tokenColors: [
      rule(["comment", "punctuation.definition.comment"], c.c),
      rule(["keyword", "storage", "storage.type", "keyword.control"], c.k),
      rule(["entity.name.function", "support.function", "meta.function-call"], c.f),
      rule(["string", "string.quoted"], c.s),
      rule(["variable.parameter", "constant.numeric", "constant.language"], c.p),
    ],
  } as unknown as ThemeRegistrationRaw;
}

type Rule = { scope?: string | string[]; settings?: { foreground?: string } };

function isComment(rule: Rule): boolean {
  const scopes = typeof rule.scope === "string" ? rule.scope.split(",") : (rule.scope ?? []);
  return scopes.some((s) => s.trim().startsWith("comment") || s.trim().startsWith("punctuation.definition.comment"));
}

/** Bangun `CodeTheme` dari registrasi mentah: latar/teks/gutter/komentar dipastikan kontrasnya, warna tint dihitung. */
export function buildCodeTheme(meta: CodeThemeMeta, raw: ThemeRegistrationRaw): CodeTheme {
  const colors = (raw.colors ?? {}) as Record<string, string>;
  const dark = meta.mode === "dark";
  const bg: Rgb = parseHex(colors["editor.background"]) ?? (dark ? [25, 25, 25] : [255, 255, 255]);
  const fgRaw = parseHex(colors["editor.foreground"]) ?? (dark ? [234, 236, 240] : [20, 24, 31]);
  const fg = ensureContrast(fgRaw, bg, MIN_TEXT_CONTRAST);
  const gutter = ensureContrast(parseHex(colors["editorLineNumber.foreground"]) ?? mix(fg, bg, 0.45), bg, MIN_MUTED_CONTRAST);

  const rules = ((raw.tokenColors ?? (raw as { settings?: Rule[] }).settings ?? []) as Rule[]).map((r) => ({ ...r, settings: { ...r.settings } }));
  let comment: Rgb | null = null;
  for (const r of rules) {
    if (!isComment(r)) continue;
    const base = parseHex(r.settings.foreground);
    if (!base) continue;
    const fixed = ensureContrast(base, bg, MIN_MUTED_CONTRAST);
    r.settings.foreground = toHex(fixed);
    comment ??= fixed;
  }
  if (!comment) {
    comment = ensureContrast(mix(fg, bg, 0.45), bg, MIN_MUTED_CONTRAST);
    rules.push({ scope: ["comment", "punctuation.definition.comment"], settings: { foreground: toHex(comment) } });
  }

  const claude = meta.custom ? CLAUDE[meta.mode] : null;
  const tint = (hex: string, t: number) => toHex(mix(bg, parseHex(hex)!, t));
  const green = dark ? "#3fb950" : "#1a7f37";
  const red = dark ? "#f85149" : "#cf222e";
  const registration = {
    ...raw,
    name: meta.id,
    tokenColors: rules,
    colors: { ...colors, "editor.background": toHex(bg), "editor.foreground": toHex(fg) },
  } as ThemeRegistrationRaw;
  return {
    ...meta,
    bg: toHex(bg),
    fg: toHex(fg),
    gutterFg: toHex(gutter),
    lineHighlightBg: toHex(mix(bg, fg, 0.08)),
    selectionBg: toHex(mix(bg, fg, 0.18)),
    diffAddBg: claude ? claude.ad : tint(green, 0.16),
    diffRemoveBg: claude ? claude.rm : tint(red, 0.16),
    diffAddMark: claude ? claude.mka : toHex(ensureContrast(parseHex(green)!, bg, MIN_MUTED_CONTRAST)),
    diffRemoveMark: claude ? claude.mkr : toHex(ensureContrast(parseHex(red)!, bg, MIN_MUTED_CONTRAST)),
    searchMatchBg: tint(dark ? "#d29922" : "#bf8700", 0.35),
    tokens: { comment: toHex(comment) },
    registration,
  };
}

const cache = new Map<string, Promise<CodeTheme>>();

/** Muat tema (malas, satu `import()` per tema Shiki; hasil di-cache). Id tak dikenal -> bawaan mode `mode`. */
export function loadCodeTheme(id: unknown, mode: CodeThemeMode): Promise<CodeTheme> {
  const meta = resolveCodeThemeMeta(id, mode);
  let p = cache.get(meta.id);
  if (!p) {
    const raw = meta.custom ? Promise.resolve(claudeRaw(meta.mode)) : THEME_LOADERS[meta.id]().then((m) => m.default as ThemeRegistrationRaw);
    p = raw.then((r) => buildCodeTheme(meta, r));
    p.catch(() => cache.delete(meta.id));
    cache.set(meta.id, p);
  }
  return p;
}

type Loader = () => Promise<{ default: unknown }>;
/** Import dinamis dengan jalur literal supaya bundler membuat satu chunk per tema. */
const THEME_LOADERS: Record<string, Loader> = {
  "github-light": () => import("shiki/themes/github-light.mjs"),
  "github-light-high-contrast": () => import("shiki/themes/github-light-high-contrast.mjs"),
  "light-plus": () => import("shiki/themes/light-plus.mjs"),
  "one-light": () => import("shiki/themes/one-light.mjs"),
  "catppuccin-latte": () => import("shiki/themes/catppuccin-latte.mjs"),
  "solarized-light": () => import("shiki/themes/solarized-light.mjs"),
  "vitesse-light": () => import("shiki/themes/vitesse-light.mjs"),
  "min-light": () => import("shiki/themes/min-light.mjs"),
  "rose-pine-dawn": () => import("shiki/themes/rose-pine-dawn.mjs"),
  "slack-ochin": () => import("shiki/themes/slack-ochin.mjs"),
  "github-dark": () => import("shiki/themes/github-dark.mjs"),
  "github-dark-dimmed": () => import("shiki/themes/github-dark-dimmed.mjs"),
  "github-dark-high-contrast": () => import("shiki/themes/github-dark-high-contrast.mjs"),
  "dark-plus": () => import("shiki/themes/dark-plus.mjs"),
  "one-dark-pro": () => import("shiki/themes/one-dark-pro.mjs"),
  dracula: () => import("shiki/themes/dracula.mjs"),
  "dracula-soft": () => import("shiki/themes/dracula-soft.mjs"),
  "catppuccin-mocha": () => import("shiki/themes/catppuccin-mocha.mjs"),
  nord: () => import("shiki/themes/nord.mjs"),
  "solarized-dark": () => import("shiki/themes/solarized-dark.mjs"),
  "vitesse-dark": () => import("shiki/themes/vitesse-dark.mjs"),
  "min-dark": () => import("shiki/themes/min-dark.mjs"),
  monokai: () => import("shiki/themes/monokai.mjs"),
  "tokyo-night": () => import("shiki/themes/tokyo-night.mjs"),
  "night-owl": () => import("shiki/themes/night-owl.mjs"),
  "rose-pine": () => import("shiki/themes/rose-pine.mjs"),
  "ayu-dark": () => import("shiki/themes/ayu-dark.mjs"),
  "slack-dark": () => import("shiki/themes/slack-dark.mjs"),
};
