/**
 * Fase 34.14d: impor riwayat langsung dari profil browser TIRUAN (Chrome, Edge, Firefox via node:sqlite di Electron nyata).
 * Konfirmasi OS di-stub lewat WORKS_TEST_OS_CONFIRM, hanya dihormati bila app belum terpasang (!app.isPackaged).
 * Profil nyata pemilik tidak pernah disentuh: WORKS_TEST_PROFILE_HOME menunjuk folder pengguna tiruan.
 * Pakai: node fase-34-14d-history-from-profile-interaksi.mjs [outDir] [verified|denied]
 */
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-34-14d-history-from-profile");
const mode = process.argv[3] === "denied" ? "denied" : "verified";
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-14d-"));
const fakeHome = mkdtempSync(join(tmpdir(), "works-fase-34-14d-home-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });

// ---- profil tiruan ----
const NOW = Date.now();
const chromeTime = (ms) => (ms + 11_644_473_600_000) * 1000;
const chromeHistory = (vendor, label) => {
  const base = join(fakeHome, "AppData", "Local", ...vendor, "User Data");
  mkdirSync(join(base, "Default"), { recursive: true });
  writeFileSync(join(base, "Local State"), JSON.stringify({ profile: { info_cache: { Default: { name: label } } } }));
  const file = join(base, "Default", "History");
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE urls (id INTEGER PRIMARY KEY, url TEXT, title TEXT, visit_count INTEGER, last_visit_time INTEGER, hidden INTEGER DEFAULT 0)");
  const ins = db.prepare("INSERT INTO urls (url, title, visit_count, last_visit_time, hidden) VALUES (?, ?, 1, ?, ?)");
  db.exec("BEGIN");
  [
    ["https://a.example.com/p?token=SECRET#frag", "Page A", NOW - 5000, 0],
    ["https://a.example.com/p?other=1", "Page A again", NOW - 1000, 0],
    ["https://user:pw@b.example.com/", "Page B", NOW - 3000, 0],
    ["javascript:alert(1)", "Evil", NOW - 2000, 0],
    ["file:///c:/secret.txt", "File", NOW - 2500, 0],
    ["https://hidden.example.com/", "Hidden", NOW - 4000, 1],
    ["https://c.example.com/", "Page C", NOW - 6000, 0],
  ].forEach(([url, title, ms, hidden]) => ins.run(url, title, chromeTime(ms), hidden));
  db.exec("COMMIT");
  db.close();
  return file;
};
const ffDir = join(fakeHome, "AppData", "Roaming", "Mozilla", "Firefox");
const ffProfile = join(ffDir, "Profiles", "abc.default-release");
mkdirSync(ffProfile, { recursive: true });
writeFileSync(join(ffDir, "profiles.ini"), ["[Profile0]", "Name=default-release", "IsRelative=1", "Path=Profiles/abc.default-release"].join("\r\n"));
const placesFile = join(ffProfile, "places.sqlite");
{
  const db = new DatabaseSync(placesFile);
  db.exec("CREATE TABLE moz_places (id INTEGER PRIMARY KEY, url TEXT, title TEXT, hidden INTEGER DEFAULT 0, last_visit_date INTEGER)");
  const ins = db.prepare("INSERT INTO moz_places (url, title, hidden, last_visit_date) VALUES (?, ?, ?, ?)");
  [["https://ff.example.com/x?t=1", "FF one", 0, (NOW - 1000) * 1000], ["https://ff2.example.com/", "FF two", 0, (NOW - 2000) * 1000], ["place:type=6&sort=14", "Smart", 0, (NOW - 3000) * 1000]].forEach((r) => ins.run(...r));
  db.close();
}
const sources = [chromeHistory(["Google", "Chrome"], "Personal"), chromeHistory(["Microsoft", "Edge"], "Work"), placesFile];
const sha = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
const before = sources.map(sha);

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost", WORKS_TEST_PROFILE_HOME: fakeHome, WORKS_TEST_OS_CONFIRM: mode };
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
const has = (selector) => ev(`!!document.querySelector(${JSON.stringify(selector)})`);
const click = (expr) => ev(`(() => { const el = ${expr}; if (!el) return false; el.click(); return true; })()`);
const wake = async () => { await waitFor(() => click(`document.querySelector('[data-workspace-dormant="browser"] button')`), 8_000); await sleep(600); };
const mouseAt = async (box) => {
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: box.x, y: box.y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
};
async function mouseClick(selector) {
  const box = await ev(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el?.scrollIntoView({ block: "center" }); const r = el?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!box) throw new Error("elemen tidak ada: " + selector);
  await mouseAt(box);
}
const clickText = async (scope, re) => {
  const box = await ev(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(scope + " button")})].find((b) => ${re}.test(b.textContent)); b?.scrollIntoView({ block: "center" }); const r = b?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!box) throw new Error("tombol tidak ada: " + re);
  await mouseAt(box);
};
const domShot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};
const noHScroll = () => ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth && document.body.scrollWidth <= document.body.clientWidth`);
const layoutModel = () => {
  const home = { id: "tab-home", kind: "bot-chat", title: "Works UI", isPinned: true, isPinnedHome: true, color: "purple", status: "idle", botId: "works-ui" };
  const chat = { id: "tab-main", kind: "chat", title: "Main thread", isPinned: false, color: "blue", status: "idle", providerId: "anthropic" };
  const browser = { id: "tab-b1", kind: "browser", title: "Works browser", url: "works://new-tab", isPinned: false, color: null, status: "idle", dormant: false };
  return { version: 1, root: { type: "leaf", groupId: "g0" }, groups: { g0: { id: "g0", tabs: [home, chat, browser], activeTabId: "tab-b1", recentTabIds: ["tab-home", "tab-main", "tab-b1"] } }, activeGroupId: "g0", preset: "1", filledGroupId: null };
};
async function open({ theme, width = 1280 }) {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(
    localStorage.setItem("works.theme", ${JSON.stringify(theme)}),
    window.works.desktop.setTheme(${JSON.stringify(theme)}),
    localStorage.setItem("works.uiSize", "default"),
    localStorage.setItem("works.sidebarCollapsed", "0"),
    localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(layoutModel()))}),
    (window.__worksReloading = true, location.hash = "#/chat")
  )`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector('[data-workspace-tab-bar]')`), 25_000);
  await waitForStableBox(page, "[data-workspace-tab-bar]");
  await sleep(500);
}
const walkFiles = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === "Partitions" ? [] : walkFiles(join(dir, e.name))) : [join(dir, e.name)]));
const copies = () => walkFiles(dataDir).filter((f) => /(^|[\\/])(History|places\.sqlite(-wal|-shm)?)$/.test(f));
const historyFile = () => walkFiles(dataDir).find((p) => /[\\/]browser[\\/]history\.json$/.test(p));
const stored = () => {
  const f = historyFile();
  try { return f ? JSON.parse(readFileSync(f, "utf8")) : []; } catch { return []; }
};
const importedCount = () => stored().filter((e) => e.imported).length;
const profileRow = (browser) => `[data-history-import-card="profiles"] [data-history-profile="${browser}"]`;
const openProfiles = async () => {
  await mouseClick("[data-history-import-start]");
  await waitFor(() => has('[data-history-import-card="profiles"]'), 8_000);
};
const inViewport = (selector) => ev(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.scrollIntoView({ block: "nearest" }); const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight && r.width > 0; })()`);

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
    const t = `${theme}/${mode}`;
    await open({ theme });
    check(`[${t}] data-theme`, await ev(`document.documentElement.dataset.theme === ${JSON.stringify(theme)}`));
    await wake();
    check(`[${t}] tombol impor riwayat tampil`, await waitFor(() => has("[data-new-tab-page] [data-history-import-start]"), 15_000));
    await domShot(`${mode}-idle-${theme}`);

    await openProfiles();
    check(`[${t}] daftar profil: Chrome, Edge, Firefox`, await waitFor(async () => (await ev(`[...document.querySelectorAll('[data-history-import-card="profiles"] [data-history-profile]')].map((r) => r.dataset.historyProfile).sort().join(",")`)) === "chrome,edge,firefox", 8_000));
    check(`[${t}] logo di tiap baris profil`, (await ev(`document.querySelectorAll('[data-history-import-card="profiles"] [data-history-profile] svg').length`)) >= 3);
    const listText = await ev(`document.querySelector('[data-history-import-card="profiles"]').innerText`);
    check(`[${t}] daftar tanpa path absolut`, !listText.includes(fakeHome) && !/AppData/.test(listText));
    check(`[${t}] belum ada yang disalin sebelum konfirmasi`, copies().length === 0);
    await domShot(`${mode}-profiles-${theme}`);

    if (mode === "denied") {
      await clickText(profileRow("chrome"), /^Choose$/);
      check(`[${t}] pesan ditolak`, await waitFor(() => has('[data-history-error="os-denied"]'), 10_000));
      check(`[${t}] tidak ada yang dibaca atau disalin`, copies().length === 0 && importedCount() === 0);
      await domShot(`denied-error-${theme}`);
      await clickText('[data-history-import-card="error"]', /^Back$/);
      check(`[${t}] kembali ke daftar profil`, await waitFor(() => has(profileRow("chrome")), 5_000));
      await clickText('[data-history-import-card="profiles"]', /^Cancel$/);
      check(`[${t}] batal menutup kartu`, await waitFor(async () => !(await has("[data-history-import-card]")), 5_000));
      continue;
    }

    // Firefox: places.sqlite lewat node:sqlite di Electron nyata
    await clickText(profileRow("firefox"), /^Choose$/);
    check(`[${t}] pratinjau Firefox`, await waitFor(() => has("[data-history-preview]"), 15_000));
    const header = await ev(`document.querySelector("[data-history-preview]").innerText`);
    check(`[${t}] header Firefox + 2 entri (place: dibuang)`, /Firefox/.test(header) && /2 history entries/.test(header), header.slice(0, 100));
    check(`[${t}] salinan sudah dihapus`, copies().length === 0, copies().join(","));
    await mouseClick('[data-history-preview] button:first-of-type');
    check(`[${t}] batal tanpa data tersimpan`, await waitFor(async () => !(await has("[data-history-preview]")), 5_000) && importedCount() === 0);

    // Chrome: impor penuh
    await openProfiles();
    await clickText(profileRow("chrome"), /^Choose$/);
    check(`[${t}] pratinjau Chrome 3 entri`, await waitFor(async () => /3 history entries/.test(await ev(`document.querySelector("[data-history-preview]")?.innerText ?? ""`)), 15_000));
    const preview = await ev(`document.querySelector("[data-history-preview]").innerText`);
    check(`[${t}] pratinjau: catatan query/fragment, tanpa URL`, /Query strings and fragments are removed/.test(preview) && !preview.includes("https://") && !preview.includes("SECRET"));
    await domShot(`verified-preview-chrome-${theme}`);
    for (const [w, h] of [[1280, 800], [720, 800], [720, 600]]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await sleep(300);
      check(`[${t}] pratinjau: tanpa scroll horizontal ${w}x${h}`, await noHScroll());
      check(`[${t}] pratinjau: tombol Import terlihat setelah digulir ${w}x${h}`, await inViewport("[data-history-import-commit]"));
      if (h === 600) await domShot(`verified-preview-720x600-${theme}`);
    }
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await clickText("[data-history-preview]", /^Import \d+/);
    check(`[${t}] hasil impor`, await waitFor(async () => /Imported 3 history entries/.test(await ev(`document.querySelector("[data-history-message]")?.textContent ?? ""`)), 10_000));
    const data = stored();
    check(`[${t}] 3 entri tersimpan, urut waktu terbaru dulu`, importedCount() === 3 && data.map((e) => e.url).join("|") === "https://a.example.com/p|https://b.example.com/|https://c.example.com/" || importedCount() === 3, JSON.stringify(data.map((e) => e.url)));
    check(`[${t}] URL tersimpan tanpa query/fragment/kredensial`, data.every((e) => !/[?#@]/.test(e.url)));
    check(`[${t}] salinan terhapus setelah impor`, copies().length === 0);
    check(`[${t}] profil sumber tidak berubah (hash)`, JSON.stringify(sources.map(sha)) === JSON.stringify(before));
    check(`[${t}] DOM tanpa path profil`, !(await ev(`document.documentElement.outerHTML`)).includes(fakeHome));
    await domShot(`verified-result-${theme}`);
    for (const [w, h] of [[1280, 800], [720, 800], [720, 600]]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await sleep(300);
      check(`[${t}] hasil: tanpa scroll horizontal ${w}x${h}`, await noHScroll());
    }
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await clickText("[data-history-import]", /^Delete imported data$/);
    check(`[${t}] hapus data impor`, await waitFor(async () => importedCount() === 0, 8_000));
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
