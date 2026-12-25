/**
 * Uji Electron nyata Fase 36.0d (zoom UI): tiga level, pintasan di chat/terminal/tab browser, posisi view native,
 * penanda, baris Appearance, buka ulang aplikasi. PNG (desktopCapturer: termasuk tombol jendela dan view native)
 * ke docs/design/screenshots/36-0d-ui-zoom/.
 *
 *   node apps/desktop/test/36-0d-ui-zoom-interaksi.mjs [outDir]
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "36-0d-ui-zoom");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-36-0d-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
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

const web = createServer((req, res) => res.end("<title>Local page</title><body style='margin:0;background:#c33;border:6px solid #06c;box-sizing:border-box;height:100vh'><h1>native browser view</h1><input autofocus>"));
await new Promise((r) => web.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${web.address().port}`;

let electron, page, main, port, inspectPort;
const outLog = join(tmpdir(), "works-36-0d-electron.log");
rmSync(outLog, { force: true });
const ev = (expr) => page.evaluate(expr);
/** Jalankan di proses utama lewat inspector Node. */
const inMain = (expr) => main.evaluate(`(async () => { const { BrowserWindow, desktopCapturer, app } = process.mainModule?.require("electron") ?? (await import("electron")).default; ${expr} })()`);

async function launch() {
  const log = openSync(join(outLog), "a");
  port = await freePort();
  inspectPort = await freePort();
  const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
  delete env.ELECTRON_RUN_AS_NODE;
  electron = spawn(createRequire(import.meta.url)("electron"), [`--inspect=${inspectPort}`, desktopDir, "--disable-features=CalculateNativeWinOcclusion"], { env, stdio: ["ignore", log, log] });
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.enable").catch(() => {});
  await page.send("Runtime.enable").catch(() => {});
  main = await waitFor(async () => {
    const [target] = await (await fetch(`http://127.0.0.1:${inspectPort}/json`)).json();
    return connectNode(target.webSocketDebuggerUrl);
  });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  // Jendela baru tampil setelah splash; overlay dan desktopCapturer basi sebelum itu.
  await waitFor(() => inMain(`${uiWindow} if (!win) return false; win.show(); win.moveTop(); return win.isVisible();`), 30_000);
}

async function connectNode(url) {
  const socket = new WebSocket(url);
  await new Promise((ok, fail) => {
    socket.addEventListener("open", ok, { once: true });
    socket.addEventListener("error", fail, { once: true });
  });
  let id = 0;
  const pending = new Map();
  socket.addEventListener("message", (message) => {
    const data = JSON.parse(message.data);
    pending.get(data.id)?.(data);
  });
  return {
    evaluate: (expression) =>
      new Promise((ok, fail) => {
        pending.set(++id, ({ result, error }) => (error || result.exceptionDetails ? fail(new Error(JSON.stringify(error ?? result.exceptionDetails.exception?.description))) : ok(result.result.value)));
        socket.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true, includeCommandLineAPI: true } }));
      }),
    close: () => socket.close(),
  };
}

const uiWindow = `const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith("app://"));`;
const state = () => inMain(`${uiWindow} return { factor: win.webContents.getZoomFactor(), level: win.webContents.getZoomLevel(), bounds: win.getContentBounds(), views: win.contentView.children.filter((v) => v.webContents && v.webContents !== win.webContents).map((v) => ({ bounds: v.getBounds(), visible: v.getVisible?.() ?? true, zoom: v.webContents.getZoomLevel() })) };`);
const shot = async (name) => {
  await sleep(350);
  const grab = () => inMain(`${uiWindow} const size = win.getBounds(); const sources = await desktopCapturer.getSources({ types: ["window"], thumbnailSize: { width: size.width, height: size.height } }); return sources.find((s) => s.id === win.getMediaSourceId())?.thumbnail.toPNG().toString("base64") ?? null;`);
  await grab(); // bingkai pertama desktopCapturer bisa basi
  await sleep(500);
  const data = await grab();
  if (data) writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
  check(`foto ${name}`, data);
};
const setZoom = async (level) => {
  await ev(`window.works.desktop.setZoom(${level})`);
  await waitFor(async () => Math.abs((await state()).level - level) < 0.01, 5_000);
  await sleep(500);
};
/** Ctrl + tombol lewat proses utama: tombol CDP tidak sampai ke akselerator menu. `urlPrefix` memilih webContents tujuan. */
const chord = async (urlPrefix, keyCode) => {
  await inMain(`const { webContents } = require("electron"); const wc = webContents.getAllWebContents().find((c) => c.getURL().startsWith("${urlPrefix}")); wc.focus(); for (const type of ["keyDown", "keyUp"]) wc.sendInputEvent({ type, keyCode: "${keyCode}", modifiers: ["control"] });`);
  await sleep(500);
};
const plus = (target) => chord(target, "=");
const minus = (target) => chord(target, "-");
const zero = (target) => chord(target, "0");
const level = async () => (await state()).level;

