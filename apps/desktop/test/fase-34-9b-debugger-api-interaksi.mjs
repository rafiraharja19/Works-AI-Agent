/**
 * Fase 34.9b: API loopback bertoken untuk debugger tab browser. Dua peluncuran Electron:
 *  A) port debug dev dipakai HANYA untuk membuka tab lewat renderer Works; operasi diuji lewat API (token dari berkas uji dev-only).
 *  B) tanpa WORKS_DEBUG_PORT: argv proses Electron tanpa --remote-debugging-port, dan satu-satunya port yang mendengar di pohon proses = port API (loopback).
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), join(repoRoot, "..", "shiner", "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const waitFor = async (fn, timeout = 25_000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = await fn().catch(() => null);
    if (value) return value;
    await sleep(200);
  }
  return null;
};

const PAGE = `<!doctype html><meta charset="utf-8"><title>agent test</title><body style="font:16px system-ui;padding:24px"><h1>Agent page</h1>
<button id="b" onclick="document.title='clicked'">Go</button><input id="t" aria-label="Name" oninput="document.title='typed:'+this.value"><input id="p" type="password" aria-label="Secret"></body>`;
const web = await new Promise((resolve) => {
  const server = createServer((_req, res) => (res.writeHead(200, { "Content-Type": "text/html" }), res.end(PAGE)));
  server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
});
const TEST_URL = `http://127.0.0.1:${web.port}/`;

function launch({ debugPort }) {
  const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-9b-"));
  const apiFile = join(dataDir, "agent-api.json");
  const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost", WORKS_TEST_AGENT_API_FILE: apiFile };
  if (debugPort) env.WORKS_DEBUG_PORT = String(debugPort);
  else delete env.WORKS_DEBUG_PORT;
  delete env.ELECTRON_RUN_AS_NODE;
  return { child: spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" }), apiFile };
}
const openTab = (page, tabId, url) => page.evaluate(`window.works.desktop.browser.open({ tabId: ${JSON.stringify(tabId)}, url: ${JSON.stringify(url)}, bounds: { x: 300, y: 80, width: 700, height: 500 } })`);

// --- A ---------------------------------------------------------------------------------------------------------------------------
{
  const debugPort = await freePort();
  const { child, apiFile } = launch({ debugPort });
  try {
    const page = await waitForPage(debugPort, { timeout: 90_000 });
    await page.send("Page.bringToFront").catch(() => undefined);
    await openTab(page, "agent-tab-1", TEST_URL);
    const conn = await waitFor(async () => JSON.parse(readFileSync(apiFile, "utf8")), 30_000);
    check("API menulis alamat+token ke berkas uji dev-only", conn?.port && conn?.token);
    const rpc = async (method, params, token = conn.token) => {
      const res = await fetch(`http://127.0.0.1:${conn.port}/rpc`, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { "X-Works-Token": token } : {}) }, body: JSON.stringify({ method, params }) });
      return res.status === 200 ? res.json() : { status: res.status };
    };
    check("token hilang ditolak (403)", (await rpc("snapshot", {}, null)).status === 403);
    check("token salah ditolak (403)", (await rpc("snapshot", {}, "0".repeat(48))).status === 403);
    check("id tab tak dikenal ditolak", (await rpc("lease.acquire", { tabId: "tidak-ada" })).error);
    for (const id of ["main", "side-chat", "1", "app://works/", "../x"]) check(`jendela Works tak bisa disasar (${id})`, (await rpc("lease.acquire", { tabId: id })).error);

    await waitFor(async () => (await page.evaluate(`window.works.desktop.browser.state({ tabId: "agent-tab-1" })`)).title === "agent test");
    const lease = (await rpc("lease.acquire", { tabId: "agent-tab-1" })).result;
    check("sewa didapat", lease?.leaseId);
    check("sewa kedua ditolak (satu pemegang)", (await rpc("lease.acquire", { tabId: "agent-tab-1" })).error === "tab sedang disewa");
    const L = { leaseId: lease.leaseId };

    const snap = (await rpc("snapshot", L)).result;
    check("snapshot memuat tombol dan kolom ber-ref", /@e\d+ button "Go"/.test(snap?.snapshot ?? "") && /@e\d+ textbox "Name"/.test(snap.snapshot) && snap.untrusted === true, snap?.snapshot);
    const ref = (name) => new RegExp(`(@e\\d+) \\w+ "${name}"`).exec(snap.snapshot)?.[1];
    const title = () => page.evaluate(`window.works.desktop.browser.state({ tabId: "agent-tab-1" })`).then((s) => s.title);
    const clicked = await rpc("click", { ...L, ref: ref("Go") });
    check("click lewat API mengubah halaman", await waitFor(async () => (await title()) === "clicked"), JSON.stringify(clicked) + JSON.stringify(await page.evaluate(`window.works.desktop.browser.state({ tabId: "agent-tab-1" })`)));
    await rpc("type", { ...L, ref: ref("Name"), text: "hai" });
    check("type lewat API mengisi kolom", await waitFor(async () => (await title()) === "typed:hai"));
    check("type ke kolom sandi ditolak", (await rpc("type", { ...L, ref: ref("Secret"), text: "x" })).error === "kolom sandi ditolak");
    const shot = (await rpc("screenshot", L)).result;
    check("screenshot PNG dalam batas ukuran", shot?.dataUrl?.startsWith("data:image/png;base64,") && shot.dataUrl.length < 6 * 1024 * 1024, shot ? "" : JSON.stringify(await rpc("screenshot", L)));
    check("navigate ke skema terlarang ditolak", (await rpc("navigate", { ...L, url: "file:///C:/Windows/win.ini" })).error);
    const worksPort = new URL(page.url ?? "http://x").port;
    const nav = await rpc("navigate", { ...L, url: `${TEST_URL}?x=1` });
    check("navigate ke URL sah jalan", nav.result?.url === `${TEST_URL}?x=1`);
    const backend = await page.evaluate(`window.works?.desktop?.backendOrigin ?? null`).catch(() => null);
    if (backend) check("navigate ke port backend Works ditolak", (await rpc("navigate", { ...L, url: `${backend}/api/health` })).error);
    check("ref basi setelah navigasi ditolak", (await rpc("click", { ...L, ref: ref("Go") })).error);

    await page.evaluate(`window.works.desktop.browser.close({ tabId: "agent-tab-1" })`);
    check("sewa dilepas saat tab ditutup", (await rpc("snapshot", L)).error === "sewa tidak valid");
    check("tab yang ditutup tidak bisa disewa lagi", (await rpc("lease.acquire", { tabId: "agent-tab-1" })).error);
    void worksPort;
  } finally {
    killProcessTree(child);
  }
}

// --- B ---------------------------------------------------------------------------------------------------------------------------
{
  const { child, apiFile } = launch({ debugPort: null });
  try {
    // Tanpa port debug dev, tab pertama tak bisa dibuka dari luar; server API baru hidup saat tab browser pertama dibuat, jadi pakai renderer lewat pipe tidak ada.
    // Karena itu B hanya memeriksa argv dan port yang mendengar sebelum dan sesudah jendela siap.
    await sleep(15_000);
    const ps = execFileSync("powershell", ["-NoProfile", "-Command", `$root=${child.pid}; function K($p){ $p; Get-CimInstance Win32_Process -Filter "ParentProcessId=$p" | ForEach-Object { K $_.ProcessId } }; $ids = K $root; Get-CimInstance Win32_Process | Where-Object { $ids -contains $_.ProcessId -and ($_.Name -like 'electron*' -or $_.Name -like 'Works*') } | ForEach-Object { $_.CommandLine }`], { encoding: "utf8" });
    check("argv proses Electron tanpa --remote-debugging-port", ps.trim().length > 0 && !/remote-debugging/i.test(ps));
    const pids = execFileSync("powershell", ["-NoProfile", "-Command", `$root=${child.pid}; function K($p){ $p; Get-CimInstance Win32_Process -Filter "ParentProcessId=$p" | ForEach-Object { K $_.ProcessId } }; $ids = K $root; (Get-CimInstance Win32_Process | Where-Object { $ids -contains $_.ProcessId -and ($_.Name -like 'electron*' -or $_.Name -like 'Works*') } | ForEach-Object { $_.ProcessId }) -join ','`], { encoding: "utf8" }).trim().split(",").map(Number);
    const net = execFileSync("netstat", ["-ano", "-p", "TCP"], { encoding: "utf8" });
    const listening = net.split(/\r?\n/).filter((l) => /LISTENING/.test(l)).map((l) => l.trim().split(/\s+/)).filter((c) => pids.includes(Number(c[4])));
    check("proses Electron (bukan backend Python) tidak mendengar di port apa pun sebelum tab browser dibuka", listening.length === 0, JSON.stringify(listening.map((c) => c[1])));
    check("tidak ada berkas API tanpa tab browser", !existsSync(apiFile));
  } finally {
    killProcessTree(child);
  }
}

web.server.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
