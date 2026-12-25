/**
 * CSV untuk mode edit (34.19e). Tiap sel disimpan sebagai teks mentahnya, jadi
 * baris yang tidak disentuh tertulis persis sama byte per byte.
 */
import { detectDelimiter, type Delimiter } from "@/lib/delimited";

export type CsvEncoding = "utf-8" | "utf-16le" | "utf-16be" | "windows-1252" | "unknown";
export type CsvRow = { fields: string[]; end: string };
export type CsvDocument = {
  encoding: CsvEncoding;
  bom: boolean;
  delimiter: Delimiter;
  rows: CsvRow[];
  columns: number;
  /** Kutip pembuka tanpa penutup: sel terakhir menelan sisa berkas, jadi tidak boleh disunting. */
  unclosed: boolean;
  bytes: Uint8Array;
  /** Baris asli dari berkas; tidak pernah diubah. */
  original: CsvRow[];
};
export type CsvSaveRefusal = "encoding" | "encoding_unknown";

// Byte 0x80–0x9F pada Windows-1252; lima yang tidak terdefinisi dipetakan ke dirinya sendiri.
const HIGH = "€\x81‚ƒ„…†‡ˆ‰Š‹Œ\x8dŽ\x8f\x90‘’“”•–—˜™š›œ\x9džŸ";
const UNDEFINED_1252 = /[\x81\x8d\x8f\x90\x9d]/;
const UTF8_SEQUENCE = /[\xc2-\xdf][\x80-\xbf]|[\xe0-\xef][\x80-\xbf]{2}|[\xf0-\xf4][\x80-\xbf]{3}/;

function strict(bytes: Uint8Array, encoding: string): string | null {
  try {
    return new TextDecoder(encoding, { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** Satu karakter per byte, agar pola byte bisa diperiksa dengan regex. */
function latin1(bytes: Uint8Array): string {
  let text = "";
  for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192));
  return text;
}

/** Apakah bytes ini memang Windows-1252, atau cuma terlihat begitu? */
function looksSingleByte(raw: string): boolean {
  if (UNDEFINED_1252.test(raw) || UTF8_SEQUENCE.test(raw)) return false;
  const high = raw.match(/[\x80-\xff]/g)?.length ?? 0;
  // Huruf beraksen berdiri sendiri; encoding dua byte (CJK) berpasangan.
  const paired = raw.match(/[\x80-\xff]{2,}/g)?.join("").length ?? 0;
  return paired * 2 <= high;
}

function decode(bytes: Uint8Array): { text: string; encoding: CsvEncoding; bom: boolean } | null {
  const [a, b, c, d] = bytes;
  if (a === 0xff && b === 0xfe && c === 0 && d === 0) return null; // UTF-32
  const marked: [CsvEncoding, number] | null =
    a === 0xef && b === 0xbb && c === 0xbf ? ["utf-8", 3] : a === 0xff && b === 0xfe ? ["utf-16le", 2] : a === 0xfe && b === 0xff ? ["utf-16be", 2] : null;
  if (marked) {
    const [encoding, skip] = marked;
    const text = strict(bytes.subarray(skip), encoding);
    return text === null ? null : { text, encoding, bom: true };
  }
  const utf8 = strict(bytes, "utf-8");
  if (utf8 !== null) return { text: utf8, encoding: "utf-8", bom: false };
  const raw = latin1(bytes);
  const text = raw.replace(/[\x80-\x9f]/g, (char) => HIGH[char.charCodeAt(0) - 0x80]!);
  return { text, encoding: looksSingleByte(raw) ? "windows-1252" : "unknown", bom: false };
}

function parseRows(text: string, delimiter: string): { rows: CsvRow[]; unclosed: boolean } {
  const rows: CsvRow[] = [];
  let fields: string[] = [];
  let at = 0;
  let unclosed = false;
  while (at < text.length || fields.length) {
    const start = at;
    if (text[at] === '"') {
      for (at++; at < text.length; at++) {
        if (text[at] !== '"') continue;
        if (text[at + 1] === '"') at++;
        else break;
      }
      unclosed ||= at >= text.length;
      at++;
    }
    while (at < text.length && text[at] !== delimiter && text[at] !== "\n" && text[at] !== "\r") at++;
    fields.push(text.slice(start, at));
    if (text[at] === delimiter) {
      at++;
      if (at === text.length) fields.push("");
      else continue;
    }
    const end = text[at] === "\r" && text[at + 1] === "\n" ? "\r\n" : (text[at] ?? "");
    at += end.length;
    rows.push({ fields, end });
    fields = [];
  }
  return { rows, unclosed };
}

export function parseCsvDocument(bytes: Uint8Array): CsvDocument | null {
  const decoded = decode(bytes);
  if (!decoded) return null;
  const delimiter = detectDelimiter(decoded.text.slice(0, 65_536));
  const { rows: original, unclosed } = parseRows(decoded.text, delimiter);
  const columns = original.reduce((most, row) => Math.max(most, row.fields.length), 0);
  return { encoding: decoded.encoding, bom: decoded.bom, delimiter, original, rows: original.slice(), columns, unclosed, bytes };
}

/** Teks mentah satu sel menjadi nilainya. Kutip yang rusak tetap terbaca. */
function unquote(raw: string): string {
  if (raw[0] !== '"') return raw;
  const quoted = /^"((?:[^"]|"")*)"?([\s\S]*)$/.exec(raw)!;
  return quoted[1]!.replaceAll('""', '"') + quoted[2];
}

