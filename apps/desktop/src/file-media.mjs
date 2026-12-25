// Byte mana yang boleh sampai ke UI untuk tab pratinjau (34.18b-2): jenis ditentukan dari ekstensi DAN isi, dan berkas
// Office (zip) diurai di sini dulu supaya zip bom tidak pernah sampai ke pengurai di renderer.
import { createInflateRaw } from "node:zlib";

const MB = 1024 * 1024;
/** Lihat ukuran waktu dan memori di docs/status/fase-34-18b-2-gambar-pdf-office.md. */
export const MEDIA_LIMITS = { png: 50 * MB, jpeg: 50 * MB, gif: 50 * MB, webp: 50 * MB, avif: 50 * MB, bmp: 50 * MB, pdf: 50 * MB, docx: 25 * MB, xlsx: 25 * MB, pptx: 25 * MB };
export const MAX_ZIP_EXPANDED = 200 * MB;
const MAX_ZIP_ENTRIES = 5000;
// Ukuran XML mengembang, dijumlahkan: bagian utama (lihat docs/status/fase-34-19b-tampilan-asli.md) dan seluruh XML,
// supaya bom di header, gaya, atau tata letak tidak sampai ke pengurai. Batas per entri penampil 32 MiB.
const ALL_XML = [32 * MB, /\.(xml|rels)$/i];
const MAX_PARSED = {
  docx: [[2 * MB, /^word\/document\.xml$/i], ALL_XML],
  xlsx: [[20 * MB, /^xl\/(worksheets\/[^/]+|sharedStrings)\.xml$/i], ALL_XML],
  pptx: [[2 * MB, /^ppt\/slides\/slide\d+\.xml$/i], ALL_XML],
};

const EXTENSIONS = { png: "png", jpg: "jpeg", jpeg: "jpeg", gif: "gif", webp: "webp", avif: "avif", bmp: "bmp", pdf: "pdf", docx: "docx", xlsx: "xlsx", pptx: "pptx" };
const MAIN_PART = { docx: "word/document.xml", xlsx: "xl/workbook.xml", pptx: "ppt/presentation.xml" };

/** Jenis yang dijanjikan ekstensi, atau `null`. */
export const mediaByName = (path) => {
  const ext = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  return Object.hasOwn(EXTENSIONS, ext) ? EXTENSIONS[ext] : null;
};

const at = (data, offset, text) => data.toString("latin1", offset, offset + text.length) === text;

const SIGNATURES = {
  png: (d) => at(d, 0, "\x89PNG\r\n\x1a\n"),
  jpeg: (d) => at(d, 0, "\xff\xd8\xff"),
  gif: (d) => at(d, 0, "GIF87a") || at(d, 0, "GIF89a"),
  webp: (d) => at(d, 0, "RIFF") && at(d, 8, "WEBP"),
  avif: (d) => at(d, 4, "ftyp") && /avi[fs]/.test(d.toString("latin1", 8, Math.min(d.length, d.readUInt32BE(0), 256))),
  // "BM" saja terlalu lemah: empat byte cadangannya harus nol, yang tidak ada di berkas teks.
  bmp: (d) => at(d, 0, "BM") && at(d, 6, "\0\0\0\0"),
  pdf: (d) => at(d, 0, "%PDF-"),
};

// Gambar terurai memakai ~4 byte per piksel di renderer, sekecil apa pun berkasnya: 120 MP ≈ 480 MB.
const MAX_PIXELS = 120e6;

/** Piksel GIF: gabungan logical screen dan tiap frame berikut posisinya, seperti kanvas Chromium. */
function gifPixels(d) {
  let width = d.readUInt16LE(6);
  let height = d.readUInt16LE(8);
  const table = (flags) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  let i = 13 + table(d[10]);
  const skipBlocks = () => {
    while (i < d.length && d[i]) i += d[i] + 1;
    i += 1;
  };
  while (i < d.length) {
    if (d[i] === 0x21) {
      i += 2;
    } else if (d[i] === 0x2c && i + 10 <= d.length) {
      width = Math.max(width, d.readUInt16LE(i + 1) + d.readUInt16LE(i + 5));
      height = Math.max(height, d.readUInt16LE(i + 3) + d.readUInt16LE(i + 7));
      i += 11 + table(d[i + 9]); // 11: descriptor 10 byte + ukuran kode LZW
    } else break;
    skipBlocks();
  }
  return width * height;
}

