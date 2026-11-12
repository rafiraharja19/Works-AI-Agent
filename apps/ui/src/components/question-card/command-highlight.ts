/** Tokenizer regex sederhana untuk blok perintah kartu izin (mockup 0.2 `hl`). Bukan parser shell: cukup untuk mewarnai. */
export type TokenKind = "plain" | "comment" | "string" | "variable" | "flag" | "keyword";
export type Token = { text: string; kind: TokenKind };

// Urutan grup = urutan kind di KINDS: komentar, string, variabel, flag/parameter, kata kunci/cmdlet.
const TOKEN = /(#.*)|('[^']*'|"[^"]*")|(\$[A-Za-z_][A-Za-z0-9_:]*)|((?<![A-Za-z0-9_-])--?[A-Za-z][A-Za-z0-9-]*)|((?<![A-Za-z0-9_-])(?:if|foreach|in|npm|python|rm|[A-Z][a-z]+-[A-Z][A-Za-z]+)(?![A-Za-z0-9_-]))/g;
const KINDS: TokenKind[] = ["comment", "string", "variable", "flag", "keyword"];

export const TOKEN_CLASS: Record<TokenKind, string> = {
  plain: "text-foreground",
  comment: "italic text-muted-foreground",
  string: "text-success-text",
  variable: "text-warning-text",
  flag: "text-muted-foreground",
  keyword: "text-accent-link",
};

export function tokenizeLine(line: string): Token[] {
  const tokens: Token[] = [];
  let last = 0;
  for (const match of line.matchAll(TOKEN)) {
    if (match.index > last) tokens.push({ text: line.slice(last, match.index), kind: "plain" });
    tokens.push({ text: match[0], kind: KINDS[match.findIndex((group, i) => i > 0 && group !== undefined) - 1]! });
    last = match.index + match[0].length;
  }
  if (last < line.length) tokens.push({ text: line.slice(last), kind: "plain" });
  return tokens;
}

export type DiffRow = { oldNo: number | null; newNo: number | null; sign: " " | "+" | "−"; text: string };

/** Unified diff → baris dengan nomor lama/baru. Header (`---`, `+++`, `diff`, `index`) dibuang; tanpa `@@` penomoran mulai dari 1. */
export function parseDiff(diff: string): DiffRow[] {
  const rows: DiffRow[] = [];
  let oldNo = 1;
  let newNo = 1;
  for (const line of diff.replace(/\r\n/g, "\n").split("\n")) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
    if (hunk) {
      oldNo = Number(hunk[1]);
      newNo = Number(hunk[2]);
    } else if (/^(---|\+\+\+|diff |index |\\)/.test(line)) continue;
    else if (line.startsWith("+")) rows.push({ oldNo: null, newNo: newNo++, sign: "+", text: line.slice(1) });
    else if (line.startsWith("-")) rows.push({ oldNo: oldNo++, newNo: null, sign: "−", text: line.slice(1) });
    else if (line.startsWith(" ")) rows.push({ oldNo: oldNo++, newNo: newNo++, sign: " ", text: line.slice(1) });
  }
  return rows;
}