async function shortcuts(where, target) {
  await zero(target);
  await plus(target);
  const up = await level();
  await minus(target);
  await minus(target);
  const down = await level();
  await zero(target);
  check(`pintasan di ${where}: Ctrl+= / Ctrl+- / Ctrl+0`, up === 0.5 && down === -0.5 && (await level()) === 0, `${up} ${down} ${await level()}`);
}

const layout = (convId, active) => {
  const tabs = [
    { id: "tab-main", kind: "chat", title: "Main thread", isPinned: false, color: "blue", status: "idle", providerId: "anthropic", conversationId: convId },
    { id: "tab-term", kind: "terminal", title: "PowerShell", shellId: "pwsh", isPinned: false, color: null, status: "idle", dormant: true },
    { id: "tab-web", kind: "browser", title: "Local page", url: `${BASE}/`, isPinned: false, color: null, status: "idle", dormant: false },
  ];
  return { version: 1, root: { type: "leaf", groupId: "g0" }, groups: { g0: { id: "g0", tabs, activeTabId: active, recentTabIds: tabs.map((t) => t.id) } }, activeGroupId: "g0", preset: "1", filledGroupId: null };
};

async function open(theme, convId) {
  const source = `localStorage.setItem("works.workspaceLayout.v1:umum", ${JSON.stringify(JSON.stringify(layout(convId, "tab-main")))})`;
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}), localStorage.setItem("works.sidebarCollapsed", "0"), localStorage.setItem("works.activeTeamId.v1", "umum"), window.__old = true, location.hash = "#/chat")`);
  const { identifier } = await page.send("Page.addScriptToEvaluateOnNewDocument", { source });
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__old && !!document.querySelector('[data-workspace-tab-bar]')`));
  await page.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
  await waitForStableBox(page, "[data-workspace-tab-bar]");
  await sleep(600);
}

const tab = (id) => ev(`document.querySelector('[data-tab-id="${id}"] [role=tab]')?.click()`);
const wake = (kind) => waitFor(() => ev(`(() => { const b = document.querySelector('[data-workspace-dormant="${kind}"] button'); b?.click(); return !!b; })()`), 2_000);

/** Posisi view native (DIP) harus sama dengan slot DOM (CSS px) dikali faktor zoom. */
async function aligned(label) {
  await sleep(900);
  const s = await state();
  const view = s.views.find((v) => v.visible);
  const slot = await ev(`(() => { const r = document.querySelector("[data-browser-host]").getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`);
  const off = view && slot ? Math.max(...["x", "y", "width", "height"].map((k) => Math.abs(view.bounds[k] - slot[k] * s.factor))) : NaN;
  check(`${label}: tab browser sejajar`, off <= 2, `selisih ${off.toFixed(2)} DIP, view ${JSON.stringify(view?.bounds)}`);
}

