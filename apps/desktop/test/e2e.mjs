/**
 * Uji ujung-ke-ujung aplikasi desktop sungguhan: menyalakan Electron + backend Python, lalu memeriksa lewat CDP.
 *
 * Prasyarat: `npm run build` di apps/ui, Python backend (WORKS_PYTHON atau services/agent/.venv), dan binary Electron terpasang.
 * Jalankan: `npm run test:e2e` di apps/desktop. Tidak butuh internet (Python hanya menjalankan print dengan inti Pyodide lokal).
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import http from "node:http";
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
const remotePort = 20000 + Math.floor(Math.random() * 900);
const REMOTE_HOST = "laptop.test-net.ts.net";
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(debugPort), WORKS_TEST_NOTIFY_LOG: notifyLog, WORKS_REMOTE_PORT: String(remotePort) };
delete env.ELECTRON_RUN_AS_NODE;
if (!env.WORKS_PYTHON) {
  const candidates = [join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"];
  const found = candidates.find((candidate) => existsSync(candidate));
  if (found) env.WORKS_PYTHON = found;
}

const electron = spawn(electronPath, [desktopDir], { env, stdio: "ignore", windowsHide: false /* windowsHide menyembunyikan jendela pertama Electron; uji X butuh jendela yang terlihat */ });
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

/** Sama dengan menekan tombol X: mengirim WM_CLOSE ke jendela utama Electron (peristiwa "close" jendela, bisa dicegat proses utama). */
function closeWindowLikeX() {
  const csharp = [
    "using System; using System.Text; using System.Runtime.InteropServices;",
    "public class W {",
    "  delegate bool Cb(IntPtr h, IntPtr l);",
    "  [DllImport(\"user32.dll\")] static extern bool EnumWindows(Cb cb, IntPtr l);",
    "  [DllImport(\"user32.dll\")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);",
    "  [DllImport(\"user32.dll\")] static extern bool IsWindowVisible(IntPtr h);",
    "  [DllImport(\"user32.dll\")] static extern int GetClassName(IntPtr h, StringBuilder s, int n);",
    "  [DllImport(\"user32.dll\")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);",
    "  public static int Close(uint target) { int n = 0; EnumWindows((h, l) => { uint pid; GetWindowThreadProcessId(h, out pid); var c = new StringBuilder(64); GetClassName(h, c, 64); if (pid == target && IsWindowVisible(h) && c.ToString() == \"Chrome_WidgetWin_1\") { PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero); n++; } return true; }, IntPtr.Zero); return n; }",
    "}",
  ].join(" ");
  const output = execFileSync("powershell", ["-NoProfile", "-Command", "Add-Type '" + csharp + "'; [W]::Close(" + electron.pid + ")"], { stdio: "pipe" }).toString().trim();
  assert.ok(Number(output) >= 1, "jendela Electron tidak ditemukan untuk ditutup: " + JSON.stringify(output));
}

/** Permintaan ke listener remote dengan header Host tailnet (Node fetch tidak mengizinkan mengubah Host). */
function remoteRequest(method, path, { headers = {}, body } = {}) {
  return new Promise((resolveRequest, reject) => {
    const request = http.request({ host: "127.0.0.1", port: remotePort, method, path, headers: { Host: REMOTE_HOST, ...headers } }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => resolveRequest({ status: response.statusCode, headers: response.headers, text: Buffer.concat(chunks).toString("utf8") }));
    });
    request.on("error", reject);
    request.end(body);
  });
}

