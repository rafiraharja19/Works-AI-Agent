/**
 * Fase 36.11 — Uji Electron nyata temuan audit sidebar dan Usage/Resources di menu More: terang dan gelap, 1280 dan 720 px.
 * Data di WORKS_DATA_DIR sementara; database asli tidak disentuh. Titik memori memakai `/api/resources` tiruan.
 *
 * Penggunaan (sesudah `vite build` di apps/ui): node apps/desktop/test/36-11-temuan-sidebar-interaksi.mjs [outDir]
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const desktopDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = join(desktopDir, "..", "..");
const agentDir = join(repoRoot, "services", "agent");
const uiDist = join(repoRoot, "apps", "ui", "dist");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "36-11-temuan-sidebar"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(agentDir, ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-36-11t-"));
const pyEnv = { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" };
const port = await freePort();
const env = { ...pyEnv, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: uiDist };
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const failures = [];
const consoleErrors = [];
const check = (name, ok, detail) => {
  console.log(`${ok ? "  ok " : "GAGAL"} ${name}${ok || detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
  if (!ok) failures.push(name);
};

const ev = async (expression) => {
  const { result, exceptionDetails } = await page.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
};

async function waitFor(expr, label, timeout = 30_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      if (await ev(expr)) return true;
    } catch {
      // halaman sedang dimuat ulang
    }
    await sleep(150);
  }
  check(`menunggu ${label}`, false);
  return false;
}

/** Elemen pertama yang tampak; `text` menyaring menurut isi teks. */
const find = (sel, text) =>
  `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.getBoundingClientRect().width${text ? ` && e.textContent.includes(${JSON.stringify(text)})` : ""})`;

async function click(sel, text) {
  const pos = await ev(`(() => { const el = ${find(sel, text)}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!pos) return false;
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, ...pos, button: "left", clickCount: 1 });
  await sleep(350);
  return true;
}

async function press(key, code, text) {
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key, code: key, windowsVirtualKeyCode: code, ...(text ? { text } : {}) });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key, windowsVirtualKeyCode: code });
  await sleep(350);
}

const parkMouse = () => page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 600, y: 300 });
const size = (width, height) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });

/** PNG satu elemen (skala 1) atau seluruh jendela. */
async function shot(path, sel) {
  const params = { format: "png" };
  if (sel) {
    const box = await ev(`(() => { const el = ${find(sel)}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; })()`);
    if (!box) return check(`potongan ${path}: elemen ada`, false, sel);
    params.clip = { ...box, scale: 1 };
  }
  const capture = async () => {
    await page.send("Page.bringToFront");
    return page.send("Page.captureScreenshot", params, 45_000);
  };
  // Mesin penuh: potret pertama kadang lewat batas waktu.
  const taken = await capture().catch(capture).catch((error) => error);
  if (taken instanceof Error) return check(`potret ${path}`, false, taken.message);
  writeFileSync(path, Buffer.from(taken.data, "base64"));
}

const noOverflow = async (label) => check(`${label}: tanpa gulir mendatar`, !(await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`)));

