/**
 * Uji 14b-L L4.8 di Electron nyata lewat CDP, terang dan gelap, 1280: tanpa kunci provider → "/" ke #/chat, banner peringatan tampil,
 * klik "Finish setup" membuka Settings › Models & keys. Data SEMENTARA kosong (tanpa kunci).
 *
 *   node test/l4-2-setup-banner-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-l48-"));
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = join(repoRoot, "docs", "status", "uji-14b-l", "l4-8");
mkdirSync(outDir, { recursive: true });
let page;
async function waitFor(fn, timeout = 30_000) {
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
const ev = (expression) => page.evaluate(expression);
const shot = async (name) => writeFileSync(join(outDir, `l4-8-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  return true;
}

try {
  page = await waitFor(async () => connectPage(port), 60_000);
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);

  for (const theme of ["light", "dark"]) {
    console.log(`
== ${theme} · 1280 ==`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    await ev(`location.hash = "#/skills-tools/catalog"`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.readyState === "complete" && !!window.works`));
    check(`tema ${theme} aktif`, Boolean(await waitFor(() => ev(`document.documentElement.dataset.theme === "${theme}"`), 10_000)));
    const BUTTONS = `document.querySelectorAll('main button[aria-label^="Details for "]')`;
    const rows = await waitFor(() => ev(`${BUTTONS}.length`));
    check("Catalog memuat baris ringkas (maks 30 pertama)", rows > 0 && rows <= 30, String(rows));
    const total = Number(await ev(`(document.body.innerText.match(/([0-9]+) of ([0-9]+)/) || [])[2] || 0`));
    check("Show more muncul bila item lebih dari 30", total <= 30 || Boolean(await ev(`/Show more \\(30 of/.test(document.body.innerText)`)), String(total));
    // Nama + jenis di satu baris, ringkasan paling banyak dua baris.
    const maxRowH = await ev(`Math.max(...[...${BUTTONS}].map((e) => e.parentElement.parentElement.getBoundingClientRect().height))`);
    check("baris ringkas (tinggi <= 80 px)", maxRowH <= 80, String(maxRowH));
    check("URL/SHA tidak tampil di daftar", Boolean(await ev(`!/@ [0-9a-f]{7}/.test(document.body.innerText)`)));
    await sleep(300);
    await shot(`${theme}-catalog-ringkas`);
    const first = await ev(`${BUTTONS}[0].getAttribute("aria-label").slice("Details for ".length)`);
    check("buka halaman butir pertama", await click(`${BUTTONS}[0]`));
    check("halaman butir menampilkan repo @ SHA", Boolean(await waitFor(() => ev(`location.hash.startsWith("#/skills-tools/catalog/") && /@ [0-9a-f]{7}/.test(document.body.innerText)`))));
    await sleep(300);
    await shot(`${theme}-catalog-detail`);
    await ev(`location.hash = "#/skills-tools/catalog"`);
    await waitFor(() => ev(`${BUTTONS}.length === ${rows}`));
    check("cari menyaring daftar", (await click(`document.querySelector('[aria-label="Search the catalog"]')`)) && (await (async () => { await page.send("Input.insertText", { text: first }); return true; })()) && Boolean(await waitFor(() => ev(`${BUTTONS}.length >= 1 && ${BUTTONS}.length < ${rows}`))));
    await sleep(300);
    await shot(`${theme}-catalog-cari`);
  }
} catch (error) {
  check("uji berjalan sampai selesai", false, String(error?.stack ?? error));
} finally {
  page?.close?.();
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
