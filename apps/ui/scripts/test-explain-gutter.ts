import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CARD_FULL_AT,
  LINE_FULL_AT,
  compactKeys,
  fitCards,
  gutterGeometry,
  layoutCards,
  matchNoteToBlock,
  normalizeForMatch,
  pickCardIds,
  requiredShift,
  visibility,
  stageOf,
} from "../src/lib/explain-gutter.ts";

await test("normalizeForMatch membuang tanda baca dan menyamakan huruf", () => {
  assert.equal(normalizeForMatch("**Rumus** kecepatan, `v = s/t`!"), "rumus kecepatan v s t");
  assert.equal(normalizeForMatch("  Énergi—Kinetik  "), "énergi kinetik");
  assert.equal(normalizeForMatch(""), "");
});

await test("matchNoteToBlock memilih blok yang memuat kutipan, terdekat dengan blockIndex", () => {
  const blocks = [
    "Pendahuluan singkat tentang topik ini",
    "Rumus kecepatan rata-rata dihitung dari total jarak dibagi total waktu",
    "Contoh lain",
    "Rumus kecepatan rata-rata dihitung dari total jarak dibagi total waktu (ulang)",
  ];
  const note = { anchorQuote: "Rumus kecepatan rata-rata dihitung dari total jarak dibagi", blockIndex: 3 };
  assert.equal(matchNoteToBlock(note, blocks), 3);
  assert.equal(matchNoteToBlock({ ...note, blockIndex: 0 }, blocks), 1);
});

await test("matchNoteToBlock tetap cocok ketika blok diawali teks tambahan (header kode)", () => {
  const blocks = ["python Salin def hitung(x): return x * 2 print(hitung(3))"];
  assert.equal(matchNoteToBlock({ anchorQuote: "def hitung(x): return x * 2 print(hitung(3))", blockIndex: 0 }, blocks), 0);
});

await test("matchNoteToBlock mundur ke kutipan lebih pendek bila awal blok berbeda (rumus)", () => {
  const blocks = ["E mc 2 energi massa setara sesuai relativitas khusus Einstein"];
  const note = { anchorQuote: "energi massa setara sesuai relativitas khusus Einstein tahun 1905 dan seterusnya", blockIndex: 0 };
  assert.equal(matchNoteToBlock(note, blocks), 0);
});

await test("matchNoteToBlock mengembalikan -1 tanpa kecocokan atau kutipan kosong/terlalu pendek", () => {
  assert.equal(matchNoteToBlock({ anchorQuote: "tidak ada di mana pun dalam blok", blockIndex: 0 }, ["blok lain sama sekali"]), -1);
  assert.equal(matchNoteToBlock({ anchorQuote: "  ", blockIndex: 0 }, ["x"]), -1);
  assert.equal(matchNoteToBlock({ anchorQuote: "ab", blockIndex: 0 }, ["ab cd"]), -1);
  assert.equal(matchNoteToBlock({ anchorQuote: "ada kutipan", blockIndex: 0 }, []), -1);
});

await test("matchNoteToBlock mengabaikan nomor daftar dan nama bahasa fence di awal kutipan (kasus nyata)", () => {
  const blocks = ["Intro pendek tentang proses", "Fiksasi Karbon: Molekul CO₂ diikat oleh enzim Rubisco ke dalam senyawa organik", "Salin Cahaya Matahari │ Reaksi Terang ───► Siklus Calvin"];
  assert.equal(matchNoteToBlock({ anchorQuote: "1. Fiksasi Karbon: Molekul CO₂ diikat oleh enzim Rubisco ke", blockIndex: 6 }, blocks), 1);
  assert.equal(matchNoteToBlock({ anchorQuote: "text Cahaya Matahari │ ▼ ┌──┐ │ Reaksi Terang│─────►│", blockIndex: 8 }, blocks), 2);
});

