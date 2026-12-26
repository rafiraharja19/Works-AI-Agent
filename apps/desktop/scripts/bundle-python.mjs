// Membuat folder Python mandiri untuk backend (dibawa ke aplikasi terpasang sebagai resources/python):
// runtime CPython (disalin dari instalasi dasar yang dipakai venv backend) + paket dari services/agent/requirements.lock.
//
//   node scripts/bundle-python.mjs [--out build/python] [--python <python.exe>] [--keep-tests]
//
// Prasyarat: `uv` di PATH (https://docs.astral.sh/uv/) dan satu venv/instalasi Python 3.14 yang berfungsi (WORKS_PYTHON atau
// services/agent/.venv). Tidak mengunduh Python: memakai yang sudah ada di mesin build, jadi hasilnya mengikuti versi itu.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..", "..", "..");
const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);

const out = resolve(option("--out", join(here, "..", "build", "python")));
const sourcePython = resolve(option("--python", process.env.WORKS_PYTHON ?? join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")));
if (!existsSync(sourcePython)) throw new Error(`Python sumber tidak ada: ${sourcePython}`);
if (process.platform !== "win32") throw new Error("bundle-python.mjs baru mendukung Windows.");

const run = (file, fileArgs, options = {}) => (execFileSync(file, fileArgs, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], ...options }) ?? "").trim();

const basePrefix = run(sourcePython, ["-c", "import sys; print(sys.base_prefix)"]);
const version = run(sourcePython, ["-c", "import sys; print('%d.%d' % sys.version_info[:2])"]);
console.log(`Python ${version} dari ${basePrefix}\n-> ${out}`);

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// 1. Runtime: exe, DLL, modul ekstensi, dan pustaka standar (tanpa dokumen, header, tcl/tk, pip, tes, cache).
const SKIP_LIB = new Set(["site-packages", "test", "tests", "idlelib", "tkinter", "turtledemo", "turtle.py", "lib2to3", "ensurepip", "__pycache__", "venv"]);
for (const name of readdirSync(basePrefix)) {
  const source = join(basePrefix, name);
  if (/^(python|pythonw|python3|python\d+|vcruntime.*|ucrtbase.*|msvcp.*|concrt.*)\.(exe|dll)$/i.test(name) && statSync(source).isFile()) cpSync(source, join(out, name));
}
cpSync(join(basePrefix, "DLLs"), join(out, "DLLs"), { recursive: true, filter: (path) => !/(_tkinter|tcl|tk\d)/i.test(path) });
cpSync(join(basePrefix, "Lib"), join(out, "Lib"), {
  recursive: true,
  filter: (path) => !SKIP_LIB.has(path.split(/[\\/]/).pop()) || path === join(basePrefix, "Lib"),
});
mkdirSync(join(out, "Lib", "site-packages"), { recursive: true });

// 2. Paket backend yang dikunci. `--target` menaruhnya langsung di site-packages bundel (tanpa pip/venv).
run("uv", ["pip", "install", "--quiet", "--require-hashes", "--python", sourcePython, "--target", join(out, "Lib", "site-packages"), "-r", join(repoRoot, "services", "agent", "requirements.lock")], { stdio: ["ignore", "inherit", "inherit"] });

// 3. Rapikan: cache bytecode, tes paket, dan metadata instalasi yang tidak dibutuhkan saat jalan.
function prune(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (!entry.isDirectory()) continue;
    if (entry.name === "__pycache__" || (!args.includes("--keep-tests") && /^(tests?|testing)$/.test(entry.name) && folder.includes("site-packages"))) rmSync(path, { recursive: true, force: true });
    else prune(path);
  }
}
prune(out);
// Wheel claude-agent-sdk membawa claude.exe sendiri (ratusan MB, lisensi Claude Code, bukan MIT): Works hanya memakai CLI milik pemilik.
rmSync(join(out, "Lib", "site-packages", "claude_agent_sdk", "_bundled"), { recursive: true, force: true });

// 4. Uji asap: impor modul yang dibutuhkan backend memakai Python bundel itu sendiri (bukan Python mesin).
const bundled = join(out, "python.exe");
const check = run(bundled, ["-I", "-c", "import sys, fastapi, uvicorn, mcp, sqlite_vec, cryptography, google.genai, sqlite3, claude_agent_sdk, xhtml2pdf, openpyxl, docx, htmldocx; print(sys.version.split()[0], 'ok')"], { env: { ...process.env, PYTHONPATH: "", PYTHONHOME: "" } });
console.log(`Uji asap: ${check}`);

let bytes = 0;
(function size(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    entry.isDirectory() ? size(path) : (bytes += statSync(path).size);
  }
})(out);
console.log(`Selesai: ${(bytes / 1024 / 1024).toFixed(0)} MB`);
