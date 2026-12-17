/**
 * Fase 34.15 uji live kategori B (terminal tertanam, langkah 8-13) di Electron nyata, dikemudikan lewat UI (menu "+" -> Create tab / Agent), TANPA env WORKS_TEST_*.
 * Env berisi rahasia PALSU (DATABASE_URL, GITHUB_TOKEN, ...) untuk memeriksa filter G-7. Folder data terisolasi, tanpa kunci nyata, tanpa prompt berbayar.
 *
 *   node apps/desktop/test/fase-34-15-uji-live-b.mjs <workDir> <outDir>
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const workDir = process.argv[2];
const outDir = process.argv[3];
if (!workDir || !outDir) throw new Error("pakai: <workDir> <outDir>");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-uji-b-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = await freePort();
const env = {
  ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost",
  WORKS_UI_DIR: process.env.UJI_UI_DIR || join(repoRoot, "apps", "ui", "dist"),
  DATABASE_URL: "postgres://u:p@h/db", GITHUB_TOKEN: "ghp_FAKEFAKEFAKEFAKE", ANTHROPIC_API_KEY: "sk-ant-FAKE", MY_SECRET_KEY_2: "fake2", SQLITE_URL: "sqlite:///x.db",
};
delete env.ELECTRON_RUN_AS_NODE;
for (const k of Object.keys(env)) if (k.startsWith("WORKS_TEST_")) delete env[k];
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
console.log("electron pid", electron.pid);

let page;
const ev = (expr) => page.evaluate(expr);
const rows = [];
const check = (name, ok, detail = "") => { rows.push({ name, ok: Boolean(ok), detail }); console.log(`${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`); };
const shot = async (name) => { const { data } = await page.send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64")); };
async function waitFor(fn, timeout = 25_000) { const end = Date.now() + timeout; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch { /* ulang */ } await sleep(150); } return null; }
const api = (method, path, body) => ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, ${body === undefined ? "" : `body: JSON.stringify(${JSON.stringify(body)}),`} }); return { status: r.status, body: await r.json().catch(() => null) }; })()`);
const has = (s) => ev(`!!document.querySelector(${JSON.stringify(s)})`);
const click = (expr) => ev(`(() => { const el = ${expr}; if (!el) return false; el.click(); return true; })()`);
const screenText = () => ev(`document.elementFromPoint(700, 250)?.closest(".xterm")?.querySelector(".xterm-rows")?.innerText ?? ""`);
const paneStatus = () => ev(`document.querySelector("[data-terminal-pane]")?.getAttribute("data-terminal-status")`);
const strip = (s) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");

async function typeLine(text) {
  await ev(`document.querySelector(".xterm-helper-textarea")?.focus()`);
  for (const ch of text) await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: ch, text: ch });
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
}
async function rightClick(selector) {
  const box = await ev(`(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!box) throw new Error("elemen tidak ada: " + selector);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y, button: "none", buttons: 0 });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: box.x, y: box.y, button: "right", buttons: 2, clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: box.x, y: box.y, button: "right", buttons: 0, clickCount: 1 });
  await waitFor(() => has('[role="menu"][data-state="open"]'), 5_000);
}
const basePids = new Set();
const extras = () => shellKids().filter((p) => !basePids.has(p.ProcessId)).map((p) => `${p.Name}#${p.ProcessId}<-${p.ParentProcessId}`).join(",");
const procs = () => JSON.parse(execFileSync("powershell", ["-NoProfile", "-Command", "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name | ConvertTo-Json -Compress"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }));
function shellKids() {
  const all = procs(); const out = [];
  const walk = (pid) => { for (const p of all) if (p.ParentProcessId === pid) { out.push(p); walk(p.ProcessId); } };
  walk(electron.pid);
  return out.filter((p) => /^(powershell|pwsh|cmd|bash|sh|wsl|OpenConsole|conhost|claude|node)\.exe$/i.test(p.Name));
}
const HOOK = /^WORKS_(PANE_KEY|AGENT_HOOK_PORT|AGENT_HOOK_TOKEN)$/;
const termTabIds = () => ev(`(() => { const l = JSON.parse(localStorage.getItem("works.workspaceLayout.v1") || "{}"); return Object.values(l.groups || {}).flatMap((g) => g.tabs).filter((t) => t.kind === "terminal").map((t) => t.id); })()`);
const menuEntries = async () => {
  await click(`document.querySelector('[aria-label="New tab"]')`);
  await waitFor(() => has("[data-new-tab-menu]"), 5_000);
  if (!(await has("[data-new-tab-create-row]"))) await click(`document.querySelector("[data-new-tab-create-toggle]")`);
  await waitFor(() => has("[data-new-tab-create-row]"), 3_000);
};
async function openFromMenu(createId) {
  await menuEntries();
  const ok = await click(`document.querySelector('[data-new-tab-create="${createId}"]')`);
  if (!ok) return false;
  await waitFor(() => has("[data-terminal-pane]"), 8_000);
  // bila tab dibuat dormant, klik tombol mulai
  await sleep(800);
  if ((await paneStatus()) !== "running") await click(`document.querySelector('[data-workspace-dormant="terminal"] button')`);
  return waitFor(async () => (await paneStatus()) === "running", 20_000);
}
async function closeTab(id) {
  await rightClick(`[data-tab-id="${id}"]`);
  await click(`document.querySelector("[data-tab-ctx-close]")`);
  return waitFor(() => ev(`!document.querySelector('[data-tab-id="${id}"]')`), 6_000);
}
async function closeAllTerminals() { for (let r = 0; r < 4; r += 1) { const ids = await termTabIds(); if (!ids.length) return; for (const id of ids) await closeTab(id); await sleep(300); } }
async function reloadApp() {
  await ev(`(window.__worksReloading = true)`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector('[data-workspace-tab-bar]')`), 25_000);
  await waitForStableBox(page, "[data-workspace-tab-bar]");
  await sleep(500);
}

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.enable").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

  // conversation dengan folder kerja uji
  const convs = (await api("GET", "/api/conversations?limit=20")).body;
  const convId = (convs.conversations ?? convs.items ?? convs)[0]?.id;
  const put = await api("PUT", `/api/conversations/${convId}/work-folder`, { path: workDir });
  check("persiapan: folder kerja uji dipasang ke percakapan", put.status === 200, `status ${put.status} ${JSON.stringify(put.body)}`);
  const layout = {
    version: 1, root: { type: "leaf", groupId: "g0" },
    groups: { g0: { id: "g0", tabs: [
      { id: "tab-main", kind: "chat", title: "Main thread", isPinned: false, color: "blue", status: "idle", providerId: "anthropic", conversationId: convId },
    ], activeTabId: "tab-main", recentTabIds: ["tab-main"] } },
    activeGroupId: "g0", preset: "1", filledGroupId: null,
  };
  await ev(`(localStorage.setItem("works.theme", "dark"), window.works.desktop.setTheme("dark"), localStorage.setItem("works.sidebarCollapsed", "0"), localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(layout))}), location.hash = "#/chat?c=" + ${JSON.stringify(convId)})`);
  await reloadApp();
  let baseline = shellKids().length;
  shellKids().forEach((p) => basePids.add(p.ProcessId));
  const shells = (await ev(`window.works.desktop.terminal.shells()`)).map((s) => s.id);
  console.log("shell terdeteksi:", shells.join(","), "baseline proses:", baseline);

  await menuEntries();
  const offered = await ev(`[...document.querySelectorAll("[data-new-tab-create]")].map((el) => el.getAttribute("data-new-tab-create"))`);
  console.log("menu Create tab:", offered.join(","));
  await shot("00-menu-plus");
  await ev(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);
  await sleep(300);

  const wd = workDir.replace(/\\/g, "/");
  const wdRe = new RegExp(wd.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\//g, "[\\\\/]"), "i");
  const bashWd = "/" + wd[0].toLowerCase() + wd.slice(2);

  // ---- 8: PowerShell ----
  const okPs = await openFromMenu("terminal:pwsh");
  check("8a PowerShell dari menu + terbuka dan berjalan", okPs, okPs ? "" : `status ${await paneStatus()}`);
  await sleep(2_000);
  await typeLine(`Write-Output ('R8P:' + (Get-Location).Path); Write-Output ('R8E:wd=[' + $env:WORKS_DATA_DIR + '];ak=[' + $env:ANTHROPIC_API_KEY + '];db=[' + $env:DATABASE_URL + '];gh=[' + $env:GITHUB_TOKEN + '];sec=[' + $env:MY_SECRET_KEY_2 + '];sq=[' + $env:SQLITE_URL + ']')`);
  await waitFor(async () => /R8E:wd=\[[^'\n]*\];sq=\[[^'\n]*\]/.test(strip(await screenText())), 15_000);
  const t8 = strip(await screenText());
  const pwd8 = (t8.match(/R8P:([A-Za-z]:\\\S+)/) ?? [])[1] ?? "";
  const line8 = (t8.match(/R8E:wd=\[[^'\n]*\];sq=\[[^'\n]*\]/) ?? [""])[0];
  console.log("R8:", pwd8, line8);
  check("8b pwd = folder kerja", wdRe.test(pwd8), pwd8);
  check("8c WORKS_DATA_DIR dan ANTHROPIC_API_KEY kosong", /wd=\[\];ak=\[\]/.test(line8), line8);
  check("8d G-7: DATABASE_URL (berkredensial), GITHUB_TOKEN, MY_SECRET_KEY_2 kosong; SQLITE_URL tanpa kredensial tetap ada", /db=\[\];gh=\[\];sec=\[\];sq=\[sqlite:\/\/\/x\.db\]/.test(line8), line8);
  await typeLine(`Get-ChildItem Env: | Where-Object { $_.Name -match 'WORKS|TOKEN|SECRET|DATABASE|ANTHROPIC' } | ForEach-Object { 'ENVLEAK:' + $_.Name }; Write-Output 'R8-done'`);
  await waitFor(async () => /\nR8-done/.test(strip(await screenText())), 15_000);
  const leaks8 = [...strip(await screenText()).matchAll(/ENVLEAK:(\w+)/g)].map((m) => m[1]);
  check("8e daftar Env: PowerShell tanpa nama WORKS_/TOKEN/SECRET/DATABASE/ANTHROPIC", leaks8.filter((n) => !HOOK.test(n)).length === 0, leaks8.join(",") || "kosong");
  check("8f TEMUAN keamanan: shell biasa tidak melihat WORKS_PANE_KEY/WORKS_AGENT_HOOK_*", !leaks8.some((n) => HOOK.test(n)), leaks8.filter((n) => HOOK.test(n)).join(",") || "kosong");
  await shot("08-powershell");

  // ---- 9: cmd, Git Bash, WSL ----
  const okCmd = await openFromMenu("terminal:cmd");
  check("9a Command Prompt dari menu terbuka", okCmd);
  const stacked = await ev(`document.querySelectorAll("[data-terminal-pane] .xterm").length`);
  check("9a2 hanya SATU xterm terlihat di panel setelah pindah tab terminal -> terminal", stacked === 1, `jumlah elemen .xterm di panel: ${stacked}`);
  await shot("09-pindah-tab-terminal");
  if (stacked !== 1) { await closeAllTerminals(); await sleep(500); await openFromMenu("terminal:cmd"); await sleep(1_500); }
  await sleep(1_500);
  await typeLine(`for /f "delims==" %i in ('set ^| findstr /i "DATABASE_URL GITHUB_TOKEN ANTHROPIC_ WORKS_ SECRET TOKEN"') do @echo LEAK:%i`);
  await typeLine(`echo R9c-cwd:%CD% sq:%SQLITE_URL%`);
  await waitFor(async () => /R9c-cwd:[A-Za-z]:/.test(strip(await screenText())), 15_000);
  const tc = strip(await screenText());
  check("9b cmd: menerima input, cwd = folder kerja", wdRe.test(([...tc.matchAll(/R9c-cwd:([A-Za-z]:\S+)/g)].at(-1) ?? [])[1] ?? ""), ([...tc.matchAll(/R9c-cwd:[A-Za-z]:\S+ sq:\S+/g)].at(-1) ?? [""])[0]);
  const leaksC = [...tc.matchAll(/LEAK:(\w+)/g)].map((m) => m[1]);
  check("9c G-7 cmd: tak ada variabel DATABASE_URL/GITHUB_TOKEN/ANTHROPIC_/WORKS_/SECRET/TOKEN", leaksC.filter((n) => !HOOK.test(n)).length === 0, leaksC.join(",") || "kosong");
  await shot("09-cmd");

  if (shells.includes("git-bash")) {
    await closeAllTerminals(); await sleep(2_500); console.log("EXTRAS antar-shell:", extras());
    const okBash = await openFromMenu("terminal:git-bash");
    check("9d Git Bash dari menu terbuka", okBash);
    await sleep(2_500);
    await typeLine(`echo "R9b:$(pwd);leak=$(env | grep -ciE '^(DATABASE_URL|GITHUB_TOKEN|ANTHROPIC_|MY_SECRET)');works=$(env | grep -iE '^WORKS_' | cut -d= -f1 | tr '\\n' ,);sq=$SQLITE_URL;db=[$DATABASE_URL];gh=[$GITHUB_TOKEN]"`);
    await waitFor(async () => /R9b:\//.test(strip(await screenText())), 15_000);
    const lb = (strip(await screenText()).match(/R9b:\/[^;\n]*;leak=\d+;works=[^;\n]*;sq=[^;\n]*;db=\[[^\]]*\];gh=\[[^\]]*\]/) ?? [""])[0];
    console.log("R9b:", lb);
    check("9e Git Bash: cwd = folder kerja", /^R9b:(\/tmp|\/c\/Users\/user\/AppData\/Local\/Temp)\/orch\/uji-b\/kerja;/i.test(lb.replace(/\s+/g, "")), lb);
    check("9f G-7 Git Bash: DATABASE_URL, GITHUB_TOKEN, WORKS_/ANTHROPIC_ tidak terlihat (leak=0)", /leak=0;works=[^;]*;sq=sqlite:\/\/\/x\.db;db=\[\];gh=\[\]/.test(lb.replace(/\s+/g, "")), lb);
    await shot("09-git-bash");
  } else check("9d Git Bash terpasang", false, "tidak terdeteksi");

  if (shells.includes("wsl")) {
    await closeAllTerminals(); await sleep(2_500); console.log("EXTRAS antar-shell:", extras());
    const okWsl = await openFromMenu("terminal:wsl");
    await sleep(3_000);
    const w = strip(await screenText()).replace(/\0/g, "").trim().split(/\r?\n/).filter(Boolean).slice(0, 3).join(" | ");
    console.log("WSL:", okWsl, w);
    check("9g WSL: entri ada di menu; mesin TANPA distribusi (tidak bisa diuji lebih jauh)", true, `pane=${await paneStatus()}; layar: ${w}`);
    await shot("09-wsl");
    await closeAllTerminals(); await sleep(6_000); console.log("EXTRAS setelah WSL (6 dtk):", extras());
    const wslLeft = extras();
    check("9h TEMUAN: shell yang berakhir sendiri (WSL tanpa distro) tidak meninggalkan conhost.exe", wslLeft === "" || wslLeft.length === 0, `sisa: ${wslLeft || "kosong"} (bukan akibat close tab; akar: node-pty ConPTY)`);
    baseline = shellKids().length; // sisa conhost WSL dihitung ke baseline agar 10-13 tidak ikut gagal
  } else console.log("wsl tidak ada di menu");

  // ---- 10: tutup tab, tanpa proses sisa ----
  await closeAllTerminals(); await sleep(500);
  await openFromMenu("terminal:pwsh"); await openFromMenu("terminal:cmd");
  const midKids = shellKids().map((p) => p.Name);
  console.log("anak sebelum ditutup:", midKids.join(","));
  check("10a ada proses shell anak saat tab terbuka", midKids.length > baseline);
  await closeAllTerminals();
  check("10b semua tab terminal ditutup", (await termTabIds()).length === 0);
  const clean = await waitFor(() => shellKids().length === baseline, 20_000);
  console.log("EXTRAS setelah tutup:", extras());
  check("10c tidak ada proses shell anak tertinggal setelah tab ditutup", clean, `baseline ${baseline}, sekarang ${shellKids().length}; baru: ${extras()}`);

  // ---- 11: reload dormant ----
  await openFromMenu("terminal:pwsh");
  await openFromMenu("terminal:cmd");
  const beforeReload = shellKids().length;
  await reloadApp();
  const firstTerm = (await termTabIds())[0];
  await ev(`document.querySelector('[data-tab-id="${firstTerm}"] [role="tab"]')?.click()`);
  await waitFor(() => has('[data-workspace-dormant="terminal"]'), 8_000);
  await sleep(1_500);
  const dormTxt = await ev(`document.querySelector('[data-workspace-dormant="terminal"]')?.textContent ?? ""`);
  check('11a setelah reload tab terminal dormant: "Session ended · Click to start"', /Session ended · Click to start/.test(dormTxt), dormTxt.trim());
  check("11b tidak ada sesi jalan sendiri (proses shell kembali ke baseline)", await waitFor(() => shellKids().length === baseline, 15_000), `sebelum reload ${beforeReload}, sesudah ${shellKids().length}`);
  await shot("11-dormant-setelah-reload");
  await closeAllTerminals();
  await waitFor(() => shellKids().length === baseline, 15_000);

  // ---- 12: batas 6 ----
  let opened = 0;
  for (let i = 0; i < 7; i += 1) { await openFromMenu("terminal:cmd"); if (i < 6 && (await paneStatus()) === "running") opened += 1; }
  const limitMsg = await waitFor(() => ev(`(document.querySelector("[data-terminal-pane]")?.textContent ?? "").match(/Terminal limit[^.]*\\.?/)?.[0] ?? null`), 8_000);
  check("12a 6 terminal pertama berjalan", opened === 6, `berjalan: ${opened}`);
  check("12b terminal ke-7 ditolak dengan pesan batas", !!limitMsg, limitMsg ?? (await ev(`document.querySelector("[data-terminal-pane]")?.textContent ?? ""`)));
  check("12c hanya 6 proses cmd.exe", shellKids().filter((p) => /^cmd\.exe$/i.test(p.Name)).length === 6, String(shellKids().filter((p) => /^cmd\.exe$/i.test(p.Name)).length));
  await shot("12-batas-6");
  await closeAllTerminals();
  await waitFor(() => shellKids().length === baseline, 20_000);

  // ---- 13: agent CLI dari menu ----
  const agents = await ev(`window.works.desktop.terminal.agents(true)`);
  console.log("agent terdeteksi:", agents.map((a) => a.id).join(","));
  await menuEntries();
  const agentOffered = await ev(`[...document.querySelectorAll("[data-new-tab-agent]")].map((el) => el.getAttribute("data-new-tab-agent"))`);
  check("13a menu + bagian Agent (terminal) menampilkan agent terpasang", agentOffered.length > 0, agentOffered.join(","));
  await shot("13-menu-agent");
  const pick = agentOffered.includes("claude") ? "claude" : agentOffered[0];
  if (pick) {
    await click(`document.querySelector('[data-new-tab-agent="${pick}"]')`);
    const run = await waitFor(async () => (await paneStatus()) === "running", 25_000);
    check(`13b agent ${pick}: sesi berjalan`, run);
    await sleep(8_000);
    const tui = strip(await screenText()).replace(/\s+/g, " ").trim().slice(0, 240);
    console.log("TUI:", tui);
    check("13c TUI agent menampilkan keluaran", tui.length > 20, tui);
    const chip = await ev(`document.querySelector('[data-workspace-tab-bar] [data-agent-status]')?.getAttribute("data-agent-status") ?? null`);
    const chipLabel = await ev(`document.querySelector('[data-workspace-tab-bar] [data-agent-status]')?.getAttribute("aria-label") ?? null`);
    check("13d chip status tampil di tab", !!chip, `${chip} / ${chipLabel}`);
    await shot("13-agent-tui");
    const hookDir = join(dataDir, "agent-hooks");
    const filesDuring = existsSync(hookDir) ? readdirSync(hookDir).length : 0;
    await closeAllTerminals();
    check("13e tab agent ditutup bersih (tanpa proses sisa)", await waitFor(() => shellKids().length === baseline, 20_000), extras() || "kosong");
    check("13f berkas --settings sementara terhapus", await waitFor(() => (existsSync(hookDir) ? readdirSync(hookDir).length : 0) === 0, 8_000), `selama sesi ${filesDuring} berkas`);
  } else check("13b agent CLI terpasang", false, "tidak ada");
} catch (error) {
  check("skrip tanpa galat", false, String(error?.stack || error).slice(0, 400));
} finally {
  try { page?.close?.(); } catch { /* sudah */ }
  killProcessTree(electron);
  await sleep(1_500);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch { /* kunci Windows */ }
}
writeFileSync(join(outDir, "hasil.json"), JSON.stringify(rows, null, 2));
console.log(`\n${rows.filter((r) => r.ok).length}/${rows.length} OK`);
process.exit(rows.every((r) => r.ok) ? 0 : 1);
