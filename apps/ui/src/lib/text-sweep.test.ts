import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { stringLiterals } from "./no-indonesian-strings.test";

/**
 * 32.7: sapuan teks tampil. Memindai literal string dan teks JSX di apps/ui/src untuk aturan teks KT-1/KU-1/X-01/X-02/X-04
 * (rencana-fase-22 §3): agen disebut "Works", istilah kamus ramah, satu elipsis "…", sentence case.
 */
const SRC = join(import.meta.dirname, "..");

export const RULES: Record<string, RegExp> = {
  "X-04": /\b(the|an?|your|this|its|local|another) (agent|assistant)\b|\bassistant\b|^Agent\b/i,
  "X-02-dots": /[A-Za-z)]\.\.\.(?![\w.])|\.\.\.$/,
  "X-01": /\bMCP servers?\b|\bCompact\b|\bFork(ed|s)?\b|\bTool hooks\b|\b[Ww]ebhooks?\b|\bManifest folder\b|\b[Cc]ompact(ed|ing)? (the|this|your|it) /,
  "X-02-case": /^[A-Z][a-z]+( [A-Z][a-z]+)+$/,
};

/** Teks yang sengaja dikecualikan (kutipan model, istilah Developer/Advanced); tiap entri wajib beralasan. */
export const EXCEPTIONS: { file: RegExp; text: RegExp; why: string }[] = [
  { file: /^components\/settings\/agent-instructions\.tsx$/, text: /^Agent instructions$/, why: "Developer mode: judul dari mockup yang disetujui pemilik (31e.11c2)" },
  { file: /^components\/workspace\/new-tab-menu\.tsx$/, text: /^Agent \(terminal\)$/, why: "Judul bagian menu + untuk CLI agent pihak ketiga (Fase 34.5c); bukan menyebut agen Works" },
  { file: /^components\/settings\/developer-section\.tsx$/, text: /MCP server/, why: "Developer mode: pane teknis, istilah MCP boleh tetap (kamus §3)" },
  { file: /^components\/settings\/diagnostics-section\.tsx$/, text: /MCP server token/, why: "Kartu Developer mode: nama alat bawaan Works" },
  { file: /./, text: /^(Google (Gemini|Drive)|My Drive|Microsoft Edge|Google Chrome|Playwright Extension|Claude Code|Git Bash|Brave Search|Connect Gmail|Start Ollama|Quit Works|Reload Works|Restart Works|Showing Works|Open (Settings|Knowledge))$/, why: "Nama produk atau nama area aplikasi (huruf kapital benar)" },
  { file: /^components\/settings\/activity-insights\.tsx$/, text: /^(Deleted (Bot|Team)|By (Bot|Team)|Open Activity)$/, why: "Bot, Team, dan Activity nama fitur Works (kapital benar)" },
  { file: /^components\/activity\/activity-group\.tsx$/, text: /^Open Memory$/, why: "Nama halaman Memory (kapital benar), bukan kata kerja + nama" },
  { file: /^components\/settings\/external-agents-section\.tsx$/, text: /^Agent stopped$/, why: "Menyebut agen pemrograman eksternal (Claude Code), bukan Works" },
  { file: /^lib\/(code-themes|local-fonts)\.ts$/, text: /./, why: "Nama tema kode dan font resmi" },
  { file: /^lib\/cross-team-signals\.ts$/, text: /^Agent$/, why: "Label asal baris jendela Activity (mockup-activity-mengambang, disetujui pemilik): agen latar, bukan menyebut Works" },
  { file: /^components\/sidebar-preview-sections\.tsx$/, text: /^Boss Video$/, why: "Nama Bot contoh di pratinjau sidebar (mockup-sidebar-kustom)" },
  { file: /^components\/knowledge\/popular-mcps\.tsx$/, text: /^(Google Workspace|Model Context Protocol)$/, why: "Nama produk dan organisasi pembuat di kartu Popular MCPs (38.3)" },
  { file: /^components\/settings\/sidebar-section\.tsx$/, text: /^Compact$/, why: "Nama ukuran sidebar (mockup-sidebar-kustom, disetujui pemilik), bukan istilah meringkas percakapan" },
  { file: /^components\/settings\/storage-(section|tree)\.tsx$/, text: /^(Compact|Compact the database\?|Compacting the database\. Works is paused until this finishes\.)$/, why: "Memadatkan basis data (mockup-storage.html, disetujui pemilik; kalimat jeda dari koordinator), bukan istilah meringkas percakapan" },
  { file: /^lib\/team-size\.ts$/, text: /^Compact$/, why: "Nama titik awal ukuran Team dan Bot (mockup-pengaturan-ukuran-panel, disetujui pemilik), bukan istilah meringkas percakapan" },
];

function sourceFiles(dir = SRC): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

const looksLikeCode = (text: string) => /=>|\bfunction\b|\bconst\b|[;{}]\s*\n|\n\s*\* /.test(text);

/** Teks JSX antar tag: heuristik, bukan parser. */
export function jsxTexts(source: string): { text: string; line: number }[] {
  const out: { text: string; line: number }[] = [];
  for (const m of source.matchAll(/>([^<>{}=;]*[A-Za-z][^<>{}=;]*)(?=<|\{)/g)) {
    const text = m[1].replace(/\s+/g, " ").trim();
    if (text) out.push({ text, line: source.slice(0, m.index).split("\n").length });
  }
  return out;
}

export function sweep(): { rule: string; where: string; text: string }[] {
  const hits: { rule: string; where: string; text: string }[] = [];
  for (const file of sourceFiles()) {
    const rel = relative(SRC, file).replace(/\\/g, "/");
    const source = readFileSync(file, "utf8");
    for (const item of [...stringLiterals(source), ...(file.endsWith(".tsx") ? jsxTexts(source) : [])]) {
      if (looksLikeCode(item.text) || /^[a-z0-9@/_.:-]+$/.test(item.text)) continue; // pengenal, jalur impor, nilai peran
      for (const [rule, re] of Object.entries(RULES)) {
        if (!re.test(item.text)) continue;
        if (EXCEPTIONS.some((e) => e.file.test(rel) && e.text.test(item.text))) continue;
        hits.push({ rule, where: `${rel}:${item.line}`, text: item.text.slice(0, 100) });
      }
    }
  }
  return hits;
}

describe("32.7: sapuan teks tampil", () => {
  it("tidak ada pelanggaran aturan teks di teks tampil", () => {
    const hits = sweep();
    if (process.env.SWEEP_DUMP) writeFileSync(process.env.SWEEP_DUMP, hits.map((h) => `${h.rule}\t${h.where}\t${h.text}`).join("\n"));
    expect(hits.map((h) => `${h.rule} ${h.where}: ${h.text}`)).toEqual([]);
  });

  it("aturan mengenali pelanggaran", () => {
    expect(RULES["X-04"].test("Hidden from the agent")).toBe(true);
    expect(RULES["X-04"].test("Coding agents")).toBe(false);
    expect(RULES["X-02-dots"].test("Loading...")).toBe(true);
    expect(RULES["X-02-dots"].test("Loading…")).toBe(false);
    expect(RULES["X-01"].test("Add MCP server")).toBe(true);
    expect(RULES["X-02-case"].test("Delete Memory")).toBe(true);
    expect(RULES["X-02-case"].test("Delete memory")).toBe(false);
  });
});
