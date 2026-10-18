// Auto-list untuk textarea composer: "1. " / "- " dikenali sebagai item daftar,
// Shift+Enter melanjutkan nomor, Tab/Shift+Tab mengatur tingkat (nested).

export type ListEdit = { value: string; caret: number };

const INDENT = "   ";
/** Daftar yang terdeteksi saat mengetik otomatis bergeser 2 spasi ke kanan. */
const BASE_INDENT = "  ";
const LIST_LINE = /^( *)(?:(\d+)\.|([-*])) (.*)$/;

type ListLine = { indent: string; num: number | null; bullet: string | null; content: string };

function parseLine(line: string): ListLine | null {
  const match = LIST_LINE.exec(line);
  if (!match) return null;
  return {
    indent: match[1],
    num: match[2] ? Number(match[2]) : null,
    bullet: match[3] ?? null,
    content: match[4],
  };
}

const marker = (line: ListLine, num: number | null) =>
  num !== null ? `${num}. ` : `${line.bullet} `;

/** Nomor berikutnya untuk tingkat `indent`, dihitung dari saudara terdekat di atas baris `lineIndex`. */
function nextNumberAt(lines: string[], lineIndex: number, indent: string): number {
  for (let i = lineIndex - 1; i >= 0; i--) {
    const parsed = parseLine(lines[i]);
    if (!parsed || parsed.indent.length < indent.length) return 1;
    if (parsed.indent.length === indent.length) return parsed.num !== null ? parsed.num + 1 : 1;
  }
  return 1;
}

function locate(value: string, caret: number) {
  const start = value.lastIndexOf("\n", caret - 1) + 1;
  const endIdx = value.indexOf("\n", caret);
  const end = endIdx === -1 ? value.length : endIdx;
  const lines = value.split("\n");
  const lineIndex = value.slice(0, start).split("\n").length - 1;
  return { start, end, lines, lineIndex, line: value.slice(start, end) };
}

/** Shift+Enter di dalam daftar: lanjut ke nomor berikutnya (atau keluar bila item kosong). */
export function continueList(value: string, caret: number): ListEdit | null {
  const { start, end, lines, lineIndex, line } = locate(value, caret);
  const parsed = parseLine(line);
  if (!parsed) return null;
  const markerEnd = start + parsed.indent.length + marker(parsed, parsed.num).length;
  if (caret < markerEnd) return null;

  if (!parsed.content.trim()) {
    // Item kosong: naik satu tingkat, atau keluar dari daftar bila sudah di tingkat paling luar.
    if (parsed.indent.length > BASE_INDENT.length) return changeLevel(value, caret, -1);
    return { value: value.slice(0, start) + value.slice(end), caret: start };
  }

  const next = marker(parsed, parsed.num !== null ? nextNumberAt([...lines, ""], lineIndex + 1, parsed.indent) : null);
  const insert = `\n${parsed.indent}${next}`;
  return {
    value: value.slice(0, caret) + insert + value.slice(caret),
    caret: caret + insert.length,
  };
}

/** Tab (+1) / Shift+Tab (-1) pada baris daftar: ubah tingkat dan hitung ulang nomornya. */
export function changeLevel(value: string, caret: number, delta: 1 | -1): ListEdit | null {
  const { start, end, lines, lineIndex, line } = locate(value, caret);
  const parsed = parseLine(line);
  if (!parsed) return null;
  if (delta < 0 && parsed.indent.length <= BASE_INDENT.length) return null;

  const indent = delta > 0 ? parsed.indent + INDENT : parsed.indent.slice(0, -INDENT.length);
  const num = parsed.num !== null ? nextNumberAt(lines, lineIndex, indent) : null;
  const rebuilt = `${indent}${marker(parsed, num)}${parsed.content}`;
  const oldPrefix = parsed.indent.length + marker(parsed, parsed.num).length;
  const newPrefix = indent.length + marker(parsed, num).length;
  const offset = Math.max(newPrefix, caret - start - oldPrefix + newPrefix);
  return {
    value: value.slice(0, start) + rebuilt + value.slice(end),
    caret: start + offset,
  };
}

/** Dipanggil setelah user mengetik spasi: "1. " / "- " di awal baris -> geser 2 spasi. */
export function indentOnDetect(value: string, caret: number): ListEdit | null {
  const { start, end, line } = locate(value, caret);
  if (!/^(?:\d+\.|[-*]) /.test(line) || caret < start + 2) return null;
  return {
    value: value.slice(0, start) + BASE_INDENT + line + value.slice(end),
    caret: caret + BASE_INDENT.length,
  };
}
