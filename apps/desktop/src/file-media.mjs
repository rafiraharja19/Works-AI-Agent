// Byte mana yang boleh sampai ke UI untuk tab pratinjau (34.18b-2): jenis ditentukan dari ekstensi DAN isi, dan berkas
// Office (zip) diurai di sini dulu supaya zip bom tidak pernah sampai ke pengurai di renderer.
import { createInflateRaw } from "node:zlib";

const MB = 1024 * 1024;
/** Lihat ukuran waktu dan memori di docs/status/fase-34-18b-2-gambar-pdf-office.md. */
export const MEDIA_LIMITS = { png: 50 * MB, jpeg: 50 * MB, gif: 50 * MB, webp: 50 * MB, avif: 50 * MB, bmp: 50 * MB, pdf: 50 * MB, docx: 25 * MB, xlsx: 25 * MB, pptx: 25 * MB };
export const MAX_ZIP_EXPANDED = 200 * MB;
const MAX_ZIP_ENTRIES = 5000;
// XML yang diurai renderer di utas utama, dijumlahkan per jenis: di atas ini jendela beku lebih dari ~1 detik.
// shortcut: bagian yang diberi nama lain lolos (hanya beku, batas zip bom tetap berlaku); kalau perlu baca .rels, atau urai di worker.
const MAX_PARSED = {
  docx: [2 * MB, /^word\/document\.xml$/i],
  xlsx: [6 * MB, /^xl\/(worksheets\/[^/]+|sharedStrings)\.xml$/i],
  pptx: [2 * MB, /^ppt\/slides\/slide\d+\.xml$/i],
};

const EXTENSIONS = { png: "png", jpg: "jpeg", jpeg: "jpeg", gif: "gif", webp: "webp", avif: "avif", bmp: "bmp", pdf: "pdf", docx: "docx", xlsx: "xlsx", pptx: "pptx" };
const MAIN_PART = { docx: "word/document.xml", xlsx: "xl/workbook.xml", pptx: "ppt/presentation.xml" };

/** Jenis yang dijanjikan ekstensi, atau `null`. */
export const mediaByName = (path) => EXTENSIONS[path.slice(path.lastIndexOf(".") + 1).toLowerCase()] ?? null;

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

/** Lebar x tinggi menurut header; 0 bila tidak terbaca (shortcut: header janggal lolos, batas byte tetap berlaku). */
function pixels(media, d) {
  try {
    if (media === "png") return d.readUInt32BE(16) * d.readUInt32BE(20);
    if (media === "gif") return d.readUInt16LE(6) * d.readUInt16LE(8);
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

/**
 * Daftar isi zip dibaca dari central directory, sama seperti JSZip dan fflate. Bentuk yang bisa membuat mereka membaca
 * daftar lain (data di depan, zip64) ditolak. Mengembalikan nama entri; melempar bila rusak.
 */
async function checkZip(data, [parsedLimit, parsedPart]) {
  const end = data.lastIndexOf("PK\x05\x06", data.length - 22, "latin1");
  if (end < 0 || (end >= 20 && at(data, end - 20, "PK\x06\x07"))) throw new Error("zip");
  const count = data.readUInt16LE(end + 10);
  let offset = data.readUInt32LE(end + 16);
  if (offset + data.readUInt32LE(end + 12) !== end) throw new Error("zip");
  if (count > MAX_ZIP_ENTRIES) throw new ExpandsTooMuch();
  const names = new Set();
  let total = 0;
  let parsed = 0;
  for (let index = 0; index < count; index += 1) {
    if (!at(data, offset, "PK\x01\x02")) throw new Error("zip");
    const method = data.readUInt16LE(offset + 10);
    const packedSize = data.readUInt32LE(offset + 20);
    const nameLength = data.readUInt16LE(offset + 28);
    const local = data.readUInt32LE(offset + 42);
    const name = data.toString("utf8", offset + 46, offset + 46 + nameLength);
    names.add(name);
    if (!at(data, local, "PK\x03\x04")) throw new Error("zip");
    const start = local + 30 + data.readUInt16LE(local + 26) + data.readUInt16LE(local + 28);
    if (start + packedSize > data.length || (method !== 0 && method !== 8)) throw new Error("zip");
    const declared = data.readUInt32LE(offset + 24);
    // Pengurai bisa memesan memori sebesar ukuran yang ditulis, jadi yang terbesar dari keduanya yang dihitung.
    const actual = method === 0 ? packedSize : await inflatedSize(data.subarray(start, start + packedSize), MAX_ZIP_EXPANDED - total);
    const size = Math.max(declared, actual);
    total += size;
    if (parsedPart.test(name)) parsed += size;
    if (total > MAX_ZIP_EXPANDED || parsed > parsedLimit) throw new ExpandsTooMuch();
    offset += 46 + nameLength + data.readUInt16LE(offset + 30) + data.readUInt16LE(offset + 32);
  }
  return names;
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
