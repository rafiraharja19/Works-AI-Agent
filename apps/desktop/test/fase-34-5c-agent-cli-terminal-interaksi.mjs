/**
 * Uji Electron nyata untuk Fase 34.5c (agent CLI di tab terminal + chip status), memakai agent palsu
 * (claude.cmd/codex.cmd di PATH sementara -> test/fixtures/fake-agent.mjs; tanpa kuota nyata):
 * bagian Agent di menu +, peluncuran lewat katalog, chip berubah mengikuti OSC 7501, berkas settings Claude
 * dihapus saat tab ditutup, 0 proses yatim, dormant setelah reload (Resume / New session), batas 6 PTY, agent tidak terpasang.
 * Menangkap PNG (light + dark, 1280x800) ke docs/design/screenshots/fase-34-5c-agent-cli-terminal/.
 *
 *   node apps/desktop/test/fase-34-5c-agent-cli-terminal-interaksi.mjs [outDir]
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-34-5c-agent-cli-terminal");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-5c-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });

const fakeBin = mkdtempSync(join(tmpdir(), "works-fake-bin-"));
const fakeAgent = join(here, "fixtures", "fake-agent.mjs");
for (const name of ["claude", "codex"]) writeFileSync(join(fakeBin, `${name}.cmd`), `@echo off\r\n"${process.execPath}" "${fakeAgent}" ${name} %*\r\n`);
const settingsDir = join(dataDir, "agent-hooks");
const settingsFiles = () => (existsSync(settingsDir) ? readdirSync(settingsDir) : []);

const port = await freePort();
const env = { ...process.env, PATH: `${fakeBin}${delimiter}${process.env.PATH}`, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (expr) => page.evaluate(expr);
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


function layoutModel({ convId, terminals = [] }) {
  const home = { id: "tab-home", kind: "bot-chat", title: "Works UI", isPinned: true, isPinnedHome: true, color: "purple", status: "idle", botId: "works-ui" };
  const main = { id: "tab-main", kind: "chat", title: "Main thread", isPinned: false, color: "blue", status: "idle", providerId: "anthropic", conversationId: convId };
  const tabs = terminals.map(([id, agentCliId, title]) => ({ id, kind: "terminal", title, shellId: "agent-cli", agentCliId, isPinned: false, color: null, status: "idle", dormant: true }));
  return {
    version: 1,
    root: { type: "leaf", groupId: "g0" },
    groups: { g0: { id: "g0", tabs: [home, main, ...tabs], activeTabId: tabs.at(-1)?.id ?? "tab-main", recentTabIds: ["tab-home", "tab-main", ...tabs.map((t) => t.id)] } },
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
    localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(layout))}),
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
const paneStatus = () => ev(`document.querySelector("[data-terminal-pane]")?.getAttribute("data-terminal-status")`);

/** Semua keturunan proses Electron utama yang berupa shell/console (untuk bukti 0 proses yatim). */
function shellDescendants() {
  const json = execFileSync("powershell", ["-NoProfile", "-Command", "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name | ConvertTo-Json -Compress"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const all = JSON.parse(json);
  const kids = new Map();
  for (const p of all) (kids.get(p.ParentProcessId) ?? kids.set(p.ParentProcessId, []).get(p.ParentProcessId)).push(p);
  const out = [];
  const walk = (pid) => { for (const p of kids.get(pid) ?? []) { out.push(p); walk(p.ProcessId); } };
  walk(electron.pid);
  return out.filter((p) => /^(powershell|pwsh|cmd|bash|wsl|node|OpenConsole)\.exe$/i.test(p.Name));
}


const chipStatus = () => ev(`document.querySelector('[data-workspace-tab-bar] [data-agent-status]')?.getAttribute("data-agent-status") ?? null`);
const wake = async (tabId, buttonText) => {
  await ev(`document.querySelector('[data-tab-id="${tabId}"]')?.click()`);
  return waitFor(() => click(byText('[data-workspace-dormant="terminal"] button', buttonText)), 8_000);
};
const closeTab = async (tabId) => {
  await rightClick(`[data-tab-id="${tabId}"]`);
  await click(`document.querySelector("[data-tab-ctx-close]")`);
  return waitFor(() => ev(`!document.querySelector('[data-tab-id="${tabId}"]')`), 5_000);
};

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
  // rail sesi hanya muncul di percakapan yang sudah berisi pesan (bukan landing)
  let convId;
  for (const c of convs.conversations ?? convs.items ?? convs) {
    const msgs = (await api("GET", `/api/conversations/${c.id}/messages`)).body?.messages ?? [];
    if (msgs.length > 0) { convId = c.id; break; }
  }
  check("seed: ada percakapan", Boolean(convId));
  const baseline = shellDescendants().length;

  const agents = await ev(`window.works.desktop.terminal.agents(true)`);
  const agentIds = agents.map((a) => a.id);
  check("IPC agents: claude dan codex (palsu) terdeteksi", agentIds.includes("claude") && agentIds.includes("codex"), JSON.stringify(agentIds));
  check("IPC agents hanya mengirim id/label/resume", agents.every((a) => Object.keys(a).sort().join() === "id,label,resume"));

  for (const theme of ["light", "dark"]) {
    // (a) menu +: bagian Agent (terminal) sudah dihapus; agent tetap di daftar bawah
    await open({ theme, layout: layoutModel({ convId }) });
    await click(`document.querySelector('[aria-label="New tab"]')`);
    await waitFor(() => has('[data-new-tab-item^="terminal:agent-"]'), 5_000);
    check(`[${theme}] bagian Agent (terminal) tidak ada`, !(await has("[data-new-tab-agents]")) && !(await ev(`document.body.innerText.includes("Agent (terminal)")`)));
    const offered = await ev(`[...document.querySelectorAll('[data-new-tab-item^="terminal:agent-"]')].map((el) => el.getAttribute("data-new-tab-item").slice("terminal:agent-".length))`);
    check(`[${theme}] menu + menampilkan hanya agent terpasang (${offered.join(", ")})`, offered.length === agentIds.length && agentIds.every((id) => offered.includes(id)));
    check(`[${theme}] tiap agent punya ikon`, await ev(`[...document.querySelectorAll('[data-new-tab-item^="terminal:agent-"]')].every((el) => !!el.querySelector("svg, img"))`));
    await shot(`a-menu-agent-${theme}`);

    // klik Claude di menu: tab agent baru, hidup, chip muncul
    await click(`document.querySelector('[data-new-tab-item="terminal:agent-claude"]')`);
    check(`[${theme}] tab agent Claude dibuat dan berjalan`, await waitFor(async () => (await paneStatus()) === "running", 20_000));
    check(`[${theme}] berkas --settings Claude ada selama sesi`, await waitFor(() => settingsFiles().length === 1, 8_000), JSON.stringify(settingsFiles()));
    check(`[${theme}] agent palsu melihat berkas --settings`, await waitFor(async () => /SETTINGS-EXISTS:true/.test(await screenText()), 10_000));
    check(`[${theme}] chip tab: working dari sinyal agent`, await waitFor(async () => (await chipStatus()) === "working", 10_000));
    const label = await ev(`document.querySelector('[data-workspace-tab-bar] [data-agent-status]')?.getAttribute("aria-label")`);
    check(`[${theme}] chip punya aria-label`, /Terminal agent status: Working/.test(label ?? ""), String(label));
    check(`[${theme}] chip target sentuh >= 32px`, await ev(`(() => { const t = document.querySelector('[data-workspace-tab-bar] [data-agent-status]')?.closest("[data-tab-id]")?.getBoundingClientRect(); return !!t && t.height >= 32; })()`));
    await typeLine("perm");
    check(`[${theme}] chip: waiting`, await waitFor(async () => (await chipStatus()) === "waiting", 10_000));
    await shot(`b-agent-berjalan-waiting-${theme}`);
    await typeLine("ok");
    check(`[${theme}] chip: idle`, await waitFor(async () => (await chipStatus()) === "idle", 10_000));
    await typeLine("boom");
    check(`[${theme}] chip: error`, await waitFor(async () => (await chipStatus()) === "error", 10_000));

    // (d) chip di rail: pindah ke tab chat (rail hanya ada di chat), buka rail bila perlu
    const claudeTab = await ev(`document.querySelector('[data-workspace-tab-bar] [data-agent-status]')?.closest("[data-tab-id]")?.getAttribute("data-tab-id")`);
    await ev(`document.querySelector('[data-tab-id="tab-main"]')?.click()`);
    await ev(`location.hash = "#/chat?c=" + ${JSON.stringify(convId)}`);
    let railShown = await waitFor(() => has("[data-rail-agent]"), 3_000);
    if (!railShown) {
      await click(`document.querySelector("[data-rail-toggle]")`);
      railShown = await waitFor(() => has("[data-rail-agent]"), 5_000);
    }
    check(`[${theme}] chip di rail tampil`, railShown, railShown ? "" : await ev(`JSON.stringify({ rail: !!document.querySelector('[data-session-rail]'), toggle: !!document.querySelector('[data-rail-toggle]'), bg: document.body.innerText.includes('Background tasks'), chat: !!document.querySelector('[data-chat-area]'), tabs: JSON.parse(localStorage.getItem('works.workspaceLayout.v1')).groups.g0.tabs.map((t) => [t.id, t.dormant]) })`));
    check(`[${theme}] chip rail mengikuti status (error)`, await ev(`document.querySelector("[data-rail-agent] [data-agent-status]")?.getAttribute("data-agent-status") === "error"`));
    check(`[${theme}] kartu rail terbuka otomatis`, await ev(`document.querySelector('[data-session-rail] section[aria-label="Background tasks"] button[aria-expanded]')?.getAttribute("aria-expanded") === "true" || document.querySelector('[data-rail-agent]')?.closest('[aria-expanded="false"]') === null`));
    await sleep(400);
    await shot(`d-chip-rail-${theme}`);

    // tutup tab: PTY mati, 0 proses yatim, 0 berkas settings
    check(`[${theme}] tab ditutup`, claudeTab && (await closeTab(claudeTab)));
    check(`[${theme}] 0 proses yatim setelah tab agent ditutup`, await waitFor(() => shellDescendants().length === baseline, 15_000), JSON.stringify(shellDescendants().map((p) => p.Name)));
    check(`[${theme}] 0 berkas settings tersisa`, await waitFor(() => settingsFiles().length === 0, 8_000), JSON.stringify(settingsFiles()));

    // (c) dormant setelah reload: tidak jalan sendiri, Resume dan New session
    await open({ theme, layout: layoutModel({ convId, terminals: [["tab-codex", "codex", "Codex"]] }) });
    await ev(`document.querySelector('[data-tab-id="tab-codex"]')?.click()`);
    check(`[${theme}] dormant menampilkan Resume dan New session`, await waitFor(() => ev(`(() => { const t = document.querySelector('[data-workspace-dormant="terminal"]')?.textContent ?? ""; return t.includes("Resume") && t.includes("New session") && t.includes("Permission prompts appear in the CLI itself."); })()`), 8_000));
    check(`[${theme}] tidak ada proses baru sebelum diklik`, shellDescendants().length === baseline);
    await shot(`c-dormant-resume-${theme}`);
    check(`[${theme}] Resume memulai codex dengan argumen resume`, (await wake("tab-codex", "Resume")) && (await waitFor(async () => /\["resume","--last"\]/.test(await screenText()), 15_000)));
    check(`[${theme}] codex tanpa --settings`, !/--settings/.test(await screenText()));
    check(`[${theme}] codex tidak membuat berkas settings`, settingsFiles().length === 0);
    check(`[${theme}] tab codex ditutup`, await closeTab("tab-codex"));
    await waitFor(() => shellDescendants().length === baseline, 15_000);

    // New session: tanpa argumen resume
    await open({ theme, layout: layoutModel({ convId, terminals: [["tab-codex", "codex", "Codex"]] }) });
    check(`[${theme}] New session memulai codex tanpa resume`, (await wake("tab-codex", "New session")) && (await waitFor(async () => /FAKE-AGENT codex \[\]/.test(await screenText()), 15_000)));
    await closeTab("tab-codex");
    await waitFor(() => shellDescendants().length === baseline, 15_000);

    // (e) agent tidak terpasang
    await open({ theme, layout: layoutModel({ convId, terminals: [["tab-goose", "goose", "Goose"]] }) });
    await wake("tab-goose", "New session");
    check(`[${theme}] agent tidak terpasang: galat jelas`, await waitFor(() => ev(`document.querySelector("[data-terminal-pane]")?.textContent.includes("This CLI is not installed.")`), 8_000));
    await shot(`e-agent-tidak-terpasang-${theme}`);
    await closeTab("tab-goose");

    // (e) batas 6 PTY
    await open({ theme, layout: layoutModel({ convId, terminals: [["tab-codex", "codex", "Codex"]] }) });
    const ids = [];
    for (let i = 0; i < 6; i += 1) ids.push((await ev(`window.works.desktop.terminal.open({ shell: "cmd" })`)).id);
    await wake("tab-codex", "New session");
    check(`[${theme}] batas 6 PTY: galat tampil`, await waitFor(() => ev(`document.querySelector("[data-terminal-pane]")?.textContent.includes("Terminal limit reached")`), 8_000));
    await shot(`e-batas-6-pty-${theme}`);
    for (const id of ids) await ev(`window.works.desktop.terminal.kill(${JSON.stringify(id)})`);
    await closeTab("tab-codex");
    check(`[${theme}] 0 proses yatim di akhir`, await waitFor(() => shellDescendants().length === baseline, 15_000));
  }

  check("tidak ada console.error atau pageerror tak terduga", runtimeErrors.length === 0, JSON.stringify(runtimeErrors));
} catch (error) {
  check("tidak ada galat skrip", false, String(error?.stack || error));
} finally {
  page?.close?.();
  killProcessTree(electron);
  for (const dir of [dataDir, fakeBin]) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* file lock sementara di Windows */
    }
  }
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} OK`);
process.exit(failed.length ? 1 : 0);
