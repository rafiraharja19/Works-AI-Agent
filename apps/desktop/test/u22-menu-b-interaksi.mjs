/**
 * Uji 22U U-menu-b (D-02) di Electron nyata. Perintah menu native tidak bisa diklik lewat CDP, jadi memakai
 * jalur yang sama yang dipakai handler IPC `desktop:command`: peristiwa `works:app-command` (runAppCommand) dan Ctrl+/ asli.
 *   1. shortcuts: dialog Keyboard Shortcuts terbuka (peristiwa dan Ctrl+/), terang dan gelap, 720/1280/1920.
 *   2. side-chat di rute chat: side chat terbuka; di luar chat (/inbox): tidak berbuat apa-apa.
 * Data SEMENTARA (seed audit); jangan %APPDATA%\Works. Ambil slot Electron sebelum menjalankan (D:/VSCode/.electron-slots).
 *
 *   node test/u22-menu-ctrlw-interaksi.mjs   (butuh apps/ui/dist atau WORKS_UI_DIR, dan Python backend)
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-u22menub-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (!env.WORKS_UI_DIR && !existsSync(join(repoRoot, "apps", "ui", "dist"))) env.WORKS_UI_DIR = "D:/VSCode/Works-AI-Agent/apps/ui/dist";
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = join(repoRoot, "docs", "status", "komparasi", "bukti", "22u-menu-b");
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


const shot = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const tabs = () => ev(`document.querySelectorAll("[data-side-chat-tab]").length`);
const dialog = () => ev(`!!document.querySelector("[role=dialog]")`);
const fire = (command) => ev(`window.dispatchEvent(new CustomEvent("works:app-command", { detail: "${command}" })); true`);
const closeDialog = async () => { await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); await sleep(400); };

try {
  page = await waitFor(async () => connectPage(port), 150_000);
  console.log("  . terhubung");
  await page.send("Page.enable");
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  console.log("  . api siap");
  const id = await waitFor(() => ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return (b.conversations ?? b.items ?? b)[0]?.id; })()`), 120_000);
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-chat-column]") && document.readyState === "complete"`));
  await sleep(1500);

  // 1. shortcuts: terang/gelap x lebar.
  for (const scheme of ["light", "dark"]) {
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: scheme }] });
    for (const width of [720, 1280, 1920]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await sleep(300);
      await fire("shortcuts");
      check(`shortcuts (menu) membuka dialog ${scheme} ${width}`, !!(await waitFor(dialog, 3000)));
      await shot(`shortcuts-${scheme}-${width}`);
      await closeDialog();
      check(`dialog tertutup ${scheme} ${width}`, !(await dialog()));
    }
  }
  await page.send("Emulation.clearDeviceMetricsOverride");
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", modifiers: 2, key: "/", code: "Slash", windowsVirtualKeyCode: 191 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 2, key: "/", code: "Slash", windowsVirtualKeyCode: 191 });
  check("Ctrl+/ membuka dialog (tidak ganda: satu dialog)", (await waitFor(() => ev(`document.querySelectorAll("[role=dialog]").length === 1`), 3000)) === true);
  await closeDialog();

  // 2. side-chat.
  await fire("side-chat");
  const opened = await waitFor(async () => (await tabs()) || null, 5000);
  check("side-chat (menu) di chat: side chat terbuka", opened >= 1, `tab=${opened}`);
  await shot("side-chat-di-chat");
  await ev(`location.hash = "#/inbox"`);
  await sleep(1200);
  const before = await tabs();
  await fire("side-chat");
  await sleep(1000);
  check("side-chat (menu) di luar chat: tidak berbuat apa-apa", (await tabs()) === before && (await ev(`location.hash`)).startsWith("#/inbox"), `tab=${await tabs()} hash=${await ev("location.hash")}`);
} catch (error) {
  check("uji berjalan sampai selesai", false, String(error?.stack ?? error));
} finally {
  page?.close?.();
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`
${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
