/**
 * Uji asap aplikasi hasil `stage-app.mjs` (dist-app/Works/Works.exe): tanpa Node/Python dari mesin, tanpa terminal.
 * Memastikan: backend dijalankan oleh Python yang dibundel, hanya mendengarkan loopback, menolak permintaan tanpa token,
 * dan mati bersama aplikasi. (Port debug sengaja dimatikan di aplikasi terpasang, jadi UI diuji lewat e2e.mjs.)
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const exe = process.env.WORKS_APP_EXE ?? join(here, "..", "dist-app", "Works", "Works.exe");
if (!existsSync(exe)) {
  console.error("Belum disusun: jalankan `node scripts/stage-app.mjs`.");
  process.exit(2);
}
const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
const dataDir = mkdtempSync(join(tmpdir(), "works-packaged-"));
const env = { ...process.env, WORKS_DATA_DIR: dataDir };
if (process.env.WORKS_SMOKE_PATH) env.Path = env.PATH = process.env.WORKS_SMOKE_PATH; // PATH tanpa Python/Node: bukti aplikasi tidak bergantung pada mesin
for (const name of ["WORKS_PYTHON", "WORKS_UI_URL", "WORKS_UI_DIR", "WORKS_DEBUG_PORT", "GEMINI_API_KEY"]) delete env[name];

const child = spawn(exe, ["--hidden"], { env, stdio: "ignore", windowsHide: true });
const logPath = join(dataDir, "desktop", "logs", "backend.log");
let failed = false;
const check = async (name, action) => {
  try {
    await action();
    console.log(`  ok   ${name}`);
  } catch (error) {
    failed = true;
    console.log(`  FAIL ${name}\n       ${String(error?.message ?? error).split("\n")[0]}`);
  }
};

try {
  let log = "";
  let origin = "";
  await check("backend dinyalakan oleh Python yang dibundel dan siap dalam 90 detik", async () => {
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline) {
      log = existsSync(logPath) ? readFileSync(logPath, "utf8") : "";
      const match = log.match(/Uvicorn running on (http:\/\/127\.0\.0\.1:\d+)/);
      if (match) {
        origin = match[1];
        break;
      }
      await sleep(500);
    }
    assert.ok(origin, `backend tidak siap. Log:\n${log.slice(-600)}`);
    assert.match(log, /resources[\\/]python[\\/]python\.exe/);
    assert.match(log, /resources[\\/]agent/);
  });
  await check("/health publik, semua rute lain menolak tanpa token", async () => {
    assert.equal((await fetch(`${origin}/health`)).status, 200);
    assert.equal((await fetch(`${origin}/api/providers`)).status, 401);
    assert.equal((await fetch(`${origin}/api/providers`, { headers: { Authorization: "Bearer salah" } })).status, 401);
    assert.equal((await fetch(`${origin}/api/providers`, { headers: { Origin: "https://evil.example" } })).status, 403); // origin asing
  });
  await check("data tersimpan di folder data yang ditentukan, bukan di folder aplikasi", async () => {
    assert.ok(existsSync(join(dataDir, "works.db")));
  });
  await check("menghentikan aplikasi ikut mematikan backend", async () => {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    const deadline = Date.now() + 20_000;
    let alive = true;
    while (alive && Date.now() < deadline) {
      alive = await fetch(`${origin}/health`, { signal: AbortSignal.timeout(1000) }).then(() => true, () => false);
      if (alive) await sleep(500);
    }
    assert.equal(alive, false);
  });
} finally {
  spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  await sleep(1500);
  rmSync(dataDir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
