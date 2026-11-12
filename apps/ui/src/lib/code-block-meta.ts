/**
 * Metadata murni untuk CodeBlock chat (Phase 156): normalisasi bahasa, deteksi diagram teks, dan label header.
 * Tanpa dependensi DOM/React supaya bisa diuji lewat `scripts/test-code-block-meta.mjs`.
 */

import { PRISM_MODULE_FOR } from "@/lib/prism-language-map";

export type CodeBlockKind = "code" | "diagram" | "text";
export type CodeBlockRole = "output" | "error" | "tree" | "terminal";

const LANGUAGE_ALIASES: Record<string, string> = {
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  ts: "typescript",
  py: "python",
  python3: "python",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  console: "bash",
  terminal: "bash",
  "shell-session": "bash",
  shellsession: "bash",
  yml: "yaml",
  md: "markdown",
  htm: "html",
  "c++": "cpp",
  "c#": "csharp",
  cs: "csharp",
  golang: "go",
  rs: "rust",
  rb: "ruby",
  ps1: "powershell",
  pwsh: "powershell",
  dockerfile: "docker",
  containerfile: "docker",
  patch: "diff",
  udiff: "diff",
  env: "dotenv",
  ".env": "dotenv",
  conf: "ini",
  cfg: "ini",
  editorconfig: "ini",
  https: "http",
  rest: "http",
  regexp: "regex",
  re: "regex",
  tex: "latex",
  tsv: "csv",
  tf: "hcl",
  terraform: "hcl",
  m: "matlab",
  octave: "matlab",
  make: "makefile",
  mk: "makefile",
  bat: "batch",
  cmd: "batch",
  logs: "log",
  graphviz: "dot",
  gv: "dot",
  puml: "plantuml",
  mmd: "mermaid",
  jsonc: "json",
  json5: "json",
  jsonl: "json",
  ndjson: "json",
  plaintext: "text",
  plain: "text",
  txt: "text",
  ascii: "text",
  diagram: "text",
};

/** Bahasa yang diberi highlight; selain ini dirender sebagai teks polos (fallback aman, tanpa galat highlighter). */
const SUPPORTED_LANGUAGES = new Set([
  "javascript",
  "typescript",
  "jsx",
  "tsx",
  "python",
  "bash",
  "sql",
  "json",
  "yaml",
  "toml",
  "html",
  "xml",
  "css",
  "scss",
  "markdown",
  "java",
  "kotlin",
  "swift",
  "c",
  "cpp",
  "csharp",
  "go",
  "rust",
  "php",
  "ruby",
  "dart",
  "r",
  "powershell",
  "docker",
  "diff",
  "graphql",
  "lua",
  "svg",
  "dotenv",
  "ini",
  "properties",
  "http",
  "regex",
  "latex",
  "csv",
  "hcl",
  "matlab",
  "makefile",
  "nginx",
  "batch",
  "log",
  "dot",
  "plantuml",
  "ebnf",
  "abnf",
  "mermaid",
]);

const LANGUAGE_LABELS: Record<string, string> = {
  javascript: "JavaScript",
  typescript: "TypeScript",
  jsx: "JSX",
  tsx: "TSX",
  python: "Python",
  bash: "Bash",
  sql: "SQL",
  json: "JSON",
  yaml: "YAML",
  toml: "TOML",
  html: "HTML",
  xml: "XML",
  css: "CSS",
  scss: "SCSS",
  markdown: "Markdown",
  java: "Java",
  kotlin: "Kotlin",
  swift: "Swift",
  c: "C",
  cpp: "C++",
  csharp: "C#",
  go: "Go",
  rust: "Rust",
  php: "PHP",
  ruby: "Ruby",
  dart: "Dart",
  r: "R",
  powershell: "PowerShell",
  docker: "Dockerfile",
  diff: "Diff",
  graphql: "GraphQL",
  lua: "Lua",
  svg: "SVG",
  dotenv: ".env",
  ini: "INI",
  properties: "Properties",
  http: "HTTP",
  regex: "Regex",
  latex: "LaTeX",
  csv: "CSV",
  hcl: "HCL",
  matlab: "MATLAB",
  makefile: "Makefile",
  nginx: "Nginx",
  batch: "Batch",
  log: "Log",
  dot: "Graphviz DOT",
  plantuml: "PlantUML",
  ebnf: "EBNF",
  abnf: "ABNF",
  mermaid: "Mermaid",
};

