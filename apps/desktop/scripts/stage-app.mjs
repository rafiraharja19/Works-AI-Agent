// Menyusun aplikasi desktop yang bisa dijalankan tanpa terminal (tata letak "portabel", sama dengan keluaran `electron-builder --dir`):
//
//   dist-app/Works/Works.exe            <- electron.exe diganti nama, beserta DLL/resources bawaan Electron
//   dist-app/Works/resources/app        <- kode Electron (package.json, src, assets)
//   dist-app/Works/resources/ui         <- apps/ui/dist
//   dist-app/Works/resources/agent      <- services/agent tanpa venv/tes/cache
//   dist-app/Works/resources/python     <- build/python (hasil bundle-python.mjs)
//
//   node scripts/stage-app.mjs [--out dist-app]
// Prasyarat: `npm run build` di apps/ui dan `node scripts/bundle-python.mjs`. Hasilnya dapat di-zip dan dijalankan di komputer lain.
import { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const desktop = resolve(here, "..");
const repoRoot = resolve(desktop, "..", "..");
const args = process.argv.slice(2);
const out = resolve(args.includes("--out") ? args[args.indexOf("--out") + 1] : join(desktop, "dist-app"));
const electronDist = join(dirname(createRequire(import.meta.url).resolve("electron/package.json")), "dist");

const need = (path, hint) => {
  if (!existsSync(path)) throw new Error(`${path} tidak ada. ${hint}`);
};
need(join(electronDist, "electron.exe"), "Binary Electron belum terpasang (node node_modules/electron/install.js).");
need(join(repoRoot, "apps", "ui", "dist", "index.html"), "Jalankan `npm run build` di apps/ui.");
need(join(desktop, "build", "python", "python.exe"), "Jalankan `node scripts/bundle-python.mjs`.");

// Pagar (1.9.1): rilis 1.9.0 terbit dengan UI basi karena `npm run build` di apps/ui terlewat. Bundel UI harus lebih baru daripada semua sumbernya.
const newest = (dir) =>
  readdirSync(dir, { withFileTypes: true }).reduce((latest, entry) => {
    const path = join(dir, entry.name);
    return Math.max(latest, entry.isDirectory() ? newest(path) : statSync(path).mtimeMs);
  }, 0);
const uiRoot = join(repoRoot, "apps", "ui");
const builtAt = statSync(join(uiRoot, "dist", "index.html")).mtimeMs;
const changedAt = Math.max(newest(join(uiRoot, "src")), statSync(join(uiRoot, "index.html")).mtimeMs);
if (changedAt > builtAt) throw new Error("apps/ui/dist lebih lama daripada sumber UI. Jalankan `npm run build` di apps/ui sebelum menyusun aplikasi.");

const target = join(out, "Works");
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });

// 1. Electron bawaan, lalu ganti nama exe dan buang aplikasi contoh.
cpSync(electronDist, target, { recursive: true });
renameSync(join(target, "electron.exe"), join(target, "Works.exe"));
rmSync(join(target, "resources", "default_app.asar"), { force: true });

// 2. Kode Electron Works. Hanya yang dibutuhkan saat jalan; tanpa uji, skrip, dan build.
const app = join(target, "resources", "app");
mkdirSync(app, { recursive: true });
const pkg = JSON.parse((await import("node:fs")).readFileSync(join(desktop, "package.json"), "utf8"));
writeFileSync(join(app, "package.json"), JSON.stringify({ name: "works", productName: "Works", version: pkg.version, description: pkg.description, type: "module", main: "src/main.mjs" }, null, 2));
cpSync(join(desktop, "src"), join(app, "src"), { recursive: true });
cpSync(join(desktop, "assets"), join(app, "assets"), { recursive: true });
// node-pty (34.4): hanya lib JS + prebuild win32-x64 (N-API, tanpa kompilasi); sumber C++, simbol .pdb, dan platform lain dibuang. Tanpa asar: biner nyata di disk.
const ptySource = dirname(createRequire(import.meta.url).resolve("node-pty/package.json"));
cpSync(ptySource, join(app, "node_modules", "node-pty"), {
  recursive: true,
  filter: (path) => {
    const rel = path.slice(ptySource.length + 1).replaceAll("\\", "/");
    if (/^(src|deps|third_party|scripts|typings|build|binding\.gyp)(\/|$)/.test(rel)) return false;
    if (/^prebuilds\/(darwin|win32-arm64)/.test(rel)) return false;
    return !/\.(pdb|map)$|\.test\.js$/.test(rel);
  },
});

// 3. UI, backend, dan Python.
cpSync(join(repoRoot, "apps", "ui", "dist"), join(target, "resources", "ui"), { recursive: true });
const SKIP_AGENT = new Set([".venv", "__pycache__", "evaluation", "docs", ".pytest_cache", "scripts"]);
cpSync(join(repoRoot, "services", "agent"), join(target, "resources", "agent"), {
  recursive: true,
  filter: (path) => {
    const name = path.split(/[\\/]/).pop();
    return !SKIP_AGENT.has(name) && !/^test_.*\.py$/.test(name) && !/^run_offline_tests\.py$/.test(name) && !/\.(log|db|db-wal|db-shm)$/.test(name) && name !== ".env";
  },
});
cpSync(join(desktop, "build", "python"), join(target, "resources", "python"), { recursive: true });
// Sama dengan extraResources `../ui/src/lib/subagent-icons.json` -> `agent/subagent-icons.json` (electron-builder.yml); tanpa ini subagents.py gagal start.
cpSync(join(repoRoot, "apps", "ui", "src", "lib", "subagent-icons.json"), join(target, "resources", "agent", "subagent-icons.json"));

const count = (folder) => readdirSync(folder, { recursive: true }).length;
console.log(`Tersusun di ${target}\n  app:${count(app)} ui:${count(join(target, "resources", "ui"))} agent:${count(join(target, "resources", "agent"))} python:${count(join(target, "resources", "python"))} berkas`);
