import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../src/lib/files/save-file.ts", import.meta.url))],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
  // Tanpa konfigurasi Google: tujuan Drive harus tidak tersedia.
  define: { "import.meta.env": "{}" },
});

// Stub DOM minimal; revoke dicatat bersama urutan kejadian.
const events = [];
const anchors = [];
globalThis.URL.createObjectURL = () => "blob:stub";
globalThis.URL.revokeObjectURL = (u) => events.push(`revoke:${u}`);
const timers = [];
globalThis.window = { setTimeout: (fn) => timers.push(fn) };
globalThis.document = {
  body: { appendChild: (a) => events.push("append") },
  createElement: () => {
    const a = {
      style: {},
      click() {
        events.push("click");
      },
      remove() {
        events.push("remove");
      },
    };
    anchors.push(a);
    return a;
  },
};

const url = `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`;
const { saveFile, downloadBlob, downloadTextFile } = await import(url);

const blob = new Blob(["x"]);
const reset = () => {
  events.length = 0;
  anchors.length = 0;
  timers.length = 0;
};

// Sanitasi nama
reset();
await saveFile(blob, 'a/b:c*.pdf');
assert.equal(anchors[0].download, "a_b_c_.pdf");
reset();
await saveFile(blob, "dir\\sub\\nama.pdf");
assert.equal(anchors[0].download, "dir_sub_nama.pdf", "backslash ikut diganti");
reset();
await saveFile(blob, "   ");
assert.equal(anchors[0].download, "file");
reset();
await saveFile(blob, "laporan akhir.docx");
assert.equal(anchors[0].download, "laporan akhir.docx", "spasi dan titik dipertahankan");

// Revoke tidak boleh sinkron (bug revoke langsung)
reset();
await saveFile(blob, "x.pdf");
assert.deepEqual(events, ["append", "click", "remove"], "revoke belum terjadi sebelum tick berikutnya");
assert.equal(timers.length, 1);
timers[0]();
assert.equal(events.at(-1), "revoke:blob:stub");

// Sink tak terdaftar -> unavailable, tanpa anchor
reset();
const res = await saveFile(blob, "x.pdf", "drive");
assert.deepEqual(res, { ok: false, code: "unavailable" });
assert.equal(anchors.length, 0);

// Hasil sukses
assert.deepEqual(await saveFile(blob, "x.pdf"), { ok: true });

// API kompatibel (nama, blob) dan teks
reset();
downloadBlob("hasil.zip", blob);
assert.equal(anchors[0].download, "hasil.zip");
reset();
downloadTextFile("catatan.md", "# hai", "text/markdown");
assert.equal(anchors[0].download, "catatan.md");

console.log("test-save-file: OK");