const DEFAULT_ORDER = ["new", "search", "inbox", "memory", "skills", "tasks", "teams", "recents"];
const enter = () => press("Enter", 13, "\r");
const focus = (expr) => ev(`(() => { const el = ${expr}; if (!el) return false; el.scrollIntoView({ block: "center" }); el.focus(); return document.activeElement === el; })()`);
const stored = () => ev(`JSON.parse(localStorage.getItem("works.sidebarLayout") ?? "null")`);
async function setLayout(extra = {}) {
  await ev(`(() => { localStorage.setItem("works.sidebarLayout", JSON.stringify(${JSON.stringify({ version: 1, order: DEFAULT_ORDER, vis: {}, ...extra })})); window.dispatchEvent(new Event("works:sidebar-layout-change")); })()`);
  await sleep(700);
}
/** Sidebar yang tampak: kolom (>= 900 px) atau overlay. */
const SB = `[...document.querySelectorAll('[data-sidebar-scroll], nav[aria-label="Main"]')].find((e) => e.getBoundingClientRect().width)?.closest("aside, [role=dialog], #app-sidebar")`;
const sb = (body) => ev(`(() => { const root = ${SB}; if (!root) return null; return (${body})(root); })()`);
const teamRows = () => sb(`(r) => [...r.querySelectorAll('[data-team-list="expanded"] [data-team-item]')].map((e) => ({ id: e.dataset.teamItem, pinned: e.dataset.teamPinned === "true", name: e.querySelector("[data-team-select]").getAttribute("aria-label").replace(/ settings.*$/, ""), signal: e.querySelector("[data-team-row]").dataset.teamSignal ?? "idle" }))`);
const chatRows = () => sb(`(r) => [...r.querySelectorAll("[data-recent-chat]")].map((e) => e.querySelector("button").textContent)`);
const recentsText = () => sb(`(r) => r.querySelector("[data-sidebar-recents]").innerText`);
const scrollers = () => sb(`(r) => [r, ...r.querySelectorAll("*")].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1).map((e) => e.hasAttribute("data-sidebar-scroll") ? "sidebar" : e.className.toString().slice(0, 60))`);
const itemOrder = () => sb(`(r) => [...r.querySelectorAll("[data-sidebar-item]")].map((e) => e.dataset.sidebarItem).filter((v, i, a) => a.indexOf(v) === i)`);
const menuItems = () => ev(`[...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((e) => e.textContent.trim())`);
const itemEl = (id) => `${SB}.querySelector('[data-sidebar-item="${id}"]')`;
const center = (expr) => ev(`(() => { const el = ${expr}; if (!el) return null; el.scrollIntoView({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: Math.round(r.left + Math.min(r.width / 2, 60)), y: Math.round(r.top + r.height / 2) }; })()`);
async function rightClick(expr) {
  const pos = await center(expr);
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, ...pos, button: "right", clickCount: 1 });
  await sleep(500);
}
/** Gulir barisnya dulu: `click` tidak menggulir. */
const clickIn = async (sel) => {
  await ev(`${SB}.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: "center" })`);
  return click(sel);
};
const menuItem = (text) => click('[role="menuitem"]', text);
const escape = () => press("Escape", 27);
/** Seret asli: Chromium memulai drag dari gerakan mouse, lalu CDP meneruskan dragOver dan drop. */
async function drag(from, to, tag) {
  const a = await center(itemEl(from));
  const b = await center(itemEl(to));
  let data = null;
  page.on((evt) => { if (evt.method === "Input.dragIntercepted") data = evt.params.data; });
  await page.send("Input.setInterceptDrags", { enabled: true });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", ...a, button: "left", buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 5; i++) await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: a.x, y: a.y + i * (b.y > a.y ? 4 : -4), button: "left", buttons: 1 });
  const end = Date.now() + 5000;
  while (!data && Date.now() < end) await sleep(100);
  let marker = null;
  if (data) {
    for (const type of ["dragEnter", "dragOver"]) await page.send("Input.dispatchDragEvent", { type, ...b, data });
    await sleep(300);
    marker = await sb(`(r) => r.querySelector("[data-drop]")?.dataset.drop ?? null`);
    await shot(join(outDir, `seret-${from}-${tag}.png`));
    await page.send("Input.dispatchDragEvent", { type: "drop", ...b, data });
  }
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...b, button: "left", clickCount: 1 });
  await page.send("Input.setInterceptDrags", { enabled: false });
  await sleep(600);
  return { started: !!data, marker };
}

async function chat() {
  await ev(`location.hash = "#/chat"`);
  await sleep(600);
}
async function openOverlay() {
  if (await ev(`!!${SB}`)) return;
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "b", code: "KeyB", windowsVirtualKeyCode: 66, modifiers: 2 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "b", code: "KeyB", windowsVirtualKeyCode: 66, modifiers: 2 });
  await waitFor(`!!${SB}`, "overlay sidebar", 5_000);
  await sleep(600);
}

/** Hanya angka memori yang ditiru, supaya titik peringatan bisa dipaksa. */
const MOCK = `(() => {
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.url ?? String(input), location.href);
    const scenario = localStorage.getItem("mock.scenario");
    if (!scenario || url.pathname !== "/api/resources") return real(input, init);
    const GB = 1024 ** 3, used = { calm: 2, high: 7, full: 9 }[scenario];
    return new Response(JSON.stringify({ view: "works", desktop: true, total_memory: 10 * GB, memory: used * GB, committed_memory: used * GB, cpu: 5, rows: [] }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
})()`;

