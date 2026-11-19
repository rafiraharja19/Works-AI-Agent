/**
 * Uji interaksi 5.6 (toolbar chat) di Electron nyata lewat CDP, terang dan gelap: urutan tombol, badge Mode, Globe (toast berkode),
 * Folder/Terminal pada folder kerja sementara (proses PowerShell baru ditutup), menu ⋯, toggle rail. Data seed SEMENTARA (WORKS_DATA_DIR).
 *
 *   node test/p5-6-toolbar-chat-interaksi.mjs   (butuh `npm run build` di apps/ui; P56_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p56-"));
const work = mkdtempSync(join(tmpdir(), "works-p56-kerja-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.P56_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `p5-6-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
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
};

async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${theme} · ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sessionRail", "0"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  const ids = (await api("/api/conversations?limit=100")).body.conversations.map((c) => c.id);
  const [id, emptyId] = ids;
  const put = await api(`/api/conversations/${id}/work-folder`, { method: "PUT", body: JSON.stringify({ path: work }) });
  console.log("  PUT work-folder:", put.status);
  await openChat(id);
  const labels = await ev(`[...document.querySelector("header.app-toolbar").querySelectorAll("button")].map((b) => b.getAttribute("aria-label"))`);
  check("urutan tombol", JSON.stringify(labels) === JSON.stringify(["Show browser", "Open work folder", "Open terminal", "Chat actions", "Show session rail"]), JSON.stringify(labels));
  const g = await ev(`(() => { const h = document.querySelector("header.app-toolbar"); const r = h.getBoundingClientRect(); const first = h.querySelector("button").getBoundingClientRect(); return { h: Math.round(r.height), border: getComputedStyle(h).borderBottomWidth, btn: [Math.round(first.width), Math.round(first.height)], sidebarBtn: !!h.querySelector('[aria-label="Toggle sidebar"]'), side: !!h.querySelector("[data-side-chat-toggle]"), badge: h.querySelector("[data-mode-badge]")?.textContent, title: h.querySelector("h1")?.textContent }; })()`);
  check("toolbar 46 px, tanpa border, tombol 30x30, tanpa tombol sidebar/Side chat", g.h === 46 && g.border === "0px" && g.btn[0] === 30 && g.btn[1] === 30 && !g.sidebarBtn && !g.side, JSON.stringify(g));
  const ttl = await ev(`(() => { const cs = getComputedStyle(document.querySelector("header.app-toolbar h1")); return [cs.fontWeight, cs.fontSize]; })()`);
  check("judul toolbar 14px / 500", ttl[0] === "500" && ttl[1] === "14px", JSON.stringify(ttl));
  check("badge Mode tampil", Boolean(g.badge), `${g.title} / ${g.badge}`);
  const enabled = await ev(`[${btn("Open work folder")}, ${btn("Open terminal")}].map((b) => b.getAttribute("aria-disabled"))`);
  check("Folder/Terminal aktif pada folder kerja", enabled.every((v) => v === null), JSON.stringify(enabled));
  // padding kanan .app-toolbar menyisakan ruang tombol jendela native (titleBarOverlay): tombol terakhir tidak boleh melewatinya
  const edge = await ev(`(() => { const last = document.querySelector("header.app-toolbar [data-rail-toggle]").getBoundingClientRect(); const o = navigator.windowControlsOverlay?.getTitlebarAreaRect?.(); return { last: Math.round(last.right), overlayRight: o ? Math.round(o.x + o.width) : innerWidth }; })()`);
  check("tombol terakhir tidak menimpa tombol jendela", edge.last <= edge.overlayRight, JSON.stringify(edge));
  await shot(`${tag}-1-toolbar`);

  await click(btn("Show browser"));
  const toast = await waitFor(() => ev(`[...document.querySelectorAll("[data-sonner-toast]")].map((t) => t.innerText).join("|") || null`), 8000);
  check("Globe: POST /api/browser/show -> toast berkode", /browser_disabled|browser_personal_mode|started/.test(toast ?? ""), String(toast).replace(/\s+/g, " "));
  await shot(`${tag}-2-globe`);

  const before = pwsh();
  await click(btn("Open work folder"));
  await sleep(1500);
  await click(btn("Open terminal"));
  await sleep(3000);
  const fresh = pwsh().filter((p) => !before.includes(p));
  check("Terminal: proses PowerShell baru muncul", fresh.length > 0, JSON.stringify(fresh));
  for (const p of fresh) {
    try {
      process.kill(p);
    } catch {
      /* sudah selesai */
    }
  }
  const toasts = await ev(`[...document.querySelectorAll("[data-sonner-toast]")].map((t) => t.innerText).join("|")`);
  check("Folder/Terminal tanpa toast galat", !/Could not open/.test(toasts), toasts.replace(/\s+/g, " "));

  await click(btn("Chat actions"));
  await sleep(600);
  check("menu ⋯ terbuka", await ev(`!!document.querySelector('[role="menu"]')`));
  await shot(`${tag}-3-menu`);
  for (const type of ["rawKeyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(500);

  await click("document.querySelector('[data-rail-toggle]')");
  await sleep(900);
  const pressed = await ev(`document.querySelector("[data-rail-toggle]").getAttribute("aria-pressed")`);
  check("toggle rail membuka rail (pressed)", pressed === "true" && (await ev(`!!document.querySelector("[data-session-rail]")`)), String(pressed));
  await shot(`${tag}-4-rail`);
  await click("document.querySelector('[data-rail-toggle]')");
  await sleep(700);
  check("toggle rail menutup lagi", (await ev(`document.querySelector("[data-rail-toggle]").getAttribute("aria-pressed")`)) === "false");

  await openChat(emptyId);
  const empty = await api(`/api/conversations/${emptyId}/work-folder`);
  const dis = await ev(`[${btn("Open work folder")}, ${btn("Open terminal")}].map((b) => b.getAttribute("aria-disabled"))`);
  console.log("  percakapan tanpa folder:", JSON.stringify(empty.body), "aria-disabled:", JSON.stringify(dis));
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of (process.env.P56_THEMES ?? "light,dark").split(",")) for (const width of [1280, 1712]) await suite(theme, width);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split(String.fromCharCode(10)).slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
