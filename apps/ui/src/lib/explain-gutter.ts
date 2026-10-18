/**
 * Geometri murni Mode Explain (Phase 306): mencocokkan catatan dengan blok DOM, progres kemunculan saat scroll,
 * dan penataan kartu agar tidak bertumpuk. Tanpa React/DOM agar bisa diuji langsung.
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

/** Garis penuh pada visibilitas 0.5; kartu memudar masuk dari 0.5 sampai 1 (zona terang penuh). */
export const LINE_FULL_AT = 0.5;
export const CARD_FULL_AT = 1;
export const MAX_VISIBLE_CARDS = 3;

/** Zona terang 100% (pecahan tinggi viewport relatif tengah): 39% ke atas, 9% ke bawah; di luarnya memudar sampai tepi layar. */
export const PLATEAU_ABOVE = 0.39;
export const PLATEAU_BELOW = 0.09;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/**
 * Visibilitas 0..1 untuk titik jangkar blok: 1 di zona terang (tengah, melebar ke atas), turun linear ke 0 tepat di tepi
 * atas/bawah viewport. Di luar viewport = 0.
 */
export function visibility(anchorY: number, viewportTop: number, viewportHeight: number): number {
  if (viewportHeight <= 0) return 0;
  const offset = (anchorY - (viewportTop + viewportHeight / 2)) / viewportHeight; // negatif = di atas tengah
  if (offset < 0) {
    const above = -offset;
    return above <= PLATEAU_ABOVE ? 1 : clamp01(1 - (above - PLATEAU_ABOVE) / (0.5 - PLATEAU_ABOVE));
  }
  return offset <= PLATEAU_BELOW ? 1 : clamp01(1 - (offset - PLATEAU_BELOW) / (0.5 - PLATEAU_BELOW));
}

/** Garis memanjang sampai penuh di v=LINE_FULL_AT; kartu memudar masuk antara LINE_FULL_AT dan CARD_FULL_AT. */
export function stageOf(visible: number): { line: number; card: number } {
  return {
    line: clamp01(visible / LINE_FULL_AT),
    card: clamp01((visible - LINE_FULL_AT) / (CARD_FULL_AT - LINE_FULL_AT)),
  };
}

/**
 * id catatan yang boleh menampilkan kartu: yang kartunya sudah mulai terlihat (visibilitas > LINE_FULL_AT), diurutkan menurut
 * visibilitas lalu kedekatan ke tengah layar (`distance`), maksimum `max`.
 */
export function pickCardIds(
  items: Array<{ id: string; progress: number; distance?: number }>,
  max = MAX_VISIBLE_CARDS,
): Set<string> {
  return new Set(
    items
      .filter((item) => item.progress > LINE_FULL_AT)
      .sort((a, b) => b.progress - a.progress || (a.distance ?? 0) - (b.distance ?? 0))
      .slice(0, max)
      .map((item) => item.id),
  );
}

/**
 * Posisi atas kartu agar tidak bertumpuk: urut menurut y yang diinginkan, geser ke bawah bila menabrak kartu di atasnya,
 * lalu tarik naik bila melewati `maxBottom` (tetap tidak menabrak).
 */
export function layoutCards(
  items: Array<{ id: string; desiredTop: number; height: number }>,
  minTop: number,
  maxBottom: number,
  gap = 12,
): Map<string, number> {
  const sorted = [...items].sort((a, b) => a.desiredTop - b.desiredTop);
  const tops: number[] = [];
  let cursor = minTop;
  for (const item of sorted) {
    const top = Math.max(item.desiredTop, cursor);
    tops.push(top);
    cursor = top + item.height + gap;
  }
  let limit = maxBottom;
  for (let index = sorted.length - 1; index >= 0; index -= 1) {
    const bottom = tops[index] + sorted[index].height;
    if (bottom > limit) tops[index] = Math.max(minTop, limit - sorted[index].height);
    limit = tops[index] - gap;
  }
  return new Map(sorted.map((item, index) => [item.id, tops[index]]));
}

/**
 * Menjamin kartu TIDAK PERNAH saling timpa: kandidat (urut prioritas, yang terpenting dulu) dimasukkan satu per satu hanya bila
 * total tinggi + jarak masih muat di [minTop, maxBottom]; yang tidak muat dilewati (garisnya tetap tampil, kartunya tidak).
 * Kartu yang diterima ditata `layoutCards`, yang pasti non-overlap bila himpunannya muat.
 */
export function fitCards(
  items: Array<{ id: string; desiredTop: number; height: number }>,
  minTop: number,
  maxBottom: number,
  gap = 12,
): Map<string, number> {
  const space = maxBottom - minTop;
  const accepted: typeof items = [];
  let used = 0;
  for (const item of items) {
    const needed = used + item.height + (accepted.length > 0 ? gap : 0);
    if (needed > space) continue;
    accepted.push(item);
    used = needed;
  }
  return layoutCards(accepted, minTop, maxBottom, gap);
}

/**
 * Catatan yang berbagi SATU blok jangkar (mis. dua butir satu daftar) dihitung per blok; blok dengan >= 2 catatan memakai kartu
 * ringkas agar tidak saling berdesakan. `blocks` berisi pengenal blok tiap catatan (apa pun, sama = satu blok).
 */
export function compactKeys(items: Array<{ key: string; block: unknown }>): Set<string> {
  const counts = new Map<unknown, number>();
  for (const item of items) counts.set(item.block, (counts.get(item.block) ?? 0) + 1);
  return new Set(items.filter((item) => (counts.get(item.block) ?? 0) >= 2).map((item) => item.key));
}

/** Ruang kosong di kanan kolom konten (px); gutter hanya dipakai bila cukup lebar untuk kartu. */
export const MIN_GUTTER_WIDTH = 240;
export const MAX_CARD_WIDTH = 320;
export const GUTTER_PADDING = 24;

/** Ruang kanan ideal (kartu penuh + dua padding). Bila kurang, kolom chat digeser ke kiri sebesar selisihnya. */
export const DESIRED_FREE_WIDTH = MAX_CARD_WIDTH + GUTTER_PADDING * 2;
const COLUMN_SIDE_MARGIN = 16;

/**
 * Pergeseran (px, ke kiri) kolom chat agar kartu muat. Dihitung dari posisi ALAMI (tanpa pergeseran saat ini) sehingga
 * stabil. Dibatasi sisa ruang kiri; hasil 0 bila ruang sudah cukup.
 */
export function requiredShift(overlayLeft: number, overlayRight: number, naturalLeft: number, naturalRight: number): number {
  const wanted = Math.max(0, DESIRED_FREE_WIDTH - (overlayRight - naturalRight));
  const allowed = Math.max(0, naturalLeft - overlayLeft - COLUMN_SIDE_MARGIN);
  return Math.round(Math.min(wanted, allowed));
}

export function gutterGeometry(containerRight: number, columnRight: number): { left: number; width: number } | null {
  const free = containerRight - columnRight - GUTTER_PADDING * 2;
  if (free < MIN_GUTTER_WIDTH) return null;
  return { left: columnRight + GUTTER_PADDING, width: Math.min(MAX_CARD_WIDTH, free) };
}
