/**
 * Uji 34.19c di Electron nyata lewat CDP: IPC simpan aman dengan backend asli (bukti HMAC, cadangan, versi).
 * Data dan folder uji SEMENTARA; tidak menyentuh %APPDATA%\Works. Dialog Windows diganti variabel uji.
 *
 *   node test/34-19c-simpan-interaksi.mjs   (butuh `npm run build` di apps/ui)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, killProcessTree, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const agentDir = join(repoRoot, "services", "agent");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(agentDir, ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "works-fs-")));
const dataDir = join(temp, "data");
const writable = join(temp, "tulis");
const readOnly = join(temp, "baca");
for (const dir of [dataDir, writable, readOnly]) mkdirSync(dir);
const csv = join(writable, "data.csv");
writeFileSync(csv, "a,b\n1,2\n");
writeFileSync(join(readOnly, "arsip.csv"), "x\n");
const copy = join(writable, "salinan.csv");

const seed = `import sys; sys.path.insert(0, sys.argv[1])
from store import audit
audit.add_folder(sys.argv[2], "readwrite")
audit.add_folder(sys.argv[3], "read")`;
execFileSync(python, ["-I", "-c", seed, agentDir, writable, readOnly], { env: { ...process.env, WORKS_DATA_DIR: dataDir } });

const results = [];
const check = (name, ok, detail = "") => {
  results.push(ok);
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${ok || !detail ? "" : ` — ${detail}`}`);
};

async function waitFor(fn, timeout = 180_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(200);
  }
  throw new Error("waktu tunggu habis");
}

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost", WORKS_TEST_FILE_EDIT_CONFIRM: "0", WORKS_TEST_SAVE_PATH: copy };
delete env.ELECTRON_RUN_AS_NODE;
delete env.WORKS_DISABLE_LOCAL_ACCESS;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const exited = new Promise((done) => electron.once("exit", done));

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")));
  const page = await connectPage(port);
  await page.send("Runtime.enable");
  await waitFor(() => page.evaluate("!!window.works?.desktop?.files && !!window.works.apiBase"));
  // Byte menyeberang CDP sebagai teks: `text(...)` di halaman mengubahnya ke Uint8Array.
  const run = (code) => page.evaluate(`(async () => { const files = window.works.desktop.files; const text = (v) => new TextEncoder().encode(v); const out = await (${code}); return out && out.data ? { ...out, data: new TextDecoder().decode(out.data) } : out; })()`);
  const s = JSON.stringify;

  // Permintaan pertama ke backend dingin bisa melewati batas 5 detik backendFetch: ulangi, dan catat apa adanya.
  let read;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const started = Date.now();
    read = await run(`files.read(${s(csv)}, null)`);
    console.log(`  baca ke-${attempt}: ${read.ok ? "ok" : read.code} dalam ${Date.now() - started} ms`);
    if (read.code !== "unavailable") break;
  }
  check("pratinjau 34.18a tetap membaca", read.ok === true && read.content === "a,b\n1,2\n", s(read));

  const edit = await run(`files.edit(${s(csv)}, null)`);
  check("edit di folder baca-tulis tanpa dialog", edit.ok === true && edit.data === "a,b\n1,2\n", s(edit));
  const saved = await run(`files.save(${s(edit.id)}, text("a,b\\n3,4\\n"), ${s(edit.hash)})`);
  check("simpan menulis berkas", saved.ok === true && readFileSync(csv, "utf8") === "a,b\n3,4\n", s(saved));
  const stale = await run(`files.save(${s(edit.id)}, text("lain\\n"), ${s(edit.hash)})`);
  check("hash lama ditolak", stale.ok === false && stale.code === "changed", s(stale));

  const listed = await run(`files.versions(${s(edit.id)})`);
  check("versi lama tercatat (bukti HMAC diterima backend)", listed.ok === true && listed.versions.length === 1, s(listed));
  const restored = await run(`files.restore(${s(edit.id)}, ${Number(listed.versions?.[0]?.id)}, ${s(saved.hash)})`);
  check("pulihkan versi lama", restored.ok === true && readFileSync(csv, "utf8") === "a,b\n1,2\n", s(restored));

  const copied = await run(`files.saveCopy(${s(edit.id)}, text("salinan\\n"))`);
  check("simpan salinan lewat dialog (stub)", copied.ok === true && readFileSync(copy, "utf8") === "salinan\n", s(copied));

  const refused = await run(`files.edit(${s(join(readOnly, "arsip.csv"))}, null)`);
  check("folder baca saja: Cancel di dialog menolak", refused.ok === false && refused.code === "canceled", s(refused));

  // Pemegang token renderer tanpa bukti: dipanggil dari Node dengan token yang sama.
  const { apiBase, token } = await page.evaluate("({ apiBase: window.works.apiBase, token: window.works.token })");
  const response = await fetch(`${apiBase}/api/checkpoints/file-versions`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: s({ path: csv }), signal: AbortSignal.timeout(30_000) });
  const direct = { status: response.status, body: await response.json() };
  check("UI tanpa bukti ditolak backend", direct.status === 403 && direct.body.detail?.code === "desktop_confirmation_required", s(direct));
} catch (error) {
  check("skrip selesai tanpa galat", false, error.stack ?? String(error));
} finally {
  // hanya pohon proses yang dijalankan skrip ini
  killProcessTree(electron);
  await exited;
  try {
    rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch (error) {
    console.log(`folder sementara tersisa: ${temp} (${error.code})`);
  }
  const bad = results.filter((ok) => !ok).length;
  console.log(`\n${results.length - bad}/${results.length} lulus`);
  process.exit(bad ? 1 : 0);
}