try {
  await launch();
  const api = await ev(`fetch(window.works.apiBase + "/api/conversations?limit=50", { headers: { Authorization: "Bearer " + window.works.token } }).then((r) => r.json())`);
  const list = api.conversations ?? api.items ?? api;
  const convId = list[0]?.id;
  check("seed: ada percakapan", convId);
  await inMain(`${uiWindow} win.unmaximize(); win.setSize(1280, 800);`);

  for (const theme of ["light", "dark"]) {
    await setZoom(0);
    await open(theme, convId);
    check(`[${theme}] tema terpasang`, (await ev(`document.documentElement.getAttribute("data-theme")`)) === theme, await ev(`getComputedStyle(document.body).backgroundColor`));
    for (const [lv, percent] of [[-3, 58], [0, 100], [5, 249]]) {
      await setZoom(lv);
      await tab("tab-main");
      await sleep(1_900);
      const s = await state();
      check(`[${theme} ${percent}%] faktor zoom`, Math.round(s.factor * 100) === percent, `${s.factor}`);
      const strip = await ev(`(() => { const p = document.createElement("div"); p.style.cssText = "position:fixed;top:0;height:env(titlebar-area-height);width:env(titlebar-area-width)"; document.body.append(p); const r = p.getBoundingClientRect(); p.remove(); return { overlayH: r.height, buttonsW: innerWidth - r.width, vw: innerWidth, hscroll: document.documentElement.scrollWidth > innerWidth }; })()`);
      check(`[${theme} ${percent}%] tombol jendela setinggi strip 48 px`, Math.abs(strip.overlayH - 48) <= 1, JSON.stringify(strip));
      check(`[${theme} ${percent}%] 0 gulir mendatar`, !strip.hscroll, `lebar ${strip.vw}`);
      const clear = await ev(`(() => { const edge = innerWidth - ${strip.buttonsW}; return [...document.querySelectorAll("[data-workspace-tab-bar] button, [data-workspace-tab-bar] [role=tab]")].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.top < 48 && r.right > edge + 1 && document.elementFromPoint(Math.min(r.right - 1, innerWidth - 1), r.top + r.height / 2)?.closest("button, [role=tab]") === b; }).map((b) => b.getAttribute("aria-label") || b.textContent); })()`);
      check(`[${theme} ${percent}%] tab strip tidak di bawah tombol jendela`, clear.length === 0, JSON.stringify(clear));
      await shot(`${theme}-${percent}-chat`);
      await tab("tab-web");
      await wake("browser");
      await waitFor(async () => (await state()).views.some((v) => v.visible), 20_000);
      await aligned(`[${theme} ${percent}%]`);
      check(`[${theme} ${percent}%] zoom halaman tab browser tetap`, (await state()).views.every((v) => v.zoom === 0));
      await shot(`${theme}-${percent}-browser`);
    }

    // penanda
    await setZoom(0);
    await sleep(1_800);
    await tab("tab-main");
    await ev(`window.works.desktop.setZoom(0.5)`);
    const pill = await waitFor(() => ev(`(() => { const p = document.querySelector("[data-zoom-indicator]"); if (!p) return null; const r = p.getBoundingClientRect(); return { text: p.closest("[role=status]").textContent, dx: Math.abs(r.x + r.width / 2 - innerWidth / 2), dy: Math.abs(r.y + r.height / 2 - innerHeight / 2), animation: getComputedStyle(p).animationName }; })()`), 3_000);
    check(`[${theme}] penanda "UI Zoom 110%" di tengah, role=status`, pill && /UI Zoom\s*110%/.test(pill.text) && pill.dx <= 2 && pill.dy <= 2, JSON.stringify(pill));
    await sleep(250); // tunggu fade-in; penanda hanya 1,5 s, jadi foto renderer (bukan desktopCapturer)
    writeFileSync(join(outDir, `${theme}-indicator.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
    check(`[${theme}] penanda hilang setelah 1,5 s`, await waitFor(() => ev(`!document.querySelector("[data-zoom-indicator]")`), 3_000));
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await ev(`window.works.desktop.setZoom(0)`);
    const still = await waitFor(() => ev(`(() => { const p = document.querySelector("[data-zoom-indicator]"); return p && getComputedStyle(p).animationName; })()`), 3_000);
    check(`[${theme}] reduced motion: penanda tanpa animasi`, still === "none", String(still));
    await page.send("Emulation.setEmulatedMedia", { features: [] });

    // baris Appearance
    await ev(`location.hash = "#/settings?section=appearance"`);
    await waitFor(() => ev(`!!document.querySelector('[aria-label="Zoom in"]')`));
    const press = async (label) => {
      await ev(`(document.querySelector('[data-settings-page] [aria-label="${label}"]') ?? [...document.querySelectorAll('[data-settings-page] button')].find((b) => b.textContent.trim() === "${label}")).click()`);
      await sleep(600);
    };
    await press("Zoom in");
    const a = await level();
    await press("Zoom out");
    await press("Zoom out");
    const b = await level();
    await press("Reset");
    check(`[${theme}] Appearance: plus, minus, Reset`, a === 0.5 && b === -0.5 && (await level()) === 0, `${a} ${b}`);
    await press("Zoom in");
    await sleep(1_800);
    await shot(`${theme}-appearance`);
    await press("Reset");
    await ev(`location.hash = "#/chat"`);
    await sleep(800);

    // lebar 720
    await inMain(`${uiWindow} win.setSize(720, 800);`);
    for (const [lv, percent] of [[-3, 58], [0, 100], [5, 249]]) {
      await setZoom(lv);
      await tab("tab-main");
      await sleep(1_900);
      const m = await ev(`(() => { const p = document.createElement("div"); p.style.cssText = "position:fixed;top:0;height:env(titlebar-area-height);width:env(titlebar-area-width)"; document.body.append(p); const r = p.getBoundingClientRect(); p.remove(); const edge = r.width; const under = [...document.querySelectorAll("button, [role=tab]")].filter((b) => { const q = b.getBoundingClientRect(); return q.width > 0 && q.top < 48 && q.right > edge + 1 && document.elementFromPoint(Math.min(q.right - 1, innerWidth - 1), q.top + q.height / 2)?.closest("button, [role=tab]") === b; }).map((b) => b.getAttribute("aria-label") || b.textContent); return { h: r.height, under, hscroll: document.documentElement.scrollWidth > innerWidth, vw: innerWidth }; })()`);
      check(`[${theme} 720 ${percent}%] strip 48 px, tombol jendela bebas, 0 gulir mendatar`, Math.abs(m.h - 48) <= 1 && m.under.length === 0 && !m.hscroll, JSON.stringify(m));
      await shot(`${theme}-720-${percent}-chat`);
    }
    await setZoom(0);
    await ev(`location.hash = "#/settings?section=appearance"`);
    await waitFor(() => ev(`!!document.querySelector('[aria-label="Zoom in"]')`));
    check(`[${theme} 720] Appearance 0 gulir mendatar`, await ev(`document.documentElement.scrollWidth <= innerWidth`));
    await shot(`${theme}-720-appearance`);
    await ev(`location.hash = "#/chat"`);
    await inMain(`${uiWindow} win.setSize(1280, 800);`);
    await sleep(800);
  }

  // pintasan
  await setZoom(0);
  await tab("tab-main");
  await ev(`document.querySelector("main [role=textbox]")?.focus()`);
  await shortcuts("composer chat", "app://");
  await tab("tab-term");
  await wake("terminal");
  check("sesi terminal berjalan", await waitFor(() => ev(`document.querySelector("[data-terminal-pane]")?.getAttribute("data-terminal-status") === "running"`)));
  await ev(`document.querySelector(".xterm-helper-textarea")?.focus()`);
  await sleep(1_500);
  const before = await ev(`document.querySelector(".xterm-rows")?.innerText`);
  await shortcuts("terminal", "app://");
  await sleep(800);
  check("terminal tidak menerima karakter dari pintasan", !/[=\-0]{1,}\s*$/.test((await ev(`document.querySelector(".xterm-rows")?.innerText`)).trimEnd()), JSON.stringify([before?.trimEnd().slice(-30)]));
  await tab("tab-web");
  await wake("browser");
  await waitFor(async () => (await state()).views.some((v) => v.visible), 20_000);
  await sleep(1_000);
  await plus(BASE);
  const s = await state();
  check("pintasan di tab browser menzoom halaman, bukan UI (perilaku lama)", s.level === 0 && s.views.some((v) => v.zoom === 0.5), JSON.stringify([s.level, s.views.map((v) => v.zoom)]));
  await zero(BASE);
  await inMain(`${uiWindow} win.webContents.focus();`);

  // batas atas dan bawah
  await setZoom(5);
  await plus("app://");
  const top = await level();
  await setZoom(-3);
  await minus("app://");
  check("pintasan berhenti di batas 249% dan 58%", top === 5 && (await level()) === -3, `${top} ${await level()}`);
  await zero("app://");

  // simpan dan buka ulang
  await setZoom(2.5);
  const saved = JSON.parse(readFileSync(join(dataDir, "desktop", "desktop-state.json"), "utf8")).uiZoom;
  check("level tersimpan di desktop-state.json", saved === 2.5, String(saved));
  page.close();
  main.close();
  const exited = new Promise((ok) => electron.once("exit", ok));
  killProcessTree(electron);
  await exited;
  await sleep(2_000);
  await launch();
  const first = await state();
  check("buka ulang: level dipasang lagi", first.level === 2.5, `${first.level}`);
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__firstDpr = devicePixelRatio` });
  const dpr = await ev(`devicePixelRatio`);
  await ev(`window.__old = true`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__old && typeof window.__firstDpr === "number"`));
  check("muat ulang: zoom sudah terpasang sejak awal dokumen (tanpa kedip)", Math.abs((await ev(`window.__firstDpr`)) - dpr) < 0.01, `${await ev(`window.__firstDpr`)} vs ${dpr}`);
  await setZoom(0);
} catch (error) {
  check("tidak ada galat skrip", false, String(error?.stack || error));
} finally {
  page?.close?.();
  main?.close?.();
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
