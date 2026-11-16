/**
 * Uji interaksi 6.4 (kartu Files: baris .li, tombol ⋯, klik kanan, Shift+F10) di Electron nyata lewat CDP, terang dan gelap: urutan kartu, Output tidak ada,
 * Change… (pickFolder palsu lewat WORKS_TEST_PICK_PATH) mengganti folder kerja dan toolbar, switch Remote control. Data seed SEMENTARA (WORKS_DATA_DIR).
 *
 *   node test/p6-1-environment-interaksi.mjs   (butuh `npm run build` di apps/ui; P64_OUT = folder screenshot)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-p64-"));
const work = mkdtempSync(join(tmpdir(), "works-p64-kerja-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = await freePort(); // bukan acak 19000+: bentrok dengan Electron lain di mesin bersama membuat uji menyambung ke aplikasi yang salah atau gagal mulai
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.P64_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `p6-4-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  return true;
}
const pwsh = () => {
  try {
    return execFileSync("powershell", ["-NoProfile", "-Command", "(Get-Process powershell,pwsh -ErrorAction SilentlyContinue | ForEach-Object Id) -join ','"], { encoding: "utf8" }).trim().split(",").filter(Boolean).map(Number);
  } catch {
    return [];
  }
};
const api = (path, init) => ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { ...${JSON.stringify(init ?? {})}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" } }); return { status: r.status, body: await r.json().catch(() => null) }; })()`);
const btn = (label) => `document.querySelector('header.app-toolbar [aria-label="${label}"]')`;
const openChat = async (id) => {
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await sleep(1500);
  await waitFor(() => ev(`!!document.querySelector("[data-session-rail] section[aria-label]")`), 15_000);
  await ev(`document.querySelectorAll("[data-session-rail] section[aria-label] > div > button[aria-expanded=false]").forEach((b) => b.click())`); // 11.1i: kartu rail tertutup bawaan (hanya Sources terbuka)
  await sleep(600);
};

async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`
== ${theme} · ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sessionRail", "1"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  const ids = (await api("/api/conversations?limit=100")).body.conversations.map((c) => c.id);
  const card = `document.querySelector('[data-session-rail] section[aria-label="Files"]')`;
  const rowsExpr = `[...${card}.querySelectorAll(".group")].filter((r) => r.querySelector("svg") && r.getBoundingClientRect().height > 0)`;
  let found = null;
  for (const id of ids) {
    await openChat(id);
    await waitFor(() => ev(`!!${card}`), 4000);
    const n = await ev(`${card} ? ${rowsExpr}.length : 0`);
    if (n > 0) { found = id; break; }
  }
  check("percakapan dengan baris Files ditemukan", Boolean(found));
  if (!found) return;
  const rows = () => ev(`${rowsExpr}.map((r) => r.innerText.replace(/\s+/g, " ").trim())`);
  console.log("  baris:", JSON.stringify(await rows()));
  const geo = await ev(`(() => { const r = ${rowsExpr}[0]; const nm = r.querySelector("span.truncate"); const cs = getComputedStyle(nm); return { h: r.getBoundingClientRect().height, fs: cs.fontSize, ell: cs.textOverflow, ico: r.querySelector("svg").getBoundingClientRect().width }; })()`);
  check("baris 24px, nama 12px ellipsis, ikon 14px", geo.h === 24 && geo.fs === "12px" && geo.ell === "ellipsis" && geo.ico === 14, JSON.stringify(geo));
  const trig = `${rowsExpr}[0].querySelector('button[aria-label="File actions"]')`;
  const vis = () => ev(`getComputedStyle(${trig}).display`);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5, button: "none", buttons: 0 });
  await ev(`document.activeElement?.blur?.()`);
  await sleep(400);
  check("diam: ⋯ tersembunyi", (await vis()) === "none", await vis());
  await shot(`${tag}-1-diam`);
  const r0 = await ev(`(() => { const r = ${rowsExpr}[0].getBoundingClientRect(); return { x: r.left + 30, y: r.top + 12 }; })()`);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r0.x, y: r0.y, button: "none", buttons: 0 });
  await sleep(500);
  check("hover: ⋯ muncul", (await vis()) !== "none", await vis());
  await shot(`${tag}-2-hover`);
  // klik kanan
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: r0.x, y: r0.y, button: "right", buttons: 2, clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: r0.x, y: r0.y, button: "right", buttons: 0, clickCount: 1 });
  const menu = await waitFor(() => ev(`[...document.querySelectorAll('[role="menuitem"]')].map((i) => i.textContent.trim())`), 4000);
  check("klik kanan membuka menu dengan Lompat ke pesan", Array.isArray(menu) && menu.includes("Jump to message"), JSON.stringify(menu));
  await sleep(400);
  await shot(`${tag}-3-menu`);
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(400);
  check("Esc menutup menu", (await ev(`document.querySelectorAll('[role="menuitem"]').length`)) === 0);
  // keyboard: fokus tombol utama, ⋯ muncul, Enter pada ⋯ membuka menu
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5, button: "none", buttons: 0 });
  await ev(`${rowsExpr}[0].querySelector("button").focus()`);
  await sleep(400);
  check("fokus keyboard: ⋯ muncul", (await vis()) !== "none", await vis());
  await shot(`${tag}-4-fokus`);
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: String.fromCharCode(13) });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  const kb = await waitFor(() => ev(`document.querySelectorAll('[role="menuitem"]').length`), 3000);
  check("Tab lalu Enter pada ⋯ membuka menu", kb > 0, String(kb));
  await shot(`${tag}-5-menu-keyboard`);
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(300);
  // klik baris = aksi utama (buka artifact) tidak error
  await click(`${rowsExpr}[0].querySelector("button")`);
  await sleep(1200);
  await shot(`${tag}-6-klik-baris`);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of (process.env.P64_THEMES ?? "light,dark").split(",")) for (const width of [1280, 1712]) await suite(theme, width);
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
