import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../src/lib/files/sources.ts", import.meta.url))],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
  // Ikon dan toast hanya dirujuk, tidak dirender di uji ini.
  external: ["lucide-react", "sonner"],
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
  // Konfigurasi Google kosong: sumber Drive harus tak tersedia di uji ini.
  define: { "import.meta.env": "{}" },
});
// lucide-react dan sonner tidak dapat di-resolve dari data: URL; ganti impor eksternal dengan stub.
const code = bundle.outputFiles[0].text
  .replace(
    /import\s*\{([^}]*)\}\s*from\s*"lucide-react";/g,
    (_m, names) =>
      names
        .split(",")
        .map((n) => n.trim())
        .filter(Boolean)
        .map((n) => `const ${n.split(" as ").pop().trim()} = () => null;`)
        .join("\n"),
  )
  .replace(
    /import\s*\{([^}]*)\}\s*from\s*"sonner";/g,
    'const toast = Object.assign(() => null, { error: () => null });',
  );
const url = `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;

// DOM minimal: <input type=file> palsu yang bisa diskenariokan.
let scenario = { type: "change", files: [] };
const appended = [];
globalThis.document = {
  body: {
    appendChild: (el) => appended.push(el),
  },
  createElement: () => {
    const listeners = {};
    const el = {
      style: {},
      files: null,
      addEventListener: (name, fn) => (listeners[name] = fn),
      remove() {
        el.removed = true;
      },
      click() {
        el.clicked = true;
        queueMicrotask(() => {
          el.files = scenario.files;
          listeners[scenario.type]?.();
        });
      },
    };
    return el;
  },
};

const { availableSources, registerSource } = await import(url);

// Registry awal = hanya local
assert.deepEqual(
  availableSources().map((s) => s.id),
  ["local"],
);

// Filter `only`
assert.deepEqual(availableSources(["drive"]), []);
assert.deepEqual(
  availableSources(["local", "drive"]).map((s) => s.id),
  ["local"],
);

// local.pick: change -> daftar file; atribut accept/multiple diteruskan; input dibersihkan
const [local] = availableSources();
const f1 = { name: "a.pdf" };
scenario = { type: "change", files: [f1] };
const picked = await local.pick({ accept: "application/pdf", multiple: true });
assert.deepEqual(picked, [f1]);
const input = appended.at(-1);
assert.equal(input.type, "file");
assert.equal(input.accept, "application/pdf");
assert.equal(input.multiple, true);
assert.equal(input.clicked, true);
assert.equal(input.removed, true, "input sementara harus dibuang");

// local.pick: batal => [] (bukan galat)
scenario = { type: "cancel", files: [] };
assert.deepEqual(await local.pick({}), []);
assert.equal(appended.at(-1).removed, true);

// registerSource: sumber baru masuk sesuai urutan; id sama menggantikan, tidak menggandakan
const fake = (id, ok = true) => ({ id, labelKey: `files.source.${id}`, icon: () => null, available: () => ok, pick: async () => [] });
registerSource(fake("drive"), 0);
assert.deepEqual(
  availableSources().map((s) => s.id),
  ["drive", "local"],
);
registerSource(fake("drive"), 0);
assert.equal(availableSources().filter((s) => s.id === "drive").length, 1);

// available() false => disembunyikan
registerSource(fake("camera", false));
assert.deepEqual(
  availableSources().map((s) => s.id),
  ["drive", "local"],
);
assert.deepEqual(
  availableSources(["local"]).map((s) => s.id),
  ["local"],
);

console.log("test-file-sources: OK");
