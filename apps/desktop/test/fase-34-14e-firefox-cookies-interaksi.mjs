/**
 * Fase 34.14e: impor cookie langsung dari profil FIREFOX TIRUAN (cookies.sqlite via node:sqlite di Electron nyata).
 * Konfirmasi OS di-stub lewat WORKS_TEST_OS_CONFIRM, hanya dihormati bila app belum terpasang (!app.isPackaged).
 * Profil nyata pemilik tidak pernah disentuh: WORKS_TEST_PROFILE_HOME menunjuk folder pengguna tiruan; WORKS_DATA_DIR terisolasi.
 * Pakai: node fase-34-14e-firefox-cookies-interaksi.mjs [outDir] [verified|denied]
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
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-34-14e-firefox-cookies");
const mode = process.argv[3] === "denied" ? "denied" : "verified";
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-14e-"));
const fakeHome = mkdtempSync(join(tmpdir(), "works-fase-34-14e-home-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });

// ---- profil tiruan ----
const SECRET = "SECRETVALUE-ff-9f3a";
const NOW_S = Math.floor(Date.now() / 1000);
// Chrome/Edge tiruan: harus TIDAK ditawarkan (cookie v20 app-bound). Isinya sengaja bukan DB cookie asli.
for (const [vendor, label] of [[["Google", "Chrome"], "Personal"], [["Microsoft", "Edge"], "Work"]]) {
  const base = join(fakeHome, "AppData", "Local", ...vendor, "User Data");
  mkdirSync(join(base, "Default", "Network"), { recursive: true });
  writeFileSync(join(base, "Local State"), JSON.stringify({ profile: { info_cache: { Default: { name: label } } } }));
  writeFileSync(join(base, "Default", "Network", "Cookies"), "bukan sqlite");
}
const ffDir = join(fakeHome, "AppData", "Roaming", "Mozilla", "Firefox");
const ffProfile = join(ffDir, "Profiles", "abc.default-release");
mkdirSync(ffProfile, { recursive: true });
writeFileSync(join(ffDir, "profiles.ini"), ["[Profile0]", "Name=default-release", "IsRelative=1", "Path=Profiles/abc.default-release"].join("\r\n"));
const cookiesFile = join(ffProfile, "cookies.sqlite");
{
  const db = new DatabaseSync(cookiesFile);
  db.exec("CREATE TABLE moz_cookies (id INTEGER PRIMARY KEY, originAttributes TEXT NOT NULL DEFAULT '', name TEXT, value TEXT, host TEXT, path TEXT, expiry INTEGER, lastAccessed INTEGER, creationTime INTEGER, isSecure INTEGER, isHttpOnly INTEGER, inBrowserElement INTEGER DEFAULT 0, sameSite INTEGER DEFAULT 0, rawSameSite INTEGER DEFAULT 0, schemeMap INTEGER DEFAULT 0)");
  const ins = db.prepare("INSERT INTO moz_cookies (originAttributes, name, value, host, path, expiry, lastAccessed, isSecure, isHttpOnly, sameSite) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  [
    ["", "sid", SECRET, "github.com", "/", NOW_S + 86_400, 9, 1, 1, 1],
    ["", "theme", SECRET, ".github.com", "/", NOW_S + 86_400, 8, 1, 0, 0],
    ["", "pref", SECRET, "docs.python.org", "/", (NOW_S + 86_400) * 1000, 7, 1, 0, 2],
    ["", "old", SECRET, "expired.example.org", "/", NOW_S - 100, 6, 0, 0, 0],
    ["", "dev", SECRET, "localhost", "/", NOW_S + 86_400, 5, 0, 0, 0],
    ["^userContextId=2", "box", SECRET, "container.example.net", "/", NOW_S + 86_400, 4, 1, 0, 0],
  ].forEach((r) => ins.run(...r));
  db.close();
}
const sources = [cookiesFile];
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
const inViewport = (selector) => ev(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.scrollIntoView({ block: "nearest" }); const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight + 1 && r.width > 0; })()`);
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
const walkFiles = (dir, skipPartitions = true) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (skipPartitions && e.name === "Partitions" ? [] : walkFiles(join(dir, e.name), skipPartitions)) : [join(dir, e.name)]));
const copies = () => walkFiles(dataDir).filter((f) => /(^|[\\/])cookies\.sqlite(-wal|-shm)?$/.test(f));
const manifestFile = join(dataDir, "desktop", "browser", "imported-cookies.json");
const manifest = () => { try { return JSON.parse(readFileSync(manifestFile, "utf8")); } catch { return null; } };
// Nilai rahasia tidak boleh ada di berkas mana pun di dataDir selain jar Chromium (Partitions, terenkripsi).
const leaks = () => walkFiles(dataDir).filter((p) => { try { return readFileSync(p).includes(SECRET); } catch { return false; } });
const checkboxes = () => ev(`[...document.querySelectorAll("[data-cookie-preview] [data-cookie-domain] input[type=checkbox]")].map((c) => String(c.checked))`);
const openProfiles = async () => {
  await mouseClick("[data-cookie-import]");
  await waitFor(() => has("[data-cookie-source]"), 8_000);
  await mouseClick("[data-cookie-source-firefox]");
  await waitFor(() => has("[data-cookie-profile]"), 8_000);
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
    const t = `${theme}/${mode}`;
    await open({ theme });
    check(`[${t}] data-theme`, await ev(`document.documentElement.dataset.theme === ${JSON.stringify(theme)}`));
    await wake();
    check(`[${t}] tombol impor cookie tampil`, await waitFor(() => has("[data-new-tab-page] [data-cookie-import]"), 15_000));

    await mouseClick("[data-cookie-import]");
    check(`[${t}] kartu sumber: dari berkas + dari Firefox`, await waitFor(async () => (await has("[data-cookie-source-file]")) && (await has("[data-cookie-source-firefox]")), 8_000));
    check(`[${t}] catatan Chrome/Edge tidak ditawarkan`, /Chrome and Edge are not offered/.test(await ev(`document.querySelector("[data-cookie-source-note]")?.textContent ?? ""`)));
    check(`[${t}] dialog berkas tidak terbuka sebelum Choose file`, !(await has("[data-cookie-preview]")));
    await domShot(`${mode}-source-${theme}`);
    await mouseClick("[data-cookie-source-firefox]");
    check(`[${t}] daftar profil: hanya Firefox`, await waitFor(async () => (await ev(`[...document.querySelectorAll('[data-cookie-profile]')].map((r) => r.dataset.cookieProfile).join(",")`)) === "firefox", 8_000));
    check(`[${t}] logo di baris profil`, (await ev(`document.querySelectorAll('[data-cookie-profile] svg').length`)) >= 1);
    const listText = await ev(`document.querySelector('[data-cookie-source]').innerText`);
    check(`[${t}] daftar tanpa path absolut`, !listText.includes(fakeHome) && !/AppData/.test(listText));
    check(`[${t}] belum ada yang disalin sebelum konfirmasi`, copies().length === 0);
    await domShot(`${mode}-profiles-${theme}`);

    if (mode === "denied") {
      await clickText("[data-cookie-profile]", /^Choose$/);
      check(`[${t}] pesan ditolak`, await waitFor(() => has('[data-cookie-profile-error="os-denied"]'), 10_000));
      check(`[${t}] tidak ada yang dibaca atau disalin`, copies().length === 0 && manifest() === null);
      await domShot(`denied-error-${theme}`);
      await clickText("[data-cookie-source]", /^Back$/);
      check(`[${t}] kembali ke daftar profil`, await waitFor(() => has("[data-cookie-profile]"), 5_000));
      await clickText("[data-cookie-source]", /^Cancel$/);
      check(`[${t}] batal menutup kartu`, await waitFor(async () => !(await has("[data-cookie-source]")), 5_000));
      continue;
    }

    await clickText("[data-cookie-profile]", /^Choose$/);
    check(`[${t}] pratinjau dari profil`, await waitFor(() => has("[data-cookie-preview]"), 15_000));
    check(`[${t}] header profil Firefox`, /Firefox/.test(await ev(`document.querySelector("[data-cookie-preview-profile]")?.textContent ?? ""`)));
    const boxes = await checkboxes();
    check(`[${t}] 2 domain (kedaluwarsa, localhost, container dibuang), semua tidak dicentang`, boxes.length === 2 && boxes.every((v) => v === "false"), JSON.stringify(boxes));
    check(`[${t}] tombol Import nonaktif saat kosong`, await ev(`document.querySelector("[data-cookie-commit]")?.disabled === true`));
    const text = await ev(`document.querySelector("[data-cookie-preview]").innerText`);
    check(`[${t}] pratinjau tanpa nilai cookie & tanpa localhost/container`, !text.includes("SECRETVALUE") && !/localhost|container\.example|expired\.example/.test(text));
    check(`[${t}] salinan sudah dihapus`, copies().length === 0, copies().join(","));
    await domShot(`verified-preview-${theme}`);

    // batal: tidak ada data parsial
    await mouseClick("[data-cookie-cancel]");
    check(`[${t}] batal menutup pratinjau`, await waitFor(async () => !(await has("[data-cookie-preview]")), 5_000));
    check(`[${t}] batal tanpa manifest`, manifest() === null || manifest().length === 0);

    // impor: satu domain saja
    await openProfiles();
    await clickText("[data-cookie-profile]", /^Choose$/);
    await waitFor(() => has("[data-cookie-preview]"), 15_000);
    await mouseClick(`[data-cookie-preview] [data-cookie-domain="github.com"] label`);
    await sleep(200);
    check(`[${t}] satu domain dicentang`, (await checkboxes()).filter((v) => v === "true").length === 1);
    await domShot(`verified-selected-${theme}`);
    for (const [w, h] of [[1280, 800], [720, 800], [720, 600]]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await sleep(300);
      check(`[${t}] pratinjau: tanpa scroll horizontal ${w}x${h}`, await noHScroll());
      check(`[${t}] pratinjau: tombol Import terlihat ${w}x${h}`, await inViewport("[data-cookie-commit]"), await ev(`JSON.stringify((() => { const r = document.querySelector("[data-cookie-commit]")?.getBoundingClientRect(); return r && { t: r.top, b: r.bottom, h: innerHeight }; })())`));
      if (h === 600) await domShot(`verified-preview-720x600-${theme}`);
    }
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await clickText("[data-cookie-preview]", /^Import \d+/);
    check(`[${t}] ringkasan hasil`, await waitFor(async () => /Imported \d+ cookies? from 1 site/.test(await ev(`document.querySelector("[data-cookie-result]")?.textContent ?? ""`)), 10_000));
    check(`[${t}] tanpa peringatan hapus berkas (impor dari profil)`, !(await has("[data-cookie-file-warning]")));
    const mText = JSON.stringify(manifest());
    check(`[${t}] manifest ada, tanpa nilai, domain terpilih saja`, mText.includes("github.com") && !mText.includes("SECRET") && !mText.includes("python.org"));
    check(`[${t}] nilai cookie tidak ada di DOM`, !(await ev(`document.documentElement.outerHTML`)).includes("SECRETVALUE"));
    check(`[${t}] nilai cookie tidak bocor ke berkas dataDir (selain jar terenkripsi)`, leaks().length === 0, leaks().join(","));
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
    await clickText("[data-cookies]", /^Delete imported data$/);
    check(`[${t}] hapus data impor`, await waitFor(async () => !(await has("[data-cookie-delete]")), 8_000));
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