async function reload(theme, scenario = "calm") {
  await ev(`(() => {
    for (const key of Object.keys(localStorage)) if (key.startsWith("works.workspaceLayout") || key.startsWith("works.sidebar")) localStorage.removeItem(key);
    localStorage.setItem("works.setup.skipped", "1");
    localStorage.setItem("works.theme", ${JSON.stringify(theme)});
    localStorage.setItem("mock.scenario", ${JSON.stringify(scenario)});
    window.works.desktop.setTheme(${JSON.stringify(theme)});
    window.__reloading = true;
    location.hash = "#/chat";
  })()`);
  await page.send("Page.reload", { ignoreCache: true });
  await waitFor(`!window.__reloading && document.readyState === "complete" && !!document.querySelector("#app-sidebar nav")`, "aplikasi termuat");
  await waitFor(`document.documentElement.dataset.theme === ${JSON.stringify(theme)}`, `tema ${theme}`, 5_000);
  await sleep(1500);
}

const more = () => `${SB}.querySelector('[aria-label^="More,"]')`;
const moreLabel = () => ev(`${more()}?.getAttribute("aria-label") ?? null`);
const resourcesButton = () => sb(`(r) => !!r.querySelector('button[aria-label^="Resources"]')`);
const panelOpen = () => ev(`!!document.querySelector('[role="dialog"][aria-label="Resources"]')`);
const separators = () => ev(`document.querySelectorAll('[role="menu"] [role="separator"]').length`);
const openMore = async () => {
  await click('[aria-label^="More,"]');
  await waitFor(`!!document.querySelector('[role="menu"]')`, "menu More", 5_000);
};

/** Menu, panel dari menu, lalu Escape: fokus kembali ke ⋯. */
async function menuAndPanel(t, name) {
  check(t(`${name}: tanpa tombol Resources di kaki`), !(await resourcesButton()));
  await openMore();
  const items = await menuItems();
  check(t(`${name}: urutan menu`), JSON.stringify(items.map((x) => x.split(",")[0])) === JSON.stringify(["Tasks", "Usage", "Resources", "Customize sidebar…"]) && (await separators()) === 2, items);
  await shot(join(outDir, `menu-${name}.png`));
  await menuItem("Resources");
  await sleep(1500);
  check(t(`${name}: panel terbuka sesudah menu tertutup, fokus di dalam`), (await panelOpen()) && !(await ev(`!!document.querySelector('[role="menu"]')`)) && (await ev(`!!document.activeElement?.closest('[role="dialog"][aria-label="Resources"]')`)));
  const fit = await ev(`(() => { const r = document.querySelector('[role="dialog"][aria-label="Resources"]').getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: innerWidth, h: innerHeight }; })()`);
  check(t(`${name}: panel di dalam jendela`), fit.left >= 0 && fit.top >= 0 && fit.right <= fit.w && fit.bottom <= fit.h, fit);
  await shot(join(outDir, `panel-${name}.png`));
  await escape();
  await sleep(700);
  check(t(`${name}: Escape menutup panel, fokus ke ⋯, sidebar tetap`), !(await panelOpen()) && (await ev(`document.activeElement === ${more()}`)), await ev(`document.activeElement?.outerHTML.slice(0, 100) ?? null`));
}