const ROLE_FOR_RAW_LANGUAGE: Record<string, CodeBlockRole> = {
  output: "output",
  stdout: "output",
  result: "output",
  out: "output",
  stderr: "error",
  error: "error",
  traceback: "error",
  stacktrace: "error",
  tree: "tree",
  filetree: "tree",
  directory: "tree",
  console: "terminal",
  terminal: "terminal",
  "shell-session": "terminal",
  shellsession: "terminal",
};

/**
 * Penanda struktur diagram teks: panah, kotak (tunggal/ganda), konektor pohon, serta glyph ilustrasi fisik Phase 204
 * (arsiran, bentuk, diagonal). Selaras dengan metrik backend `visual_metrics.py` / `physical_metrics.py`.
 */
const DIAGRAM_LINE_RE =
  /-->|->|<-|=>|[→↓↑←↔↕▲▼◄►│─┌┐└┘├┤┬┴┼═║╔╗╚╝╠╣╦╩╬█▓▒░▀▄■□○●╱╲]|^\s*[|+/\\]|\+-{2,}|\[[^\]\n]*\|[^\]\n]*\]/;
const TREE_CONNECTOR_RE = /(?:[├└│]|(?:\|--|`--|\+--)(?!-*>))/;
const TREE_ENTRY_END_RE = /(?:\.[A-Za-z][A-Za-z0-9]{0,7}|\/)\s*$/;
const STACK_FRAME_RE = /^\s+at .+[:(]\d+/;
const BASH_PROMPT_RE = /^\s*\$ /;
const POWERSHELL_PROMPT_RE = /^\s*PS(?: [^>\n]*)?> /;

export function normalizeCodeLanguage(raw: string | undefined | null): string {
  const value = (raw ?? "").trim().toLowerCase();
  if (!value) return "text";
  return LANGUAGE_ALIASES[value] ?? value;
}

/** Daftar bahasa berwarna; HARUS sama dengan kunci `PRISM_MODULE_FOR` (dijaga `code-highlight.test.ts` terhadap peta Shiki). */
export function listSupportedLanguages(): string[] {
  return [...SUPPORTED_LANGUAGES].sort();
}

export function isSupportedLanguage(language: string): boolean {
  return SUPPORTED_LANGUAGES.has(language);
}

/** Diagram = blok teks polos dengan penanda struktur pada >= 2 baris (satu panah saja belum cukup). */
export function looksLikeDiagram(code: string): boolean {
  let hits = 0;
  for (const line of code.split("\n")) {
    if (DIAGRAM_LINE_RE.test(line)) {
      hits += 1;
      if (hits >= 2) return true;
    }
  }
  return false;
}

/** Pohon folder konservatif: konektor saja tidak cukup tanpa mayoritas nama file/folder. */
export function looksLikeFolderTree(code: string): boolean {
  const lines = code.split("\n");
  if (lines.length < 3) return false;
  const connectorLines = lines.filter((line) => TREE_CONNECTOR_RE.test(line));
  if (connectorLines.length < 2) return false;
  const namedEntries = connectorLines.filter((line) => TREE_ENTRY_END_RE.test(line)).length;
  return namedEntries / connectorLines.length >= 0.6;
}

function looksLikeTraceback(code: string): boolean {
  const lines = code.split("\n");
  const firstNonEmpty = lines.find((line) => line.trim().length > 0)?.trimStart() ?? "";
  if (firstNonEmpty.startsWith("Traceback (most recent call last):")) return true;
  return lines.filter((line) => STACK_FRAME_RE.test(line)).length >= 2;
}

export interface CodeBlockDescription {
  /** Bahasa ternormalisasi ("text" bila kosong/tak dikenal sebagai bahasa). */
  language: string;
  kind: CodeBlockKind;
  /** true bila bahasa berwarna; false = PlainTextRenderer. */
  highlight: boolean;
  /** Nama modul lama (nama historis; Prism dihapus 9.9c); null bila teks polos. */
  prismLanguage: string | null;
  /** Label bahasa untuk kind "code" (mis. "SQL"); null untuk diagram/teks (label diambil dari i18n). */
  languageLabel: string | null;
  /** Peran semantik yang mengganti label/ikon header tanpa mengganti kind umum. */
  role: CodeBlockRole | null;
}

export function describeCodeBlock(
  rawLanguage: string | undefined | null,
  code: string,
): CodeBlockDescription {
  const normalizedRawLanguage = (rawLanguage ?? "").trim().toLowerCase();
  const explicitRole = ROLE_FOR_RAW_LANGUAGE[normalizedRawLanguage] ?? null;
  const language = normalizeCodeLanguage(rawLanguage);

  if (explicitRole === "output" || explicitRole === "error") {
    return {
      language,
      kind: "code",
      highlight: false,
      prismLanguage: null,
      languageLabel: null,
      role: explicitRole,
    };
  }

  if (explicitRole === "tree") {
    return {
      language,
      kind: "code",
      highlight: false,
      prismLanguage: null,
      languageLabel: null,
      role: "tree",
    };
  }

  if (language === "text") {
    // Satu baris perintah yang jelas; tidak menebak prosa atau fence berlabel.
    if (
      !normalizedRawLanguage &&
      !code.trim().includes("\n") &&
      /^(?:\$\s*)?(?:(?:npm|pnpm|yarn)\s+(?:install|i|ci|run|test|start|build|exec|create|add|remove|update|--version|-v)(?:\s|$)|(?:pip3?|python3?\s+-m\s+pip)\s+(?:install|uninstall|list|show|freeze|--version)(?:\s|$)|git\s+(?:status|diff|log|show|clone|checkout|switch|branch|add|commit|push|pull|fetch|merge|rebase|--version)(?:\s|$)|(?:npx|cd)\s+\S)/.test(
        code.trim(),
      )
    ) {
      return {
        language: "bash",
        kind: "code",
        highlight: true,
        prismLanguage: PRISM_MODULE_FOR.bash,
        languageLabel: "Bash",
        role: "terminal",
      };
    }
    const role = looksLikeFolderTree(code) ? "tree" : looksLikeTraceback(code) ? "error" : null;
    return {
      language,
      kind: role === "tree" ? "text" : looksLikeDiagram(code) ? "diagram" : "text",
      highlight: false,
      prismLanguage: null,
      languageLabel: null,
      role,
    };
  }
  const highlight = isSupportedLanguage(language);
  const languageLabel =
    normalizedRawLanguage === "tsv"
      ? "TSV"
      : normalizedRawLanguage === "jsonl" || normalizedRawLanguage === "ndjson"
        ? "JSONL"
        : (LANGUAGE_LABELS[language] ?? formatUnknownLanguage(language));
  return {
    language,
    kind: "code",
    highlight,
    prismLanguage: highlight ? PRISM_MODULE_FOR[language] : null,
    languageLabel,
    role: explicitRole,
  };
}

type PromptKind = "bash" | "powershell";

function promptKindFor(line: string): PromptKind | null {
  if (BASH_PROMPT_RE.test(line)) return "bash";
  if (POWERSHELL_PROMPT_RE.test(line)) return "powershell";
  return null;
}

function stripPrompt(line: string, kind: PromptKind): string {
  return line.replace(kind === "bash" ? BASH_PROMPT_RE : POWERSHELL_PROMPT_RE, "");
}

function continuesCommand(line: string, kind: PromptKind): boolean {
  return kind === "bash" ? line.endsWith("\\") : line.endsWith("`");
}

/** Teks yang disalin dari blok terminal; prompt hanya dibuang bila klasifikasinya aman. */
export function copyTextFor(meta: CodeBlockDescription, code: string): string {
  if (
    meta.role !== "terminal" &&
    meta.language !== "bash" &&
    meta.language !== "powershell" &&
    meta.language !== "batch"
  ) {
    return code;
  }

  const lines = code.split(/\r?\n/);
  let continuationKind: PromptKind | null = null;
  let promptCount = 0;
  const classified = lines.map((line) => {
    const promptKind = promptKindFor(line);
    if (promptKind) {
      const text = stripPrompt(line, promptKind);
      promptCount += 1;
      continuationKind = continuesCommand(text, promptKind) ? promptKind : null;
      return { command: true, continuation: false, text };
    }
    if (continuationKind) {
      const kind = continuationKind;
      continuationKind = continuesCommand(line, kind) ? kind : null;
      return { command: true, continuation: true, text: line };
    }
    continuationKind = null;
    return { command: false, continuation: false, text: line };
  });

  if (promptCount === 0) return code;
  const everyNonEmptyIsCommand = classified.every(
    ({ command, text }) => command || text.trim().length === 0,
  );
  if (everyNonEmptyIsCommand) return classified.map(({ text }) => text).join("\n");
  if (meta.role !== "terminal") return code;
  return classified
    .filter(({ command }) => command)
    .map(({ text }) => text)
    .join("\n");
}

function formatUnknownLanguage(language: string): string {
  // Hanya label yang berbentuk nama bahasa wajar; selain itu jangan menampilkan teks mentah dari model.
  if (!/^[a-z][a-z0-9+#.-]{0,19}$/.test(language)) return "Kode";
  return language.charAt(0).toUpperCase() + language.slice(1);
}

/**
 * Ambang Expand (Phase 157). Hipotesis awal; angka final diputuskan saat uji live (Phase 158).
 * Block pendek-menengah SELALU tampil utuh; Expand hanya untuk block yang mengganggu alur chat.
 */
export const EXPAND_LINE_THRESHOLD = 40;
export const EXPAND_PREVIEW_LINES = 20;
export const WIDE_COLUMN_THRESHOLD = 90;

export const MENU_MIN_LINES = 4;
export const LINE_NUMBER_MIN_LINES = 10;

/** Izin tampilan murni; ketersediaan Wrap masih memerlukan pengukuran luapan di DOM. */
export function codeBlockMenuFor(meta: CodeBlockDescription, code: string) {
  const lineCount = code.split("\n").length;
  return {
    showMenu: lineCount >= MENU_MIN_LINES || meta.kind === "diagram",
    canWrap: meta.kind !== "diagram" && meta.role !== "tree",
    canLineNumbers: meta.kind === "code" && meta.highlight && lineCount >= LINE_NUMBER_MIN_LINES,
    canSearch: lineCount >= SEARCH_MIN_LINES,
  };
}

/**
 * Salin sebagai ASCII murni (Phase 205): peta 1 karakter -> 1 karakter sehingga lebar setiap baris tidak berubah.
 * Dipakai saat diagram ber-Unicode ditempel ke email/editor yang fontnya tidak punya glyph kotak/arsiran.
 */
const ASCII_DIAGRAM_MAP: Record<string, string> = {
  "─": "-",
  "═": "-",
  "│": "|",
  "║": "|",
  "┌": "+",
  "┐": "+",
  "└": "+",
  "┘": "+",
  "├": "+",
  "┤": "+",
  "┬": "+",
  "┴": "+",
  "┼": "+",
  "╔": "+",
  "╗": "+",
  "╚": "+",
  "╝": "+",
  "╠": "+",
  "╣": "+",
  "╦": "+",
  "╩": "+",
  "╬": "+",
  "→": ">",
  "►": ">",
  "←": "<",
  "◄": "<",
  "↑": "^",
  "▲": "^",
  "↓": "v",
  "▼": "v",
  "↔": "-",
  "↕": "|",
  "█": "#",
  "▓": "#",
  "▒": "+",
  "░": ".",
  "▀": "=",
  "▄": "=",
  "■": "#",
  "□": "o",
  "○": "o",
  "●": "@",
  "•": "*",
  "╱": "/",
  "╲": "\\",
  "·": ".",
  "×": "x",
  "⁰": "0",
  "¹": "1",
  "²": "2",
  "³": "3",
  "⁴": "4",
  "⁵": "5",
  "⁶": "6",
  "⁷": "7",
  "⁸": "8",
  "⁹": "9",
  "⁺": "+",
  "⁻": "-",
  "₀": "0",
  "₁": "1",
  "₂": "2",
  "₃": "3",
  "₄": "4",
  "₅": "5",
  "₆": "6",
  "₇": "7",
  "₈": "8",
  "₉": "9",
  "₊": "+",
  "₋": "-",
};

/** true bila diagram memuat karakter yang punya padanan ASCII (item menu hanya muncul bila berguna). */
export function hasAsciiFallback(code: string): boolean {
  for (const ch of code) if (ch in ASCII_DIAGRAM_MAP) return true;
  return false;
}

export function toAsciiDiagram(code: string): string {
  let out = "";
  for (const ch of code) out += ASCII_DIAGRAM_MAP[ch] ?? ch;
  return out;
}

/** Cari dalam blok (Phase 200): hanya blok panjang; blok pendek cukup Ctrl+F browser. */
export const SEARCH_MIN_LINES = 30;
export const SEARCH_MAX_MATCHES = 1000;

export interface CodeMatch {
  /** Indeks baris (0-based) dalam `code`. */
  line: number;
  /** Offset kolom (karakter JS) dalam baris, `end` eksklusif. */
  start: number;
  end: number;
}

/** Pencarian LITERAL (bukan regex) per baris, tanpa tumpang tindih, dibatasi `SEARCH_MAX_MATCHES`. */
export function findMatches(
  code: string,
  query: string,
  options: { caseSensitive: boolean },
): { matches: CodeMatch[]; truncated: boolean } {
  const needleRaw = query.replace(/\r?\n/g, "");
  if (!needleRaw) return { matches: [], truncated: false };
  const needle = options.caseSensitive ? needleRaw : needleRaw.toLowerCase();
  const matches: CodeMatch[] = [];
  const lines = code.split("\n");
  for (let line = 0; line < lines.length; line += 1) {
    const raw = lines[line].replace(/\r$/, "");
    const haystack = options.caseSensitive ? raw : raw.toLowerCase();
    let from = 0;
    for (;;) {
      const start = haystack.indexOf(needle, from);
      if (start < 0) break;
      if (matches.length >= SEARCH_MAX_MATCHES) return { matches, truncated: true };
      matches.push({ line, start, end: start + needle.length });
      from = start + needle.length;
    }
  }
  return { matches, truncated: false };
}

const DOWNLOAD_EXTENSIONS: Record<string, string> = {
  python: "py",
  javascript: "js",
  typescript: "ts",
  jsx: "jsx",
  tsx: "tsx",
  bash: "sh",
  powershell: "ps1",
  batch: "bat",
  sql: "sql",
  json: "json",
  yaml: "yml",
  toml: "toml",
  html: "html",
  xml: "xml",
  svg: "svg",
  css: "css",
  scss: "scss",
  markdown: "md",
  java: "java",
  kotlin: "kt",
  swift: "swift",
  c: "c",
  cpp: "cpp",
  csharp: "cs",
  go: "go",
  rust: "rs",
  php: "php",
  ruby: "rb",
  dart: "dart",
  r: "R",
  lua: "lua",
  graphql: "graphql",
  diff: "patch",
  ini: "ini",
  properties: "properties",
  http: "http",
  latex: "tex",
  csv: "csv",
  hcl: "tf",
  matlab: "m",
  nginx: "conf",
  log: "log",
  dot: "dot",
  plantuml: "puml",
  ebnf: "ebnf",
  abnf: "abnf",
  mermaid: "mmd",
  regex: "txt",
};

/** Nama unduhan; title kelak berasal dari info string, hanya basename yang aman dipakai. */
export function downloadNameFor(
  meta: CodeBlockDescription,
  rawLanguage: string,
  title?: string,
): string {
  const basename = title
    ?.split(/[\\/]/)
    .pop()
    ?.replace(/[\\/:*?"<>|]/g, "")
    .trim()
    .replace(/[. ]+$/, "");
  if (basename && basename !== "." && basename !== "..") return basename;
  if (meta.kind === "diagram") return "diagram.txt";
  if (meta.role === "tree") return "struktur-folder.txt";
  if (meta.role === "output") return "output.txt";
  if (meta.role === "error") return "error.txt";
  if (meta.kind === "text") return "teks.txt";
  if (meta.language === "docker") return "Dockerfile";
  if (meta.language === "makefile") return "Makefile";
  if (meta.language === "dotenv") return "contoh.env";
  const raw = rawLanguage.trim().toLowerCase();
  const ext =
    raw === "jsonl" || raw === "ndjson"
      ? "jsonl"
      : raw === "tsv"
        ? "tsv"
        : DOWNLOAD_EXTENSIONS[meta.language];
  return ext ? `kode.${ext}` : "teks.txt";
}

/** Isi penuh, LF saja, dengan tepat satu newline penutup. Soft wrap tidak mengubah teks. */
export function downloadBlobText(code: string): string {
  return code.replace(/\r/g, "").replace(/\n*$/, "") + "\n";
}

/** Lebar tampilan satu baris: karakter CJK/fullwidth dihitung 2 kolom. */
export function displayWidth(line: string): number {
  let width = 0;
  for (const ch of line) {
    const cp = ch.codePointAt(0) ?? 0;
    const wide =
      (cp >= 0x1100 && cp <= 0x115f) ||
      (cp >= 0x2e80 && cp <= 0xa4cf) ||
      (cp >= 0xac00 && cp <= 0xd7a3) ||
      (cp >= 0xf900 && cp <= 0xfaff) ||
      (cp >= 0xfe30 && cp <= 0xfe6f) ||
      (cp >= 0xff00 && cp <= 0xff60) ||
      (cp >= 0xffe0 && cp <= 0xffe6) ||
      (cp >= 0x1f300 && cp <= 0x1faff);
    width += wide ? 2 : 1;
  }
  return width;
}

export interface ExpandHints {
  lineCount: number;
  maxColumns: number;
  /** Terlalu panjang untuk tampil utuh di alur chat -> pratinjau terpotong + Expand. */
  tall: boolean;
  /** Sangat lebar -> Expand opsional (isi tetap utuh, scroll horizontal). */
  wide: boolean;
}

export function expandHints(code: string): ExpandHints {
  const lines = code.split("\n");
  const maxColumns = lines.reduce(
    (max, line) => Math.max(max, displayWidth(line.replace(/\r$/, ""))),
    0,
  );
  return {
    lineCount: lines.length,
    maxColumns,
    tall: lines.length > EXPAND_LINE_THRESHOLD,
    wide: maxColumns > WIDE_COLUMN_THRESHOLD,
  };
}

/** Pratinjau untuk block `tall`: baris awal saja (Salin tetap menyalin isi penuh). */
export function previewCode(code: string): string {
  return code.split("\n").slice(0, EXPAND_PREVIEW_LINES).join("\n");
}

// ---------------------------------------------------------------------------------------------------------------
// Phase 202: meta fence (path file, before/after), diff, pasangan sebelum/sesudah, daftar file per jawaban.
// ---------------------------------------------------------------------------------------------------------------

export interface FenceMeta {
  /** Path/nama file dari `title="..."` atau `file=...`. */
  title?: string;
  variant?: "before" | "after";
  /** Phase 209: nomor baris (1-based) yang disorot, dari `{3,5-7}` atau `hl="3,5-7"` / `highlight=...`. */
  highlight?: number[];
}

const MAX_HIGHLIGHT_LINES = 500;
const HIGHLIGHT_BRACES_RE = /\{([\d,\s-]+)\}/;
const HIGHLIGHT_ATTR_RE =
  /\b(?:hl|highlight|lines)\s*=\s*(?:"([\d,\s-]+)"|'([\d,\s-]+)'|([\d,-]+))/i;

/** "3,5-7" -> [3, 5, 6, 7]; abaikan rentang terbalik/nol, maks MAX_HIGHLIGHT_LINES nomor. */
export function parseLineRanges(spec: string): number[] {
  const lines = new Set<number>();
  for (const part of spec.split(",")) {
    const range = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(part);
    if (!range) continue;
    const start = Number(range[1]);
    const end = range[2] ? Number(range[2]) : start;
    if (start < 1 || end < start) continue;
    for (let n = start; n <= end && lines.size < MAX_HIGHLIGHT_LINES; n += 1) lines.add(n);
  }
  return [...lines].sort((a, b) => a - b);
}

const META_TITLE_RE = /\b(?:title|file|filename)\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+))/i;
/** Buang karakter kontrol (kode < 32 dan 127) tanpa regex kontrol (aturan lint no-control-regex). */
function stripControlChars(text: string): string {
  let out = "";
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 32 && code !== 127) out += ch;
  }
  return out;
}

export function parseFenceMeta(meta: string | null | undefined): FenceMeta {
  const raw = (meta ?? "").trim();
  if (!raw) return {};
  const result: FenceMeta = {};
  const match = META_TITLE_RE.exec(raw);
  const title = stripControlChars(match?.[1] ?? match?.[2] ?? match?.[3] ?? "").trim();
  if (title) result.title = title.slice(0, 120);
  const rest = raw.replace(META_TITLE_RE, " ").toLowerCase().split(/\s+/);
  if (rest.includes("before")) result.variant = "before";
  else if (rest.includes("after")) result.variant = "after";
  const highlightAttr = HIGHLIGHT_ATTR_RE.exec(raw);
  const highlightBraces = HIGHLIGHT_BRACES_RE.exec(raw);
  const spec =
    highlightAttr?.[1] ?? highlightAttr?.[2] ?? highlightAttr?.[3] ?? highlightBraces?.[1];
  if (spec) {
    const highlight = parseLineRanges(spec);
    if (highlight.length) result.highlight = highlight;
  }
  return result;
}

export type DiffLineKind = "add" | "remove" | "hunk" | "header" | "context";

export function diffLineKind(line: string): DiffLineKind {
  if (/^(?:\+\+\+ |--- |diff --git |index )/.test(line)) return "header";
  if (line.startsWith("@@")) return "hunk";
  if (line.startsWith("+")) return "add";
  if (line.startsWith("-")) return "remove";
  return "context";
}

/** "Salin versi baru": buang baris hapus, header, dan hunk; lepas prefiks `+`/spasi dari unified diff. */
export function newVersionFromDiff(code: string): string {
  const out: string[] = [];
  for (const line of code.replace(/\r\n/g, "\n").split("\n")) {
    const kind = diffLineKind(line);
    if (kind === "header" || kind === "hunk" || kind === "remove") continue;
    if (line.startsWith("\\")) continue; // "\ No newline at end of file"
    out.push(kind === "add" || line.startsWith(" ") ? line.slice(1) : line);
  }
  return out.join("\n");
}

interface FenceToken {
  start: number;
  end: number;
  language: string;
  meta: string;
  body: string;
}

/** Tokenizer fence sederhana per baris (backtick/tilde >= 3, penutup minimal sepanjang pembuka). */
function scanFences(lines: string[]): FenceToken[] {
  const fences: FenceToken[] = [];
  let i = 0;
  while (i < lines.length) {
    const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[i]);
    if (!open || (open[1][0] === "`" && open[2].includes("`"))) {
      i += 1;
      continue;
    }
    const marker = open[1];
    const info = open[2].trim();
    const firstSpace = info.search(/\s/);
    const language = firstSpace < 0 ? info : info.slice(0, firstSpace);
    const meta = firstSpace < 0 ? "" : info.slice(firstSpace + 1).trim();
    let j = i + 1;
    const closeRe = new RegExp(`^ {0,3}${marker[0] === "`" ? "`" : "~"}{${marker.length},}\\s*$`);
    while (j < lines.length && !closeRe.test(lines[j])) j += 1;
    if (j >= lines.length) break; // fence belum ditutup (mis. masih streaming)
    fences.push({ start: i, end: j, language, meta, body: lines.slice(i + 1, j).join("\n") });
    i = j + 1;
  }
  return fences;
}