await test("visibility: zona terang melebar ke atas, memudar baru mendekati tepi layar", () => {
  // viewport 0..1000, tengah 500: plateau dari 110 (39% di atas tengah) sampai 590 (9% di bawah tengah)
  for (const y of [110, 200, 350, 500, 590]) assert.equal(visibility(y, 0, 1000), 1, `y=${y}`);
  assert.equal(visibility(0, 0, 1000), 0); // tepi atas
  assert.equal(visibility(1000, 0, 1000), 0); // tepi bawah
  assert.equal(visibility(-50, 0, 1000), 0);
  assert.equal(visibility(2000, 0, 1000), 0);
  assert.equal(visibility(10, 0, 0), 0);
  // di luar plateau turun linear dan monoton menuju tepi
  assert.ok(visibility(80, 0, 1000) < 1 && visibility(80, 0, 1000) > visibility(40, 0, 1000));
  assert.ok(visibility(700, 0, 1000) < 1 && visibility(700, 0, 1000) > visibility(900, 0, 1000));
  // kartu masih tampil penuh jauh dari tengah ke atas (area baru), tetapi tidak di bawah sejauh itu
  assert.ok(stageOf(visibility(150, 0, 1000)).card === 1);
  assert.ok(stageOf(visibility(850, 0, 1000)).card < 1);
});

await test("stageOf: garis dulu, kartu menyusul", () => {
  assert.deepEqual(stageOf(0), { line: 0, card: 0 });
  assert.equal(stageOf(LINE_FULL_AT).line, 1);
  assert.equal(stageOf(LINE_FULL_AT).card, 0);
  assert.equal(stageOf(CARD_FULL_AT).card, 1);
  const mid = stageOf((LINE_FULL_AT + CARD_FULL_AT) / 2);
  assert.equal(mid.line, 1);
  assert.ok(mid.card > 0 && mid.card < 1);
  assert.equal(stageOf(1).card, 1);
});

await test("pickCardIds mengambil tiga progres tertinggi di atas ambang", () => {
  const picked = pickCardIds([
    { id: "a", progress: 0.9 },
    { id: "b", progress: 0.5 },
    { id: "c", progress: 0.7 },
    { id: "d", progress: 0.6 },
    { id: "e", progress: 0.3 },
  ]);
  assert.deepEqual([...picked].sort(), ["a", "c", "d"]);
  assert.equal(pickCardIds([{ id: "x", progress: LINE_FULL_AT }]).size, 0);
  // sama-sama terang: yang lebih dekat ke tengah layar didahulukan
  const tie = pickCardIds(
    [
      { id: "jauh", progress: 1, distance: 0.3 },
      { id: "dekat", progress: 1, distance: 0.05 },
      { id: "sedang", progress: 1, distance: 0.15 },
    ],
    2,
  );
  assert.deepEqual([...tie].sort(), ["dekat", "sedang"]);
});

await test("layoutCards mencegah tumpang tindih dan menjaga batas bawah", () => {
  const tops = layoutCards(
    [
      { id: "a", desiredTop: 100, height: 100 },
      { id: "b", desiredTop: 120, height: 100 },
      { id: "c", desiredTop: 500, height: 100 },
    ],
    0,
    1000,
  );
  assert.equal(tops.get("a"), 100);
  assert.equal(tops.get("b"), 212);
  assert.equal(tops.get("c"), 500);
  const crowded = layoutCards(
    [
      { id: "a", desiredTop: 850, height: 100 },
      { id: "b", desiredTop: 860, height: 100 },
    ],
    0,
    1000,
  );
  assert.equal(crowded.get("b"), 900);
  assert.equal(crowded.get("a"), 788);
  assert.equal(layoutCards([], 0, 100).size, 0);
});

const overlaps = (tops: Map<string, number>, heights: Record<string, number>, gap = 12) => {
  const sorted = [...tops.entries()].sort((a, b) => a[1] - b[1]);
  return sorted.some(([id, top], index) => index > 0 && sorted[index - 1][1] + heights[sorted[index - 1][0]] + gap > top + 0.001 && id !== "");
};

