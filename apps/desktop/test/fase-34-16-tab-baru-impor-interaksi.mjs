/**
 * Fase 34.16: halaman tab baru = favicon + hanya hasil; impor bookmark/riwayat/cookie dipindah ke dialog menu ⋯ "Import browser data".
 * Electron nyata (JARINGAN NYATA untuk favicon lewat /api/favicon), WORKS_DATA_DIR sementara, terang dan gelap.
 */
import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-34-16-tab-baru-impor");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), join(repoRoot, "..", "shiner", "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-16-"));
const fileDir = mkdtempSync(join(tmpdir(), "works-fase-34-16-file-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });

// Berkas bookmark dengan domain nyata supaya favicon dapat dimuat.
const bookmarkFile = join(fileDir, "bookmarks.html");
const SITES = [["GitHub", "https://github.com/"], ["Python docs", "https://docs.python.org/3/"], ["MDN", "https://developer.mozilla.org/"], ["Wikipedia", "https://www.wikipedia.org/"], ["No favicon site", "https://intranet.invalid/"]];
writeFileSync(bookmarkFile, `<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<DL><p>\n<DT><H3>Dev</H3>\n<DL><p>\n${SITES.map(([t, u]) => `<DT><A HREF="${u}">${t}</A>`).join("\n")}\n</DL><p>\n</DL>`);

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost", WORKS_TEST_OPEN_DIALOG: bookmarkFile };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (expr) => page.evaluate(expr);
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
const wake = async () => { await waitFor(() => click(`document.querySelector('[data-workspace-dormant="browser"] button')`), 8_000); await sleep(600); };
async function mouseClick(selector) {
  const box = await ev(`(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!box) throw new Error("elemen tidak ada: " + selector);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: box.x, y: box.y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
}
const has = (selector) => ev(`!!document.querySelector(${JSON.stringify(selector)})`);
const click = (expr) => ev(`(() => { const el = ${expr}; if (!el) return false; el.click(); return true; })()`);

const domShot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};

function tabsOf() {
  const home = { id: "tab-home", kind: "bot-chat", title: "Works UI", isPinned: true, isPinnedHome: true, color: "purple", status: "idle", botId: "works-ui" };
  const main = { id: "tab-main", kind: "chat", title: "Main thread", isPinned: false, color: "blue", status: "idle", providerId: "anthropic" };
  return { home, main };
}
function layoutModel({ split = false, browsers = [] }) {
  const { home, main: chat } = tabsOf();
  const bt = browsers.map(({ id, url, dormant = false, title = "Works browser" }) => ({ id, kind: "browser", title, url, isPinned: false, color: null, status: "idle", dormant }));
  const last = bt.at(-1)?.id;
  if (split) {
    return {
      version: 1,
      root: { type: "split", direction: "horizontal", ratios: [0.5, 0.5], children: [{ type: "leaf", groupId: "g0" }, { type: "leaf", groupId: "g1" }] },
      groups: {
        g0: { id: "g0", tabs: [home, chat], activeTabId: "tab-main", recentTabIds: ["tab-home", "tab-main"] },
        g1: { id: "g1", tabs: bt, activeTabId: last, recentTabIds: bt.map((t) => t.id) },
      },
      activeGroupId: "g1",
      preset: "2x1",
      filledGroupId: null,
    };
  }
  return {
    version: 1,
    root: { type: "leaf", groupId: "g0" },
    groups: { g0: { id: "g0", tabs: [home, chat, ...bt], activeTabId: last ?? "tab-main", recentTabIds: ["tab-home", "tab-main", ...bt.map((t) => t.id)] } },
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
  await sleep(500);
}

const keyEsc = async () => { for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); };
const noHScroll = () => ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth && document.body.scrollWidth <= document.body.clientWidth`);
const VISIT = ["https://github.com/", "https://www.wikipedia.org/", "https://developer.mozilla.org/", "https://docs.python.org/3/", "https://www.python.org/", "https://nodejs.org/", "https://www.rust-lang.org/", "https://go.dev/"];
const clickIn = async (root, re) => {
  const sel = `(() => { const b = [...document.querySelectorAll(${JSON.stringify(root + " button")})].find((x) => ${re}.test(x.textContent.trim())); if (!b) return null; b.setAttribute("data-t", "1"); return "[data-t='1']"; })()`;
  const s = await ev(sel);
  if (!s) throw new Error("tombol tidak ada: " + re);
  await mouseClick(s);
  await ev(`document.querySelectorAll("[data-t]").forEach((e) => e.removeAttribute("data-t"))`);
};

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Runtime.enable").catch(() => {});
  await page.send("Page.enable").catch(() => {});
  const runtimeErrors = [];
  page.on(({ method, params }) => {
    if (method === "Runtime.exceptionThrown") runtimeErrors.push(params?.exceptionDetails?.text || "exception");
  });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const requests = new Map();
  await page.send("Network.enable").catch(() => {});
  page.on(({ method, params }) => {
    if (method === "Network.requestWillBeSent" && params.request.url.includes("/api/favicon")) requests.set(params.requestId, { url: params.request.url, type: params.type, method: params.request.method, auth: Boolean(params.request.headers?.Authorization || params.request.headers?.authorization) });
  });

  // Isi riwayat: satu tab browser menavigasi beberapa situs nyata.
  await open({ theme: "light", layout: layoutModel({ browsers: [{ id: "tab-b1", url: "https://example.com/" }] }) });
  await wake();
  for (const url of VISIT) {
    await ev(`window.works.desktop.browser.navigate({ tabId: "tab-b1", url: ${JSON.stringify(url)} })`).catch(() => {});
    await sleep(3500);
  }
  const hist = await ev(`window.works.desktop.browser.history({ action: "list" }).then((h) => h.length)`);
  check("riwayat terisi", hist >= 7, String(hist));

  for (const theme of ["light", "dark"]) {
    await open({ theme, layout: layoutModel({ browsers: [{ id: "tab-b1", url: "works://new-tab" }] }) });
    check(`[${theme}] data-theme`, await ev(`document.documentElement.dataset.theme === ${JSON.stringify(theme)}`));
    await wake();
    check(`[${theme}] halaman tab baru tampil`, await waitFor(() => has("[data-new-tab-page]"), 15_000));
    check(`[${theme}] tanpa tombol/panel impor di halaman`, await ev(`!/Import browser data|Import history|IMPORT COOKIES|Delete imported/i.test(document.querySelector("[data-new-tab-page]").innerText)`));
    check(`[${theme}] Suggested ada tile`, await waitFor(() => has("[data-suggested-site]"), 10_000));
    check(`[${theme}] favicon Suggested = <img blob:>`, await waitFor(() => ev(`[...document.querySelectorAll("[data-suggested-site] img[data-site-favicon]")].some((i) => i.src.startsWith("blob:") && i.naturalWidth > 0)`), 20_000));
    check(`[${theme}] daftar History tampil dengan favicon`, await waitFor(() => ev(`!!document.querySelector("[data-new-tab-history] [data-history-item]")`), 10_000));
    await domShot(`1-tab-baru-${theme}`);

    // menu ⋯ -> dialog impor
    await mouseClick("[data-browser-menu]");
    check(`[${theme}] menu ⋯ punya Import browser data…`, await waitFor(() => has("[data-browser-menu-import-data]"), 5_000));
    await domShot(`2-menu-${theme}`);
    await mouseClick("[data-browser-menu-import-data]");
    check(`[${theme}] dialog impor terbuka dengan tiga baris`, await waitFor(() => ev(`document.querySelectorAll("[data-browser-import-dialog] [data-import-row]").length === 3`), 8_000));
    await domShot(`3-dialog-${theme}`);

    // impor bookmark lewat berkas di dalam dialog
    await clickIn("[data-browser-import-dialog] [data-import-row=bookmark]", /^Import…$/);
    await waitFor(() => has("[data-browser-import-dialog] [data-bookmark-source-file]"), 8_000);
    await mouseClick("[data-bookmark-source-file]");
    check(`[${theme}] pratinjau bookmark di dalam dialog`, await waitFor(() => has("[data-browser-import-dialog] [data-bookmark-preview]"), 10_000));
    await clickIn("[data-browser-import-dialog]", /^Import \d+/);
    check(`[${theme}] hasil impor bookmark`, await waitFor(async () => /Imported \d+/.test(await ev(`document.querySelector("[data-bookmark-message]")?.textContent ?? ""`)), 8_000));
    check(`[${theme}] ada tombol Delete imported untuk bookmark`, await waitFor(() => has("[data-import-delete=bookmark]"), 5_000));
    await domShot(`4-dialog-sesudah-impor-${theme}`);

    // cookie: alur sumber ada di dialog
    await clickIn("[data-browser-import-dialog] [data-import-row=cookie]", /^Import…$/);
    check(`[${theme}] kartu sumber cookie di dalam dialog`, await waitFor(() => has("[data-browser-import-dialog] [data-cookie-source], [data-browser-import-dialog] [data-cookie-source-file]"), 5_000) || (await ev(`/Where are the cookies/.test(document.querySelector("[data-browser-import-dialog]").innerText)`)));
    await domShot(`5-dialog-cookie-${theme}`);
    await clickIn("[data-browser-import-dialog]", /^Cancel$/);

    // tutup -> halaman menampilkan Bookmarks dengan favicon
    await keyEsc();
    check(`[${theme}] dialog tertutup`, await waitFor(async () => !(await has("[data-browser-import-dialog]")), 5_000));
    check(`[${theme}] Bookmarks tampil di halaman awal`, await waitFor(() => has("[data-bookmark-list]"), 8_000));
    await ev(`document.querySelectorAll("[data-bookmark-folder-toggle]").forEach((b) => b.getAttribute("aria-expanded") === "false" && b.click())`);
    check(`[${theme}] favicon bookmark <img blob:> dan fallback globe untuk situs tanpa favicon`, await waitFor(() => ev(`document.querySelectorAll("[data-bookmark-item] img[data-site-favicon]").length >= 2 && !!document.querySelector("[data-bookmark-item] svg")`), 25_000));
    await sleep(500);
    await ev(`document.querySelector("[data-new-tab-page]").scrollTo(0, 400)`);
    await domShot(`6-tab-baru-bookmarks-${theme}`);
    for (const [w, h] of [[1280, 800], [720, 800], [720, 600]]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await sleep(300);
      check(`[${theme}] tanpa scroll horizontal ${w}x${h}`, await noHScroll());
    }
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

    // hapus data impor dari dialog
    await mouseClick("[data-browser-menu]");
    await waitFor(() => has("[data-browser-menu-import-data]"), 5_000);
    await mouseClick("[data-browser-menu-import-data]");
    await waitFor(() => has("[data-import-delete=bookmark]"), 8_000);
    await mouseClick("[data-import-delete=bookmark]");
    check(`[${theme}] hapus data impor dari dialog`, await waitFor(async () => !(await has("[data-import-delete=bookmark]")), 6_000));
    await keyEsc();
  }
  const fav = [...requests.values()].filter((r) => r.method === "GET");
  check("favicon diminta lewat fetch ke backend lokal dengan Authorization", fav.length > 0 && fav.every((r) => r.type === "Fetch" && r.auth), `${fav.length} permintaan`);
  check("tidak ada runtime error", runtimeErrors.length === 0, runtimeErrors.slice(0, 3).join(" | "));
} catch (error) {
  check("skrip tanpa exception", false, String(error?.stack ?? error).slice(0, 400));
} finally {
  killProcessTree(electron);
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