export function cellValue(doc: CsvDocument, row: number, column: number): string {
  return unquote(doc.rows[row]?.fields[column] ?? "");
}

export function setCell(doc: CsvDocument, row: number, column: number, value: string): void {
  const current = doc.rows[row];
  if (!current || cellValue(doc, row, column) === value) return;
  const original = doc.original[row]!;
  const source = original.fields[column];
  const fields = current.fields.slice();
  while (fields.length < column) fields.push("");
  if (source !== undefined && unquote(source) === value) fields[column] = source;
  else {
    const quote = source?.startsWith('"') || value.includes(doc.delimiter) || /["\r\n]/.test(value);
    fields[column] = quote ? `"${value.replaceAll('"', '""')}"` : value;
  }
  // Baris satu sel yang dikosongkan akan hilang bila ditulis tanpa kutip.
  if (fields.length === 1 && fields[0] === "" && original.fields[0] !== "") fields[0] = '""';
  // Sel tambahan yang kembali kosong dibuang, agar baris pendek kembali seperti semula.
  while (fields.length > original.fields.length && fields.at(-1) === "") fields.pop();
  const same = fields.length === original.fields.length && fields.every((field, at) => field === original.fields[at]);
  doc.rows[row] = same ? original : { fields, end: original.end };
}

function write1252(text: string): Uint8Array | null {
  const out = new Uint8Array(text.length);
  for (let at = 0; at < text.length; at++) {
    const code = text.charCodeAt(at);
    if (code < 0x80 || (code >= 0xa0 && code <= 0xff)) out[at] = code;
    else {
      const high = HIGH.indexOf(text[at]!);
      if (high === -1) return null;
      out[at] = 0x80 + high;
    }
  }
  return out;
}

function writeUtf16(text: string, little: boolean): Uint8Array {
  const out = new Uint8Array(text.length * 2 + 2);
  const view = new DataView(out.buffer);
  view.setUint16(0, 0xfeff, little);
  for (let at = 0; at < text.length; at++) view.setUint16(at * 2 + 2, text.charCodeAt(at), little);
  return out;
}

function withBom(text: string): Uint8Array {
  const body = new TextEncoder().encode(text);
  const out = new Uint8Array(body.length + 3);
  out.set([0xef, 0xbb, 0xbf]);
  out.set(body, 3);
  return out;
}

/** `copy`: Save a copy boleh beralih ke UTF-8 bila encoding asli tidak sanggup. */
export function encodeCsv(doc: CsvDocument, copy: boolean): Uint8Array | CsvSaveRefusal {
  if (doc.rows.every((row, at) => row === doc.original[at])) return doc.bytes;
  const join = (rows: CsvRow[]) => rows.map((row) => row.fields.join(doc.delimiter) + row.end).join("");
  let text = join(doc.rows);
  // Nilai baru berisi calon pemisah lain bisa membuat berkas dibaca lagi memakai pemisah yang salah; baru saat itu dikutip.
  if (detectDelimiter(text.slice(0, 65_536)) !== doc.delimiter) {
    text = join(
      doc.rows.map((row, at) => {
        const before = doc.original[at]!;
        if (row === before) return row;
        return { ...row, fields: row.fields.map((field, column) => (field !== before.fields[column] && /^[^"]*[,;\t|]/.test(field) ? `"${field}"` : field)) };
      }),
    );
  }
  if (doc.encoding === "utf-16le" || doc.encoding === "utf-16be") return writeUtf16(text, doc.encoding === "utf-16le");
  if (doc.encoding === "utf-8") return doc.bom ? withBom(text) : new TextEncoder().encode(text);
  const single = write1252(text);
  if (doc.encoding === "windows-1252") return single ?? (copy ? withBom(text) : "encoding");
  if (!copy) return "encoding_unknown";
  // Salinan berkas yang encoding-nya tidak dikenal: byte lama dipertahankan selama
  // ketikan barunya ASCII; selain itu tidak ada pilihan selain UTF-8.
  const added = doc.rows.some((row, at) => {
    if (row === doc.original[at]) return false;
    const before = new Set(doc.original[at]!.fields);
    return row.fields.some((field) => !before.has(field) && /[\u0080-\uffff]/.test(field));
  });
  return !added && single ? single : withBom(text);
}
