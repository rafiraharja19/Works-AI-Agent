// Salin inti Pyodide dari paket npm ke public/pyodide agar Python di UI tidak bergantung pada CDN untuk memuat runtime.
// Paket tambahan (numpy, matplotlib, ...) tidak ada di paket npm; berkas lock ditulis ulang sehingga hanya wheel yang diambil
// dari CDN resmi Pyodide, saat kode benar-benar mengimpornya.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const packageJson = require.resolve("pyodide/package.json");
const source = dirname(packageJson);
const { version } = JSON.parse(readFileSync(packageJson, "utf8"));
const target = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "pyodide");
const cdn = `https://cdn.jsdelivr.net/pyodide/v${version}/full/`;

mkdirSync(target, { recursive: true });
for (const name of ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip"]) {
  if (!existsSync(join(source, name))) throw new Error(`berkas Pyodide tidak ada di paket npm: ${name}`);
  copyFileSync(join(source, name), join(target, name));
}

const lock = JSON.parse(readFileSync(join(source, "pyodide-lock.json"), "utf8"));
for (const entry of Object.values(lock.packages ?? {})) {
  if (typeof entry.file_name === "string" && !/^[a-z]+:/i.test(entry.file_name)) entry.file_name = cdn + entry.file_name;
}
writeFileSync(join(target, "pyodide-lock.json"), JSON.stringify(lock));
console.log(`Pyodide ${version} disiapkan di public/pyodide (inti lokal, wheel dari CDN saat dibutuhkan)`);
