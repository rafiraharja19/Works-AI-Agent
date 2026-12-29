/**
 * Uji Electron nyata untuk Fase 34.5 (tab terminal xterm di atas node-pty 34.4):
 * menu + dengan daftar shell terpasang, tab dormant setelah reload (tanpa auto-run), klik memulai PowerShell asli,
 * ketik perintah dan baca keluaran, resize lewat perubahan ukuran jendela, split 2 pane bersama chat, batas 6 PTY,
 * flow control (keluaran besar tidak membekukan renderer), tutup tab membunuh PTY dan 0 proses yatim.
 * Menangkap PNG (light + dark, 1280x800) ke docs/design/screenshots/fase-34-5-terminal-tab/.
 *
 *   node apps/desktop/test/fase-34-5-terminal-tab-interaksi.mjs [outDir]
 *
 * Isolasi: WORKS_DATA_DIR sementara, NO_PROXY=127.0.0.1,localhost, port bebas, hanya mematikan child Electron sendiri.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { descendants, freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-34-5-terminal-tab");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-5-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (expr) =>
  page.evaluate(expr).catch((error) => {
    // "timeout CDP" saja tidak menunjuk langkah mana yang macet.
    throw /timeout CDP/.test(error.message) ? new Error(`${error.message}: ${expr.slice(0, 160)}`) : error;
  });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const shot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};
async function waitFor(fn, timeout = 25_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(120);
  }
  return null;
}
const api = (method, path, body) =>
  ev(`(async () => {
    const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, {
      method: ${JSON.stringify(method)},
      headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" },
      ${body === undefined ? "" : `body: JSON.stringify(${JSON.stringify(body)}),`}
    });
    return { status: r.status, body: await r.json().catch(() => null) };
  })()`);


function layoutModel({ convId, split, terminals = [] }) {
  const home = { id: "tab-home", kind: "bot-chat", title: "Works UI", isPinned: true, isPinnedHome: true, color: "purple", status: "idle", botId: "works-ui" };
  const main = { id: "tab-main", kind: "chat", title: "Main thread", isPinned: false, color: "blue", status: "idle", providerId: "anthropic", conversationId: convId };
  const term = (id, shellId, title) => ({ id, kind: "terminal", title, shellId, isPinned: false, color: null, status: "idle", dormant: true });
  const tabs = terminals.map(([id, shellId, title]) => term(id, shellId, title));
  const last = tabs.at(-1)?.id;
  if (split) {
    return {
      version: 1,
      root: { type: "split", direction: "horizontal", ratios: [0.5, 0.5], children: [{ type: "leaf", groupId: "g0" }, { type: "leaf", groupId: "g1" }] },
      groups: {
        g0: { id: "g0", tabs: [home, main], activeTabId: "tab-main", recentTabIds: ["tab-home", "tab-main"] },
        g1: { id: "g1", tabs, activeTabId: last, recentTabIds: tabs.map((t) => t.id) },
      },
      activeGroupId: "g1",
      preset: "2x1",
      filledGroupId: null,
    };
  }
  return {
    version: 1,
    root: { type: "leaf", groupId: "g0" },
    groups: { g0: { id: "g0", tabs: [home, main, ...tabs], activeTabId: last ?? "tab-main", recentTabIds: ["tab-home", "tab-main", ...tabs.map((t) => t.id)] } },
    activeGroupId: "g0",
    preset: "1",
    filledGroupId: null,
  };
}

async function open({ theme, layout, width = 1280 }) {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(
    localStorage.setItem("works.theme", ${JSON.stringify(theme)}),
    window.works.desktop.setTheme(${JSON.stringify(theme)}),
    localStorage.setItem("works.uiSize", "default"),
    localStorage.setItem("works.sidebarCollapsed", "0"),
    localStorage.setItem("works.activeTeamId.v1", "umum"),
    localStorage.setItem("works.workspaceLayout.v1:umum", ${JSON.stringify(JSON.stringify(layout))}),
    (window.__worksReloading = true, location.hash = "#/chat")
  )`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector('[data-workspace-tab-bar]')`), 25_000);
  await waitForStableBox(page, "[data-workspace-tab-bar]");
  await sleep(400);
}

const has = (selector) => ev(`!!document.querySelector(${JSON.stringify(selector)})`);
const click = (expr) => ev(`(() => { const el = ${expr}; if (!el) return false; el.click(); return true; })()`);
const byText = (selector, text) => `[...document.querySelectorAll(${JSON.stringify(selector)})].find((el) => el.textContent.trim() === ${JSON.stringify(text)})`;

async function rightClick(selector) {
  const box = await ev(`(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!box) throw new Error("elemen tidak ada: " + selector);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y, button: "none", buttons: 0 });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: box.x, y: box.y, button: "right", buttons: 2, clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: box.x, y: box.y, button: "right", buttons: 0, clickCount: 1 });
  await waitFor(() => has('[role="menu"][data-state="open"]'), 5_000);
}

async function typeLine(text) {
  await ev(`document.querySelector(".xterm-helper-textarea")?.focus()`);
  for (const ch of text) await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: ch, text: ch });
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
}
const screenText = () => ev(`document.querySelector(".xterm-rows")?.innerText ?? ""`);
// "running" hanya berarti PTY dibuka. Dengan -NoLogo keluaran pertama adalah prompt (bentuknya ikut profil pengguna).
const promptShown = () => waitFor(async () => /\S/.test(await screenText()), 30_000);
const paneStatus = () => ev(`document.querySelector("[data-terminal-pane]")?.getAttribute("data-terminal-status")`);

/** Semua keturunan proses Electron utama yang berupa shell/console (untuk bukti 0 proses yatim). */
function shellDescendants() {
  const json = execFileSync("powershell", ["-NoProfile", "-Command", "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,@{n='Born';e={[long]$_.CreationDate.Ticks}} | ConvertTo-Json -Compress"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return descendants(JSON.parse(json), electron.pid).filter((p) => /^(powershell|pwsh|cmd|bash|wsl|OpenConsole)\.exe$/i.test(p.Name));
}

async function startTerminalTab(tabId) {
  await ev(`document.querySelector('[data-tab-id="${tabId}"]')?.click()`);
  const woke = await waitFor(() => click(`document.querySelector('[data-workspace-dormant="terminal"] button')`), 8_000);
  return woke && (await waitFor(async () => (await paneStatus()) === "running", 20_000));
}

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Runtime.enable").catch(() => {});
  await page.send("Page.enable").catch(() => {});

  const runtimeErrors = [];
  page.on(({ method, params }) => {
    if (method === "Runtime.exceptionThrown") runtimeErrors.push(params?.exceptionDetails?.text || "exception");
    else if (method === "Runtime.consoleAPICalled" && params?.type === "error") {
      const text = (params.args || []).map((a) => a.value ?? a.description ?? "").join(" ");
      if (!/favicon|404|409|net::ERR|Failed to load resource|AttachConsole/i.test(text)) runtimeErrors.push(text);
    }
  });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);

  const convs = (await api("GET", "/api/conversations?limit=20")).body;
  const convId = (convs.conversations ?? convs.items ?? convs)[0]?.id;
  check("seed: ada percakapan", Boolean(convId));
  const baseline = shellDescendants().length;

  const installed = await ev(`window.works.desktop.terminal.shells()`);
  const hasPwsh = installed.some((s) => s.id === "powershell");
  check("IPC 34.4 melaporkan PowerShell terpasang", hasPwsh, JSON.stringify(installed.map((s) => s.id)));

  const termBgs = {};
  for (const theme of ["light", "dark"]) {
    const tabs = [["tab-term", "pwsh", "PowerShell"]];

    // (c) dormant setelah reload: tidak ada proses baru sebelum diklik
    await open({ theme, layout: layoutModel({ convId, terminals: tabs }) });
    check(`[${theme}] tab terminal dormant: "Session ended · Click to start"`, await waitFor(() => ev(`document.querySelector('[data-workspace-dormant="terminal"]')?.textContent.includes("Session ended · Click to start PowerShell")`)));
    check(`[${theme}] tidak ada shell baru sebelum diklik`, shellDescendants().length === baseline);
    check(`[${theme}] latar ${theme}`, (await ev(`getComputedStyle(document.body).backgroundColor`)) === (theme === "dark" ? "rgb(10, 10, 10)" : "rgb(255, 255, 255)"));
    await shot(`c-dormant-${theme}`);

    // (a) klik memulai PowerShell asli, ketik perintah, baca keluaran
    check(`[${theme}] klik memulai sesi`, await startTerminalTab("tab-term"));
    check(`[${theme}] prompt shell tampil`, await promptShown());
    await typeLine("Write-Output ('works-' + (30+4) + '-ok')");
    const echoed = await waitFor(async () => /works-34-ok/.test(await screenText()), 15_000);
    check(`[${theme}] keluaran perintah terbaca di xterm`, echoed, echoed ? "" : JSON.stringify({ status: await paneStatus(), fokus: await ev(`document.activeElement?.className ?? ""`), layar: (await screenText()).slice(-600) }));
    const termBg = await ev(`getComputedStyle(document.querySelector(".xterm-scrollable-element") ?? document.body).backgroundColor`);
    const tokenBg = await ev(`(() => { const d = document.createElement("div"); d.style.backgroundColor = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim(); document.body.append(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c; })()`);
    termBgs[theme] = termBg;
    check(`[${theme}] latar terminal mengikuti token --bg (${termBg})`, termBg === tokenBg && termBg !== "rgba(0, 0, 0, 0)");
    await shot(`a-powershell-keluaran-${theme}`);

    // resize: lebar kolom berubah mengikuti ukuran jendela
    const cols = async () => { await typeLine("$Host.UI.RawUI.WindowSize.Width"); await sleep(1_000); const m = (await screenText()).match(/\n(\d{2,3})\s*\n/g); return m ? Number(m.at(-1).trim()) : 0; };
    const wide = await cols();
    await page.send("Emulation.setDeviceMetricsOverride", { width: 760, height: 800, deviceScaleFactor: 1, mobile: false });
    await sleep(900);
    const narrow = await cols();
    check(`[${theme}] resize terhubung ke PTY (kolom ${wide} -> ${narrow})`, wide > 0 && narrow > 0 && narrow < wide);

    // flow control: keluaran besar tidak membekukan renderer
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await typeLine("1..40000 | ForEach-Object { 'baris ' + $_ + ' ' + ('x' * 60) }; Write-Output 'selesai-banjir'");
    const t0 = Date.now();
    let worstGap = 0;
    let last = Date.now();
    const ok = await waitFor(async () => {
      const now = Date.now(); worstGap = Math.max(worstGap, now - last); last = now;
      // Baris utuh: gema perintah yang diketik juga memuat "selesai-banjir".
      return /^selesai-banjir\s*$/m.test(await screenText());
    }, 90_000);
    check(`[${theme}] keluaran besar selesai tanpa membekukan renderer (jeda terburuk ${worstGap} ms, ${Date.now() - t0} ms)`, ok && worstGap < 3_000);

    // (b) menu + dengan daftar shell terpasang
    await click(`document.querySelector('[aria-label="New tab"]')`);
    await waitFor(() => has('[data-new-tab-menu]'), 5_000);
    const offered = await ev(`[...document.querySelectorAll("[data-new-tab-create]")].map((el) => el.getAttribute("data-new-tab-create"))`);
    const expectIds = installed.map((s) => ({ powershell: "terminal:pwsh", cmd: "terminal:cmd", "git-bash": "terminal:git-bash", wsl: "terminal:wsl" })[s.id]);
    check(`[${theme}] menu + hanya menampilkan shell terpasang (${offered.join(", ")})`, expectIds.every((id) => offered.includes(id)) && offered.filter((id) => id.startsWith("terminal:")).every((id) => expectIds.includes(id)));
    await shot(`b-menu-plus-shell-${theme}`);
    await ev(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);

    // tutup tab membunuh PTY, 0 proses yatim
    await rightClick('[data-tab-id="tab-term"]');
    await click(`document.querySelector("[data-tab-ctx-close]")`);
    check(`[${theme}] tab ditutup`, await waitFor(() => ev(`!document.querySelector('[data-tab-id="tab-term"]')`), 5_000));
    check(`[${theme}] 0 proses shell yatim setelah tab ditutup`, await waitFor(() => shellDescendants().length === baseline, 15_000));

    // (d) split 2 pane: chat + terminal
    await open({ theme, layout: layoutModel({ convId, split: true, terminals: tabs }) });
    check(`[${theme}] terminal di split 2 pane`, await startTerminalTab("tab-term") && (await has("[data-terminal-pane]")));
    await promptShown();
    await typeLine("Write-Output 'split-ok'");
    await waitFor(async () => /split-ok/.test(await screenText()), 10_000);
    await shot(`d-split-2-pane-${theme}`);

    // (e) batas 6 PTY: 6 sesi diambil langsung lewat IPC, tab ke-7 menampilkan galat dan tidak membuat sesi
    await open({ theme, layout: layoutModel({ convId, terminals: tabs }) });
    const ids = [];
    for (let i = 0; i < 6; i += 1) ids.push((await ev(`window.works.desktop.terminal.open({ shell: "cmd" })`)).id);
    await ev(`document.querySelector('[data-tab-id="tab-term"]')?.click()`);
    await waitFor(() => click(`document.querySelector('[data-workspace-dormant="terminal"] button')`), 8_000);
    check(`[${theme}] galat batas 6 PTY tampil`, await waitFor(() => ev(`document.querySelector("[data-terminal-notice], [data-terminal-pane]")?.textContent.includes("Terminal limit reached")`), 8_000));
    check(`[${theme}] galat batas tampil inline di dalam viewport`, await ev(`(() => { const el = document.querySelector('[data-terminal-pane] [role="status"]'); const r = el?.getBoundingClientRect(); return !!r && r.bottom <= innerHeight + 1 && r.height > 0; })()`), await ev(`(() => { const p = document.querySelector("[data-terminal-pane]"); const r = p?.getBoundingClientRect(); const b = document.querySelector('[data-terminal-pane] [role="status"]')?.getBoundingClientRect(); return JSON.stringify({ st: p?.getAttribute("data-terminal-status"), pane: r && [r.top, r.bottom], bar: b && [b.top, b.bottom], ih: innerHeight }); })()`));
    check(`[${theme}] tab ke-7 tidak membuat sesi`, shellDescendants().filter((p) => /^cmd\.exe$/i.test(p.Name)).length === 6);
    await shot(`e-batas-6-pty-${theme}`);
    for (const id of ids) await ev(`window.works.desktop.terminal.kill(${JSON.stringify(id)})`);
    check(`[${theme}] 0 proses yatim setelah sesi dibunuh`, await waitFor(() => shellDescendants().length === baseline, 15_000));
  }

  check("latar terminal berbeda antara light dan dark", termBgs.light && termBgs.dark && termBgs.light !== termBgs.dark, JSON.stringify(termBgs));
  check("tidak ada console.error atau pageerror tak terduga", runtimeErrors.length === 0, JSON.stringify(runtimeErrors));
} catch (error) {
  check("tidak ada galat skrip", false, String(error?.stack || error));
} finally {
  page?.close?.();
  killProcessTree(electron);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    /* file lock sementara di Windows */
  }
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} OK`);
process.exit(failed.length ? 1 : 0);
