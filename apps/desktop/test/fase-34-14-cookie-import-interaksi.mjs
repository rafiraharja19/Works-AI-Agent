/**
 * Fase 34.14: impor cookie dari berkas ekspor (dialog OS di main process, pratinjau per domain tanpa pilihan awal, ringkasan, hapus). Electron nyata, WORKS_DATA_DIR sementara.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-34-14-cookie-import");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), join(repoRoot, "..", "shiner", "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-14-"));
const fileDir = mkdtempSync(join(tmpdir(), "works-fase-34-14-file-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });

// Berkas cookie buatan (bukan profil nyata). Nilai rahasia harus tidak pernah muncul di renderer/log/berkas lain.
const SECRET = "SECRETVALUE-34-14-zq81";
const future = Math.floor(Date.now() / 1000) + 86_400 * 30;
const lines = ["# Netscape HTTP Cookie File"];
for (const [d, n] of [["github.com", 3], [".docs.python.org", 2], [".example.org", 1]]) for (let i = 0; i < n; i++) lines.push(`${d}\tTRUE\t/\tTRUE\t${future}\tc${i}\t${SECRET}-${d}-${i}`);
lines.push(`localhost\tFALSE\t/\tFALSE\t${future}\tlocal\t${SECRET}-local`);
lines.push(`.old.example\tTRUE\t/\tFALSE\t1000\told\t${SECRET}-old`);
const cookieFile = join(fileDir, "cookies.txt");
writeFileSync(cookieFile, lines.join("\n") + "\n");

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost", WORKS_TEST_OPEN_DIALOG: cookieFile };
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
  const box = await ev(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el?.scrollIntoView({ block: "center" }); const r = el?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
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
const btnByText = (re) => `[...document.querySelectorAll('[data-cookies] button')].find((b) => ${re}.test(b.textContent))`;
const clickText = async (re) => {
  const box = await ev(`(() => { const r = (${btnByText(re)})?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!box) throw new Error("tombol tidak ada: " + re);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: box.x, y: box.y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
};
const noHScroll = () => ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth && document.body.scrollWidth <= document.body.clientWidth`);


const manifestFile = join(dataDir, "desktop", "browser", "imported-cookies.json");
const manifest = () => { try { return JSON.parse(readFileSync(manifestFile, "utf8")); } catch { return null; } };
// Cari nilai rahasia di semua berkas dataDir selain Partitions (jar Chromium terenkripsi, E-7).
const leaks = () => {
  const out = [];
  const walk = (dir) => { for (const e of readdirSync(dir, { withFileTypes: true })) { const p = join(dir, e.name); if (e.isDirectory()) { if (e.name !== "Partitions") walk(p); } else { try { if (readFileSync(p).includes(SECRET)) out.push(p); } catch { /* terkunci */ } } } };
  walk(dataDir);
  return out;
};
const checkboxes = () => ev(`[...document.querySelectorAll("[data-cookie-preview] [data-cookie-domain] input[type=checkbox]")].map((c) => String(c.checked))`);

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
    check(`[${theme}] halaman tab baru + tombol impor cookie`, await waitFor(() => has("[data-new-tab-page] [data-cookie-import]"), 15_000));

    // batal: tidak ada data parsial
    await mouseClick("[data-cookie-import]");
    check(`[${theme}] pratinjau tampil`, await waitFor(() => has("[data-cookie-preview]"), 10_000));
    const boxes = await checkboxes();
    check(`[${theme}] 3 domain, semua tidak dicentang`, boxes.length === 3 && boxes.every((v) => v === "false"), JSON.stringify(boxes));
    check(`[${theme}] tombol Import nonaktif saat kosong`, await ev(`document.querySelector("[data-cookie-commit]")?.disabled === true`));
    const text = await ev(`document.querySelector("[data-cookie-preview]").innerText`);
    check(`[${theme}] pratinjau tanpa nilai cookie & tanpa localhost`, !text.includes("SECRETVALUE") && !/localhost/.test(text));
    check(`[${theme}] peringatan terlihat`, await has("[data-cookie-warning]"));
    await domShot(`preview-${theme}`);
    await mouseClick("[data-cookie-cancel]");
    check(`[${theme}] batal menutup pratinjau`, await waitFor(async () => !(await has("[data-cookie-preview]")), 5_000));
    await sleep(300);
    check(`[${theme}] batal tanpa manifest`, manifest() === null || (manifest().cookies ?? manifest().items ?? []).length === 0);

    // impor: dua domain
    await mouseClick("[data-cookie-import]");
    await waitFor(() => has("[data-cookie-preview]"), 10_000);
    await mouseClick(`[data-cookie-preview] [data-cookie-domain="github.com"] label`);
    await mouseClick(`[data-cookie-preview] [data-cookie-domain="docs.python.org"] label`);
    await sleep(200);
    check(`[${theme}] dua domain dicentang`, (await checkboxes()).filter((v) => v === "true").length === 2);
    await domShot(`selected-${theme}`);
    await clickText(/^Import \d+/);
    check(`[${theme}] ringkasan hasil`, await waitFor(async () => /Imported \d+ cookies? from 2 sites/.test(await ev(`document.querySelector("[data-cookie-result]")?.textContent ?? ""`)), 10_000));
    check(`[${theme}] peringatan hapus berkas`, await has("[data-cookie-file-warning]"));
    const m = manifest();
    const mText = JSON.stringify(m);
    check(`[${theme}] manifest ada, tanpa nilai`, Boolean(m) && !mText.includes("SECRET"));
    check(`[${theme}] domain terpilih saja di manifest`, !mText.includes("example.org") && !mText.includes("localhost") && mText.includes("github.com"));
    check(`[${theme}] nilai cookie tidak ada di DOM`, !(await ev(`document.documentElement.outerHTML`)).includes("SECRETVALUE"));
    check(`[${theme}] nilai cookie tidak bocor ke berkas dataDir (selain jar terenkripsi)`, leaks().length === 0, leaks().join(","));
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
    check(`[${theme}] Delete imported data tampil setelah reload`, Boolean(await waitFor(() => has("[data-cookie-delete]"), 15_000)));
    await domShot(`persisted-${theme}`);
    await clickText(/^Delete imported data$/);
    check(`[${theme}] hapus data impor`, await waitFor(async () => !(await has("[data-cookie-delete]")), 8_000));
    const after = manifest();
    check(`[${theme}] manifest kosong setelah hapus`, !after || JSON.stringify(after).indexOf("github.com") === -1);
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
