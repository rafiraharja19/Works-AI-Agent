import assert from "node:assert/strict";
import test from "node:test";
import { MAX_EXPORT_HTML, exportPdf, safePdfName, validateExportRequest } from "../src/export-pdf.mjs";

test("safePdfName: buang pemisah jalur, karakter terlarang, ekstensi lama; bawaan bila kosong", () => {
  assert.equal(safePdfName("Rencana pekan.html"), "Rencana pekan.pdf");
  assert.equal(safePdfName("..\..\evil/x:y*z?.md"), "evil x y z.pdf");
  assert.equal(safePdfName("   "), "conversation.pdf");
  assert.equal(safePdfName(undefined), "conversation.pdf");
  assert.equal(safePdfName("a".repeat(300)).length, 124);
});

test("validateExportRequest menolak bentuk salah dan HTML terlalu besar", () => {
  for (const bad of [null, 5, {}, { html: "", filename: "a" }, { html: "<p>x</p>", filename: 3 }, { html: "x".repeat(MAX_EXPORT_HTML + 1), filename: "a" }]) assert.throws(() => validateExportRequest(bad), /tidak valid/);
  assert.deepEqual(validateExportRequest({ html: "<p>x</p>", filename: "t.html" }), { html: "<p>x</p>", filename: "t.pdf" });
});

test("exportPdf: dibatalkan di dialog tidak merender atau menulis; berhasil menulis ke jalur pilihan pengguna dengan .pdf", async () => {
  const calls = [];
  const deps = (target) => ({
    chooseTarget: async (name) => (calls.push(["choose", name]), target),
    render: async (html) => (calls.push(["render", html]), Buffer.from("PDF")),
    write: async (path, data) => calls.push(["write", path, data.toString()]),
  });
  assert.deepEqual(await exportPdf({ html: "<p>x</p>", filename: "t.html" }, deps(null)), { saved: false });
  assert.deepEqual(calls, [["choose", "t.pdf"]]);
  calls.length = 0;
  assert.deepEqual(await exportPdf({ html: "<p>x</p>", filename: "t" }, deps("C:\Users\a\Hasil")), { saved: true });
  assert.deepEqual(calls.at(-1), ["write", "C:\Users\a\Hasil.pdf", "PDF"]);
  await assert.rejects(exportPdf({ html: "", filename: "t" }, deps("x")), /tidak valid/);
});