/** Lebar x tinggi menurut header; 0 bila tidak terbaca (shortcut: header janggal lolos, batas byte tetap berlaku). */
function pixels(media, d) {
  try {
    if (media === "png") return d.readUInt32BE(16) * d.readUInt32BE(20);
    if (media === "gif") return gifPixels(d);
    if (media === "bmp") return d.readUInt32LE(14) === 12 ? d.readUInt16LE(18) * d.readUInt16LE(20) : Math.abs(d.readInt32LE(18) * d.readInt32LE(22));
    if (media === "webp") {
      if (at(d, 12, "VP8X")) return (d.readUIntLE(24, 3) + 1) * (d.readUIntLE(27, 3) + 1);
      if (at(d, 12, "VP8L")) return ((d.readUInt32LE(21) & 0x3fff) + 1) * (((d.readUInt32LE(21) >>> 14) & 0x3fff) + 1);
      return (d.readUInt16LE(26) & 0x3fff) * (d.readUInt16LE(28) & 0x3fff);
    }
    if (media === "jpeg") {
      // Lompati segmen sampai SOF (C0-CF selain DHT, JPG, DAC).
      for (let i = 2; d[i] === 0xff; ) {
        const marker = d[i + 1];
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return d.readUInt16BE(i + 5) * d.readUInt16BE(i + 7);
        i += marker === 0xff ? 1 : marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8) ? 2 : 2 + d.readUInt16BE(i + 2);
      }
    }
    if (media === "avif") {
      let largest = 0;
      for (let i = d.indexOf("ispe"); i >= 0; i = d.indexOf("ispe", i + 4)) largest = Math.max(largest, d.readUInt32BE(i + 8) * d.readUInt32BE(i + 12));
      return largest;
    }
  } catch {
    /* header terpotong */
  }
  return 0;
}

class ExpandsTooMuch extends Error {}

/** Ukuran sesungguhnya satu entri deflate, dihitung sambil dibuang; header zip bisa berbohong. */
function inflatedSize(packed, budget) {
  return new Promise((resolve, reject) => {
    const stream = createInflateRaw();
    let total = 0;
    stream.on("data", (chunk) => {
      total += chunk.length;
      if (total > budget) {
        stream.destroy();
        reject(new ExpandsTooMuch());
      }
    });
    stream.on("end", () => resolve(total));
    stream.on("error", reject);
    stream.end(packed);
  });
}

/** `true` bila extra field Unicode Path (0x7075, dipakai JSZip sebagai nama) membawa nama lain atau melewati extra. */
function renamedByExtra(extra, name) {
  for (let i = 0; i + 4 < extra.length; i += 4 + extra.readUInt16LE(i + 2)) {
    const next = i + 4 + extra.readUInt16LE(i + 2);
    if (extra.readUInt16LE(i) === 0x7075 && (next > extra.length || !extra.subarray(i + 9, next).equals(name))) return true;
  }
  return false;
}

/**
 * Daftar isi zip dibaca dari central directory, sama seperti JSZip dan fflate. Bentuk yang bisa membuat mereka membaca
 * daftar lain (data di depan, zip64, jumlah entri palsu, dua nama untuk satu entri) ditolak. Mengembalikan nama entri; melempar bila rusak.
 */
