/**
 * Fase 34.15 / G-6: ambil alih tab agen dengan input OS ASLI (SendInput lewat PowerShell, bukan CDP / sendInputEvent / orca-computer-use), hanya ke jendela Electron uji ini.
 * Dibuktikan: klik OS di tab agen menjeda sewa (banner "paused", API menolak "dijeda pemilik"), klik mendarat di halaman, ketikan OS masuk ke kolom, Continue melanjutkan.
 * CATATAN: butuh mesin idle (tanpa orang/alat lain menggerakkan mouse). Skrip PowerShell membatalkan input bila jendela uji bukan foreground / bukan di bawah kursor. Jendela uji memakai posisi layar nyata.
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

const ps = (...a) => execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(here, "fase-34-15-os-input.ps1"), ...a], { encoding: "utf8" }).trim();
const PAGE = `<!doctype html><meta charset="utf-8"><title>agent form</title><body style="font:16px system-ui;padding:24px;background:#fff;color:#111"><h1>Contact form</h1>
<input id="t" aria-label="Name" style="position:fixed;left:20px;top:300px;width:300px;height:40px" oninput="document.title='typed:'+this.value">
<button id="b" style="position:fixed;left:20px;top:200px;width:160px;height:60px" onclick="document.title='clicked'">Send</button></body>`;
const web = await new Promise((resolve) => {
  const server = createServer((req, res) => (res.writeHead(200, { "Content-Type": "text/html" }), res.end(PAGE)));
  server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
});
const TEST_URL = `http://127.0.0.1:${web.port}/`;
const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-15-g6-"));
const apiFile = join(dataDir, "agent-api.json");
const debugPort = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost", WORKS_TEST_AGENT_API_FILE: apiFile, WORKS_DEBUG_PORT: String(debugPort), WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

try {
  const page = await waitForPage(debugPort, { timeout: 90_000 });
  await page.send("Page.enable");
  await waitFor(() => page.evaluate(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const conn = await waitFor(async () => JSON.parse(readFileSync(apiFile, "utf8")), 40_000);
  const rpc = async (method, params) => {
    const res = await fetch(`http://127.0.0.1:${conn.port}/rpc`, { method: "POST", headers: { "Content-Type": "application/json", "X-Works-Token": conn.token }, body: JSON.stringify({ method, params }) });
    return res.status === 200 ? res.json() : { status: res.status };
  };
  const bannerText = () => page.evaluate(`document.querySelector("[data-browser-agent-banner]")?.textContent ?? ""`);
  const clickBannerButton = (label) => page.evaluate(`[...document.querySelectorAll("[data-browser-agent-banner] button")].find((b) => b.textContent.trim() === ${JSON.stringify(label)})?.click()`);
  await page.evaluate(`location.hash = "#/chat"`);
  const opened = await rpc("tab.open", { url: TEST_URL });
  const tabId = opened.result?.tabId;
  check("tab.open membuka tab agen", tabId?.startsWith("agent-"));
  const lease = (await rpc("lease.acquire", { tabId })).result;
  const L = { leaseId: lease?.leaseId };
  check("sewa didapat", lease?.leaseId);
  await waitFor(async () => (await rpc("snapshot", L)).result?.snapshot?.includes("Contact form"));
  const title = () => page.evaluate(`window.works.desktop.browser.state({ tabId: ${JSON.stringify(tabId)} })`).then((s) => s.title).catch(() => null);
  const bannerOk = await waitFor(async () => { await page.evaluate(`[...document.querySelectorAll('[role="tab"]')].find((x) => x.textContent.includes("agent form"))?.click()`); return /controlling/i.test(await bannerText()); }, 40_000);
  check("banner 'controlling' tampil", bannerOk, await bannerText());
  await sleep(800);

  const info = JSON.parse(ps("info", "-ProcId", String(child.pid)));
  const geo = JSON.parse(await page.evaluate(`JSON.stringify((() => { const r = document.querySelector('[data-browser-host="${tabId}"]').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height, dpr: window.devicePixelRatio }; })())`));
  console.log("geometri", JSON.stringify({ info, geo }));
  const at = (px, py) => [Math.round(info.cx + (geo.l + px) * geo.dpr), Math.round(info.cy + (geo.t + py) * geo.dpr)];
  const click = (px, py) => { const [x, y] = at(px, py); return ps("click", "-ProcId", String(child.pid), "-X", String(x), "-Y", String(y)); };
  const before = await title();
  check("sebelum input OS: judul halaman 'agent form'", before === "agent form", String(before));

  check("klik OS asli di tombol Send terkirim", click(100, 230) === "clicked");
  check("klik OS mendarat di halaman agen (judul 'clicked')", await waitFor(async () => (await title()) === "clicked"), String(await title()));
  check("klik OS menjeda sewa (banner 'paused')", await waitFor(async () => /paused/i.test(await bannerText())), await bannerText());
  const rejected = await rpc("url", L);
  check("API agen menolak 'dijeda pemilik'", rejected.error === "dijeda pemilik", JSON.stringify(rejected));

  click(100, 320);
  check("ketikan OS asli terkirim", ps("type", "-ProcId", String(child.pid), "-Text", "hi") === "typed");
  check("ketikan OS masuk ke kolom halaman agen (judul 'typed:hi')", await waitFor(async () => (await title()) === "typed:hi"), String(await title()));

  await clickBannerButton("Continue");
  check("Continue melanjutkan sewa", await waitFor(async () => !(await rpc("url", L)).error && /controlling/i.test(await bannerText())), await bannerText());
} catch (error) {
  console.error(error);
  check("skrip tidak galat", false, String(error?.message ?? error));
} finally {
  killProcessTree(child);
  web.server.close();
}
console.log(results.every((r) => r.ok) ? "SEMUA OK" : "ADA YANG GAGAL");
process.exit(results.every((r) => r.ok) ? 0 : 1);
