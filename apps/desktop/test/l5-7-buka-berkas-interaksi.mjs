/**
 * Uji interaksi L5.7 (buka berkas dari kartu Output) di Electron nyata lewat CDP, terang dan gelap, 1280x800. Data seed SEMENTARA.
 * Jalur sukses (membuka aplikasi bawaan) diuji di unit test; di sini hanya penolakan, supaya tes tidak meluncurkan aplikasi.
 *
 *   node test/l5-7-buka-berkas-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
 */
import { execFileSync, spawn } from "node:child_process";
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

const dataDir = mkdtempSync(join(tmpdir(), "works-l57-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const titles = JSON.parse(execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_p9_9b.py"), "--data-dir", dataDir], { stdio: "pipe" }).toString().trim().split(String.fromCharCode(10)).pop());
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.L57_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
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
const shot = async (name) => writeFileSync(join(outDir, `l5-7-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

async function key(keyName, { ctrl = false, code = keyName, vk = 0, text } = {}) {
  const modifiers = ctrl ? 2 : 0;
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
async function mouse(type, x, y, buttons = 1) {
  await page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
}
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  await mouse("mouseMoved", rect.x, rect.y, 0);
  await mouse("mousePressed", rect.x, rect.y);
  await mouse("mouseReleased", rect.x, rect.y, 0);
  return true;
}
const editorBox = `document.querySelector("[data-composer-input]")`;

async function suite(theme) {
  console.log(`
== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!document.querySelector("[data-composer-input]")`), 40_000);
  await sleep(800);
  const row = `[...document.querySelectorAll("[data-sidebar-recents] button")].find((b) => b.innerText.includes("P99b"))`;
  check("buka percakapan seed P99b", await waitFor(() => click(row), 20_000));
  const card = await waitFor(() => ev(`!!document.querySelector("[data-file-result]")`), 20_000);
  check("kartu berkas tampil dengan tombol Open dan Preview", Boolean(card) && (await ev(`[...document.querySelectorAll("[data-file-result] button")].map((b) => b.innerText.trim()).join(",") === "Open,Preview"`)));
  await shot(`${theme}-1-kartu`);
  check("klik Open pada .py (jenis tidak diizinkan): toast galat, tidak ada aplikasi terbuka", await click(`[...document.querySelectorAll("[data-file-result] button")].find((b) => b.innerText.trim() === "Open")`) && Boolean(await waitFor(() => ev(`/Could not open the file/.test(document.body.innerText)`), 6000)));
  await shot(`${theme}-2-galat`);
  const rejects = (path) => ev(`window.works.desktop.openFile(${JSON.stringify(path)}, null).then(() => "ok", (e) => String(e.message ?? e))`);
  const outside = join(dataDir, "di-luar-folder.txt");
  writeFileSync(outside, "x");
  const msg = await rejects(outside);
  check("IPC menolak berkas .txt nyata di luar folder kerja/izin", /di luar/.test(msg), msg);
  check("IPC menolak relatif di luar ai-generated, traversal, dan UNC", (await Promise.all(["../etc/passwd.txt", "ai-generated/../../x.txt", "\\server\share\a.txt"].map(rejects))).every((r) => r !== "ok"));
}

try {
  page = await waitFor(() => connectPage(port), 90_000);
  if (!page) throw new Error("halaman app://works tidak muncul dalam 90 dtk");
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  for (const theme of ["light", "dark"]) await suite(theme);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split(String.fromCharCode(10)).slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`
${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