await test("fitCards: kartu tidak pernah saling timpa; yang tidak muat ditolak menurut prioritas", () => {
  const heights = { a: 250, b: 270, c: 120 };
  // ruang 16..550 = 534: a (250) + b (270) + jarak 12 = 532 muat; c ikut tidak muat
  const fits = fitCards(
    [
      { id: "a", desiredTop: 400, height: 250 },
      { id: "b", desiredTop: 410, height: 270 },
      { id: "c", desiredTop: 420, height: 120 },
    ],
    16,
    550,
  );
  assert.deepEqual([...fits.keys()].sort(), ["a", "b"]);
  assert.equal(overlaps(fits, heights), false);
  // tidak muat berdua: prioritas pertama menang, kedua ditolak (bukan menimpa)
  const tight = fitCards(
    [
      { id: "a", desiredTop: 100, height: 250 },
      { id: "b", desiredTop: 100, height: 270 },
    ],
    16,
    400,
  );
  assert.deepEqual([...tight.keys()], ["a"]);
  // kartu pendek berprioritas rendah tetap masuk bila masih muat
  const mixed = fitCards(
    [
      { id: "a", desiredTop: 100, height: 250 },
      { id: "b", desiredTop: 100, height: 270 },
      { id: "c", desiredTop: 100, height: 80 },
    ],
    16,
    400,
  );
  assert.deepEqual([...mixed.keys()].sort(), ["a", "c"]);
  assert.equal(overlaps(mixed, heights), false);
  // di dalam batas ruang
  for (const [id, top] of mixed) assert.ok(top >= 16 && top + ({ a: 250, c: 80 } as Record<string, number>)[id] <= 400);
  assert.equal(fitCards([], 0, 100).size, 0);
});

await test("fitCards: hasil tidak berubah untuk kasus yang muat dan menyamai layoutCards", () => {
  const items = [
    { id: "a", desiredTop: 100, height: 100 },
    { id: "b", desiredTop: 120, height: 100 },
    { id: "c", desiredTop: 500, height: 100 },
  ];
  assert.deepEqual([...fitCards(items, 0, 1000)], [...layoutCards(items, 0, 1000)]);
});

await test("compactKeys: blok dengan dua catatan atau lebih memakai kartu ringkas", () => {
  const blockA = {};
  const blockB = {};
  const compact = compactKeys([
    { key: "n1", block: blockA },
    { key: "n2", block: blockA },
    { key: "n3", block: blockB },
  ]);
  assert.deepEqual([...compact].sort(), ["n1", "n2"]);
  assert.equal(compactKeys([]).size, 0);
});

await test("gutterGeometry hanya bila ruang kanan cukup lebar", () => {
  assert.equal(gutterGeometry(1000, 900), null);
  const wide = gutterGeometry(1600, 1100);
  assert.ok(wide);
  assert.equal(wide.left, 1124);
  assert.equal(wide.width, 320);
  assert.equal(gutterGeometry(1450, 1000)?.width, 320);
  assert.equal(gutterGeometry(1300, 1000)?.width, 252); // 300 - 48: kartu menyempit mengikuti ruang
  assert.equal(gutterGeometry(1280, 1000), null); // 232 < 240
});

await test("requiredShift menggeser kolom hanya sebesar kekurangan ruang dan dibatasi sisa ruang kiri", () => {
  // lebar 1280, kolom alami 256..1024 -> ruang kanan 256 < 368 => geser 112
  assert.equal(requiredShift(0, 1280, 256, 1024), 112);
  assert.equal(requiredShift(0, 1600, 416, 1184), 0); // ruang kanan 416 >= 368
  assert.equal(requiredShift(0, 1000, 40, 808), 24); // sisa kiri 40-16 membatasi
  assert.equal(requiredShift(0, 1000, 10, 778), 0); // tidak ada ruang kiri
});
