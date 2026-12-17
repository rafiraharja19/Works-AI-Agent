/**
 * Fase 34.9d: banner kendali tab agen dengan Electron sungguhan. Memeriksa:
 *  - banner "running" muncul saat sewa API aktif;
 *  - klik/ketik agen lewat API (CDP) TIDAK menjeda; input dari klien CDP lain (bukan lewat API agen) menjeda;
 *  - saat dijeda, API ditolak "dijeda pemilik" dan banner "paused" tampil; Continue melanjutkan;
 *  - Stop melepas sewa (panggilan berikutnya ditolak) dan banner hilang; screenshot terang dan gelap.
 * Env: FASE349D_OUT = folder screenshot.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, listTargets, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");
const outDir = process.env.FASE349D_OUT ?? join(here, "out", "shots");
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
<button id="b" style="position:fixed;left:20px;top:200px;width:160px;height:60px" onclick="document.title='clicked'">Send</button></body>`;
const web = await new Promise((resolve) => {
  const server = createServer((req, res) => (res.writeHead(200, { "Content-Type": "text/html" }), res.end(PAGE)));
  server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
});
const TEST_URL = `http://127.0.0.1:${web.port}/`;

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-9d-"));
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
  const conn = await waitFor(async () => JSON.parse(readFileSync(apiFile, "utf8")), 40_000);
  check("API tab agen hidup", conn?.port && conn?.token);
  const rpc = async (method, params) => {
    const res = await fetch(`http://127.0.0.1:${conn.port}/rpc`, { method: "POST", headers: { "Content-Type": "application/json", "X-Works-Token": conn.token }, body: JSON.stringify({ method, params }) });
    return res.status === 200 ? res.json() : { status: res.status };
  };
  const banner = () => page.evaluate(`(() => { const b = document.querySelector("[data-browser-agent-banner]"); return b ? (b.dataset.browserAgentBanner || b.textContent) : null; })()`);
  const bannerText = () => page.evaluate(`document.querySelector("[data-browser-agent-banner]")?.textContent ?? ""`);
  const clickBannerButton = (label) => page.evaluate(`[...document.querySelectorAll("[data-browser-agent-banner] button")].find((b) => b.textContent.trim() === ${JSON.stringify(label)})?.click()`);

  await page.evaluate(`location.hash = "#/chat"`);
  const opened = await rpc("tab.open", { url: TEST_URL });
  const tabId = opened.result?.tabId;
  check("tab.open membuka tab agen", tabId?.startsWith("agent-"));
  const lease = (await rpc("lease.acquire", { tabId })).result;
  check("sewa didapat", lease?.leaseId);
  const L = { leaseId: lease?.leaseId };
  await waitFor(async () => (await rpc("snapshot", L)).result?.snapshot?.includes("Contact form"));
  const snap = (await rpc("snapshot", L)).result.snapshot;
  const ref = (name) => new RegExp(`(@e\\d+) \\w+ "${name}"`).exec(snap)?.[1];
  const title = () => page.evaluate(`window.works.desktop.browser.state({ tabId: ${JSON.stringify(tabId)} })`).then((s) => s.title).catch(() => null);
  await page.evaluate(`[...document.querySelectorAll('[role="tab"]')].find((t) => t.textContent.includes("agent form"))?.click()`);
  check("banner 'dikendalikan' tampil saat sewa aktif", await waitFor(async () => /controlling/i.test(await bannerText())), await bannerText());

  // input agen (CDP lewat API) tidak menjeda
  await rpc("type", { ...L, ref: ref("Name"), text: "Ada" });
  await rpc("click", { ...L, ref: ref("Send") });
  check("agen mengisi dan mengklik", await waitFor(async () => (await title()) === "clicked"));
  await sleep(500);
  check("input agen lewat API tidak menjeda", /controlling/i.test(await bannerText()) && !(await rpc("url", L)).error, await bannerText());

  // input dari klien CDP lain (bukan API agen) = proxy input pemilik
  const target = (await listTargets(debugPort)).find((t) => t.type === "page" && t.url.startsWith(TEST_URL));
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok) => ws.addEventListener("open", ok, { once: true }));
  let id = 0;
  const send = (method, params) => new Promise((ok) => { const my = ++id; const on = (m) => { const d = JSON.parse(m.data); if (d.id === my) (ws.removeEventListener("message", on), ok(d)); }; ws.addEventListener("message", on); ws.send(JSON.stringify({ id: my, method, params })); });
  const theme = async (name) => {
    await page.evaluate(`(localStorage.setItem("works.theme", ${JSON.stringify(name)}), window.works.desktop.setTheme(${JSON.stringify(name)}), document.documentElement.setAttribute("data-theme", ${JSON.stringify(name)}))`);
    await sleep(600);
  };
  await theme("light");
  await shot("light-agent");
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: 100, y: 230, button: "left", clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 100, y: 230, button: "left", clickCount: 1 });
  const paused = await waitFor(async () => /paused/i.test(await bannerText()));
  check("input non-agen menjeda dan banner 'dijeda' tampil", paused, await bannerText());
  const rejected = await rpc("url", L);
  check("API menolak 'dijeda pemilik' saat dijeda", rejected.error === "dijeda pemilik", JSON.stringify(rejected));
  await shot("light-paused");
  await theme("dark");
  await shot("dark-paused");
  await clickBannerButton("Continue");
  check("Continue melanjutkan (API diterima, banner 'dikendalikan')", await waitFor(async () => !(await rpc("url", L)).error && /controlling/i.test(await bannerText())), await bannerText());
  await shot("dark-agent");
  await clickBannerButton("Stop");
  check("Stop menghilangkan banner", await waitFor(async () => (await banner()) === null));
  const after = await rpc("url", L);
  check("Stop melepas sewa (panggilan berikutnya ditolak)", Boolean(after.error), JSON.stringify(after));
  ws.close();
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
