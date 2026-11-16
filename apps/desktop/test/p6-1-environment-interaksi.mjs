/**
 * Uji interaksi 6.1 (urutan kartu rail + kartu Environment) di Electron nyata lewat CDP, terang dan gelap: urutan kartu, Output tidak ada,
 * Change… (pickFolder palsu lewat WORKS_TEST_PICK_PATH) mengganti folder kerja dan toolbar, switch Remote control. Data seed SEMENTARA (WORKS_DATA_DIR).
 *
 *   node test/p6-1-environment-interaksi.mjs   (butuh `npm run build` di apps/ui; P61_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p61-"));
const work = mkdtempSync(join(tmpdir(), "works-p61-kerja-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const workB = mkdtempSync(join(tmpdir(), "works-p61-kerjaB-"));
const env = { ...process.env, WORKS_TEST_PICK_PATH: workB, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.P61_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `p6-1-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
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
  const [id] = (await api("/api/conversations?limit=100")).body.conversations.map((c) => c.id);
  await api(`/api/conversations/${id}/work-folder`, { method: "PUT", body: JSON.stringify({ path: work }) });
  await openChat(id);
  await waitFor(() => ev(`!!document.querySelector('[data-session-rail] section[aria-label="Environment"]')`));
  await sleep(600);
  const titles = await ev(`[...document.querySelectorAll("[data-session-rail] section[aria-label]")].map((s) => s.getAttribute("aria-label"))`);
  const expected = ["Environment", "Context", "Connectors", "Changes", "Background tasks", "Files", "Sources"];
  const present = titles.filter((t) => expected.includes(t));
  const sorted = [...present].sort((a, b) => expected.indexOf(a) - expected.indexOf(b));
  check("urutan kartu sesuai (yang tampil)", titles[0] === "Environment" && JSON.stringify(present) === JSON.stringify(sorted), JSON.stringify(titles));
  check("kartu Output tidak ada", !titles.includes("Output"));
  const card = `document.querySelector('[data-session-rail] section[aria-label="Environment"]')`;
  const rows = await ev(`[...${card}.querySelectorAll("[class*='h-6']")].map((r) => r.innerText.replace(/\s+/g, " ").trim())`);
  console.log("  baris:", JSON.stringify(rows));
  check("baris model, folder, Remote control", rows.length >= 3 && /Remote control/.test(rows.join("|")), JSON.stringify(rows));
  check("ikon settings di header", await ev(`!!${card}.querySelector('[aria-label="Open settings"]')`));
  await shot(`${tag}-1-rail`);

  // Change…: folder A -> B
  const nameA = work.split(/[/\u005c]/).pop();
  const nameB = workB.split(/[/\u005c]/).pop();
  check("folder awal tampil", (await ev(`${card}.innerText`)).includes(nameA));
  // varian B (6.1a): diam = tombol tak terlihat dan path induk tampil; hover dan fokus keyboard memunculkannya
  const chg = `[...${card}.querySelectorAll("button")].find((b) => b.textContent.trim() === "Change…")`;
  const opacity = () => ev(`getComputedStyle(${chg}).opacity`);
  await ev(`document.activeElement?.blur?.()`);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5, button: "none", buttons: 0 });
  await sleep(400);
  check("diam: Change… tersembunyi", (await opacity()) === "0", await opacity());
  check("diam: path induk tampil", (await ev(`${card}.innerText`)).includes(work.slice(0, work.lastIndexOf(String.fromCharCode(92)))));
  await shot(`${tag}-1b-folder-diam`);
  const rect = await ev(`(() => { const r = ${chg}.getBoundingClientRect(); return { x: r.left - 40, y: r.top + r.height / 2 }; })()`);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: rect.x, y: rect.y, button: "none", buttons: 0 });
  await sleep(400);
  const hov = await ev(`!!${chg}.closest(".group").matches(":hover")`);
  check("hover baris: Change… muncul", (await opacity()) === "1" && hov, `${await opacity()} hover=${hov}`);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: rect.x + 3, y: rect.y, button: "none", buttons: 0 });
  await sleep(800);
  await shot(`${tag}-1c-folder-hover`);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5, button: "none", buttons: 0 });
  await sleep(300);
  await ev(`${chg}.focus()`);
  await ev(`document.activeElement === ${chg}`);
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Shift", code: "ShiftLeft", windowsVirtualKeyCode: 16 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Shift", code: "ShiftLeft", windowsVirtualKeyCode: 16 });
  await sleep(400);
  check("fokus keyboard: Change… muncul", (await opacity()) === "1" && (await ev(`document.activeElement === ${chg}`)), await opacity());
  await shot(`${tag}-1d-folder-fokus`);
  await click(chg);
  const changed = await waitFor(async () => (await api(`/api/conversations/${id}/work-folder`)).body?.work_folder?.endsWith(nameB), 8000);
  check("Change… -> PUT work-folder (backend = folder B, sumber cwd giliran berikutnya)", Boolean(changed));
  const shown = await waitFor(() => ev(`${card}.innerText.includes(${JSON.stringify(nameB)})`), 8000);
  check("kartu menampilkan folder baru tanpa muat ulang", Boolean(shown));
  await shot(`${tag}-2-ganti-folder`);
  // toolbar Folder/Terminal memakai folder baru: bukti lewat query yang sama dengan toolbar (tombol aktif) lalu Terminal membuka proses
  const enabled = await ev(`[${btn("Open work folder")}, ${btn("Open terminal")}].map((b) => b.getAttribute("aria-disabled"))`);
  check("toolbar Folder/Terminal aktif", enabled.every((v) => v === null), JSON.stringify(enabled));
  const before = pwsh();
  await click(btn("Open terminal"));
  await sleep(3000);
  const fresh = pwsh().filter((p) => !before.includes(p));
  check("Terminal membuka proses PowerShell baru", fresh.length > 0, JSON.stringify(fresh));
  for (const p of fresh) {
    try {
      process.kill(p);
    } catch {
      /* sudah selesai */
    }
  }

  // Remote control
  const sw = `${card}.querySelector('[role="switch"][aria-label="Remote control"]')`;
  const state0 = await ev(`${sw}?.getAttribute("aria-checked")`);
  const disabled = await ev(`${sw}?.disabled`);
  console.log("  switch:", state0, "disabled:", disabled);
  if (disabled) {
    await api("/api/remote", { method: "PUT", body: JSON.stringify({ remote_hostname: "works-uji.tail0000.ts.net" }) });
    await sleep(11_000); // refetch 10 dtk di Settings tidak berlaku di sini; muat ulang
    await openChat(id);
    await waitFor(() => ev(`!!${sw}`));
  }
  const s1 = await ev(`${sw}.getAttribute("aria-checked")`);
  await click(sw);
  await sleep(1200);
  const s2 = await ev(`${sw}.getAttribute("aria-checked")`);
  check("switch Remote control berubah", s1 !== s2, `${s1} -> ${s2}`);
  await shot(`${tag}-3-remote`);
  if (s2 === "true") await click(sw);
  await sleep(1000);
  check("switch dikembalikan ke mati", (await ev(`${sw}.getAttribute("aria-checked")`)) === "false");
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of (process.env.P61_THEMES ?? "light,dark").split(",")) for (const width of [1280, 1712]) await suite(theme, width);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split(String.fromCharCode(10)).slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
