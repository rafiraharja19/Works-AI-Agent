/**
 * Mode Explain (14b.5a): mencocokkan catatan dengan blok DOM jawaban. Catatan tampil sebagai penanda sebaris dan popover
 * (`ChatExplainMarkers`); geometri gutter dan pergeseran kolom chat sudah dihapus. Tanpa React/DOM agar bisa diuji langsung.
 */

import type { ExplainNote } from "./explain-notes.ts";

/** Teks → kata huruf/angka huruf kecil dipisah satu spasi (menyamakan sisi backend yang membuang markdown). */
export function normalizeForMatch(text: string): string {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(" ");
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

/**
 * Range teks frasa `anchorQuote` di dalam `block` (untuk CSS Highlight API), atau null bila tidak ketemu. Pencocokan per kata
 * (huruf/angka, tanpa kapital) pada teks DOM, sehingga markup sebaris (tebal, tautan, kode) tidak menghalangi.
 */
export function findPhraseRange(block: Element, anchorQuote: string): Range | null {
  const words = normalizeForMatch(anchorQuote).split(" ").filter(Boolean);
  if (words.length === 0) return null;
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const nodes: { node: Text; start: number }[] = [];
  let text = "";
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    nodes.push({ node: node as Text, start: text.length });
    text += node.textContent ?? "";
    text += "\u0000"; // pemisah agar kata di dua simpul tidak menyatu
  }
  const tokens = [...text.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({ word: m[0].toLowerCase(), start: m.index!, end: m.index! + m[0].length }));
  // Penanda yang tidak ada di DOM (nomor daftar, nama bahasa fence): coba juga tanpa kata pertama.
  for (const variant of [words, words.slice(1)]) {
    if (variant.length === 0 || variant.join(" ").length < 8) continue;
    for (let i = 0; i + variant.length <= tokens.length; i++) {
      if (!variant.every((word, k) => tokens[i + k]!.word === word)) continue;
      const locate = (offset: number, atEnd: boolean) => {
        const found = [...nodes].reverse().find((n) => n.start <= offset - (atEnd ? 1 : 0));
        return found ? { node: found.node, offset: offset - found.start } : null;
      };
      const from = locate(tokens[i]!.start, false);
      const to = locate(tokens[i + variant.length - 1]!.end, true);
      if (!from || !to) return null;
      const range = document.createRange();
      range.setStart(from.node, from.offset);
      range.setEnd(to.node, to.offset);
      return range;
    }
  }
  return null;
}
