/**
 * Uji interaksi Fase 30.4 (tile lampiran) di Electron nyata lewat CDP: New Chat tanpa toolbar, dock mengambang, latar SessionRail, ChatActionBar tanpa -ml-2.
 * Data seed SEMENTARA (WORKS_DATA_DIR sementara). Terang/gelap x lebar 720/1280/1920.
 *   node test/30-2-shell-chat-interaksi.mjs   (butuh `npm run build` di apps/ui)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-berkas304-"));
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
const shotDir = join(repoRoot, "docs", "design", "screenshots", "fase-30-4-berkas");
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
  const dropped = await ev(`(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(["%PDF-1.4 x"], "laporan-ci.pdf", { type: "application/pdf" }));
    dt.items.add(new File(["# Catatan\\nbaris dua\\nbaris tiga"], "catatan.md", { type: "text/markdown" }));
    const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
    dt.items.add(new File([png], "foto.png", { type: "image/png" }));
    const shell = document.querySelector(".composer-shell");
    if (!shell) return false;
    shell.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
    return true;
  })()`);
  check(`${tag}: drop ke composer`, dropped);
  const tiles = await waitFor(() => ev(`document.querySelectorAll("[data-attachment-kind]").length >= 3`), 10_000);
  check(`${tag}: 3 tile lampiran`, Boolean(tiles));
  const info = await ev(`[...document.querySelectorAll("[data-attachment-kind]")].map((t) => { const r = t.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), text: t.innerText.trim() }; })`);
  console.log("  INFO", JSON.stringify(info));
  check(`${tag}: tile persegi panjang bernama`, info.length >= 3 && info.every((t) => t.w > t.h && t.text.length > 0), JSON.stringify(info));
  const bg = await ev(`({ tile: getComputedStyle(document.querySelector("[data-attachment-kind]")).backgroundColor, composer: getComputedStyle(document.querySelector(".composer-shell")).backgroundColor })`);
  check(`${tag}: latar tile beda dari latar composer`, bg.tile !== bg.composer, JSON.stringify(bg));
  check(`${tag}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
  console.log("  INFO file-result:", await ev(`document.querySelectorAll("[data-file-result]").length`));
  await waitFor(() => ev(`!document.querySelector("[data-attachment-kind] [role=status], [data-attachment-kind] > span[role=status]")`), 15_000);
  await sleep(500);
  await shot(`${tag}-lampiran`);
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
