/**
 * Mode Explain (14b.5a): mencocokkan catatan dengan blok DOM jawaban. Catatan tampil sebagai penanda sebaris dan popover
 * (`ChatExplainMarkers`); geometri gutter dan pergeseran kolom chat sudah dihapus. Tanpa React/DOM agar bisa diuji langsung.
 */

import type { ExplainNote } from "./explain-notes.ts";

/** Teks → kata huruf/angka huruf kecil dipisah satu spasi (menyamakan sisi backend yang membuang markdown). */
export function normalizeForMatch(text: string): string {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(" ");
}

/** Regex longgar untuk frasa jangkar: delapan kata pertama, spasi/tanda baca bebas di antaranya. Null bila terlalu pendek. */
export function phrasePattern(quote: string): RegExp | null {
  const words = (quote.match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 8);
  if (words.join(" ").length < 8) return null;
  // Kata hanya huruf/angka, jadi tidak perlu meloloskan karakter khusus regex.
  return new RegExp(words.join("[^\\p{L}\\p{N}]+"), "iu");
}

const NEEDLE_LENGTHS = [48, 24, 12];

/**
 * Indeks blok DOM yang cocok dengan `note`, atau -1. Mencoba kutipan panjang dulu lalu memendek (rumus KaTeX dan
 * header blok kode mengubah awal teks); bila beberapa blok cocok, dipilih yang indeksnya paling dekat dengan `blockIndex`.
 */
export function matchNoteToBlock(note: Pick<ExplainNote, "anchorQuote" | "blockIndex">, blockTexts: string[]): number {
  const full = normalizeForMatch(note.anchorQuote);
  if (!full) return -1;
  const haystacks = blockTexts.map(normalizeForMatch);
  // Penanda yang tidak ada di teks DOM (nomor daftar "1.", nama bahasa fence "text"): coba juga tanpa kata pertama.
  const variants = [full, full.split(" ").slice(1).join(" ")].filter((variant) => variant.length >= 12);
  for (const length of NEEDLE_LENGTHS) {
    for (const quote of variants) {
      if (quote.length < Math.min(length, 12)) continue;
      const needle = quote.slice(0, length).trim();
      if (needle.length < 12) continue;
      const hits: number[] = [];
      haystacks.forEach((text, index) => {
        if (text.includes(needle)) hits.push(index);
      });
      if (hits.length === 0) continue;
      return hits.reduce((best, index) =>
        Math.abs(index - note.blockIndex) < Math.abs(best - note.blockIndex) ? index : best,
      );
    }
  }
  return -1;
}
