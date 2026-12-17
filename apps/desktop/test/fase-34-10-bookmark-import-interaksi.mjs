/**
 * Fase 34.10: impor bookmark dari berkas HTML (dialog OS di main process, pratinjau per folder, ringkasan, hapus). Electron nyata, WORKS_DATA_DIR sementara.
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
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-34-10-bookmark-import");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), join(repoRoot, "..", "shiner", "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-10-"));
const fileDir = mkdtempSync(join(tmpdir(), "works-fase-34-10-file-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });

// Berkas ekspor nyata (fixture Chrome) + satu judul berbahaya dan satu URL javascript:.
const EVIL = "<img src=x onerror=\"window.__pwned=1\"><script>window.__pwned=2</script>";
const bookmarkFile = join(fileDir, "bookmarks.html");
copyFileSync(join(here, "fixtures", "bookmarks-chrome.html"), bookmarkFile);
writeFileSync(bookmarkFile, readFileSync(bookmarkFile, "utf8").replace("</DL><p>\n</DL>", `<DT><A HREF="https://evil.example/">${EVIL.replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</A>\n<DT><A HREF="javascript:alert(1)">js</A>\n</DL><p>\n</DL>`));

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

const storeFile = () => {
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : e.name === "bookmarks.json" ? [join(dir, e.name)] : []));
  try { return walk(dataDir)[0] ?? null; } catch { return null; }
};
const storedCount = () => { const f = storeFile(); if (!f) return 0; try { return JSON.parse(readFileSync(f, "utf8")).items?.length ?? 0; } catch { return 0; } };
const btnByText = (re) => `[...document.querySelectorAll('[data-bookmarks] button')].find((b) => ${re}.test(b.textContent))`;
const clickText = async (re) => {
  const box = await ev(`(() => { const r = (${btnByText(re)})?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!box) throw new Error("tombol tidak ada: " + re);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: box.x, y: box.y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
};
const noHScroll = () => ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth && document.body.scrollWidth <= document.body.clientWidth`);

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

  for (const theme of ["light", "dark"]) {
    await open({ theme, layout: layoutModel({ browsers: [{ id: "tab-b1", url: "works://new-tab" }] }) });
    check(`[${theme}] data-theme`, await ev(`document.documentElement.dataset.theme === ${JSON.stringify(theme)}`));
    await wake();
    check(`[${theme}] halaman tab baru + tombol impor`, await waitFor(() => has("[data-new-tab-page] [data-bookmark-import]"), 15_000));
    check(`[${theme}] tanpa berkas bookmark sebelum impor`, storedCount() === 0);

    // batal: tidak ada data parsial
    await mouseClick("[data-bookmark-import]");
    check(`[${theme}] pratinjau tampil`, await waitFor(() => has("[data-bookmark-preview]"), 10_000));
    check(`[${theme}] pratinjau tanpa URL`, !(await ev(`document.querySelector("[data-bookmark-preview]").innerText`)).includes("://"));
    await domShot(`preview-${theme}`);
    await clickText(/^Cancel$/);
    check(`[${theme}] batal menutup pratinjau`, await waitFor(async () => !(await has("[data-bookmark-preview]")), 5_000));
    await sleep(300);
    check(`[${theme}] batal tanpa berkas tersimpan`, storedCount() === 0);

    // impor: hapus centang folder pertama, konfirmasi
    await mouseClick("[data-bookmark-import]");
    await waitFor(() => has("[data-bookmark-preview]"), 10_000);
    const folders = await ev(`document.querySelectorAll("[data-bookmark-preview] [data-bookmark-folder]").length`);
    check(`[${theme}] pratinjau memuat folder`, folders >= 2, String(folders));
    await mouseClick(`[data-bookmark-preview] [data-bookmark-folder]:last-of-type [role=checkbox], [data-bookmark-preview] [data-bookmark-folder]:last-of-type input[type=checkbox]`).catch(() => {});
    await clickText(/^Import \d+/);
    check(`[${theme}] ringkasan hasil`, await waitFor(async () => /Imported \d+/.test(await ev(`document.querySelector("[data-bookmark-message]")?.textContent ?? ""`)), 8_000));
    check(`[${theme}] daftar bookmark tampil`, await waitFor(() => has("[data-bookmark-list] [data-bookmark-item]") || has("[data-bookmark-folder-toggle]"), 8_000));
    await ev(`document.querySelectorAll("[data-bookmark-folder-toggle]").forEach((b) => b.getAttribute("aria-expanded") === "false" && b.click())`);
    await sleep(300);
    check(`[${theme}] berkas toko tersimpan`, Boolean(storeFile()));
    const stored = storeFile() ? readFileSync(storeFile(), "utf8") : "";
    check(`[${theme}] toko tanpa javascript:`, !stored.includes("javascript:"));
    check(`[${theme}] judul berbahaya tidak dieksekusi`, (await ev(`window.__pwned === undefined && !document.querySelector("[data-bookmarks] img, [data-bookmarks] script")`)));
    for (const [w, h] of [[1280, 800], [720, 800], [720, 600]]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await sleep(300);
      check(`[${theme}] tanpa scroll horizontal ${w}x${h}`, await noHScroll());
      if (w === 1280) await domShot(`result-${theme}`);
    }
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

    // bertahan setelah reload, lalu hapus
    await page.send("Page.reload");
    await waitFor(() => has("[data-workspace-tab-bar]"), 20_000);
    await wake();
    await waitFor(() => has("[data-bookmark-list]"), 15_000);
    check(`[${theme}] bookmark bertahan setelah reload`, Boolean(await waitFor(() => has("[data-bookmark-item]") || has("[data-bookmark-folder-toggle]"), 15_000)));
    await ev(`document.querySelectorAll("[data-bookmark-folder-toggle]").forEach((b) => b.getAttribute("aria-expanded") === "false" && b.click())`);
    await domShot(`persisted-${theme}`);
    await clickText(/^Delete imported data$/);
    check(`[${theme}] hapus data impor`, await waitFor(async () => !(await has("[data-bookmark-list]")), 6_000));
    check(`[${theme}] toko kosong setelah hapus`, !storeFile() || JSON.parse(readFileSync(storeFile(), "utf8")).items?.length === 0);
  }
  check("tidak ada runtime error", runtimeErrors.length === 0, runtimeErrors.slice(0, 3).join(" | "));
} catch (error) {
  check("skrip tanpa exception", false, String(error?.stack ?? error).slice(0, 400));
} finally {
  killProcessTree(electron);
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
