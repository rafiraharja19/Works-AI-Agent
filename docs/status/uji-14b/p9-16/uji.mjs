/**
 * 9.16: nomor baris untuk semua blok (1, 6, 14 baris), saklar nyala/mati, terang+gelap, 1280 dan 1712. Data SEMENTARA.
 *   node docs/status/uji-14b/p9-16/uji.mjs
 */
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage } from "../../../../apps/desktop/test/cdp.mjs";
import { findPython } from "../../../../apps/desktop/test/demo-data.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..", "..", "..", "..", "apps", "desktop");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dataDir = mkdtempSync(join(tmpdir(), "works-p916-"));
mkdirSync(join(dataDir, "desktop"), { recursive: true });
writeFileSync(join(dataDir, "desktop", "desktop-settings.json"), JSON.stringify({ updateFeedUrl: "off" }));
execFileSync(findPython(), ["-I", join(here, "seed_blok.py"), dataDir, join(desktopDir, "..", "..", "services", "agent")], { stdio: "inherit" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: findPython() };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const results = [];
const check = (name, ok, detail = "") => (results.push({ name, ok, detail }), console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`));
async function waitFor(fn, t = 60_000) {
  const end = Date.now() + t;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {}
    await sleep(300);
  }
  return null;
}
let page;
const shot = async (name) => writeFileSync(join(here, name), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const api = (path) => page.evaluate(`fetch(window.works.apiBase + ${JSON.stringify(path)}, { headers: { Authorization: 'Bearer ' + window.works.token } }).then((r) => r.json())`);
// per blok: jumlah baris dan jumlah nomor, urut dokumen
const probe = `[...document.querySelectorAll('[data-code-view]')].map((v) => ({ lines: v.querySelectorAll('[data-line]').length, numbers: v.querySelectorAll('[data-line-number]').length }))`;
try {
  page = await waitFor(() => connectPage(port), 90_000);
  await waitFor(() => page.evaluate(`!!window.works?.desktop?.setTheme && document.readyState === "complete"`), 90_000);
  await sleep(2000);
  const body = await api("/api/conversations");
  const convs = body.conversations ?? body;
  const conv = convs.find((c) => c.title === "P916 blok 1 6 14")?.id;
  check("conversation seed ada", Boolean(conv), String(conv));
  const setApp = (patch) => page.evaluate(`(() => { const k = 'works.appearance'; const cur = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...cur, ...${JSON.stringify(patch)} })); location.reload(); })()`);
  const reload = async () => (await sleep(2500), await waitFor(() => page.evaluate(`document.readyState === "complete" && document.querySelectorAll('[data-code-view]').length >= 3`)), await page.evaluate(`document.querySelector('[data-code-view]')?.scrollIntoView({ block: 'start' })`), await sleep(1500));
  await page.evaluate(`location.hash = "#/chat?c=${conv}"`);
  await waitFor(() => page.evaluate(`document.querySelectorAll('[data-code-view]').length >= 3`));
  for (const width of [1280, 1712]) {
    await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
    for (const mode of ["light", "dark"]) {
      await page.evaluate(`(localStorage.setItem("works.theme", ${JSON.stringify(mode)}), window.works.desktop.setTheme(${JSON.stringify(mode)}))`);
      await sleep(800);
      for (const on of [true, false]) {
        await setApp({ showLineNumbers: on });
        await reload();
        const blocks = await page.evaluate(probe);
        const tag = `${width}-${mode}-${on ? "nyala" : "mati"}`;
        await shot(`${tag}.png`);
        const lines = blocks.map((b) => b.lines).join(",");
        const ok = blocks.length === 3 && blocks.every((b) => (on ? b.numbers === b.lines && b.lines > 0 : b.numbers === 0));
        check(`${tag}: blok ${lines} baris ${on ? "semua bernomor" : "tanpa nomor"}`, ok, JSON.stringify(blocks));
      }
    }
  }
  await setApp({ showLineNumbers: true });
} catch (e) {
  check("skrip selesai tanpa galat", false, String(e?.stack ?? e));
} finally {
  writeFileSync(join(here, "hasil.json"), JSON.stringify({ dataDir, results }, null, 2));
  try {
    await page?.evaluate("window.works.desktop.quit()");
  } catch {}
  await sleep(4000);
  try {
    execFileSync("taskkill", ["/pid", String(electron.pid), "/T", "/F"], { stdio: "ignore" });
  } catch {}
  console.log(`\n${results.filter((r) => !r.ok).length} gagal dari ${results.length}`);
}
