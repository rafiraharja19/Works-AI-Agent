import assert from "node:assert/strict";
import { test } from "node:test";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { splitStreamingMarkdown } from "../src/lib/streaming-markdown.ts";
import {
  commitSummary,
  fetchRenderFixture,
  RENDER_FIXTURE,
} from "../src/lib/dev-render-performance.ts";

const parser = unified().use(remarkParse).use(remarkGfm).use(remarkMath);
const structure = (text: string) =>
  JSON.parse(
    JSON.stringify(parser.parse(text).children, (key, value) =>
      key === "position" ? undefined : value,
    ),
  );
const cases: Record<string, string> = {
  nestedHeading: "Pembuka\n\n- Butir\n\n  ## Judul di dalam list\n\n  Isi\n\n## Penutup\nSelesai",
  nestedDefinition: "Tautan [situs][ref].\n\n> [ref]: https://example.org\n\n## Penutup\nSelesai",
  paragraphs:
    "## Awal\n\nParagraf **tebal**.\n\nKalimat kedua dengan $x^2$.\n\n## Akhir\n\nSelesai.",
  list: "Awal\n\n- Butir\n\n  Lanjutan\n\n- Kedua\n  - Anak\n\nParagraf akhir\n\n## Penutup\nSelesai",
  quote: "> Awal\n>\n> Lanjutan\n\n> Kutipan kedua\n\n## Bagian\nTeks",
  table: "Kolom | Nilai\n--- | ---\nA | B\n\nParagraf\n\n## Berikut\nSelesai",
  fences: "Pembuka\n\n````ts\nconst a = `x`;\n\n```\n## Bukan heading\n````\n\n## Benar\nAkhir",
  tildes: "Pembuka\n\n~~~text\n\n## Tetap kode\n~~~\n\n## Penutup\nTeks",
  math: "Pembuka\n\n$$\nx = 1\n\n+ 2\n$$\n\n## Penutup\nAkhir",
  setext: "Judul\n=====\n\nIsi\n\nSubjudul\n------\n\nPenutup",
  indented: "Pembuka\n\n    baris kode\n\n    lanjutan\n\n## Penutup\nAkhir",
  references: "Tautan [situs][ref].\n\nParagraf\n\n[ref]: https://example.org",
  footnotes: "Isi[^1].\n\n[^1]: Catatan\n\n    Lanjutan",
  html: "Pembuka\n\n<div>\n\n## Bukan heading\n\n</div>\n\nPenutup",
  crlf: "## Judul\r\n\r\nIsi pertama\r\n\r\nIsi kedua\r\n",
};
for (const [name, text] of Object.entries(cases))
  await test(`AST dan isi setara untuk semua prefix: ${name}`, () => {
    for (let end = 1; end <= text.length; end++) {
      const prefix = text.slice(0, end);
      const blocks = splitStreamingMarkdown(prefix);
      assert.equal(blocks.join(""), prefix);
      assert.deepEqual(blocks.flatMap(structure), structure(prefix), `${name} prefix ${end}`);
    }
  });
await test("blok tertutup tidak berubah ketika tail bertambah, tanpa kehilangan duplikat", () => {
  const initial = splitStreamingMarkdown("Sama.\n\nSama.\n\nTail");
  const next = splitStreamingMarkdown("Sama.\n\nSama.\n\nTail yang bertambah");
  assert.deepEqual(initial.slice(0, -1), next.slice(0, -1));
  assert.equal(initial.length, 3);
});
await test("referensi global dan HTML memakai fallback utuh", () => {
  assert.equal(splitStreamingMarkdown(cases.references).length, 1);
  assert.equal(splitStreamingMarkdown(cases.footnotes).length, 1);
  assert.equal(splitStreamingMarkdown(cases.html).length, 1);
});
await test("fixture panjang memiliki 2000+ kata dan blok yang dapat dibekukan", () => {
  assert.ok(RENDER_FIXTURE.split(/\s+/).length > 2000);
  assert.equal((RENDER_FIXTURE.match(/^## /gm) ?? []).length, 5);
  assert.ok(splitStreamingMarkdown(RENDER_FIXTURE).length >= 20);
  assert.deepEqual(
    splitStreamingMarkdown(RENDER_FIXTURE).flatMap(structure),
    structure(RENDER_FIXTURE),
  );
});
await test("statistik memakai percentile nearest-rank dan menyimpan jumlah commit", () => {
  assert.deepEqual(commitSummary([4, 1, 3, 2], 10), {
    updates: 4,
    p50: 2,
    p95: 4,
    max: 4,
    totalRenderMs: 10,
    elapsedMs: 10,
  });
});
await test("transport fixture berhenti ketika dibatalkan tanpa provider", async () => {
  const controller = new AbortController();
  const response = await fetchRenderFixture(controller.signal);
  controller.abort();
  assert.equal(await response.text(), "");
});
