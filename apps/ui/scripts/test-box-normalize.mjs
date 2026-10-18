import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../src/lib/box-normalize.ts", import.meta.url))],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`;
const { normalizeBoxBorders } = await import(moduleUrl);

const widths = (text) => text.split("\n").map((line) => [...line].length);

// 1) Sampel nyata probe phase 206 (flowchart_cicilan_0): label kotak terakhir 1 kolom lebih panjang.
const cicilan = [
  "┌──────────────────────┐",
  "│ Analisis Kredit      │",
  "└───┬──────────────┬───┘",
  "    ▼              ▼",
  "┌──────────────────────┐",
  "│ Persetujuan (Approval)│",
  "└──────────────────────┘",
].join("\n");
const fixedCicilan = normalizeBoxBorders(cicilan).split("\n");
// Lebar = teks + 1 spasi padding kanan (simetris dengan spasi kiri), bukan teks menempel tepi.
assert.equal(fixedCicilan[4], "┌" + "─".repeat(24) + "┐");
assert.equal(fixedCicilan[5], "│ Persetujuan (Approval) │");
assert.equal(fixedCicilan[6], "└" + "─".repeat(24) + "┘");
assert.equal(fixedCicilan[0], "┌──────────────────────┐", "kotak yang sudah rapi tidak berubah");

// 2) Sampel nyata org_1: konektor ┴/┬ di tepi atas/bawah tetap di kolomnya saat kotak dilebarkan.
const org = [
  "         ┌─────────┴─────────┐",
  "         │ Engineering Manager/VP│",
  "         └─────────┬─────────┘",
].join("\n");
const fixedOrg = normalizeBoxBorders(org).split("\n");
assert.deepEqual(widths(fixedOrg.join("\n")), [35, 35, 35]);
assert.equal(fixedOrg[0].indexOf("┴"), 19, "konektor atas tetap");
assert.equal(fixedOrg[2].indexOf("┬"), 19, "konektor bawah tetap");

// 3) Spasi isi tidak sama tetapi muat: tepi kanan dirapikan tanpa melebar.
const ragged = ["┌──────────┐", "│ A   │", "│ Bcd      │", "└──────────┘"].join("\n");
assert.equal(
  normalizeBoxBorders(ragged),
  ["┌──────────┐", "│ A        │", "│ Bcd      │", "└──────────┘"].join("\n"),
);

// 4) Divider ├──┤ ikut dilebarkan.
const divided = ["┌────┐", "│ Judul panjang│", "├────┤", "│ x  │", "└────┘"].join("\n");
const fixedDivided = normalizeBoxBorders(divided).split("\n");
assert.equal(fixedDivided[2], "├" + "─".repeat(15) + "┤");
assert.deepEqual(new Set(widths(fixedDivided.join("\n"))).size, 1);

// 5) TIDAK diubah: konten di kanan kotak yang akan tergeser (docker_k8s: kotak berdampingan/bersarang).
const nested = [
  "│ ┌────────────┐ │  │ ┌────────────┐ │",
  "│ │ Docker Cont. │ │  │ │ Docker Cont. │ │",
  "│ └────────────┘ │  │ └────────────┘ │",
].join("\n");
assert.equal(normalizeBoxBorders(nested), nested);

// 6) TIDAK diubah: tepi kiri kotak meleset (erd_0: label relasi menggeser kotak kedua).
const erd = [
  "┌──────────┐       ┌──────────────┐",
  "│ Pengguna │ 1 ─── N │ Pesanan      │",
  "└──────────┘       └──────────────┘",
].join("\n");
assert.equal(normalizeBoxBorders(erd), erd);

// 7) Contoh flowchart di prompt backend yang sudah rapi tidak berubah sama sekali.
const prompt = [
  "┌───────────────────┐",
  "│ Input email, sandi│",
  "└─────────┬─────────┘",
  "          ▼",
  "┌───────────────────┐",
  "│  Data valid?      │",
  "└───┬─────────┬─────┘",
].join("\n");
assert.equal(normalizeBoxBorders(prompt), prompt);

// 8) Tanpa kotak / karakter lebar: kembalikan apa adanya.
assert.equal(normalizeBoxBorders("A --> B"), "A --> B");
const wide = ["┌──┐", "│漢字│", "└──┘"].join("\n");
assert.equal(normalizeBoxBorders(wide), wide);

console.log("OK: box-normalize");
