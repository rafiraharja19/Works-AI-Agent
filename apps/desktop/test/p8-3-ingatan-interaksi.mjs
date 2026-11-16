/**
 * Uji interaksi 8.3 (kartu What Works remembers di Personal) di Electron nyata lewat CDP: Forget lalu Undo, Forget lalu tunggu 5 detik, terang+gelap, 1280/1712.
 * Data seed SEMENTARA (WORKS_DATA_DIR). Foto: <P83_OUT>/p8-3-<P83_TAG>-<tema>-<keadaan>.png
 *
 *   P83_TAG=sesudah node test/p8-3-icon-button-interaksi.mjs   (butuh `npm run build` di apps/ui; P83_UI_DIR = dist lain bila perlu)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p83-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: process.env.P83_UI_DIR ?? join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const tag = process.env.P83_TAG ?? "sesudah";
const outDir = process.env.P83_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
let page;
const ev = (expression) => page.evaluate(expression);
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
const shot = async (theme, name) => (await ev(`[...document.querySelectorAll("[role=dialog] section > h2")].find((h) => h.textContent.startsWith("What Works remembers"))?.scrollIntoView({ block: "center" })`), await sleep(300), writeFileSync(join(outDir, `p8-3-${tag}-${theme}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64")));
const move = (x, y) => page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });
const api = (method, path, body) =>
  ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: ${body === undefined ? "undefined" : JSON.stringify(JSON.stringify(body))} }); return r.status === 204 ? null : r.json(); })()`);
const BUTTONS = `[...document.querySelectorAll("button[data-variant='plain']")].filter((b) => b.getBoundingClientRect().width > 0)`;

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const key = (k, code) => page.send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code: code ?? k, windowsVirtualKeyCode: k === "Escape" ? 27 : 9 }).then(() => page.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: code ?? k }));
  const modal = `document.querySelector("[role=dialog]")`;
  const openPane = async (label) => {
    await ev(`(() => { const m = ${modal}; [...m.querySelectorAll("nav a")].find((a) => a.textContent.trim().startsWith(${JSON.stringify(label)})).click(); })()`);
    await sleep(900);
  };
  const cards = () => ev(`[...${modal}.querySelectorAll("h2")].map((h) => h.textContent.trim()).filter((t) => t !== "Settings")`);
  const prefs = [["Jawab dalam bahasa Indonesia, istilah teknis tetap Inggris", 3], ["Pakai tabel untuk perbandingan", 3], ["Commit dengan nama RAFI RAHARJA", 3]];
  for (const [content, importance] of prefs) await api("POST", "/api/memories", { content, kind: "preference", importance });
  const rows = () => ev(`[...${modal}.querySelectorAll("button[aria-label^='Forget:']")].map((b) => b.getAttribute("aria-label"))`);
  const forgetFirst = () => ev(`${modal}.querySelector("button[aria-label^='Forget:']").click()`);
  for (const theme of ["light", "dark"]) {
    console.log(`
== tema ${theme} ==`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}), location.hash = "#/chat")`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
    await sleep(1500);
    await ev(`[...document.querySelectorAll("a")].find((a) => a.getAttribute("href")?.includes("/settings")).click()`);
    check(`${theme}: modal terbuka`, !!(await waitFor(() => ev(`!!${modal}`), 10_000)));
    await openPane("Personal");
    const n0 = (await rows()).length;
    check(`${theme}: kartu memuat baris Forget`, n0 >= 2, String(n0));
    check(`${theme}: badge New dan ringkasan`, await ev(`(() => { const t = [...${modal}.querySelectorAll("h2")].find((h) => h.textContent.startsWith("What Works remembers"))?.parentElement?.textContent ?? ""; return /New/.test(t) && /[0-9]+ preferences?/.test(t); })()`));
    for (const w of [1280, 1712]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: 800, deviceScaleFactor: 1, mobile: false });
      await sleep(500);
      check(`${theme} ${w}: tanpa gulir horizontal`, !(await ev(`document.documentElement.scrollWidth > innerWidth`)));
      await shot(theme, `awal-${w}`);
    }
    // Forget lalu Undo
    await forgetFirst();
    await sleep(400);
    check(`${theme}: Forget menghapus baris dan menampilkan toast Undo`, (await rows()).length === n0 - 1 && (await ev(`!![...document.querySelectorAll("[role=status]")].find((s) => s.textContent.includes("Forgot preference"))?.querySelector("button")`)));
    await shot(theme, "toast-1280");
    await ev(`[...document.querySelectorAll("[role=status]")].find((s) => s.textContent.includes("Forgot preference"))?.querySelector("button").click()`);
    await sleep(300);
    check(`${theme}: Undo mengembalikan baris`, (await rows()).length === n0);
    await sleep(5500);
    check(`${theme}: Undo tidak menghapus di server`, (await api("GET", "/api/memories?kind=preference&limit=100")).memories.length >= n0);
    // Forget lalu tunggu 5 detik
    await forgetFirst();
    await sleep(5800);
    check(`${theme}: toast hilang setelah 5 detik`, !(await ev(`!![...document.querySelectorAll("[role=status]")].find((s) => s.textContent.includes("Forgot preference"))?.querySelector("button")`)));
    await page.send("Page.reload");
    await waitFor(() => ev(`!!document.querySelector("a")`), 30_000);
    await sleep(1500);
    await ev(`[...document.querySelectorAll("a")].find((a) => a.getAttribute("href")?.includes("/settings")).click()`);
    await waitFor(() => ev(`!!${modal}`), 10_000);
    await openPane("Personal");
    check(`${theme}: setelah muat ulang baris tetap hilang`, (await rows()).length === n0 - 1);
    await page.send("Emulation.clearDeviceMetricsOverride");
    await ev(`${modal}.querySelector("button").click()`);
    await sleep(500);
  }
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  page?.close();
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
