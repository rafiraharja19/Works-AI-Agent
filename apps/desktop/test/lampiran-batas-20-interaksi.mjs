/**
 * Uji interaksi lampiran-batas-20: 20 lampiran NYATA (drop), ke-21 ditolak dengan toast, strip wrap dan gulir 120 px. Terang/gelap x 720/1280/1920.
 *   node test/lampiran-batas-20-interaksi.mjs   (butuh `npm run build` di apps/ui)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-batas20-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir, "--demo"], { env: { ...process.env, WORKS_DATA_DIR: dataDir }, stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const fixDir = mkdtempSync(join(tmpdir(), "works-berkas-files-"));
writeFileSync(join(fixDir, "laporan-ci.pdf"), "%PDF-1.4 x");
writeFileSync(join(fixDir, "catatan.md"), "# Catatan\nbaris dua\nbaris tiga");
writeFileSync(join(fixDir, "foto.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64"));
const files = ["laporan-ci.pdf", "catatan.md", "foto.png"].map((f) => join(fixDir, f));
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const shotDir = join(repoRoot, "docs", "design", "screenshots", "lampiran-batas-20");
mkdirSync(shotDir, { recursive: true });
const pageErrors = [];
let page;

async function waitFor(fn, timeout = 20_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(150);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
const shot = async (name) => writeFileSync(join(shotDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

async function clickAt(x, y) {
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
}
async function clickEl(expr) {
  const rect = await ev(`(() => { const el = ${expr}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  await clickAt(rect.x, rect.y);
  return true;
}
const setTheme = (theme) => ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);

async function suite(theme, width, convId, files) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${tag} ==`);
  await setTheme(theme);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`location.hash = ${JSON.stringify(`#/chat?c=${convId}`)}`);
  await page.send("Page.reload");
  const ready = await waitFor(() => ev(`!!document.querySelector("[data-chat-dock]")`), 30_000);
  check(`${tag}: percakapan dimuat`, Boolean(ready));
  if (!ready) return;
  await sleep(1000);
  const drop = (n, start = 0) => ev(`(() => {
    const dt = new DataTransfer();
    for (let i = ${start}; i < ${start} + ${n}; i++) dt.items.add(new File(["baris " + i], (i % 5 === 0 ? "nama-berkas-yang-sangat-panjang-sekali-nomor-" + i : "berkas-" + i) + [".txt", ".md", ".txt", ".md"][i % 4], { type: "text/plain" }));
    document.querySelector(".composer-shell").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
    return true;
  })()`);
  await waitFor(() => ev(`!!document.querySelector(".composer-shell")`), 15_000);
  check(`${tag}: drop 20 berkas nyata`, await drop(20));
  await waitFor(() => ev(`document.querySelectorAll("[data-attachment-kind]").length >= 20`), 15_000);
  await sleep(1500);
  const real = await ev(`document.querySelectorAll("[data-attachment-kind]").length`);
  check(`${tag}: 20 tile nyata diterima`, real === 20, String(real));
  await drop(1, 100);
  const toast = await waitFor(() => ev(`document.body.innerText.includes("At most 20 files per message.")`), 5_000);
  check(`${tag}: berkas ke-21 ditolak dengan toast`, Boolean(toast));
  const after = await ev(`document.querySelectorAll("[data-attachment-kind]").length`);
  check(`${tag}: tetap 20 setelah ke-21`, after === 20, String(after));
  const m = await ev(`(() => {
    const strip = document.querySelector("[data-attachment-kind]").parentElement;
    const dock = document.querySelector("[data-chat-dock]");
    const ta = document.querySelector("[contenteditable], textarea");
    const tiles = [...strip.querySelectorAll("[data-attachment-kind]")];
    const rows = new Set(tiles.map((t) => Math.round(t.getBoundingClientRect().top - strip.getBoundingClientRect().top + strip.scrollTop)));
    return { count: tiles.length, stripH: strip.clientHeight, scrollH: strip.scrollHeight, scrollW: strip.scrollWidth, clientW: strip.clientWidth, rows: rows.size, dockH: dock.offsetHeight, vh: innerHeight, taVisible: ta ? ta.getBoundingClientRect().bottom <= innerHeight && ta.getBoundingClientRect().top >= 0 : null, xs: tiles.filter((t) => t.querySelector("button")).length, overflowY: getComputedStyle(strip).overflowY };
  })()`);
  console.log("  INFO 20:", JSON.stringify(m));
  check(`${tag}: 20 tile nyata membungkus ke beberapa baris`, m.rows > 1, String(m.rows));
  check(`${tag}: strip <= 120 px dan gulir internal`, m.stripH <= 120 && m.overflowY === "auto" && m.scrollW <= m.clientW, JSON.stringify(m));
  check(`${tag}: composer tidak menutupi (dock < 60% tinggi, area ketik terlihat)`, m.dockH < m.vh * 0.6 && m.taVisible !== false, `${m.dockH}/${m.vh}`);
  check(`${tag}: tanpa scroll horizontal (20 tile)`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
  await ev(`document.querySelector("[data-attachment-kind] button")?.focus()`);
  check(`${tag}: X bisa difokus`, await ev(`document.activeElement?.tagName === "BUTTON" && !!document.activeElement.closest("[data-attachment-kind]")`));
  await shot(`${tag}-20-lampiran`);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Page.bringToFront").catch(() => {});
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const convId = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const l = (await r.json()).conversations ?? []; return (l.find((c) => c.title === "I9 · Explain tanpa kartu") ?? l[0])?.id ?? null; })()`);
  check("percakapan seed ada", Boolean(convId), String(convId));
  if (convId) for (const theme of ["light", "dark"]) for (const width of [720, 1280, 1920]) await suite(theme, width, convId, files);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