export interface TitledFile {
  title: string;
  language: string;
  code: string;
}

/** Fence bertitle dalam satu jawaban (tanpa varian sebelum/sesudah), unik per title (yang terakhir menang). */
export function collectTitledFiles(markdown: string): TitledFile[] {
  const byTitle = new Map<string, TitledFile>();
  for (const fence of scanFences(markdown.replace(/\r\n/g, "\n").split("\n"))) {
    const meta = parseFenceMeta(fence.meta);
    if (!meta.title || meta.variant) continue;
    byTitle.delete(meta.title);
    byTitle.set(meta.title, {
      title: meta.title,
      language: fence.language || "text",
      code: fence.body,
    });
  }
  return [...byTitle.values()];
}

/** Path aman di dalam zip: tanpa drive/akar absolut/`..`/karakter terlarang, unik. */
export function safeZipPath(title: string, index: number, used: Set<string>): string {
  const parts = title
    .replace(/\\/g, "/")
    .replace(/^[A-Za-z]:/, "")
    .split("/")
    .map((part) => stripControlChars(part.replace(/[<>:"|?*]/g, "")).trim())
    .filter((part) => part && part !== "." && part !== "..");
  let path = parts.join("/") || `file-${index + 1}.txt`;
  if (used.has(path)) {
    const dot = path.lastIndexOf(".");
    const base = dot > path.lastIndexOf("/") ? path.slice(0, dot) : path;
    const ext = dot > path.lastIndexOf("/") ? path.slice(dot) : "";
    let n = 2;
    while (used.has(`${base}-${n}${ext}`)) n += 1;
    path = `${base}-${n}${ext}`;
  }
  used.add(path);
  return path;
}

export interface ComparePayload {
  language: string;
  before: { title?: string; caption?: string; code: string };
  after: { title?: string; caption?: string; code: string };
}

const BEFORE_RE = /\b(?:sebelum(?:nya)?|before)\b/i;
const AFTER_RE = /\b(?:sesudah(?:nya)?|setelah(?:nya)?|after)\b/i;

function cleanCaption(line: string): string {
  return line
    .replace(/^\s{0,3}#{1,6}\s*/, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/[:：]\s*$/, "")
    .trim()
    .slice(0, 80);
}

function longestBacktickRun(text: string): number {
  let best = 0;
  for (const run of text.match(/`+/g) ?? []) best = Math.max(best, run.length);
  return best;
}

/**
 * Ganti pasangan blok sebelum/sesudah menjadi satu fence `code-compare` (JSON) supaya bisa ditampilkan berdampingan.
 * Dikenali dari flag info string (`before` lalu `after`) ATAU baris pendek/heading "Sebelum ..." dan "Sesudah ...".
 * Kedua blok harus berbahasa sama dan bersebelahan (paling banyak satu baris pendek di antaranya).
 */
export function pairBeforeAfter(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const fences = scanFences(lines);
  const replacements: { from: number; to: number; text: string }[] = [];
  for (let k = 0; k + 1 < fences.length; k += 1) {
    const first = fences[k];
    const second = fences[k + 1];
    if (normalizeCodeLanguage(first.language) !== normalizeCodeLanguage(second.language)) continue;
    const between = lines.slice(first.end + 1, second.start).filter((line) => line.trim());
    if (between.length > 1 || (between[0] ?? "").length > 80) continue;
    const firstMeta = parseFenceMeta(first.meta);
    const secondMeta = parseFenceMeta(second.meta);
    let from = first.start;
    let beforeCaption: string | undefined;
    let afterCaption: string | undefined = between[0] ? cleanCaption(between[0]) : undefined;
    const flagged = firstMeta.variant === "before" && secondMeta.variant === "after";
    if (!flagged) {
      if (!between[0] || !AFTER_RE.test(between[0])) continue;
      let p = first.start - 1;
      while (p >= 0 && !lines[p].trim()) p -= 1;
      if (p < 0 || lines[p].length > 80 || !BEFORE_RE.test(lines[p])) continue;
      if (replacements.some((r) => p <= r.to)) continue;
      beforeCaption = cleanCaption(lines[p]);
      from = p;
    }
    if (flagged && between[0] && !AFTER_RE.test(between[0])) afterCaption = undefined;
    const payload: ComparePayload = {
      language: first.language || "text",
      before: { title: firstMeta.title, caption: beforeCaption, code: first.body },
      after: { title: secondMeta.title, caption: afterCaption, code: second.body },
    };
    const json = JSON.stringify(payload);
    const fence = "`".repeat(Math.max(3, longestBacktickRun(json) + 1));
    replacements.push({ from, to: second.end, text: `${fence}code-compare\n${json}\n${fence}` });
    k += 1; // blok kedua sudah dipakai
  }
  if (replacements.length === 0) return markdown;
  const out: string[] = [];
  let cursor = 0;
  for (const r of replacements) {
    out.push(...lines.slice(cursor, r.from), r.text);
    cursor = r.to + 1;
  }
  out.push(...lines.slice(cursor));
  return out.join("\n");
}

// ---------------------------------------------------------------------------------------------------------------
// Phase 211: pratinjau HTML/SVG dari fence (atas klik pengguna, sandbox, tanpa jaringan).
// ---------------------------------------------------------------------------------------------------------------

export type PreviewKind = "html" | "svg";

const PREVIEW_MAX_CHARS = 200_000;

/** "html" bila fence html berisi dokumen lengkap; "svg" bila isinya berakar <svg>; selain itu null. */
export function previewKindFor(language: string, code: string): PreviewKind | null {
  const body = code.trim();
  if (!body || body.length > PREVIEW_MAX_CHARS) return null;
  const lang = normalizeCodeLanguage(language);
  if (lang === "html" && /^(?:<!--[\s\S]*?-->\s*)*(?:<!doctype html[^>]*>|<html[\s>])/i.test(body))
    return "html";
  if (
    (lang === "svg" || lang === "xml" || lang === "html") &&
    /^(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(body) &&
    /<\/svg>\s*$/i.test(body)
  ) {
    return "svg";
  }
  return null;
}

/** CSP untuk pratinjau HTML: skrip/gaya inline boleh, semua jaringan diblokir (gambar/font hanya data:/blob:). */
export const PREVIEW_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:";

/** Sisipkan meta CSP di awal <head> (atau buat <head>) agar dokumen pratinjau tidak bisa memuat sumber luar. */
export function withPreviewCsp(html: string): string {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${PREVIEW_CSP}">`;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (tag) => `${tag}${meta}`);
  if (/<html[^>]*>/i.test(html))
    return html.replace(/<html[^>]*>/i, (tag) => `${tag}<head>${meta}</head>`);
  return `<head>${meta}</head>${html}`;
}
