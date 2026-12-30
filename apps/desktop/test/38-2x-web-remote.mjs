/**
 * Web remote 38.2x: backend Python SEMENTARA + gerbang remote 127.0.0.1, dibuka di jendela TANPA preload (seperti peramban di HP), dipasangkan
 * lewat kode sekali pakai. Jendela aplikasi tidak bisa dipakai: preload-nya mengalahkan token perangkat.
 *
 *   node apps/desktop/test/38-2x-web-remote.mjs     (butuh `npm run build` di apps/ui)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..", "..");
const agentDir = join(repoRoot, "services", "agent");
const outDir = join(repoRoot, "docs", "design", "screenshots", "jawaban-bubble");
const python = [process.env.WORKS_PYTHON, join(agentDir, ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitFor(fn, timeout = 20_000) {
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
  return null;
}
const results = [];
const check = (name, ok, detail = "") => {
  results.push(ok);
  console.log("  " + (ok ? "OK   " : "GAGAL") + " " + name + (detail ? " — " + detail : ""));
};

const dataDir = mkdtempSync(join(tmpdir(), "works-38-2x-remote-"));
const seed = JSON.parse(execFileSync(python, ["-I", join(here, "38-2x-seed.py"), dataDir, "http://127.0.0.1:9/v1", mkdtempSync(join(tmpdir(), "works-38-2x-kerja-"))], { encoding: "utf8" }).trim().split("\n").pop());
const apiPort = await freePort();
const token = "uji-38-2x";
const env = { ...process.env, WORKS_DATA_DIR: dataDir, PORT: String(apiPort), WORKS_API_TOKEN: token, NO_PROXY: "127.0.0.1,localhost", PYTHONUTF8: "1" };
delete env.WORKS_DB_PATH;
delete env.ELECTRON_RUN_AS_NODE;
const startBackend = () => spawn(python, ["main.py"], { cwd: agentDir, env, stdio: "ignore" });
let backend = startBackend();
let electron;
const api = async (method, path, body) => (await fetch(`http://127.0.0.1:${apiPort}${path}`, { method, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: body && JSON.stringify(body) })).json();

try {
  if (!(await waitFor(async () => (await fetch(`http://127.0.0.1:${apiPort}/health`)).ok, 60_000))) throw new Error("backend tidak hidup");
  const { listener } = await api("PUT", "/api/remote", { remote_enabled: true, remote_hostname: "works.example.ts.net" });
  const code = (await api("POST", "/api/remote/pairing")).url?.split("code=")[1];
  check("gerbang menyala dan kode pairing dibuat", !!listener?.running && !!code, JSON.stringify(listener));
  const origin = `http://127.0.0.1:${listener.port}`;
  const appDir = mkdtempSync(join(tmpdir(), "works-38-2x-peramban-"));
  writeFileSync(join(appDir, "package.json"), JSON.stringify({ name: "peramban-uji", main: "main.js" }));
  writeFileSync(join(appDir, "main.js"), `const { app, BrowserWindow } = require("electron"); app.setPath("userData", ${JSON.stringify(join(appDir, "profil"))}); app.whenReady().then(() => new BrowserWindow({ width: 1280, height: 800 }).loadURL(${JSON.stringify(`${origin}/#/pair?code=${code}`)}));`);
  const debugPort = await freePort();
  electron = spawn(createRequire(import.meta.url)("electron"), [appDir, `--remote-debugging-port=${debugPort}`], { env, stdio: "ignore" });
  const page = await waitFor(() => connectPage(debugPort, { urlIncludes: origin }), 60_000);
  await page.send("Page.enable");
  const ev = (expression) => page.evaluate(expression);
  const size = (width, height) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  const shot = async (name) => writeFileSync(join(outDir, name + ".png"), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
  check("perangkat terpasang (tanpa preload)", !!(await waitFor(() => ev("!window.works && location.hash === '#/chat'"), 20_000)));
  // Permintaan tanpa token saat halaman pairing memicu pembatas (429, di memori) untuk loopback: mulai ulang backend agar bersih.
  backend.kill();
  await sleep(1500);
  backend = startBackend();
  await waitFor(async () => (await fetch(`${origin}/health`)).ok, 60_000);
  await page.send("Page.navigate", { url: `${origin}/#/chat` });
  await waitFor(() => ev("location.origin === " + JSON.stringify(origin) + " && !!document.querySelector('[data-composer-input]')"), 30_000);
  console.log("    halaman: " + (await ev("location.href")));
  await ev(`(localStorage.setItem('works.appearance', JSON.stringify({ answers: 'bubble' })), localStorage.setItem('works.theme', 'dark'), location.hash = '#/chat?c=${seed.mixed.id}')`);
  await page.send("Page.reload");
  const shown = await waitFor(() => ev(`!!document.querySelector('[id="msg-${seed.mixed.anchor}"]') && document.documentElement.dataset.answers === 'bubble'`), 30_000);
  check("percakapan terbuka dalam mode bubble", !!shown);
  const geometry = () => ev(`(() => { const out = { pieces: 0, bad: [], hscroll: document.documentElement.scrollWidth > innerWidth + 1 };
    for (const prose of document.querySelectorAll('[data-bot-bubble] > .chat-prose')) for (const kid of prose.children) {
      if (kid.matches('div:not([data-chat-section]), figure, [data-media]') || !kid.getBoundingClientRect().height) continue;
      out.pieces += 1; const s = getComputedStyle(kid);
      if (s.backgroundColor === 'rgba(0, 0, 0, 0)' && s.backgroundImage === 'none') out.bad.push(kid.tagName);
    }
    return out; })()`);
  for (const [width, height, name] of [[1280, 800, "web-remote-bubble-dark"], [390, 800, "web-remote-bubble-dark-390"]]) {
    await size(width, height);
    await sleep(1200);
    const geo = await geometry();
    check(`${width}px: potongan berlatar, tanpa scroll mendatar`, geo.pieces > 0 && !geo.bad.length && !geo.hscroll, JSON.stringify(geo));
    check(`${width}px: cari teks menemukan isi bubble`, await ev("(getSelection().removeAllRanges(), window.find('Text between the table', false, false, true))"));
    await ev("getSelection().removeAllRanges()");
    await shot(name);
  }
} catch (error) {
  check("berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron?.kill();
  backend.kill();
  console.log(`\n${results.filter(Boolean).length}/${results.length} OK`);
  process.exit(results.every(Boolean) ? 0 : 1);
}
