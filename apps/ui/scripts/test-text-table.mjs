import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../src/lib/text-table.ts", import.meta.url))],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const url = `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`;
const { parseTextTable, toMarkdownTable, convertTextTables } = await import(url);

const fence = (body, lang = "text") => "```" + lang + "\n" + body + "\n```";
const asTable = (body) => {
  const t = parseTextTable(body);
  return t ? toMarkdownTable(t) : null;
};

// ---------- POSITIF: bentuk nyata dari jawaban model ----------
const bungaA = [
  "Tahun | Bunga Tunggal (Rp) | Bunga Majemuk (Rp)",
  "------+--------------------+-------------------",
  "  1   |      100.000       |      100.000",
  "  2   |      100.000       |      110.000",
  "  3   |      100.000       |      121.000",
  "------+--------------------+-------------------",
  "Total |      300.000       |      331.000",
].join("\n");
assert.equal(
  asTable(bungaA),
  [
    "| Tahun | Bunga Tunggal (Rp) | Bunga Majemuk (Rp) |",
    "| --- | ---: | ---: |",
    "| 1 | 100.000 | 100.000 |",
    "| 2 | 100.000 | 110.000 |",
    "| 3 | 100.000 | 121.000 |",
    "| Total | 300.000 | 331.000 |",
  ].join("\n"),
  "bunga A (dengan garis pemisah tengah dan baris Total)",
);

const bungaB = [
  "Tahun | Bunga Tunggal | Bunga Majemuk",
  "------+---------------+--------------",
  "  0   | Rp1.000.000   | Rp1.000.000",
  "  1   | Rp1.100.000   | Rp1.100.000",
  "  2   | Rp1.200.000   | Rp1.210.000",
].join("\n");
const tB = parseTextTable(bungaB);
assert.deepEqual(tB.numeric, [true, true, true], "kolom Rp dan tahun = numerik");
assert.equal(tB.rows.length, 3);

const bungaC = bungaB.replace(/Rp1/g, "Rp 1");
assert.ok(parseTextTable(bungaC), "format 'Rp 1.000.000' tetap tabel");

const grid = [
  "+-------+--------+",
  "| Nama  | Nilai  |",
  "+-------+--------+",
  "| A     | 10     |",
  "| B     | 20     |",
  "+-------+--------+",
].join("\n");
assert.equal(
  asTable(grid),
  ["| Nama | Nilai |", "| --- | ---: |", "| A | 10 |", "| B | 20 |"].join("\n"),
  "gaya grid/psql",
);

const mdInFence = [
  "| Item | Harga |",
  "|------|-------|",
  "| Buku | 10.000 |",
  "| Pena | 5.000 |",
].join("\n");
assert.equal(
  asTable(mdInFence),
  ["| Item | Harga |", "| --- | ---: |", "| Buku | 10.000 |", "| Pena | 5.000 |"].join("\n"),
);

assert.ok(parseTextTable("a | b\n--- | ---\n1 | 2"), "tabel satu baris data");

// ---------- NEGATIF: diagram dan teks lain TIDAK boleh berubah ----------
const negatives = {
  tree: ["          [ 20 | 40 ]", "         /     |     \\", "   [10|15]  [25|30]  [50|60]"].join(
    "\n",
  ),
  treeConnectors: ["   [10 | 20]", "   +----+----+", "   |         |", "[3|7]    [25|30]"].join(
    "\n",
  ),
  messageFlow: [
    "1. Browser   --> Server    : kirim login",
    "2. Server    --> Database  : cek user",
    "3. Database  --> Server    : data user",
  ].join("\n"),
  stackedBoxes: [
    "+------------------+",
    "|   Presentation   |",
    "+------------------+",
    "          |",
    "+------------------+",
    "|    Application   |",
    "+------------------+",
  ].join("\n"),
  split: [
    "Gaji Rp10.000.000",
    "   |",
    "   +--> 50% Kebutuhan   Rp5.000.000",
    "   +--> 30% Keinginan   Rp3.000.000",
  ].join("\n"),
  logWithPipes: ["ERROR | db | gagal konek", "INFO | api | ok", "WARN | cache | miss"].join("\n"),
  brackets: ["Kolom | Isi", "------+------", "a     | [1]", "b     | [2]"].join("\n"),
  arrowsInCells: ["Dari | Ke", "-----+----", "A    | B -> C"].join("\n"),
  blankInside: ["a | b", "--- | ---", "", "1 | 2"].join("\n"),
  oneColumn: ["Nama", "----", "A", "B"].join("\n"),
  raggedRows: ["a | b", "--- | ---", "1 | 2", "3"].join("\n"),
  tooShort: ["a | b", "--- | ---"].join("\n"),
};
for (const [name, body] of Object.entries(negatives)) {
  assert.equal(parseTextTable(body), null, `negatif: ${name} tidak boleh dikenali sebagai tabel`);
  assert.equal(convertTextTables(fence(body)), fence(body), `negatif: ${name} harus tetap fence`);
}

// ---------- convertTextTables pada dokumen ----------
const doc = `Berikut perbandingannya:\n\n${fence(bungaB)}\n\nPenjelasan.\n`;
const out = convertTextTables(doc);
assert.ok(out.includes("| Tahun | Bunga Tunggal | Bunga Majemuk |"), "tabel menggantikan fence");
assert.ok(!out.includes("```"), "tidak ada fence tersisa");
assert.ok(out.startsWith("Berikut perbandingannya:") && out.trimEnd().endsWith("Penjelasan."));

assert.equal(
  convertTextTables(fence(bungaB, "python")),
  fence(bungaB, "python"),
  "fence bahasa lain tidak disentuh",
);
assert.ok(
  !convertTextTables(fence(bungaB, "")).includes("```"),
  "fence tanpa bahasa ikut dikonversi bila tabel",
);
const indented = "- item\n\n   ```text\n" + bungaB + "\n   ```\n";
assert.equal(convertTextTables(indented), indented, "fence berindentasi dibiarkan");
assert.equal(convertTextTables("tanpa fence sama sekali"), "tanpa fence sama sekali");
assert.equal(
  convertTextTables("```text\ntanpa penutup\n"),
  "```text\ntanpa penutup\n",
  "fence belum tertutup (streaming) dibiarkan",
);

// ---------- Korpus nyata (opsional): TEXT_TABLE_CORPUS=<dir berisi *.md> ----------
const corpus = process.env.TEXT_TABLE_CORPUS;
if (corpus && existsSync(corpus)) {
  let converted = 0;
  const changedFiles = [];
  for (const file of readdirSync(corpus).filter((f) => f.endsWith(".md"))) {
    const text = readFileSync(`${corpus}/${file}`, "utf8");
    const result = convertTextTables(text);
    if (result !== text) {
      converted += 1;
      changedFiles.push(file);
    }
  }
  console.log(
    `korpus ${corpus}: ${converted} jawaban berubah -> ${changedFiles.join(", ") || "(tidak ada)"}`,
  );
}

console.log("OK: text-table");
