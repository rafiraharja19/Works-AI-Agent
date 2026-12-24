/**
 * Uji Electron nyata Fase 36.0a (Settings layar penuh): buka/tutup dari chat, terminal, tab browser;
 * terminal dan tab browser tetap hidup, view native tersembunyi, Escape, tautan langsung, area seret, 720 px.
 * PNG terang + gelap ke docs/design/screenshots/36-0a-settings-fullscreen/.
 *
 *   node apps/desktop/test/36-0a-settings-fullscreen-interaksi.mjs [outDir]
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "36-0a-settings-fullscreen");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-36-0a-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir, "--disable-features=CalculateNativeWinOcclusion"], { env, stdio: "ignore" });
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



const web = createServer((req, res) => res.end("<title>Local page</title><body style='background:#c33'><h1>native browser view</h1>"));
await new Promise((r) => web.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${web.address().port}`;

function layout(convId, active) {
  const tabs = [
    { id: "tab-home", kind: "bot-chat", title: "Works UI", isPinned: true, isPinnedHome: true, color: "purple", status: "idle", botId: "works-ui" },
    { id: "tab-main", kind: "chat", title: "Main thread", isPinned: false, color: "blue", status: "idle", providerId: "anthropic", conversationId: convId },
    { id: "tab-term", kind: "terminal", title: "PowerShell", shellId: "pwsh", isPinned: false, color: null, status: "idle", dormant: true },
    { id: "tab-web", kind: "browser", title: "Local page", url: `${BASE}/`, isPinned: false, color: null, status: "idle", dormant: false },
  ];
  return { version: 1, root: { type: "leaf", groupId: "g0" }, groups: { g0: { id: "g0", tabs, activeTabId: active, recentTabIds: tabs.map((t) => t.id) } }, activeGroupId: "g0", preset: "1", filledGroupId: null };
}

async function open({ theme, layout, width = 1280 }) {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(
    localStorage.setItem("works.theme", ${JSON.stringify(theme)}),
    window.works.desktop.setTheme(${JSON.stringify(theme)}),
    localStorage.setItem("works.uiSize", "default"),
    localStorage.setItem("works.sidebarCollapsed", "0"),
    localStorage.setItem("works.activeTeamId.v1", "umum"),
    (window.__worksReloading = true, location.hash = "#/chat")
  )`);
  const { identifier } = await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem("works.workspaceLayout.v1:umum", ${JSON.stringify(JSON.stringify(layout))})` });
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector('[data-workspace-tab-bar]')`), 25_000);
  await page.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
  await waitForStableBox(page, "[data-workspace-tab-bar]");
  await sleep(400);
}

const has = (selector) => ev(`!!document.querySelector(${JSON.stringify(selector)})`);
const click = (expr) => ev(`(() => { const el = ${expr}; if (!el) return false; el.click(); return true; })()`);
const byText = (selector, text) => `[...document.querySelectorAll(${JSON.stringify(selector)})].find((el) => el.textContent.trim() === ${JSON.stringify(text)})`;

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
  return out.filter((p) => /^(powershell|pwsh|cmd|bash|wsl|OpenConsole)\.exe$/i.test(p.Name));
}

async function startTerminalTab(tabId) {
  await ev(`document.querySelector('[data-tab-id="${tabId}"] [role=tab]')?.click()`);
  const woke = await waitFor(() => click(`document.querySelector('[data-workspace-dormant="terminal"] button')`), 8_000);
  return woke && (await waitFor(async () => (await paneStatus()) === "running", 20_000));
}


const size = async (width, height) => {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(500);
};
const key = async (k, vk) => {
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code: k, windowsVirtualKeyCode: vk });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: k, windowsVirtualKeyCode: vk });
};
/** Kolom isi: maksimal 720 px, terpusat, dan tidak ada isi pane yang keluar darinya. */
const column = () => ev(`(() => {
  const col = document.querySelector("[data-settings-page] .settings-scale > div");
  const box = col.parentElement, c = col.getBoundingClientRect(), b = box.getBoundingClientRect();
  const left = c.left - b.left, right = b.left + box.clientWidth - c.right;
  const out = [...col.querySelectorAll("*")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && getComputedStyle(e).position !== "fixed" && !e.closest(".sr-only") && (r.left < c.left - 2 || r.right > c.right + 2) && !e.closest("[class*=overflow-x-auto]"); });
  return { w: Math.round(c.width), left: Math.round(left), right: Math.round(right), out: out.slice(0, 3).map((e) => e.tagName + " " + e.textContent.slice(0, 30)) };
})()`);
const centered = async (name) => {
  const c = await column();
  check(name, c.w <= 720 && Math.abs(c.left - c.right) <= 1 && c.out.length === 0, JSON.stringify(c));
};
const inSettings = () => ev(`!!document.querySelector("[data-settings-page]")`);
const openSettings = async () => {
  await ev(`(() => { const a = [...document.querySelectorAll('[data-app-sidebar-slot] a[href*="/settings"]')].find((a) => a.textContent.trim() === "Settings"); a.focus(); a.click(); })()`);
  await waitFor(inSettings, 8_000);
  await sleep(500);
};
const closeSettings = async () => {
  await key("Escape", 27);
  await waitFor(async () => !(await inSettings()), 8_000);
  await sleep(700);
};
/** Area gulir terbesar di dalam main (daftar pesan chat). */
const scroller = `[...document.querySelectorAll("main *")].filter((e) => e.scrollHeight > e.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(e).overflowY) && e.offsetParent).sort((a, b) => b.clientHeight - a.clientHeight)[0]`;
const hscroll = () => ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
const pageState = () => ev(`(() => { const r = document.querySelector("[data-settings-page]").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, vw: innerWidth, vh: innerHeight, sidebarHidden: document.querySelector("[data-app-sidebar-slot]").offsetParent === null && getComputedStyle(document.querySelector("[data-app-sidebar-slot]")).display === "none", dialog: !!document.querySelector("[role=dialog]"), focus: document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName }; })()`);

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
  const convs = (await api("GET", "/api/conversations?limit=50")).body;
  const list = convs.conversations ?? convs.items ?? convs;
  // Percakapan panjang agar posisi gulir di tengah benar-benar teruji.
  const convId = (list.find((c) => /300 pesan/.test(c.title)) ?? list[0])?.id;
  check("seed: ada percakapan", Boolean(convId));

  for (const theme of ["light", "dark"]) {
    // chat: draf, posisi gulir, fokus pemicu
    await open({ theme, layout: layout(convId, "tab-main") });
    await size(1280, 420);
    check(`[${theme}] tema terpasang`, (await ev(`document.documentElement.getAttribute("data-theme")`)) === theme, await ev(`getComputedStyle(document.body).backgroundColor`));
    await ev(`document.querySelector("main [role=textbox]")?.focus()`);
    await page.send("Input.insertText", { text: "unsent draft" });
    const before = await ev(`(() => { const s = ${scroller}; if (!s) return null; s.scrollTop = Math.floor((s.scrollHeight - s.clientHeight) / 2); return { top: s.scrollTop, hash: location.hash }; })()`);
    await sleep(500);
    const top0 = before ? await ev(`(${scroller}).scrollTop`) : null;
    const dbg = () => ev(`(() => { const a = document.activeElement; return a?.tagName + " " + a?.getAttribute("href") + " " + location.hash; })()`);
    await ev(`[...document.querySelectorAll('[data-app-sidebar-slot] a[href*="/settings"]')].find((a) => a.textContent.trim() === "Settings").focus()`);
    await openSettings();
    await size(1280, 800);
    const st = await pageState();
    check(`[${theme}] Settings mengisi jendela, sidebar tersembunyi, tanpa dialog`, st.x === 0 && st.y === 0 && st.w === st.vw && st.h === st.vh && st.sidebarHidden && !st.dialog, JSON.stringify(st));
    check(`[${theme}] fokus awal di Search settings`, st.focus === "Search settings", st.focus);
    const region = await ev(`(() => { const r = (e) => e ? getComputedStyle(e).getPropertyValue("-webkit-app-region") || getComputedStyle(e).getPropertyValue("app-region") : null; const back = [...document.querySelectorAll("[data-settings-page] button")].find((b) => b.textContent.trim() === "Back to app" && b.offsetParent); return { header: r(document.querySelector("[data-settings-page] h1")?.parentElement), navHead: r(back?.closest(".app-toolbar-drag")), back: r(back) }; })()`);
    check(`[${theme}] area seret: kepala drag, tombol Back no-drag`, region.header === "drag" && region.navHead === "drag" && region.back === "no-drag", JSON.stringify(region));
    await size(1280, 420);
    await closeSettings();
    const after = await ev(`(() => ({ hash: location.hash, draft: document.querySelector("main [role=textbox]")?.innerText, top: (${scroller})?.scrollTop ?? null, focus: document.activeElement?.getAttribute("href"), tab: document.querySelector('[data-tab-id="tab-main"]')?.getAttribute("aria-selected") }))()`);
    check(`[${theme}] Esc kembali ke chat dan tab semula`, after.hash === before?.hash, JSON.stringify(after));
    check(`[${theme}] draf composer tetap`, after.draft === "unsent draft", String(after.draft));
    check(`[${theme}] posisi gulir chat tetap (${top0} -> ${after.top})`, top0 !== null && Math.abs(after.top - top0) <= 2);
    check(`[${theme}] fokus kembali ke pemicu`, after.focus?.includes("/settings"), String(after.focus));
    await ev(`(() => { const t = document.querySelector("main [role=textbox]"); if (t) { t.focus(); document.execCommand("selectAll"); document.execCommand("delete"); } })()`);

    // terminal tetap hidup
    await size(1280, 800);
    const baseline = shellDescendants().length;
    check(`[${theme}] sesi terminal mulai`, await startTerminalTab("tab-term"));
    await sleep(1_500);
    const pids = shellDescendants().map((p) => p.ProcessId).sort().join();
    await typeLine("Start-Sleep 3; Write-Output ('alive-' + (40+2))");
    await openSettings();
    await sleep(3_500);
    check(`[${theme}] proses shell sama selama Settings terbuka`, shellDescendants().map((p) => p.ProcessId).sort().join() === pids && shellDescendants().length > baseline, pids);
    await closeSettings();
    check(`[${theme}] terminal: keluaran yang terbit saat Settings terbuka terbaca`, await waitFor(async () => /alive-42/.test(await screenText()), 10_000));

    // tab browser native tidak tampil di atas Settings, dan tetap hidup
    await ev(`document.querySelector('[data-tab-id="tab-web"] [role=tab]')?.click()`);
    await waitFor(() => click(`document.querySelector('[data-workspace-dormant="browser"] button')`), 1_500);
    const view = await waitFor(async () => connectPage(port, { urlIncludes: BASE }).catch(() => null), 20_000);
    check(`[${theme}] view browser ada`, Boolean(view));
    const visibility = () => view.evaluate(`document.visibilityState`);
    check(`[${theme}] view browser terlihat sebelum Settings`, await waitFor(async () => (await visibility()) === "visible", 8_000), JSON.stringify([await visibility(), await ev(`document.visibilityState`), await ev(`!!document.querySelector("[role=menu],[role=dialog],[role=listbox],[data-radix-popper-content-wrapper]")`), await ev(`document.querySelector('[data-tab-id="tab-web"]')?.getAttribute("aria-selected")`)]));
    await view.evaluate(`window.__marker = 7`);
    await openSettings();
    check(`[${theme}] view native tersembunyi saat Settings terbuka`, await waitFor(async () => (await visibility()) === "hidden", 8_000), await visibility());
    await closeSettings();
    check(`[${theme}] view browser kembali terlihat tanpa muat ulang`, (await waitFor(async () => (await visibility()) === "visible", 8_000)) && (await view.evaluate(`window.__marker`)) === 7);
    view.close();

    // tautan langsung ke satu pane + foto 1280/720
    for (const [w, h] of [[1280, 800], [720, 800], [720, 600]]) {
      await size(w, h);
      await ev(`(window.__worksReloading = true, location.hash = "#/settings?section=teams")`);
      await page.send("Page.reload");
      await waitFor(() => ev(`!window.__worksReloading && !!document.querySelector("[data-settings-page] h1")`), 25_000);
      await sleep(1_500);
      const head = await ev(`document.querySelector("[data-settings-page] h1").parentElement.textContent`);
      check(`[${theme} ${w}x${h}] tautan langsung membuka pane Teams`, /Teams/.test(head) && (await ev(`location.hash`)) === "#/settings?section=teams", head);
      check(`[${theme} ${w}x${h}] 0 gulir mendatar`, !(await hscroll()));
      await shot(`${theme}-${w}x${h}`);
      if (w === 720) {
        await ev(`document.querySelector('[aria-label="Browse settings"]').click()`);
        await sleep(600);
        const active = await ev(`(() => { const a = document.querySelector('[data-settings-page] nav a[aria-current="page"]'); const r = a.getBoundingClientRect(); const box = a.closest("[data-settings-pane-scroll]").getBoundingClientRect(); return { inView: r.height > 0 && r.top >= box.top && r.bottom <= box.bottom, text: a.textContent }; })()`);
        check(`[${theme} ${w}x${h}] panel samping: tab aktif terlihat`, active.inView, JSON.stringify(active));
        check(`[${theme} ${w}x${h}] panel samping: 0 gulir mendatar`, !(await hscroll()));
        await shot(`${theme}-${w}x${h}-panel`);
        await key("Escape", 27);
        await sleep(400);
        check(`[${theme} ${w}x${h}] Esc menutup panel samping saja`, (await inSettings()) && (await ev(`document.querySelector('[aria-label="Browse settings"]').getAttribute("aria-expanded")`)) === "false");
      }
    }
    // kolom tengah: semua pane, termasuk Teams & bots (daftar, halaman Team, halaman Bot)
    for (const w of [1280, 1920]) {
      await size(w, w === 1920 ? 1080 : 800);
      const panes = await ev(`document.querySelectorAll('[data-settings-page] nav a').length`);
      for (let i = 0; i < panes; i++) {
        const name = await ev(`(() => { const a = document.querySelectorAll('[data-settings-page] nav a')[${i}]; a.click(); return a.textContent.trim(); })()`);
        await sleep(700);
        await centered(`[${theme} ${w}] kolom tengah: ${name}`);
      }
      await ev(`location.hash = "#/settings?section=teams"`);
      await sleep(1_200);
      await centered(`[${theme} ${w}] kolom tengah: daftar Teams & bots`);
      await shot(`${theme}-teams-${w}`);
      check(`[${theme} ${w}] buka Team`, await click(`document.querySelector("[data-settings-page] .settings-scale .card-link button")`));
      await sleep(1_200);
      await centered(`[${theme} ${w}] kolom tengah: Team`);
      await shot(`${theme}-team-${w}`);
      check(`[${theme} ${w}] buka bot`, await click(`[...document.querySelectorAll("[data-settings-page] .settings-scale section")].find((s) => s.querySelector("h2")?.textContent.trim() === "Bots")?.querySelector(".card-link button")`));
      await sleep(1_200);
      await centered(`[${theme} ${w}] kolom tengah: Bot`);
      await shot(`${theme}-bot-${w}`);
    }
    // Di halaman Team/Bot, Esc naik satu tingkat: kembali ke daftar dulu.
    await ev(`location.hash = "#/settings?section=teams"`);
    await sleep(600);
    await size(1280, 800);
    await key("Escape", 27);
    check(`[${theme}] Esc dari tautan langsung keluar dari Settings`, await waitFor(async () => !(await inSettings()), 8_000), await ev(`location.hash`));
  }
  check("tidak ada console.error atau pageerror tak terduga", runtimeErrors.length === 0, JSON.stringify(runtimeErrors));
} catch (error) {
  check("tidak ada galat skrip", false, String(error?.stack || error));
} finally {
  page?.close?.();
  killProcessTree(electron);
  web.close();
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    /* file lock sementara di Windows */
  }
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} OK`);
process.exit(failed.length ? 1 : 0);