try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 240_000 });
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: MOCK });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") consoleErrors.push((evt.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" "));
    else if (evt.method === "Runtime.exceptionThrown") consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exceptionThrown");
  });
  await waitFor(`typeof window.works === "object" && !!window.works.apiBase && !!window.works.token`, "backend", 60_000);
  await size(1280, 800);
  await waitFor(`!!document.querySelector("#app-sidebar nav")`, "sidebar pertama", 60_000);
  await ev(`void fetch(window.works.apiBase + "/api/bot-teams", { headers: { Authorization: "Bearer " + window.works.token } }).then((r) => (window.__apiUp = r.ok))`);
  await waitFor(`window.__apiUp === true`, "API siap", 240_000);

  for (const [theme, suffix] of [["light", "terang"], ["dark", "gelap"]]) {
    for (const width of [1280, 720]) {
      const tag = `${width}-${suffix}`;
      const t = (name) => `${tag}: ${name}`;
      console.log(`langkah: ${tag}`);
      const start = async (scenario, extra) => {
        await size(1280, 800);
        await reload(theme, scenario);
        await size(width, 800);
        await sleep(900);
        await openOverlay();
        await setLayout(extra);
        await parkMouse();
      };

      await start("calm");
      check(t("tanpa tersembunyi: tombol Resources, tanpa ⋯"), (await resourcesButton()) && (await moreLabel()) === null);
      await shot(join(outDir, `tanpa-tersembunyi-${tag}.png`));
      await noOverflow(tag);

      await start("calm", { logo: false });
      check(t("hanya logo disembunyikan: kaki seperti biasa"), (await resourcesButton()) && (await moreLabel()) === null);
      await shot(join(outDir, `hanya-logo-${tag}.png`));

      await start("calm", { vis: { tasks: "hide" } });
      await menuAndPanel(t, tag);
      await openMore();
      await menuItem("Usage");
      check(t("Usage membuka Settings › Usage & budget"), await waitFor(`location.hash.includes("section=usage")`, "Usage", 10_000), await ev(`location.hash`));

      for (const scenario of ["high", "full"]) {
        await start(scenario, { vis: { tasks: "hide" } });
        const word = scenario === "full" ? "memory is almost full" : "memory is high";
        await waitFor(`(${more()})?.getAttribute("aria-label").includes(${JSON.stringify(word)})`, word, 10_000);
        check(t(`${scenario}: label ⋯`), (await moreLabel()) === `More, 1 hidden, ${word}`, await moreLabel());
        await openMore();
        check(t(`${scenario}: label baris Resources`), (await menuItems()).some((x) => x.startsWith("Resources") && x.includes(word)), await menuItems());
        await shot(join(outDir, `peringatan-${scenario}-${tag}.png`));
        await escape();
        await sleep(400);
      }

      await start("calm", { vis: { teams: "hide" } });
      await openMore();
      await menuItem("Teams");
      await sleep(700);
      check(t("Teams tampil lagi dengan toast Undo"), await ev(`document.body.innerText.includes("Teams shown again")`));
      await shot(join(outDir, `tampil-lagi-${tag}.png`));
      check(t("Undo diklik"), await click("button", "Undo"));
      check(t("Undo menyembunyikan lagi"), (await stored())?.vis.teams === "hide", await stored());

      if (width === 1280) {
        await start("full", { vis: { tasks: "hide" } });
        await click('[aria-label="Collapse sidebar"]');
        await parkMouse();
        check(t("bentuk ikon"), await ev(`document.querySelector("#app-sidebar").dataset.sidebarMode === "rail"`));
        await shot(join(outDir, `ikon-${tag}.png`));
        await menuAndPanel(t, `ikon-${tag}`);

        await start("calm", { vis: { tasks: "hide" } });
        await ev(`location.hash = "#/settings?section=sidebar"`);
        await waitFor(`!!document.querySelector('[data-testid="sidebar-preview"]')`, "pratinjau", 20_000);
        await sleep(800);
        check(t("pratinjau: ⋯ tanpa gauge"), await ev(`(() => { const p = document.querySelector('[data-testid="sidebar-preview"]'); return !p.querySelector(".lucide-gauge") && !!p.querySelector(".lucide-ellipsis"); })()`));
        await shot(join(outDir, `pratinjau-${tag}.png`));
      }
    }
  }
  check("tanpa galat konsol", consoleErrors.length === 0, consoleErrors.slice(0, 5));
} catch (error) {
  check("skrip selesai", false, String(error?.stack ?? error));
  const log = join(dataDir, "desktop", "logs", "backend.log");
  if (failures.length && existsSync(log)) console.log(readFileSync(log, "utf8").split("\n").filter((l) => !l.includes('"GET ')).slice(-25).join("\n"));
} finally {
  page?.close?.();
  killProcessTree(electron);
  await sleep(1500);
  for (const dir of [dataDir]) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows bisa masih memegang berkas database; folder sementara dibiarkan.
    }
  }
  console.log(failures.length ? `GAGAL: ${failures.length}` : "LULUS", `— screenshot: ${outDir}`);
  process.exit(failures.length ? 1 : 0);
}
