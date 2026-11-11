/**
 * Penyorot sintaks berbasis Shiki (mesin regex JS, tanpa wasm). Hanya core + mesin yang statis; tema dan grammar dimuat
 * malas lewat `import()` (satu chunk per tema/bahasa). Batas chunk awal ≤ 70 KB gzip dijaga `code-highlight.size.test.ts`.
 * Belum dipasang ke komponen (CodeView di 9.8); Prism tetap dipakai sampai 9.9.
 */
import { createHighlighterCore, type HighlighterCore, type ThemedToken } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import { loadCodeTheme, type CodeTheme, type CodeThemeMode } from "./code-themes";

/** Bahasa Works (kunci sama dengan `prism-language-map.ts`) -> id grammar Shiki; null = tidak ada di Shiki, tampil polos. */
export const SHIKI_LANG_FOR: Record<string, string | null> = {
  javascript: "javascript", typescript: "typescript", jsx: "jsx", tsx: "tsx", python: "python", bash: "bash", sql: "sql",
  json: "json", yaml: "yaml", toml: "toml", html: "html", xml: "xml", css: "css", scss: "scss", markdown: "markdown",
  java: "java", kotlin: "kotlin", swift: "swift", c: "c", cpp: "cpp", csharp: "csharp", go: "go", rust: "rust", php: "php",
  ruby: "ruby", dart: "dart", r: "r", powershell: "powershell", docker: "docker", diff: "diff", graphql: "graphql", lua: "lua",
  svg: "xml", dotenv: "dotenv", ini: "ini", properties: "properties", http: "http", regex: "regexp", latex: "latex",
  csv: "csv", hcl: "hcl", matlab: "matlab", makefile: "makefile", nginx: "nginx", batch: "batch", log: "log",
  mermaid: "mermaid",
  // Tanpa grammar Shiki (Shiki 4.6.0): tampil polos, tanpa grammar buatan sendiri (keputusan pemilik 2026-11-11).
  dot: null, plantuml: null, ebnf: null, abnf: null,
};

type Loader = () => Promise<{ default: unknown }>;
/** Jalur literal supaya bundler membuat satu chunk per grammar. */
export const LANG_LOADERS: Record<string, Loader> = {
  javascript: () => import("shiki/langs/javascript.mjs"), typescript: () => import("shiki/langs/typescript.mjs"),
  jsx: () => import("shiki/langs/jsx.mjs"), tsx: () => import("shiki/langs/tsx.mjs"), python: () => import("shiki/langs/python.mjs"),
  bash: () => import("shiki/langs/bash.mjs"), sql: () => import("shiki/langs/sql.mjs"), json: () => import("shiki/langs/json.mjs"),
  yaml: () => import("shiki/langs/yaml.mjs"), toml: () => import("shiki/langs/toml.mjs"), html: () => import("shiki/langs/html.mjs"),
  xml: () => import("shiki/langs/xml.mjs"), css: () => import("shiki/langs/css.mjs"), scss: () => import("shiki/langs/scss.mjs"),
  markdown: () => import("shiki/langs/markdown.mjs"), java: () => import("shiki/langs/java.mjs"),
  kotlin: () => import("shiki/langs/kotlin.mjs"), swift: () => import("shiki/langs/swift.mjs"), c: () => import("shiki/langs/c.mjs"),
  cpp: () => import("shiki/langs/cpp.mjs"), csharp: () => import("shiki/langs/csharp.mjs"), go: () => import("shiki/langs/go.mjs"),
  rust: () => import("shiki/langs/rust.mjs"), php: () => import("shiki/langs/php.mjs"), ruby: () => import("shiki/langs/ruby.mjs"),
  dart: () => import("shiki/langs/dart.mjs"), r: () => import("shiki/langs/r.mjs"),
  powershell: () => import("shiki/langs/powershell.mjs"), docker: () => import("shiki/langs/docker.mjs"),
  diff: () => import("shiki/langs/diff.mjs"), graphql: () => import("shiki/langs/graphql.mjs"), lua: () => import("shiki/langs/lua.mjs"),
  dotenv: () => import("shiki/langs/dotenv.mjs"), ini: () => import("shiki/langs/ini.mjs"),
  properties: () => import("shiki/langs/properties.mjs"), http: () => import("shiki/langs/http.mjs"),
  regexp: () => import("shiki/langs/regexp.mjs"), latex: () => import("shiki/langs/latex.mjs"), csv: () => import("shiki/langs/csv.mjs"),
  hcl: () => import("shiki/langs/hcl.mjs"), matlab: () => import("shiki/langs/matlab.mjs"),
  makefile: () => import("shiki/langs/makefile.mjs"), nginx: () => import("shiki/langs/nginx.mjs"),
  batch: () => import("shiki/langs/batch.mjs"), log: () => import("shiki/langs/log.mjs"), mermaid: () => import("shiki/langs/mermaid.mjs"),
};

let highlighter: Promise<HighlighterCore> | null = null;
const langLoads = new Map<string, Promise<void>>();

function getHighlighter(): Promise<HighlighterCore> {
  highlighter ??= createHighlighterCore({ engine: createJavaScriptRegexEngine() });
  highlighter.catch(() => (highlighter = null));
  return highlighter;
}

function ensureLang(h: HighlighterCore, id: string): Promise<void> {
  let p = langLoads.get(id);
  if (!p) {
    p = LANG_LOADERS[id]().then((m) => h.loadLanguage(m.default as never));
    p.catch(() => langLoads.delete(id));
    langLoads.set(id, p);
  }
  return p;
}

export interface Highlighted {
  theme: CodeTheme;
  lines: ThemedToken[][];
}

/**
 * Sorot `code`. Mengembalikan null (tampilkan polos) bila bahasa tak dikenal/tanpa grammar Shiki, atau bila mesin JS tidak
 * bisa memuat/memakai grammar; pemanggil tetap memakai `theme` dari `loadCodeTheme` untuk latar dan warna dasar.
 */
export async function highlightCode(code: string, language: string, themeId: unknown, mode: CodeThemeMode): Promise<Highlighted | null> {
  const lang = SHIKI_LANG_FOR[language] ?? null;
  if (!lang) return null;
  try {
    const [h, theme] = await Promise.all([getHighlighter(), loadCodeTheme(themeId, mode)]);
    await Promise.all([h.loadTheme(theme.registration), ensureLang(h, lang)]);
    return { theme, lines: h.codeToTokensBase(code, { lang, theme: theme.id }) };
  } catch {
    return null;
  }
}
