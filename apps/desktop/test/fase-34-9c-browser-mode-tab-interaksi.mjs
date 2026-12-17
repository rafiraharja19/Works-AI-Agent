/**
 * Fase 34.9c: mode `tab` dengan Electron sungguhan (satu jendela). Memeriksa:
 *  - tab agen dibuka lewat API (tab.open) di partisi `persist:works-agent-tab`, diisi dan diklik, muncul di Works;
 *  - cookie partisi agen tidak dibagi dengan partisi pemilik;
 *  - token API tidak ada di renderer; backend tahu koneksi (tab_connected) tanpa membocorkannya;
 *  - pengaturan mode "Agent tab" tersimpan; kartu izin "Open <situs>" tampil; screenshot terang dan gelap.
 * Env: FASE349C_OUT = folder screenshot (default test/out/shots).
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");
const outDir = process.env.FASE349C_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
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

const PAGE = `<!doctype html><meta charset="utf-8"><title>agent form</title><body style="font:16px system-ui;padding:24px;background:#fff;color:#111"><h1>Contact form</h1>
<label>Name <input id="t" aria-label="Name" oninput="document.title='typed:'+this.value"></label>
<button id="b" onclick="document.title='clicked'">Send</button><input id="p" type="password" aria-label="Secret"></body>`;
const web = await new Promise((resolve) => {
  const server = createServer((req, res) => {
    res.setHeader("Set-Cookie", "who=server; Path=/");
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(PAGE);
  });
  server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
});
const TEST_URL = `http://127.0.0.1:${web.port}/`;

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-9c-"));
const convId = execFileSync(python, ["-I", join(here, "fase-34-9c-seed.py"), dataDir], { encoding: "utf8", env: { ...process.env, WORKS_DATA_DIR: dataDir } }).trim().split(/\r?\n/).pop();
const apiFile = join(dataDir, "agent-api.json");
const debugPort = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost", WORKS_TEST_AGENT_API_FILE: apiFile, WORKS_DEBUG_PORT: String(debugPort), WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

try {
  const page = await waitForPage(debugPort, { timeout: 90_000 });
  await page.send("Page.enable");
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => page.evaluate(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const shot = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
  const backend = (path, init = {}) => page.evaluate(`fetch(window.works.apiBase + ${JSON.stringify(path)}, { ...${JSON.stringify(init)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" } }).then(async (r) => ({ status: r.status, text: await r.text() }))`);

  const conn = await waitFor(async () => JSON.parse(readFileSync(apiFile, "utf8")), 40_000);
  check("API tab agen hidup bersama backend (berkas uji dev-only)", conn?.port && conn?.token);
  const rpc = async (method, params, token = conn.token) => {
    const res = await fetch(`http://127.0.0.1:${conn.port}/rpc`, { method: "POST", headers: { "Content-Type": "application/json", "X-Works-Token": token }, body: JSON.stringify({ method, params }) });
    return res.status === 200 ? res.json() : { status: res.status };
  };

  // --- token dan koneksi ---
  const status = JSON.parse((await waitFor(async () => { const r = await backend("/api/browser"); return JSON.parse(r.text).tab_connected ? r : null; }, 20_000))?.text ?? "{}");
  check("backend menerima koneksi tab agen (tab_connected)", status.tab_connected === true);
  const statusText = (await backend("/api/browser")).text;
  check("status backend tidak memuat token atau port API", !statusText.includes(conn.token) && !statusText.includes(String(conn.port)));
  check("GET koneksi tab agen tidak ada (write-only)", (await backend("/api/browser/tab-agent/connection")).status === 405);
  const leak = await page.evaluate(`JSON.stringify({ ls: { ...localStorage }, ss: { ...sessionStorage }, w: Object.keys(window.works).concat(Object.keys(window.works.desktop)), html: document.documentElement.outerHTML.length })`);
  check("token API tab agen tidak ada di renderer (storage, jembatan)", !leak.includes(conn.token));

  // --- tab agen: buka, isi, klik ---
  const opened = await rpc("tab.open", { url: TEST_URL });
  check("tab.open membuka tab agen", opened.result?.tabId?.startsWith("agent-"), JSON.stringify(opened));
  const tabId = opened.result?.tabId;
  const lease = (await rpc("lease.acquire", { tabId })).result;
  check("sewa tab agen didapat", lease?.leaseId);
  const L = { leaseId: lease?.leaseId };
  await waitFor(async () => (await rpc("snapshot", L)).result?.snapshot?.includes("Contact form"));
  const snap = (await rpc("snapshot", L)).result;
  check("snapshot memuat kolom dan tombol", /@e\d+ textbox "Name"/.test(snap?.snapshot ?? "") && snap?.untrusted === true);
  const ref = (name) => new RegExp(`(@e\\d+) \\w+ "${name}"`).exec(snap.snapshot)?.[1];
  const title = () => page.evaluate(`window.works.desktop.browser.state({ tabId: ${JSON.stringify(tabId)} })`).then((s) => s.title).catch(() => null);
  await rpc("type", { ...L, ref: ref("Name"), text: "Ada" });
  check("agen mengisi formulir di tab", await waitFor(async () => (await title()) === "typed:Ada"));
  await rpc("click", { ...L, ref: ref("Send") });
  check("agen mengklik tombol di tab", await waitFor(async () => (await title()) === "clicked"));
  check("mengetik ke kolom sandi ditolak", (await rpc("type", { ...L, ref: ref("Secret"), text: "x" })).error === "kolom sandi ditolak");
  check("tab agen ditandai agent di state", (await page.evaluate(`window.works.desktop.browser.state({ tabId: ${JSON.stringify(tabId)} })`)).agent === true);
  check("renderer tidak bisa membuka ulang tab agen sebagai tab pemilik", await page.evaluate(`window.works.desktop.browser.open({ tabId: ${JSON.stringify(tabId)}, url: "${TEST_URL}", bounds: { x: 0, y: 0, width: 400, height: 300 } }).then(() => false, () => true)`));
  const back = await rpc("blank", L);
  check("blank mengosongkan tab (about:blank)", back.result?.url === "about:blank" || (await rpc("url", L)).result?.url === "about:blank", JSON.stringify(back));
  await rpc("navigate", { ...L, url: TEST_URL });
  await waitFor(async () => (await title()) === "agent form");

  // --- cookie: partisi pemilik vs agen ---
  await page.evaluate(`window.works.desktop.browser.open({ tabId: "owner-1", url: "${TEST_URL}", bounds: { x: 300, y: 80, width: 700, height: 500 } })`);
  await waitFor(async () => (await page.evaluate(`window.works.desktop.browser.state({ tabId: "owner-1" })`)).title === "agent form");
  const sessions = await page.evaluate(`window.works.desktop.browser.state({ tabId: "owner-1" }).then((s) => !!s)`);
  check("tab pemilik terbuka di jendela Works", sessions);
  // Cookie tidak terlihat dari renderer; pemisahan partisi dibuktikan di browser-tab-agent-mode.test.mjs (cookie pemilik tidak terbaca di partisi agen).

  // --- pengaturan mode + kartu: screenshot terang/gelap ---
  const put = await backend("/api/browser", { method: "PUT", body: JSON.stringify({ enabled: true, mode: "tab" }) });
  check("mode tab tersimpan lewat PUT /api/browser", put.status === 200 && JSON.parse(put.text).mode === "tab", put.text.slice(0, 160));
  const again = await rpc("navigate", { ...L, url: TEST_URL });
  check("agen membuka ulang halaman uji sebelum screenshot", again.result?.url === TEST_URL, JSON.stringify(again));
  for (const theme of ["light", "dark"]) {
    await page.evaluate(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}), document.documentElement.setAttribute("data-theme", ${JSON.stringify(theme)}), location.hash = "#/chat")`); // tanpa reload: reload menutup tab agen di renderer
    await waitFor(() => page.evaluate(`typeof window.works === "object" && document.documentElement.dataset.theme === ${JSON.stringify(theme)}`), 30_000);
    await sleep(800);
    await page.evaluate(`window.works.desktop.browser.setVisible({ tabId: "owner-1", visible: false })`);
    await page.evaluate(`location.hash = "#/settings?section=browser"`);
    const seg = await waitFor(() => page.evaluate(`[...document.querySelectorAll('[role="radio"]')].some((r) => r.textContent.includes("Separate tab") && r.getAttribute("aria-checked") === "true")`), 15_000);
    check(`${theme}: pengaturan menandai Agent tab`, seg);
    await sleep(500);
    await shot(`${theme}-mode-setting`);
    await page.evaluate(`location.hash = "#/chat?c=${convId}"`);
    const card = await waitFor(() => page.evaluate(`document.body.innerText.includes("example.org")`), 15_000);
    check(`${theme}: kartu izin "Open <situs>" tampil`, card);
    await sleep(600);
    await shot(`${theme}-kartu-open-situs`);
    // tab agen berjalan: aktifkan tab kerja agen dari bilah tab
    await page.evaluate(`[...document.querySelectorAll('[role="tab"]')].find((t) => t.textContent.includes("agent form"))?.click()`);
    await sleep(1200);
    await shot(`${theme}-tab-agen-berjalan`);
    // WebContentsView asli tidak ikut tangkapan renderer; isi halaman agen diambil lewat API screenshot agen
    const pageShot = (await rpc("screenshot", L)).result;
    check(`${theme}: isi halaman tab agen tertangkap`, pageShot?.dataUrl?.startsWith("data:image/png;base64,"));
    if (pageShot?.dataUrl) writeFileSync(join(outDir, `${theme}-tab-agen-halaman.png`), Buffer.from(pageShot.dataUrl.split(",")[1], "base64"));
  }
} catch (error) {
  console.error(error);
  check("skrip tidak galat", false, String(error));
} finally {
  killProcessTree(child);
  web.server.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
