import assert from "node:assert/strict";
import { test } from "node:test";
import { matchNoteToBlock, normalizeForMatch } from "../src/lib/explain-anchor.ts";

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
