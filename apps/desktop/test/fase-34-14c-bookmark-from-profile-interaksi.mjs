/**
 * Fase 34.14c: impor bookmark langsung dari profil browser TIRUAN (Chrome, Edge, Firefox via node:sqlite di Electron nyata).
 * Konfirmasi OS di-stub lewat WORKS_TEST_OS_CONFIRM, hanya dihormati bila app belum terpasang (!app.isPackaged).
 * Profil nyata pemilik tidak pernah disentuh: WORKS_TEST_PROFILE_HOME menunjuk folder pengguna tiruan.
 * Pakai: node fase-34-14c-bookmark-from-profile-interaksi.mjs [outDir] [verified|denied]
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
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-34-14c-bookmark-from-profile");
const mode = process.argv[3] === "denied" ? "denied" : "verified";
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-14c-"));
const fakeHome = mkdtempSync(join(tmpdir(), "works-fase-34-14c-home-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });

// ---- profil tiruan ----
const node = (name, children) => ({ type: "folder", name, children });
const link = (name, url) => ({ type: "url", name, url });
const chromeFile = (vendor, label) => {
  const base = join(fakeHome, "AppData", "Local", ...vendor, "User Data");
  mkdirSync(join(base, "Default"), { recursive: true });
  writeFileSync(join(base, "Local State"), JSON.stringify({ profile: { info_cache: { Default: { name: label } } } }));
  const file = join(base, "Default", "Bookmarks");
  writeFileSync(file, JSON.stringify({ roots: {
    bookmark_bar: node("Bookmarks bar", [link("Docs", "https://docs.example.com/a"), node("Dev", [link("Deep", "http://deep.example.org/")]), link("Evil", "javascript:alert(1)")]),
    other: node("Other bookmarks", [link("News", "https://news.example.net/"), link("File", "file:///c:/secret.txt")]),
    synced: node("Mobile bookmarks", [link("Mobile", "https://m.example.com/")]),
  } }));
  return file;
};
const ffDir = join(fakeHome, "AppData", "Roaming", "Mozilla", "Firefox");
const ffProfile = join(ffDir, "Profiles", "abc.default-release");
mkdirSync(ffProfile, { recursive: true });
writeFileSync(join(ffDir, "profiles.ini"), ["[Profile0]", "Name=default-release", "IsRelative=1", "Path=Profiles/abc.default-release"].join("\r\n"));
const placesFile = join(ffProfile, "places.sqlite");
{
  const db = new DatabaseSync(placesFile);
  db.exec(`CREATE TABLE moz_places (id INTEGER PRIMARY KEY, url TEXT, title TEXT);
    CREATE TABLE moz_bookmarks (id INTEGER PRIMARY KEY, type INTEGER, fk INTEGER, parent INTEGER, position INTEGER, title TEXT, guid TEXT);`);
  const place = db.prepare("INSERT INTO moz_places (id, url, title) VALUES (?, ?, ?)");
  const mark = db.prepare("INSERT INTO moz_bookmarks (id, type, fk, parent, position, title, guid) VALUES (?, ?, ?, ?, ?, ?, ?)");
  [[1, "https://ff.example.com/", "FF one"], [2, "place:type=6&sort=14", "Smart"], [3, "javascript:alert(1)", "Evil"], [4, "https://tagged.example.com/", "Tagged"], [5, "https://sub.example.com/", "Sub"]].forEach((row) => place.run(...row));
  [[1, 2, null, 0, 0, "", "root________"], [2, 2, null, 1, 0, "menu", "menu________"], [3, 2, null, 1, 1, "toolbar", "toolbar_____"], [4, 2, null, 1, 2, "unfiled", "unfiled_____"], [5, 2, null, 1, 3, "tags", "tags________"],
    [6, 1, 1, 3, 0, "FF one", "bm1"], [7, 3, null, 3, 1, null, "sep"], [8, 1, 2, 3, 2, "Smart", "bm2"], [9, 1, 3, 3, 3, "Evil", "bm3"], [10, 2, null, 3, 4, "Folder", "f1"], [11, 1, 5, 10, 0, "Sub", "bm4"], [12, 1, 4, 5, 0, "Tagged", "bmtag"]].forEach((row) => mark.run(...row));
  db.close();
}
const sources = [chromeFile(["Google", "Chrome"], "Personal"), chromeFile(["Microsoft", "Edge"], "Work"), placesFile];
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
async function mouseClick(selector) {
  const box = await ev(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el?.scrollIntoView({ block: "center" }); const r = el?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!box) throw new Error("elemen tidak ada: " + selector);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: box.x, y: box.y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
}
const clickText = async (scope, re) => {
  const box = await ev(`(() => { const r = [...document.querySelectorAll(${JSON.stringify(scope + " button")})].find((b) => ${re}.test(b.textContent))?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!box) throw new Error("tombol tidak ada: " + re);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: box.x, y: box.y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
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
const copies = () => walkFiles(dataDir).filter((f) => /(^|[\\/])(Bookmarks|places\.sqlite(-wal|-shm)?)$/.test(f));
const storedCount = () => {
  const f = walkFiles(dataDir).find((p) => p.endsWith("bookmarks.json"));
  try { return f ? (JSON.parse(readFileSync(f, "utf8")).items?.length ?? 0) : 0; } catch { return 0; }
};
const profileRow = (browser) => `[data-bookmark-source] [data-bookmark-profile="${browser}"]`;
const chooseProfile = async (browser) => {
  await mouseClick("[data-bookmark-import]");
  await waitFor(() => has("[data-bookmark-source-browser]"), 8_000);
  await mouseClick("[data-bookmark-source-browser]");
  await waitFor(() => has(profileRow(browser)), 8_000);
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

  for (const theme of ["light", "dark"]) {
    await open({ theme });
    check(`[${theme}/${mode}] data-theme`, await ev(`document.documentElement.dataset.theme === ${JSON.stringify(theme)}`));
    await wake();
    check(`[${theme}/${mode}] tombol impor tampil`, await waitFor(() => has("[data-new-tab-page] [data-bookmark-import]"), 15_000));

    await mouseClick("[data-bookmark-import]");
    check(`[${theme}/${mode}] pilihan sumber`, await waitFor(() => has("[data-bookmark-source-file]") && has("[data-bookmark-source-browser]"), 8_000));
    await domShot(`${mode}-source-${theme}`);
    await mouseClick("[data-bookmark-source-browser]");
    check(`[${theme}/${mode}] daftar profil: Chrome, Edge, Firefox`, await waitFor(async () => (await ev(`[...document.querySelectorAll("[data-bookmark-source] [data-bookmark-profile]")].map((r) => r.dataset.bookmarkProfile).sort().join(",")`)) === "chrome,edge,firefox", 8_000));
    check(`[${theme}/${mode}] logo di tiap baris profil`, (await ev(`document.querySelectorAll("[data-bookmark-source] [data-bookmark-profile] svg").length`)) >= 3);
    const listText = await ev(`document.querySelector("[data-bookmark-source]").innerText`);
    check(`[${theme}/${mode}] daftar tanpa path absolut`, !listText.includes(fakeHome) && !/AppData/.test(listText));
    check(`[${theme}/${mode}] belum ada yang disalin sebelum konfirmasi`, copies().length === 0);
    await domShot(`${mode}-profiles-${theme}`);

    if (mode === "denied") {
      await clickText(profileRow("chrome"), /^Choose$/);
      check(`[${theme}/denied] pesan ditolak`, await waitFor(() => has('[data-bookmark-profile-error="os-denied"]'), 10_000));
      check(`[${theme}/denied] tidak ada yang dibaca atau disalin`, copies().length === 0 && storedCount() === 0);
      await domShot(`denied-error-${theme}`);
      await clickText("[data-bookmark-source]", /^Back$/);
      check(`[${theme}/denied] kembali ke daftar profil`, await waitFor(() => has(profileRow("chrome")), 5_000));
      await clickText("[data-bookmark-source]", /^Cancel$/);
      check(`[${theme}/denied] batal menutup kartu`, await waitFor(async () => !(await has("[data-bookmark-source]")), 5_000));
      continue;
    }

    // Firefox: places.sqlite lewat node:sqlite di Electron nyata
    await clickText(profileRow("firefox"), /^Choose$/);
    check(`[${theme}/verified] pratinjau Firefox`, await waitFor(() => has("[data-bookmark-preview]"), 15_000));
    const header = await ev(`document.querySelector("[data-bookmark-preview]").innerText`);
    check(`[${theme}/verified] header Firefox + profil`, /Firefox · default-release/.test(header), header.slice(0, 80));
    check(`[${theme}/verified] place:/javascript:/tag tidak ikut (2 bookmark)`, /2 bookmarks in/.test(header) && !/Smart|Evil|Tagged/.test(header));
    check(`[${theme}/verified] salinan sudah dihapus`, copies().length === 0, copies().join(","));
    await domShot(`verified-preview-firefox-${theme}`);
    await mouseClick("[data-bookmark-preview] button:first-of-type");
    check(`[${theme}/verified] batal tanpa data tersimpan`, await waitFor(async () => !(await has("[data-bookmark-preview]")), 5_000) && storedCount() === 0);

    // Chrome: impor penuh
    await chooseProfile("chrome");
    await clickText(profileRow("chrome"), /^Choose$/);
    check(`[${theme}/verified] pratinjau Chrome 4 bookmark`, await waitFor(async () => /Chrome · Personal/.test(await ev(`document.querySelector("[data-bookmark-preview]")?.innerText ?? ""`)) && /4 bookmarks in/.test(await ev(`document.querySelector("[data-bookmark-preview]").innerText`)), 15_000));
    check(`[${theme}/verified] pratinjau tanpa URL`, !(await ev(`document.querySelector("[data-bookmark-preview]").innerText`)).includes("https://"));
    await domShot(`verified-preview-chrome-${theme}`);
    await clickText("[data-bookmark-preview]", /^Import \d+/);
    check(`[${theme}/verified] hasil impor`, await waitFor(async () => /Imported 4 bookmarks/.test(await ev(`document.querySelector("[data-bookmark-message]")?.textContent ?? ""`)), 10_000));
    check(`[${theme}/verified] 4 bookmark tersimpan`, storedCount() === 4, String(storedCount()));
    check(`[${theme}/verified] salinan terhapus setelah impor`, copies().length === 0);
    check(`[${theme}/verified] profil sumber tidak berubah (hash)`, JSON.stringify(sources.map(sha)) === JSON.stringify(before));
    check(`[${theme}/verified] DOM tanpa path profil`, !(await ev(`document.documentElement.outerHTML`)).includes(fakeHome));
    for (const [w, h] of [[1280, 800], [720, 800], [720, 600]]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await sleep(300);
      check(`[${theme}/verified] tanpa scroll horizontal ${w}x${h}`, await noHScroll());
      if (w === 1280) await domShot(`verified-result-${theme}`);
    }
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await clickText("[data-bookmarks]", /^Delete imported data$/);
    check(`[${theme}/verified] hapus data impor`, await waitFor(async () => storedCount() === 0, 8_000));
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
