/**
 * Parser CSV/TSV untuk viewer (34.10b). RFC 4180: kutipan ganda, `""` sebagai kutip, pemisah dan baris baru di dalam kutipan, CRLF/LF/CR.
 * Sel selalu teks polos (rumus tidak pernah dievaluasi). Hanya MAX_ROWS baris dan MAX_COLS kolom pertama yang disimpan; sisanya dihitung.
 */
export const MAX_ROWS = 200;
export const MAX_COLS = 50;
export const MAX_DELIMITED_BYTES = 5 * 1024 * 1024;
const CANDIDATES = [",", "\t", ";", "|"] as const;
export type Delimiter = (typeof CANDIDATES)[number];

export type DelimitedTable = {
  delimiter: Delimiter;
  header: string[];
  rows: string[][];
  /** Jumlah baris data (tanpa header) di berkas. */
  totalRows: number;
  totalCols: number;
  shownRows: number;
  shownCols: number;
};

/** `.tsv` selalu tab; selain itu pemisah terbanyak di luar kutipan pada baris pertama, seri diputus oleh 10 baris pertama. */
export function detectDelimiter(text: string, name = ""): Delimiter {
  if (name.toLowerCase().endsWith(".tsv")) return "\t";
  // Baris pertama dibobot di atas jumlah total: `a;b` dengan data `1,5;2,5` tetap titik koma.
  const first = new Map<string, number>(CANDIDATES.map((c) => [c, 0]));
  const total = new Map(first);
  let quoted = false;
  let lines = 0;
  for (let i = 0; i < text.length && lines < 10; i++) {
    const ch = text[i];
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === "\n") lines++;
    else if (!quoted && total.has(ch)) {
      total.set(ch, (total.get(ch) ?? 0) + 1);
      if (lines === 0) first.set(ch, (first.get(ch) ?? 0) + 1);
    }
  }
  let best: Delimiter = ",";
  for (const c of CANDIDATES) {
    const diff = (first.get(c) ?? 0) - (first.get(best) ?? 0) || (total.get(c) ?? 0) - (total.get(best) ?? 0);
    if (diff > 0) best = c;
  }
  return best;
}

export function parseDelimited(input: string, name = ""): DelimitedTable {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const delimiter = detectDelimiter(text, name);
  const kept: string[][] = [];
  let totalRecords = 0;
  let totalCols = 0;
  let row: string[] = [];
  let cell = "";
  let colCount = 0;
  let quoted = false;
  let pending = false; // ada isi di baris ini (supaya baris kosong di akhir tidak dihitung)

  const endCell = () => {
    if (colCount < MAX_COLS) row.push(cell);
    colCount++;
    cell = "";
  };
  const endRow = () => {
    endCell();
    totalRecords++;
    totalCols = Math.max(totalCols, colCount);
    if (kept.length < MAX_ROWS + 1) kept.push(row);
    row = [];
    colCount = 0;
    pending = false;
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === "") {
      quoted = true;
      pending = true;
    } else if (ch === delimiter) {
      endCell();
      pending = true;
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      if (pending || cell !== "" || colCount > 0) endRow();
    } else {
      cell += ch;
      pending = true;
    }
  }
  if (pending || cell !== "" || colCount > 0) endRow();

  const header = kept[0] ?? [];
  const rows = kept.slice(1);
  return {
    delimiter,
    header,
    rows,
    totalRows: Math.max(0, totalRecords - 1),
    totalCols,
    shownRows: rows.length,
    shownCols: Math.min(totalCols, MAX_COLS),
  };
}
