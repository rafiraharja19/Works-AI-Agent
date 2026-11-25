import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 14.5-d: teks UI berbahasa Inggris (works-design.md §10 dan Lampiran A A9). Memindai literal string di apps/ui/src (komentar diabaikan)
 * untuk kata Indonesia umum. Komentar kode dan nama test boleh tetap Indonesia.
 */
const SRC = join(import.meta.dirname, "..");
const WORDS =
  /\b(gagal|tidak|berhasil|disimpan|urungkan|sedang|dapat|bisa|atau|yang|untuk|dengan|harus|kosong|rusak|memuat|ditemukan|tersedia|dari|pada|jawaban|ekspresi|ditampilkan|simpan|hapus|buka|tutup|coba|kompres|berikut|belum|sudah|terlalu|bukan|ganda|melingkar|terisi|mengompres|mencari|mengoptimalkan|dioptimalkan|dikecilkan|dipertahankan|terbaik|kualitas|halaman|banyak|ukuran|hanya|boleh|berisi|ketergantungan|persamaan|skenario|variabel|angka|deret|siap|hasil|anda)\b/i;

function sourceFiles(dir = SRC): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

/** Isi literal string '..', "..", `..` (bagian ${...} dibuang); komentar dilewati. */
export function stringLiterals(source: string): { text: string; line: number }[] {
  const out: { text: string; line: number }[] = [];
  let i = 0;
  while (i < source.length) {
    const c = source[i];
    const next = source[i + 1];
    if (c === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i += 1;
      continue;
    }
    if (c === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      i = end < 0 ? source.length : end + 2;
      continue;
    }
    if (c === "'" || c === '"' || c === "`") {
      let j = i + 1;
      let text = "";
      let depth = 0;
      while (j < source.length) {
        const d = source[j];
        if (d === "\\") {
          text += source[j + 1] ?? "";
          j += 2;
          continue;
        }
        if (c === "`" && d === "$" && source[j + 1] === "{") {
          depth += 1;
          j += 2;
          continue;
        }
        if (depth > 0) {
          if (d === "}") depth -= 1;
          j += 1;
          continue;
        }
        if (d === c) break;
        if (d === "\n" && c !== "`") break;
        text += d;
        j += 1;
      }
      out.push({ text, line: source.slice(0, i).split("\n").length });
      i = j + 1;
      continue;
    }
    i += 1;
  }
  return out;
}

/** Pemindai ini bukan parser: regex literal yang mengandung kutip memicu literal "palsu" yang panjang atau berisi kode. */
const looksLikeCode = (text: string) => /=>|\bfunction\b|\bconst\b|[;{}]\s*\n|\n\s*\* /.test(text); // pola terakhir: sisa blok komentar

describe("14.5-d: teks UI berbahasa Inggris", () => {
  it("tidak ada literal string berkata Indonesia di apps/ui/src", () => {
    const hits: string[] = [];
    for (const file of sourceFiles()) {
      for (const literal of stringLiterals(readFileSync(file, "utf8"))) {
        if (looksLikeCode(literal.text) || !WORDS.test(literal.text)) continue;
        hits.push(`${relative(SRC, file).replace(/\\/g, "/")}:${literal.line}: ${literal.text.slice(0, 80)}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it("pemindai mengenali string Indonesia dan mengabaikan komentar", () => {
    const sample = ['// pesan: tidak valid', 'const a = "File kosong";', "const b = `Gagal ${x}`;", '/* tidak */ const c = "ok";'].join("\n");
    expect(stringLiterals(sample).filter((literal) => WORDS.test(literal.text)).map((literal) => literal.text)).toEqual(["File kosong", "Gagal "]);
  });
});