function backendPid(dir) {
  const log = join(dir, "desktop", "logs", "backend.log");
  if (!existsSync(log)) return null;
  const all = [...readFileSync(log, "utf8").matchAll(/pid backend: (\d+)/g)];
  return all.length ? Number(all.at(-1)[1]) : null;
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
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
    assert.deepEqual(info.keys, ["checkUpdates", "exportPdf", "getSettings", "getTheme", "getUpdateStatus", "installUpdate", "notify", "onCommand", "onSideChatSentToMain", "onSideChatWindowClosed", "onUpdateStatus", "openFile", "openFolder", "openSideChatWindow", "openTerminal", "pickFile", "pickFolder", "platform", "quit", "restartBackend", "sendSideChatToMain", "setSettings", "setSideChatOnTop", "setTheme", "setTitleBarDim", "testNotification", "version"]);
    assert.deepEqual([info.require, info.process, info.module], ["undefined", "undefined", "undefined"]);
  });

  await step("Settings > Diagnostics: backend online dan token diterima", async () => {
    await page.evaluate(`location.hash = '#/settings?section=diagnostics'`);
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
    const routes = ["#/chat", "#/settings?section=models", "#/settings?section=desktop", "#/tasks?tab=scheduled", "#/knowledge?tab=skills", "#/"];
    for (const route of routes) {
      await page.evaluate(`location.hash = ${JSON.stringify(route)}`);
      await sleep(1200);
      assert.ok(await page.evaluate("document.body.innerText.length > 40"), route);
    }
    assert.deepEqual(problems.filter((text) => !/ERR_|Failed to load resource/.test(text)), []);
  });

  await step("jendela Windows: bilah judul bawaan disembunyikan, toolbar jadi wilayah geser dengan ruang untuk tombol jendela asli", async () => {
    await page.evaluate("location.hash = '#/settings?section=models'");
    await sleep(1200);
    const info = await page.evaluate(`(() => {
      const header = document.querySelector("main header.app-toolbar");
      const style = header && getComputedStyle(header);
      const button = header && header.querySelector("button");
      return {
        found: !!header,
        region: style && style.getPropertyValue("-webkit-app-region"),
        buttonRegion: button && getComputedStyle(button).getPropertyValue("-webkit-app-region"),
        height: header && Math.round(header.getBoundingClientRect().height),
        paddingRight: style && parseFloat(style.paddingRight),
        overlay: !!(navigator.windowControlsOverlay && navigator.windowControlsOverlay.visible),
        platform: window.works.desktop.platform,
      };
    })()`);
    assert.ok(info.found, "toolbar tidak ditemukan");
    assert.equal(info.region, "drag");
    assert.equal(info.buttonRegion, "no-drag");
    assert.equal(info.height, 48);
    if (info.platform === "win32") {
      assert.ok(info.overlay, "titleBarOverlay tidak aktif");
      assert.ok(info.paddingRight >= 80, `ruang tombol jendela terlalu sempit: ${info.paddingRight}px`);
    }
  });

  await step("tab Desktop tampil di Settings; pengaturan dapat dibaca/diubah dengan validasi dan status startup dari OS", async () => {
    await page.evaluate(`location.hash = '#/settings?section=desktop'`);
    await waitFor(() => page.evaluate(`document.body.innerText.includes('Keep Works running') && document.body.innerText.includes('Quit Works')`), { timeout: 15_000, label: "tab Desktop" });
    const view = await page.evaluate(`window.works.desktop.getSettings()`);
    assert.equal(view.settings.keepRunningOnClose, true);
    assert.equal(view.settings.startInTray, true);
    assert.equal(view.settings.autostart, false);
    assert.equal(view.startup, "unavailable"); // build pengembangan tidak mendaftarkan diri ke Windows
    assert.equal(view.packaged, false);
    for (const bad of ["{ lastNotifiedId: 1 }", "{ autostart: 'ya' }", "{ notifyEvents: { nope: true } }"]) {
      const rejected = await page.evaluate(`window.works.desktop.setSettings(${bad}).then(() => 'diterima', () => 'ditolak')`);
      assert.equal(rejected, "ditolak", bad);
    }
    const changed = await page.evaluate(`window.works.desktop.setSettings({ notifyEvents: { missed: true } })`);
    assert.equal(changed.settings.notifyEvents.missed, true);
    await page.evaluate(`window.works.desktop.setSettings({ notifyEvents: { missed: false } })`);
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

  await step("widget web-app: skrip inline jalan di iframe webapp-frame (origin opak), tinggi dilaporkan; induk, jaringan, gambar web, dan navigasi atas tetap gagal", async () => {
    const outcome = await page.evaluate(`(async () => {
      const probe = '<!doctype html><body><p>halo</p><script>' +
        'var r = { ran: true };' +
        'try { window.parent.document.title; r.parent = "terbuka"; } catch (e) { r.parent = "ditolak"; }' +
        'try { window.top.location.href = "https://example.com/"; r.top = "terbuka"; } catch (e) { r.top = "ditolak"; }' +
        'try { r.storage = typeof localStorage === "object" ? "terbuka" : "tidak ada"; } catch (e) { r.storage = "ditolak"; }' +
        'var img = new Image(); r.img = "menunggu"; img.onerror = function () { r.img = "diblokir"; send(); }; img.onload = function () { r.img = "dimuat"; send(); }; img.src = "https://example.com/x.png";' +
        'fetch(' + JSON.stringify(window.works.apiBase + '/api/providers') + ', { headers: { Authorization: "Bearer " + ' + JSON.stringify(window.works.token) + ' } }).then(function () { r.net = "terbuka"; }, function () { r.net = "diblokir"; }).then(send);' +
        'function send() { if (r.img === "menunggu" || !r.net) return; window.parent.postMessage({ source: "__works_artifact_report_height__", height: document.documentElement.scrollHeight, probe: r }, "*"); }' +
        '</script></body>';
      const iframe = document.createElement('iframe');
      iframe.setAttribute('sandbox', 'allow-scripts');
      iframe.src = 'app://works/webapp-frame.html';
      document.body.appendChild(iframe);
      const result = await new Promise((resolve) => {
        const seen = [];
        const timer = setTimeout(() => resolve({ timeout: true, seen }), 15000);
        window.addEventListener('message', (event) => {
          seen.push(event.source === iframe.contentWindow ? String(event.data && event.data.source) : 'asing');
          if (event.source !== iframe.contentWindow || !event.data) return;
          if (event.data.source === '__works_webapp_ready__') iframe.contentWindow.postMessage({ source: '__works_webapp_html__', html: probe }, '*');
          if (event.data.probe) { clearTimeout(timer); resolve(event.data); }
        });
      });
      const sandbox = iframe.getAttribute('sandbox');
      iframe.remove();
      return { ...result, sandbox };
    })()`);
    assert.ok(!outcome.timeout, `skrip inline di iframe tidak berjalan (tidak ada pesan balik): ${JSON.stringify(outcome)}`);
    assert.equal(outcome.sandbox, "allow-scripts");
    assert.ok(outcome.height > 0, `tinggi ${outcome.height}`);
    assert.deepEqual(outcome.probe, { ran: true, parent: "ditolak", top: "ditolak", storage: "ditolak", img: "diblokir", net: "diblokir" });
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

  await step("akses jarak jauh: pairing perangkat, rute chat terbuka, pengaturan dan rahasia tertutup, UI dilayani ber-CSP", async () => {
    const view = await page.evaluate(`(async () => {
      const headers = { Authorization: 'Bearer ' + window.works.token, 'Content-Type': 'application/json' };
      const put = await fetch(window.works.apiBase + '/api/remote', { method: 'PUT', headers, body: JSON.stringify({ remote_hostname: ${JSON.stringify(REMOTE_HOST)}, remote_enabled: true }) }).then((r) => r.json());
      const pairing = await fetch(window.works.apiBase + '/api/remote/pairing', { method: 'POST', headers }).then((r) => r.json());
      return { listener: put.listener, url: pairing.url };
    })()`);
    assert.equal(view.listener.running, true, JSON.stringify(view.listener));
    const code = new URL(view.url.replace("/#/", "/")).searchParams.get("code");
    assert.ok(code && code.length >= 20);
    const jsonHeaders = { "Content-Type": "application/json" };
    const paired = await remoteRequest("POST", "/api/remote/pair", { headers: jsonHeaders, body: JSON.stringify({ code, name: "e2e" }) });
    assert.equal(paired.status, 200, paired.text);
    const token = JSON.parse(paired.text).token;
    const auth = { Authorization: "Bearer " + token };
    assert.equal((await remoteRequest("POST", "/api/remote/pair", { headers: jsonHeaders, body: JSON.stringify({ code, name: "ulang" }) })).status, 401); // kode sekali pakai
    assert.equal((await remoteRequest("GET", "/api/conversations", { headers: auth })).status, 200);
    assert.equal((await remoteRequest("GET", "/api/secrets", { headers: auth })).status, 403);
    assert.equal((await remoteRequest("PUT", "/api/remote", { headers: { ...auth, ...jsonHeaders }, body: "{}" })).status, 403);
    assert.equal((await remoteRequest("GET", "/api/conversations")).status, 401);
    assert.equal((await remoteRequest("GET", "/api/conversations", { headers: { Host: "evil.example.com", ...auth } })).status, 403);
    assert.equal((await remoteRequest("GET", "/api/conversations", { headers: { ...auth, "Tailscale-Funnel-Request": "?1" } })).status, 403);
    const ui = await remoteRequest("GET", "/");
    assert.equal(ui.status, 200);
    assert.match(ui.headers["content-security-policy"], /script-src 'self' 'wasm-unsafe-eval'/);
    assert.equal(await page.evaluate(`fetch(window.works.apiBase + '/api/remote/devices/x', { method: 'DELETE', headers: { Authorization: 'Bearer ' + window.works.token } }).then((r) => r.status)`), 404); // desktop tetap bisa mengelola
    await page.evaluate(`fetch(window.works.apiBase + '/api/remote', { method: 'PUT', headers: { Authorization: 'Bearer ' + window.works.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ remote_enabled: false }) })`);
    await waitFor(() => remoteRequest("GET", "/health").then(() => false, () => true), { timeout: 15_000, label: "listener remote mati" });
  });

  await step("side chat IPC: id tab divalidasi, jendela OS terbuka dengan rute side-chat-window, set-on-top hanya dari jendela itu, send-to-main mengembalikan tab", async () => {
    await page.evaluate(`(() => { window.__sc = []; const d = window.works.desktop; d.onSideChatWindowClosed((id) => window.__sc.push(['closed', id])); d.onSideChatSentToMain((id) => window.__sc.push(['returned', id])); })()`);
    const reject = (expr) => page.evaluate(`${expr}.then(() => 'diterima', (error) => String(error.message))`);
    for (const bad of ["'../x'", "''", "'a b'", "42", "({})"]) assert.match(await reject(`window.works.desktop.openSideChatWindow(${bad})`), /id tab tidak valid/, bad);
    assert.match(await reject("window.works.desktop.setSideChatOnTop(true)"), /bukan jendela side chat/); // jendela utama bukan jendela side chat
    assert.match(await reject("window.works.desktop.sendSideChatToMain()"), /bukan jendela side chat/);
    for (const bad of ["null", "({})", "({ html: '', filename: 'a' })", "({ html: '<p>x</p>', filename: 3 })"]) assert.match(await reject(`window.works.desktop.exportPdf(${bad})`), /tidak valid/, bad); // L3.15b: ditolak sebelum dialog simpan
    assert.equal(await page.evaluate("window.works.desktop.openSideChatWindow('e2e-tab-1')"), true);
    await waitFor(async () => (await listTargets(debugPort)).some((target) => target.url.includes("#/side-chat-window?tab=e2e-tab-1")), { timeout: 20_000, label: "jendela side chat" });
    const side = await connectPage(debugPort, { urlIncludes: "#/side-chat-window" });
    try {
      await waitFor(() => side.evaluate("document.querySelector('[data-side-chat-window]')?.dataset.sideChatWindow === 'e2e-tab-1'"), { timeout: 20_000, label: "rute side-chat-window" });
      assert.equal(await side.evaluate("document.querySelector('aside, nav') === null"), true); // tanpa sidebar aplikasi
      assert.match(await side.evaluate("window.works.desktop.openSideChatWindow('../x').then(() => 'diterima', (error) => String(error.message))"), /id tab tidak valid/);
      assert.match(await side.evaluate("window.works.desktop.setSideChatOnTop('ya').then(() => 'diterima', (error) => String(error.message))"), /boolean/);
      assert.equal(await side.evaluate("window.works.desktop.setSideChatOnTop(true)"), true);
      assert.equal(await side.evaluate("window.works.desktop.setSideChatOnTop(false)"), false);
      assert.equal(await side.evaluate("window.works.desktop.sendSideChatToMain()"), true);
    } finally {
      side.close?.();
    }
    await waitFor(async () => !(await listTargets(debugPort)).some((target) => target.url.includes("#/side-chat-window")), { timeout: 20_000, label: "jendela side chat tertutup" });
    await waitFor(() => page.evaluate("window.__sc.length === 1"), { timeout: 10_000, label: "pemberitahuan ke jendela utama" });
    assert.deepEqual(await page.evaluate("window.__sc"), [["returned", "e2e-tab-1"]]); // tepat satu: dikembalikan, bukan "closed" juga
  });

  await step("navigasi keluar diblokir dan window.open tidak membuka jendela baru", async () => {
    const before = (await listTargets(debugPort)).filter((target) => target.type === "page").length;
    await page.evaluate(`(() => { window.open('https://example.com/'); try { location.href = 'https://example.com/'; } catch {} return true; })()`);
    await sleep(1500);
    assert.equal(await page.evaluate("location.origin"), "app://works");
    const after = (await listTargets(debugPort)).filter((target) => target.type === "page").length;
    assert.equal(after, before);
  });

  await step("tombol X menyembunyikan jendela ke tray (backend tetap hidup) dan petunjuk tray muncul sekali", async () => {
    closeWindowLikeX();
    await waitFor(async () => (await page.evaluate("document.visibilityState")) === "hidden", { timeout: 10_000, label: "jendela tersembunyi" });
    assert.equal(exited, false);
    assert.equal(await fetch(`${apiBase}/health`).then((r) => r.ok, () => false), true);
    const hints = readFileSync(notifyLog, "utf8").split(/\r?\n/).filter((entry) => entry.includes("still running in the tray"));
    assert.equal(hints.length, 1);
  });

  await step("tray: mematikan keepRunningOnClose membuat X sama dengan Quit; backend ikut mati", async () => {
    // Membuka Works lagi (instance kedua) harus memunculkan jendela yang tersembunyi, bukan memulai aplikasi kedua.
    const second = spawn(electronPath, [desktopDir], { env, stdio: "ignore", windowsHide: true });
    await waitFor(async () => (await page.evaluate("document.visibilityState")) === "visible", { timeout: 15_000, label: "jendela muncul lagi" });
    await waitFor(() => second.exitCode !== null, { timeout: 15_000, label: "instance kedua keluar" });
    await page.evaluate(`window.works.desktop.setSettings({ keepRunningOnClose: false })`);
    closeWindowLikeX();
    await waitFor(() => exited, { timeout: 30_000, label: "proses Electron berhenti" });
    await waitFor(async () => !(await fetch(`${apiBase}/health`, { signal: AbortSignal.timeout(1500) }).then((r) => r.ok, () => false)), { timeout: 20_000, label: "backend mati" });
    const pid = backendPid(dataDir);
    assert.ok(pid, "pid backend tidak ada di backend.log");
    assert.equal(isAlive(pid), false, "proses backend masih hidup setelah Quit");
  });

  await step("Electron dimatikan paksa (tanpa Quit): watchdog membuat backend keluar sendiri", async () => {
    const orphanData = mkdtempSync(join(tmpdir(), "works-e2e-orphan-"));
    const child = spawn(electronPath, [desktopDir], { env: { ...env, WORKS_DATA_DIR: orphanData, WORKS_DEBUG_PORT: "" }, stdio: "ignore", windowsHide: true });
    try {
      const log = join(orphanData, "desktop", "logs", "backend.log");
      const port = await waitFor(() => (existsSync(log) ? /\(port (\d+)\)/.exec(readFileSync(log, "utf8"))?.[1] : null), { timeout: 30_000, label: "log backend" });
      await waitFor(() => fetch(`http://127.0.0.1:${port}/health`).then((r) => r.ok, () => false), { timeout: 60_000, label: "backend sehat" });
      const pid = backendPid(orphanData);
      assert.ok(pid && isAlive(pid));
      process.kill(child.pid); // TerminateProcess: tanpa handler, tanpa taskkill /T, anak tidak ikut mati
      await waitFor(() => !isAlive(pid), { timeout: 15_000, label: "backend keluar sendiri" });
    } finally {
      try {
        child.kill();
      } catch {
        // sudah mati
      }
      await sleep(1000);
      try {
        rmSync(orphanData, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
      } catch {
        // Windows: folder sementara masih terkunci proses supervisor yang tersisa; asersi uji sudah lulus, sisa folder tidak mengubah hasil
      }
    }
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