async function checkZip(data, limits) {
  const end = data.lastIndexOf("PK\x05\x06", data.length - 22, "latin1");
  if (end < 0 || (end >= 20 && at(data, end - 20, "PK\x06\x07"))) throw new Error("zip");
  const count = data.readUInt16LE(end + 10);
  let offset = data.readUInt32LE(end + 16);
  // fflate membaca jumlah entri di end+8, JSZip mengabaikan jumlahnya: keduanya harus sama dengan yang diperiksa di sini.
  if (offset + data.readUInt32LE(end + 12) !== end || data.readUInt16LE(end + 8) !== count) throw new Error("zip");
  if (count > MAX_ZIP_ENTRIES) throw new ExpandsTooMuch();
  const names = new Set();
  let total = 0;
  const parsed = limits.map(() => 0);
  let packed = 0;
  for (let index = 0; index < count; index += 1) {
    if (!at(data, offset, "PK\x01\x02")) throw new Error("zip");
    const method = data.readUInt16LE(offset + 10);
    const packedSize = data.readUInt32LE(offset + 20);
    const nameLength = data.readUInt16LE(offset + 28);
    const local = data.readUInt32LE(offset + 42);
    const rawName = data.subarray(offset + 46, offset + 46 + nameLength);
    const extra = data.subarray(offset + 46 + nameLength, offset + 46 + nameLength + data.readUInt16LE(offset + 30));
    const name = rawName.toString("utf8");
    names.add(name);
    // JSZip merapikan "." dan "..", dan bisa membaca UTF-8 tidak sah (di sini U+FFFD) sebagai nama lain.
    if (/(^|\/)\.\.?(\/|$)|\/\/|\uFFFD/.test(name)) throw new Error("zip");
    if (!at(data, local, "PK\x03\x04")) throw new Error("zip");
    const localNameLength = data.readUInt16LE(local + 26);
    const start = local + 30 + localNameLength + data.readUInt16LE(local + 28);
    // Entri yang bertumpuk membuat data yang sama dikembangkan berulang kali.
    packed += packedSize;
    if (start + packedSize > data.length || packed > data.length || (method !== 0 && method !== 8)) throw new Error("zip");
    // JSZip memakai nama di local header atau di extra field, bukan yang dibatasi di sini.
    if (!data.subarray(local + 30, local + 30 + localNameLength).equals(rawName) || renamedByExtra(extra, rawName)) throw new Error("zip");
    const declared = data.readUInt32LE(offset + 24);
    // Pengurai bisa memesan memori sebesar ukuran yang ditulis, jadi yang terbesar dari keduanya yang dihitung.
    const actual = method === 0 ? packedSize : await inflatedSize(data.subarray(start, start + packedSize), MAX_ZIP_EXPANDED - total);
    const size = Math.max(declared, actual);
    total += size;
    for (const [i, [limit, part]] of limits.entries()) if (part.test(name) && (parsed[i] += size) > limit) throw new ExpandsTooMuch();
    if (total > MAX_ZIP_EXPANDED) throw new ExpandsTooMuch();
    offset += 46 + nameLength + data.readUInt16LE(offset + 30) + data.readUInt16LE(offset + 32);
  }
  if (offset !== end) throw new Error("zip");
  return names;
}

/** Zip Office bertanda tangan digital atau membawa proyek VBA (dari nama entri). Zip rusak melempar. */
export async function hasSignatureOrMacro(data) {
  const names = await checkZip(data, [Infinity, /(?!)/]);
  return [...names].some((name) => /^_xmlsignatures\/|(^|\/)vbaProject[^/]*\.bin$/i.test(name));
}

/** `"ok"`, `"mismatch"` (isi bukan jenis yang dijanjikan ekstensi, atau rusak), atau `"expands_too_much"`. */
export async function checkMedia(media, data) {
  try {
    if (!MAIN_PART[media]) {
      if (!SIGNATURES[media](data)) return "mismatch";
      return pixels(media, data) > MAX_PIXELS ? "expands_too_much" : "ok";
    }
    if (!at(data, 0, "PK\x03\x04")) return "mismatch";
    return (await checkZip(data, MAX_PARSED[media])).has(MAIN_PART[media]) ? "ok" : "mismatch";
  } catch (error) {
    return error instanceof ExpandsTooMuch ? "expands_too_much" : "mismatch";
  }
}
