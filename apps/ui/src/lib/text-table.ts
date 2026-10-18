/**
 * Tabel yang digambar model di dalam fenced block teks (``` / ```text) diubah menjadi tabel Markdown (GFM) sehingga
 * dirender dengan komponen tabel yang sama seperti tabel lain. Deterministik dan KETAT: bila ragu, block dibiarkan
 * sebagai block kode (diagram ASCII tidak boleh ikut terkonversi).
 *
 * Bentuk yang dikenali:
 *   1. Tabel pipa dengan baris pemisah:      Tahun | Bunga        2. Gaya grid (psql/ASCII):  +------+-------+
 *                                            ------+-------                                    | Nama | Nilai |
 *                                              1   | 100                                       +------+-------+
 *                                                                                              | a    | 1     |
 *   3. Tabel Markdown dalam fence:  | a | b |  /  |---|---|  /  | 1 | 2 |
 */

const TEXT_FENCE_LANGS = new Set(["", "text", "plaintext", "txt"]);
const FENCE_RE = /^```([A-Za-z0-9_-]*)[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*$/gm;
const GRID_BORDER_RE = /^\+[-=+]+\+$/;
const SEPARATOR_RE = /^[\s|:+\-=]+$/;
const DIAGRAM_GLYPH_RE = /-->|<--|->|<-|[→↓↑←▲▼│─┌┐└┘├┬┴┼]/;
const NUMERIC_CELL_RE = /^[-+]?\s*(?:rp\.?\s*)?\d[\d.,\s]*\s*(?:%|x)?$/i;

export interface ParsedTable {
  header: string[];
  rows: string[][];
  /** true = kolom angka (rata kanan). */
  numeric: boolean[];
}

function isSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.length >= 3 && SEPARATOR_RE.test(trimmed) && /[-=]{3,}/.test(trimmed);
}

function splitCells(line: string): string[] {
  const trimmed = line.trim();
  const parts = trimmed.split("|");
  if (trimmed.startsWith("|")) parts.shift();
  if (trimmed.endsWith("|")) parts.pop();
  return parts.map((cell) => cell.trim());
}

function separatorColumnCount(line: string): number {
  return line
    .trim()
    .split(/[|+]/)
    .filter((segment) => segment.trim().length > 0).length;
}

export function parseTextTable(body: string): ParsedTable | null {
  const raw = body
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+$/, ""))
    .filter((line, index, all) => !(line === "" && (index === 0 || index === all.length - 1)));
  if (raw.length < 3 || raw.some((line) => line.trim() === "")) return null;

  let header: string[];
  let dataLines: string[];

  if (GRID_BORDER_RE.test(raw[0].trim())) {
    // Gaya grid: buang semua garis border; baris pertama sisanya = header, wajib berpipa di kedua ujung.
    const content = raw.filter((line) => !GRID_BORDER_RE.test(line.trim()));
    if (
      content.length < 2 ||
      !content.every((line) => line.trim().startsWith("|") && line.trim().endsWith("|"))
    ) {
      return null;
    }
    header = splitCells(content[0]);
    dataLines = content.slice(1);
  } else {
    const first = raw[0];
    const second = raw[1].trim();
    if (!first.includes("|") || !isSeparatorLine(second) || second.startsWith("+")) return null;
    header = splitCells(first);
    if (separatorColumnCount(second) !== header.length) return null;
    dataLines = raw.slice(2).filter((line) => !isSeparatorLine(line));
    // Tabel Markdown di dalam fence: baris kedua diawali pipa; tetap sama alurnya.
  }

  if (header.length < 2 || header.some((cell) => cell.length === 0)) return null;
  if (dataLines.length < 1) return null;
  const rows = dataLines.map(splitCells);
  const everything = [header, ...rows];
  if (rows.some((row) => row.length !== header.length || row.every((cell) => cell.length === 0)))
    return null;
  if (
    everything.some((row) =>
      row.some((cell) => DIAGRAM_GLYPH_RE.test(cell) || /[[\]{}]/.test(cell)),
    )
  )
    return null;

  const numeric = header.map((_, column) => {
    const cells = rows.map((row) => row[column]).filter((cell) => cell.length > 0);
    return cells.length > 0 && cells.every((cell) => NUMERIC_CELL_RE.test(cell));
  });
  return { header, rows, numeric };
}

export function toMarkdownTable(table: ParsedTable): string {
  const escape = (cell: string) => cell.replace(/\|/g, "\\|");
  const line = (cells: string[]) => `| ${cells.map(escape).join(" | ")} |`;
  const align = table.numeric.map((isNumeric) => (isNumeric ? "---:" : "---"));
  return [line(table.header), `| ${align.join(" | ")} |`, ...table.rows.map(line)].join("\n");
}

/** Ganti fence teks yang berisi tabel dengan tabel Markdown; fence lain dan fence berindentasi dibiarkan. */
export function convertTextTables(input: string): string {
  if (!input.includes("```")) return input;
  return input.replace(FENCE_RE, (match, language: string, body: string) => {
    if (!TEXT_FENCE_LANGS.has(language.toLowerCase())) return match;
    const table = parseTextTable(body);
    return table ? `\n${toMarkdownTable(table)}\n` : match;
  });
}
