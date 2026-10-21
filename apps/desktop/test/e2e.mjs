/**
 * Uji ujung-ke-ujung aplikasi desktop sungguhan: menyalakan Electron + backend Python, lalu memeriksa lewat CDP.
 *
 * Prasyarat: `npm run build` di apps/ui, Python backend (WORKS_PYTHON atau services/agent/.venv), dan binary Electron terpasang.
 * Jalankan: `npm run test:e2e` di apps/desktop. Tidak butuh internet (Python hanya menjalankan print dengan inti Pyodide lokal).
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const electronPath = createRequire(import.meta.url)("electron");
const uiDist = join(repoRoot, "apps", "ui", "dist");
const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

if (!existsSync(join(uiDist, "index.html"))) {
  console.error("UI belum dibangun: jalankan `npm run build` di apps/ui.");
  process.exit(2);
}

const dataDir = mkdtempSync(join(tmpdir(), "works-e2e-"));
const debugPort = 19000 + Math.floor(Math.random() * 900);
const notifyLog = join(dataDir, "notifications.log");
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(debugPort), WORKS_TEST_NOTIFY_LOG: notifyLog };
delete env.ELECTRON_RUN_AS_NODE;
if (!env.WORKS_PYTHON) {
  const candidates = [join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"];
  const found = candidates.find((candidate) => existsSync(candidate));
  if (found) env.WORKS_PYTHON = found;
}

const electron = spawn(electronPath, [desktopDir], { env, stdio: "ignore", windowsHide: true });
let exited = false;
electron.once("exit", () => {
  exited = true;
});

const results = [];
async function step(name, action) {
  try {
    await action();
    results.push({ name, ok: true });
    console.log(`  ok   ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error });
    console.log(`  FAIL ${name}\n       ${String(error?.message ?? error).split("\n")[0]}`);
  }
}

async function waitFor(check, { timeout = 90_000, interval = 400, label = "kondisi" } = {}) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    await sleep(interval);
  }
  throw new Error(`timeout menunggu ${label}${last ? `: ${last.message}` : ""}`);
}

let page;
let apiBase = "";
try {
  console.log(`Electron ${electronPath}\ndata: ${dataDir}`);
  await step("jendela UI app://works terbuka setelah backend sehat", async () => {
    await waitFor(async () => (await listTargets(debugPort)).some((target) => target.url.startsWith("app://works/")), { label: "halaman app://works" });
    page = await connectPage(debugPort);
    await page.send("Runtime.enable");
    await page.send("Log.enable");
  });
  const problems = [];
  page?.on((event) => {
    if (event.method === "Log.entryAdded" && ["error", "warning"].includes(event.params.entry.level)) problems.push(event.params.entry.text.slice(0, 200));
    if (event.method === "Runtime.exceptionThrown") problems.push(`exception: ${(event.params.exceptionDetails.exception?.description ?? "").slice(0, 200)}`);
  });

  await step("jembatan window.works: alamat loopback, token acak, tanpa Node di renderer", async () => {
    const info = await page.evaluate(`({ base: window.works.apiBase, token: window.works.token.length, keys: Object.keys(window.works.desktop).sort(), require: typeof require, process: typeof process, module: typeof module })`);
    apiBase = info.base;
    assert.match(info.base, /^http:\/\/127\.0\.0\.1:\d+$/);
    assert.ok(info.token >= 40);
    assert.deepEqual(info.keys, ["getPrefs", "openFolder", "platform", "restartBackend", "setPref", "testNotification", "version"]);
    assert.deepEqual([info.require, info.process, info.module], ["undefined", "undefined", "undefined"]);
  });

  await step("halaman Status: backend online dan token diterima", async () => {
    await waitFor(() => page.evaluate(`document.body.innerText.includes('online') && document.body.innerText.includes('accepted')`), { timeout: 40_000, label: "Status online/accepted" });
  });

  await step("backend menolak permintaan tanpa token dan menerima dengan token", async () => {
    const codes = await page.evaluate(`(async () => ({ without: (await fetch(window.works.apiBase + '/api/providers')).status, withToken: (await fetch(window.works.apiBase + '/api/providers', { headers: { Authorization: 'Bearer ' + window.works.token } })).status }))()`);
    assert.deepEqual(codes, { without: 401, withToken: 200 });
  });

  await step("dokumen dilayani dengan CSP ketat; path traversal ditolak", async () => {
    const result = await page.evaluate(`(async () => {
      const response = await fetch('app://works/index.html');
      const traversal = await fetch('app://works/..%2f..%2fpackage.json');
      const frame = await fetch('app://works/python-frame.html');
      return { csp: response.headers.get('content-security-policy'), nosniff: response.headers.get('x-content-type-options'), traversal: traversal.status, frameCsp: frame.headers.get('content-security-policy') };
    })()`);
    const scriptSrc = result.csp.split("; ").find((directive) => directive.startsWith("script-src "));
    assert.equal(scriptSrc, "script-src 'self' 'wasm-unsafe-eval'"); // tanpa unsafe-eval dan unsafe-inline di dokumen aplikasi
    assert.match(result.csp, /connect-src 'self' http:\/\/127\.0\.0\.1:\d+ /);
    assert.equal(result.nosniff, "nosniff");
    assert.ok([403, 404].includes(result.traversal), `traversal ${result.traversal}`);
    assert.match(result.frameCsp, /'unsafe-eval'/); // hanya dokumen sandbox Python
  });

  await step("semua halaman utama tampil tanpa pelanggaran CSP atau galat skrip", async () => {
    const routes = ["#/chat", "#/settings?section=models", "#/settings?section=app", "#/tasks?tab=scheduled", "#/knowledge?tab=skills", "#/"];
    for (const route of routes) {
      await page.evaluate(`location.hash = ${JSON.stringify(route)}`);
      await sleep(1200);
      assert.ok(await page.evaluate("document.body.innerText.length > 40"), route);
    }
    assert.deepEqual(problems.filter((text) => !/ERR_|Failed to load resource/.test(text)), []);
  });

  await step("tab App tampil di Settings desktop dan preferensi dapat dibaca/diubah dengan validasi", async () => {
    await page.evaluate(`location.hash = '#/settings?section=app'`);
    await waitFor(() => page.evaluate(`document.body.innerText.includes('Keep Works running')`), { timeout: 15_000, label: "tab App" });
    const prefs = await page.evaluate(`window.works.desktop.getPrefs()`);
    assert.equal(prefs.keepRunningOnClose, true);
    assert.equal(prefs.packaged, false);
    const rejected = await page.evaluate(`window.works.desktop.setPref('lastNotifiedId', true).then(() => 'diterima', (e) => 'ditolak')`);
    assert.equal(rejected, "ditolak");
  });

  await step("Python berjalan di iframe sandbox dengan inti Pyodide lokal (app://works/pyodide/)", async () => {
    const chunk = readdirSync(join(uiDist, "assets")).find((file) => file.startsWith("python-runner-"));
    assert.ok(chunk, "chunk python-runner tidak ditemukan");
    await page.evaluate("location.reload()");
    await sleep(4000);
    const code = ["print(sum(range(10)))", "print('halo dari python')"].join(String.fromCharCode(10));
    const outcome = await page.evaluate(`(async () => {
      const mod = await import('app://works/assets/${chunk}');
      const out = [];
      const handle = mod.runPython(${JSON.stringify(code)}, (e) => { if (e.type === 'stdout') out.push(e.text.trim()); });
      const result = await Promise.race([handle.result, new Promise((r) => setTimeout(() => r({ timeout: true }), 90000))]);
      return { result, out, frame: [...document.querySelectorAll('iframe')].map((f) => f.src) };
    })()`);
    assert.equal(outcome.result.ok, true, JSON.stringify(outcome));
    assert.deepEqual(outcome.out, ["45", "halo dari python"]);
    assert.deepEqual(outcome.frame, ["app://works/python-frame.html"]);
  });

  await step("notifikasi OS: tugas terjadwal selesai/gagal memunculkan notifikasi desktop", async () => {
    const created = await page.evaluate(`(async () => {
      const headers = { Authorization: 'Bearer ' + window.works.token, 'Content-Type': 'application/json' };
      const job = await fetch(window.works.apiBase + '/api/schedule/jobs', { method: 'POST', headers, body: JSON.stringify({ name: 'Uji notifikasi', instruction: 'Katakan halo', schedule_kind: 'once', schedule_spec: { at: new Date(Date.now() + 86400000).toISOString() }, notify: { channels: ['desktop'], on: ['completed', 'failed'] } }) }).then((r) => r.json());
      const run = await fetch(window.works.apiBase + '/api/schedule/jobs/' + job.id + '/run-now', { method: 'POST', headers }).then((r) => r.status);
      return { id: job.id, run };
    })()`);
    assert.equal(created.run, 202);
    const line = await waitFor(() => (existsSync(notifyLog) ? readFileSync(notifyLog, "utf8").split(/\r?\n/).find((entry) => entry.includes("Uji notifikasi")) : null), { timeout: 60_000, label: "notifikasi OS" });
    assert.match(JSON.parse(line).title, /Uji notifikasi/);
  });

  await step("navigasi keluar diblokir dan window.open tidak membuka jendela baru", async () => {
    const before = (await listTargets(debugPort)).filter((target) => target.type === "page").length;
    await page.evaluate(`(() => { window.open('https://example.com/'); try { location.href = 'https://example.com/'; } catch {} return true; })()`);
    await sleep(1500);
    assert.equal(await page.evaluate("location.origin"), "app://works");
    const after = (await listTargets(debugPort)).filter((target) => target.type === "page").length;
    assert.equal(after, before);
  });

  await step("menutup jendela tanpa tray-keep mengakhiri aplikasi dan mematikan backend", async () => {
    await page.evaluate(`window.works.desktop.setPref('keepRunningOnClose', false)`);
    const reachableBefore = await fetch(`${apiBase}/health`).then((r) => r.ok, () => false);
    assert.equal(reachableBefore, true);
    const browser = new WebSocket((await (await fetch(`http://127.0.0.1:${debugPort}/json/version`)).json()).webSocketDebuggerUrl);
    await new Promise((resolveOpen) => browser.addEventListener("open", resolveOpen, { once: true }));
    browser.send(JSON.stringify({ id: 1, method: "Browser.close" }));
    await waitFor(() => exited, { timeout: 30_000, label: "proses Electron berhenti" });
    await waitFor(async () => !(await fetch(`${apiBase}/health`, { signal: AbortSignal.timeout(1500) }).then((r) => r.ok, () => false)), { timeout: 20_000, label: "backend mati" });
  });
} finally {
  page?.close();
  if (!exited) electron.kill();
  await sleep(1500);
  rmSync(dataDir, { recursive: true, force: true });
}

const failed = results.filter((result) => !result.ok);
console.log(`\n${results.length - failed.length}/${results.length} langkah lulus`);
process.exit(failed.length === 0 ? 0 : 1);
