/**
 * Proses utama Electron untuk Works. Rancangan lengkap: docs/design/8f-desktop.md.
 * Menyalakan backend lokal, memuat UI statis lewat app://works, tray (Open Works / Close window / Quit), autostart, notifikasi OS.
 */

import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, nativeTheme, net, Notification, powerSaveBlocker, protocol, screen, session, shell, Tray, WebContentsView, webContents } from "electron";
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readdir, rename, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { appMenuTemplate } from "./app-menu.mjs";
import { BackendProcess, BlockedError, findFreePort, generateToken, resolveAgentDir, resolvePython } from "./backend.mjs";
import { contextMenuTemplate, SPELLCHECK_LANGUAGES } from "./context-menu.mjs";
import { buildCsp } from "./csp.mjs";
import { needsKeepAwake } from "./keep-awake.mjs";
import { allowUnload, confirmUnsaved, quitDialogOptions, restartDecision, runningTasks } from "./lifecycle.mjs";
import { isQuietNow, normalizeNotifyRequest, notificationText, shouldShowNotification, watchNotifications } from "./notifications.mjs";
import { permissionAllowed } from "./permissions.mjs";
import { exportPdf } from "./export-pdf.mjs";
import { createSideChatWindows } from "./side-chat-window.mjs";
import { createAgentHooks } from "./agent-hooks.mjs";
import { createPtyLeases, createTerminalPty } from "./terminal-pty.mjs";
import { createCodeRun } from "./code-run.mjs";
import { createBookmarkImport, createBookmarkStore } from "./bookmark-import.mjs";
import { createCookieImport, createCookieManifest } from "./cookie-import.mjs";
import { createProfileBookmarkSource } from "./browser-import/bookmarks.mjs";
import { createHistoryImport, createProfileHistorySource } from "./browser-import/history.mjs";
import { createProfileCookieSource } from "./browser-import/cookies.mjs";
import { createOsConfirm } from "./browser-import/os-confirm.mjs";
import { detectProfiles } from "./browser-import/profiles.mjs";
import { createProfileSnapshot } from "./browser-import/snapshot.mjs";
import { createLocalApps } from "./local-apps.mjs";
import { createHistoryStore } from "./browser-history.mjs";
import { createBrowserTabAgent } from "./browser-tab-agent.mjs";
import { AGENT_PARTITION, BROWSER_PARTITION, configureBrowserSession, createBrowserTabs } from "./browser-tab.mjs";
import { createFilePreview } from "./file-preview-ipc.mjs";
import { editOptions } from "./file-save.mjs";
import { createFolderGrant, signProof } from "./folder-confirm.mjs";
import { openFileInRoots, openFolder as openPathFolder, openLmStudio, openTerminal, pickFile, pickFolder } from "./path-ipc.mjs";
import { createSystemFontsProvider, validateListSystemFontsArgs } from "./system-fonts.mjs";
import { applySettingsPatch, loadSettings, loadState, saveSettings, saveState, startupStatus } from "./settings.mjs";
import { mimeFor, resolveStaticPath, responseHeaders } from "./static-files.mjs";
import { SPLASH_FADE_MS, ZOOM_MAX, ZOOM_MIN, ZOOM_STEP, normalizeZoomLevel, zoomFactor, nativeThemeSource, normalizeThemeChoice, resolveTheme, splashHtml, titleBarOverlay, windowBackground, windowChrome } from "./theme.mjs";
import { trayMenuTemplate } from "./tray-menu.mjs";
import { inboxCountFrom, runningCountFrom, trayTooltip, waitingCountFrom } from "./waiting-count.mjs";
import { MIN_WINDOW, resolveWindowBounds, windowChanged } from "./window-state.mjs";
import { CHECK_INTERVAL_MS, createUpdateController, resolveFeedUrl } from "./updates.mjs";
import { shouldOpenExternally } from "./drive-picker.mjs";

const SCHEME = "app";
const HOST = "works";
const APP_ORIGIN = `${SCHEME}://${HOST}`;
const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..", "..");
const iconPath = join(here, "..", "assets", "icon.png");
const devUiUrl = process.env.WORKS_UI_URL || null; // pengembangan: server Vite (http://127.0.0.1:5173)
const startHidden = process.argv.includes("--hidden");

protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

// Port debug dan jawaban dialog palsu hanya untuk pengembangan/uji (tidak pernah di aplikasi terpasang).
if (!app.isPackaged && process.env.WORKS_DEBUG_PORT) app.commandLine.appendSwitch("remote-debugging-port", process.env.WORKS_DEBUG_PORT);
// Backend cache disk Chromium bisa menahan semua permintaan puluhan detik pada profil baru (docs/status/investigasi-renderer-lambat.md).
if (!app.isPackaged) app.commandLine.appendSwitch("disable-http-cache");

const dataRoot = process.env.WORKS_DATA_DIR || join(app.getPath("appData"), "Works");
app.setPath("userData", join(dataRoot, "desktop"));
// ID terpisah untuk electron.exe polos (dev, uji CI): bila sama, Windows memakai shortcut Start "Electron.lnk" (ikon atom) yang dibuat run itu untuk ikon taskbar Works terpasang.
app.setAppUserModelId(app.isPackaged ? "com.works.desktop" : "com.works.desktop.dev");

const settingsPath = () => join(app.getPath("userData"), "desktop-settings.json");
const statePath = () => join(app.getPath("userData"), "desktop-state.json");
const logsDir = () => join(app.getPath("userData"), "logs");

const state = {
  /** @type {BackendProcess | null} */ backend: null,
  /** @type {BrowserWindow | null} */ window: null,
  /** Keadaan jendela saat dipulihkan atau terakhir disimpan; pembanding agar jendela yang tidak diubah tidak ditulis ulang. */ windowBaseline: null,
  /** @type {Tray | null} */ tray: null,
  /** @type {AbortController | null} */ notifier: null,
  automationPaused: false,
  settings: loadSettings(settingsPath()),
  persisted: loadState(statePath()),
  connection: { apiBase: "", token: "", version: app.getVersion(), platform: process.platform },
  restartHistory: /** @type {number[]} */ ([]),
  quitting: false,
  unloadApproved: false,
  backendStopped: false,
  waitingCount: 0,
  runningCount: 0,
  remoteOn: null, // null = belum diketahui (baris Remote di menu tray disembunyikan)
  inboxCount: 0,
  /** @type {number | null} */ awakeId: null,
  /** @type {NodeJS.Timeout | null} */ awakeTimer: null,
};

// --- dialog (jawaban palsu hanya untuk uji, tidak di aplikasi terpasang) --------------------------------------------------------

async function ask(options, testVariable) {
  if (!app.isPackaged && process.env[testVariable] !== undefined) return Number(process.env[testVariable]);
  const result = await dialog.showMessageBox(state.window && state.window.isVisible() ? state.window : undefined, options);
  return result.response;
}

// --- UI statis lewat app://works -------------------------------------------------------------------------------------------------

function uiRoot() {
  const candidates = [process.env.WORKS_UI_DIR, app.isPackaged ? join(process.resourcesPath, "ui") : null, join(repoRoot, "apps", "ui", "dist")].filter(Boolean);
  return candidates.find((candidate) => existsSync(join(candidate, "index.html"))) ?? null;
}

function registerAppProtocol() {
  const root = uiRoot();
  protocol.handle(SCHEME, async (request) => {
    const url = new URL(request.url);
    if (url.host !== HOST || !root) return new Response("Not found", { status: 404 });
    let file = resolveStaticPath(root, url.pathname);
    if (!file) return new Response("Forbidden", { status: 403 });
    if (!existsSync(file) && !/\.[a-z0-9]+$/i.test(url.pathname)) file = join(root, "index.html"); // rute tanpa ekstensi
    if (!existsSync(file)) return new Response("Not found", { status: 404 });
    const upstream = await net.fetch(pathToFileURL(file).toString());
    const csp = buildCsp({ backendOrigin: state.backend.origin, allowRemoteImages: state.settings.allowRemoteImages, webappFrame: url.pathname === "/webapp-frame.html" });
    return new Response(upstream.body, { status: 200, headers: responseHeaders(url.pathname, mimeFor(file), csp) });
  });
}

// --- jendela ---------------------------------------------------------------------------------------------------------------------

const currentTheme = () => resolveTheme(state.persisted.theme, nativeTheme.shouldUseDarkColors);
const SPLASH = (message, detail = "", failed = false) => splashHtml(message, detail, currentTheme(), failed);

/** Memudarkan isi splash (latar tetap) sebelum UI dimuat, supaya pergantian dokumen tanpa kilatan. Tanpa splash di jendela: langsung. */
async function fadeOutSplash(window) {
  if (window.isDestroyed() || !window.webContents.getURL().startsWith("data:text/html")) return;
  try {
    await window.webContents.executeJavaScript("document.body.classList.add('out')");
    await new Promise((resolve) => setTimeout(resolve, SPLASH_FADE_MS));
  } catch {
    /* halaman sudah berganti: tidak perlu memudar */
  }
}

function isTrustedUrl(url) {
  return url.startsWith(`${APP_ORIGIN}/`) || (devUiUrl !== null && url.startsWith(devUiUrl));
}

/**
 * Simpan ukuran, posisi, dan status maximize (ukuran normal, bukan ukuran layar penuh) ke desktop-state.json.
 * Tidak menulis ulang bila pengguna belum mengubah jendela sejak dipulihkan: di Windows dengan skala DPI pecahan ukuran yang terbaca
 * sedikit berbeda dari yang diset, jadi tanpa ini jendela tumbuh beberapa piksel setiap kali aplikasi dibuka lagi.
 */
function saveWindowState(window) {
  if (window.isDestroyed() || window.isMinimized() || window.isFullScreen()) return;
  const { x, y, width, height } = window.getNormalBounds();
  const current = { x, y, width, height, maximized: window.isMaximized() };
  if (!windowChanged(state.windowBaseline, current)) return;
  state.windowBaseline = current;
  state.persisted = { ...state.persisted, window: current };
  saveState(statePath(), state.persisted);
}

function createWindow() {
  const { maximized, ...bounds } = resolveWindowBounds(state.persisted.window, screen.getAllDisplays().map((display) => display.workArea));
  const window = new BrowserWindow({
    ...bounds,
    minWidth: MIN_WINDOW.width,
    minHeight: MIN_WINDOW.height,
    show: false,
    backgroundColor: windowBackground(state.persisted.theme, nativeTheme.shouldUseDarkColors),
    // Bilah judul bawaan disembunyikan; tombol jendela asli menempel di toolbar halaman (wilayah drag ada di CSS toolbar dan splash).
    ...windowChrome(process.platform, currentTheme(), state.persisted.uiZoom),
    title: "Works",
    icon: iconPath,
    autoHideMenuBar: true,
    webPreferences: { preload: join(here, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, spellcheck: true, zoomFactor: zoomFactor(state.persisted.uiZoom) },
  });
  keepZoom(window);
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (shouldOpenExternally(url)) void shell.openExternal(url); // Picker loopback (ADR §10 D-1 b1) dan tautan https luar dibuka di browser sistem
    return { action: "deny" };
  });
  window.webContents.on("did-start-navigation", (_event, _url, inPlace, isMainFrame) => {
    if (isMainFrame && !inPlace && state.titleBarDim) setTitleBarDim(false); // halaman dimuat ulang: penghitung lapisan renderer mulai dari 0
  });
  // Halaman menahan muat ulang selagi ada suntingan (`beforeunload`). Quit yang sudah disetujui dan pembaruan tidak ditahan.
  window.webContents.on("will-prevent-unload", (event) =>
    allowUnload(event, {
      approved: state.quitting || state.unloadApproved,
      stopped: backendStopped(),
      ask: (options) =>
        !app.isPackaged && process.env.WORKS_TEST_UNSAVED_RESPONSE !== undefined ? Number(process.env.WORKS_TEST_UNSAVED_RESPONSE) : dialog.showMessageBoxSync(window, options),
    }),
  );
  window.webContents.on("did-navigate", () => (state.unloadApproved = false));
  window.webContents.on("context-menu", (_event, params) => {
    const template = contextMenuTemplate(params, {
      replaceMisspelling: (word) => window.webContents.replaceMisspelling(word),
      addToDictionary: (word) => window.webContents.session.addWordToSpellCheckerDictionary(word),
    });
    if (template.length) Menu.buildFromTemplate(template).popup({ window });
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (!isTrustedUrl(url) && !url.startsWith("data:text/html")) {
      event.preventDefault();
      if (/^https:\/\//i.test(url)) void shell.openExternal(url);
    }
  });
  // Tombol X: "Close window" bila tetap berjalan di tray (bawaan), selain itu sama dengan Quit (dengan dialog bila ada tugas berjalan).
  window.on("close", (event) => {
    saveWindowState(window); // perubahan terakhir (debounce belum jalan) ikut tersimpan, juga saat Quit
    if (state.quitting) return;
    event.preventDefault();
    if (state.settings.keepRunningOnClose) {
      window.hide();
      showTrayHintOnce();
    } else void requestQuit();
  });
  let saveTimer = null;
  const scheduleSave = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveWindowState(window), 500);
  };
  for (const event of ["resize", "move", "maximize", "unmaximize"]) window.on(event, scheduleSave);
  window.on("hide", () => saveWindowState(window));
  window.on("show", refreshTray);
  window.on("blur", () => void refreshPaused()); // pengguna biasanya baru mengubahnya di Settings, lalu membuka tray
  window.on("hide", refreshTray);
  window.on("closed", () => {
    clearTimeout(saveTimer);
    state.window = null;
    refreshTray();
  });
  if (bounds.x !== undefined && bounds.y !== undefined) window.setBounds({ x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height });
  else {
    window.setSize(bounds.width, bounds.height);
    window.center();
  }
  if (maximized) window.maximize();
  state.windowBaseline = { ...window.getNormalBounds(), maximized: window.isMaximized() };
  if (!startHidden) window.once("ready-to-show", () => window.show());
  state.window = window;
  return window;
}

/** Zoom Chromium tersimpan per origin di sesi; nilai milik Works dipasang lagi tiap dokumen, sebelum cat pertama. */
function keepZoom(window) {
  window.webContents.on("did-navigate", () => window.webContents.setZoomLevel(state.persisted.uiZoom));
}

/** Jendela UI Works (utama, side chat, pop-out chat); jendela ekspor PDF tidak termasuk. */
const uiWindows = () => BrowserWindow.getAllWindows().filter((window) => window === state.window || isTrustedUrl(window.webContents.getURL()));

/** Zoom UI (36.0d): disimpan, dipasang ke semua jendela UI, lalu diberitahukan (penanda dan baris di Appearance). */
function setUiZoom(value) {
  const level = normalizeZoomLevel(value);
  if (state.persisted.uiZoom !== level) {
    state.persisted = { ...state.persisted, uiZoom: level };
    saveState(statePath(), state.persisted);
  }
  for (const window of uiWindows()) {
    window.webContents.setZoomLevel(level);
    window.webContents.send("desktop:zoom-changed", level);
  }
  applyTitleBarOverlay();
  return level;
}

/** Ctrl +/-/0 dan menu View. Fokus di luar jendela UI (tab browser, DevTools) tetap menzoom halaman itu sendiri, seperti role lama. */
function zoomByMenu(direction) {
  const focused = webContents.getFocusedWebContents();
  if (focused && !uiWindows().some((window) => window.webContents === focused)) {
    focused.setZoomLevel(direction === 0 ? 0 : focused.getZoomLevel() + direction * ZOOM_STEP);
  } else setUiZoom(direction === 0 ? 0 : state.persisted.uiZoom + direction * ZOOM_STEP);
}

/** Render HTML ekspor ke PDF di jendela tersembunyi: tanpa JavaScript, tanpa jaringan, tanpa navigasi; berkas sementara dihapus sesudahnya. */
async function renderPdf(html) {
  const dir = await mkdtemp(join(tmpdir(), "works-export-"));
  const file = join(dir, "export.html");
  await writeFile(file, html, "utf8");
  const window = new BrowserWindow({
    show: false,
    webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, partition: `export-pdf-${Date.now()}` },
  });
  try {
    window.webContents.session.webRequest.onBeforeRequest((details, callback) => callback({ cancel: !/^file:/i.test(details.url) && !/^data:/i.test(details.url) }));
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event) => event.preventDefault());
    await window.loadFile(file);
    return await window.webContents.printToPDF({ printBackground: true, pageSize: "A4" });
  } finally {
    window.destroy();
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Jendela OS side chat (L1.6): konfigurasi sama ketatnya dengan jendela utama; hanya memuat UI tepercaya dengan rute `side-chat-window`. */
function createSideChatBrowserWindow(tabId) {
  const window = new BrowserWindow({
    width: 440,
    height: 680,
    minWidth: 320,
    minHeight: 420,
    backgroundColor: windowBackground(state.persisted.theme, nativeTheme.shouldUseDarkColors),
    title: "Works – Side chat",
    icon: iconPath,
    autoHideMenuBar: true,
    webPreferences: { preload: join(here, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, spellcheck: true, zoomFactor: zoomFactor(state.persisted.uiZoom) },
  });
  keepZoom(window);
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (shouldOpenExternally(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (!isTrustedUrl(url)) {
      event.preventDefault();
      if (/^https:\/\//i.test(url)) void shell.openExternal(url);
    }
  });
  const base = devUiUrl ?? `${APP_ORIGIN}/index.html`;
  void window.loadURL(`${base}#/side-chat-window?tab=${encodeURIComponent(tabId)}`);
  return window;
}

const sideChatWindows = createSideChatWindows({ createWindow: createSideChatBrowserWindow, getMain: () => state.window });
// 34.4: `node-pty` dimuat malas (hanya saat terminal dibuka). `ptyLeases` = penghitung global E-2, dipakai bersama kartu Run code block (34.11).
const nodeRequire = createRequire(import.meta.url);
let nodePty = null;
const ptyLeases = createPtyLeases();
// 34.5b: server hook loopback (malas, dimulai saat terminal pertama dibuka); log hanya id pane/nama event/status.
const agentHooks = createAgentHooks({ dataDir: dataRoot, log: (line) => logLine(line) });
const terminalPty = createTerminalPty({
  agentHooks,
  pty: { spawn: (...args) => (nodePty ??= nodeRequire("node-pty")).spawn(...args) },
  leases: ptyLeases,
  assertTrusted: (event) => assertTrusted(event),
  log: (line) => logLine(line),
  tap: (id, data) => localApps.tapFeed(id, data), // 34.7b: baca-saja, hanya URL loopback; nol bila setelan "Show local apps" mati
});

// 34.11: Run code block. Memakai mesin PTY di atas (batas 6 + env tersaring); audit hanya metadata (bahasa, interpreter, hash), tanpa isi kode.
const codeRun = createCodeRun({
  terminal: terminalPty,
  assertTrusted: (event) => assertTrusted(event),
  runDir: join(dataRoot, "run-code"),
  log: (line) => logLine(line),
  audit: async (entry) => {
    const response = await backendFetch("/api/audit/code-run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(entry) });
    if (!response.ok) logLine(`audit code-run gagal: ${response.status}`);
  },
});

// 34.7b: aplikasi lokal di halaman tab baru. Renderer hanya mengirim setelan (boolean) dan id entri; PID/port berasal dari pemindai di sini.
const localApps = createLocalApps({
  assertTrusted: (event) => assertTrusted(event),
  ptySessions: () => terminalPty.sessionList(),
  ownPids: () => new Set([process.pid, state.backend?.pid, ...app.getAppMetrics().map((m) => m.pid), ...terminalPty.sessionList().map((s) => s.pid)].filter(Number.isInteger)),
  blockedPorts: () => browserBlockedPorts(),
  confirm: async ({ name, port }) =>
    (await ask({ type: "warning", noLink: true, buttons: ["Cancel", "Stop"], defaultId: 0, cancelId: 0, title: "Stop local app", message: `Stop ${name} on port ${port}?`, detail: "The process is ended immediately. Unsaved work in it is lost." }, "WORKS_TEST_STOP_LOCAL_APP")) === 1,
  audit: async (entry) => {
    const response = await backendFetch("/api/audit/desktop-action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tool: "local_app:stop", ...entry }) });
    if (!response.ok) logLine(`audit stop aplikasi lokal gagal: ${response.status}`);
  },
  log: (line) => logLine(line),
});

// 34.14b: pemindai profil + snapshot (fondasi impor langsung, ADR impor-data-browser). Hanya main: tidak ada IPC renderer, tidak ada UI. Salinan di bawah dataRoot dan dihapus di `finally`; audit metadata saja.
// Mode uji (hanya aplikasi tak terpasang): home tiruan untuk deteksi profil dan hasil konfirmasi OS di-stub; aplikasi terpasang selalu memakai profil akun dan konfirmasi Windows nyata.
const testProfileHome = app.isPackaged ? undefined : process.env.WORKS_TEST_PROFILE_HOME || undefined;
const testOsConfirm = app.isPackaged ? undefined : ["verified", "denied", "unavailable"].find((v) => v === process.env.WORKS_TEST_OS_CONFIRM);
const detectBrowserProfiles = testProfileHome
  ? () => detectProfiles({ env: { LOCALAPPDATA: join(testProfileHome, "AppData", "Local"), APPDATA: join(testProfileHome, "AppData", "Roaming") }, home: testProfileHome })
  : () => detectProfiles();
const profileSnapshot = createProfileSnapshot({
  dataDir: dataRoot,
  detect: detectBrowserProfiles,
  confirmOs: testOsConfirm ? async () => testOsConfirm : createOsConfirm(),
  log: (line) => logLine(line),
  audit: async (entry) => {
    const response = await backendFetch("/api/audit/browser-import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(entry) });
    if (!response.ok) logLine(`audit impor profil gagal: ${response.status}`);
  },
});

// 34.10: impor bookmark dari berkas HTML. Dialog berkas OS di proses main; berkas JSON di folder data Works (bukan SQLite); audit hanya jumlah.
const bookmarkImport = createBookmarkImport({
  assertTrusted: (event) => assertTrusted(event),
  profileSource: createProfileBookmarkSource({ snapshot: profileSnapshot, detect: detectBrowserProfiles }), // 34.14c: bookmark langsung dari profil browser
  log: (line) => logLine(line),
  store: createBookmarkStore({ file: join(app.getPath("userData"), "browser", "bookmarks.json") }),
  showOpenDialog: (options) => (app.isPackaged || process.env.WORKS_TEST_OPEN_DIALOG === undefined ? dialog.showOpenDialog(state.window ?? undefined, options) : Promise.resolve(process.env.WORKS_TEST_OPEN_DIALOG ? { canceled: false, filePaths: [process.env.WORKS_TEST_OPEN_DIALOG] } : { canceled: true, filePaths: [] })),
  audit: async (entry) => {
    const response = await backendFetch("/api/audit/bookmark-import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(entry) });
    if (!response.ok) logLine(`audit bookmark gagal: ${response.status}`);
  },
});

// 34.14d: riwayat tab browser (berkas JSON milik main, bukan SQLite) dipakai bersama tab dan impor riwayat dari profil; entri impor ditandai agar "Delete imported data" tidak menyentuh riwayat lain.
const historyStore = createHistoryStore({ file: join(app.getPath("userData"), "browser", "history.json") });
const historyImport = createHistoryImport({
  assertTrusted: (event) => assertTrusted(event),
  store: historyStore,
  profileSource: createProfileHistorySource({ snapshot: profileSnapshot, detect: detectBrowserProfiles }),
  log: (line) => logLine(line),
  audit: async (entry) => {
    const response = await backendFetch("/api/audit/history-import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(entry) });
    if (!response.ok) logLine(`audit impor riwayat gagal: ${response.status}`);
  },
});

// 34.14: impor cookie dari berkas ekspor. Nilai cookie hanya di memori main lalu ke sesi BROWSER_PARTITION (bukan partisi agen, bukan works.db); manifest tanpa nilai; audit hanya jumlah.
const cookieImport = createCookieImport({
  assertTrusted: (event) => assertTrusted(event),
  log: (line) => logLine(line),
  getSession: () => session.fromPartition(BROWSER_PARTITION),
  manifest: createCookieManifest({ file: join(app.getPath("userData"), "browser", "imported-cookies.json") }),
  profileSource: createProfileCookieSource({ snapshot: profileSnapshot, detect: detectBrowserProfiles }), // 34.14e: cookie langsung HANYA dari profil Firefox (Chrome/Edge v20 app-bound)
  showOpenDialog: (options) => (app.isPackaged || process.env.WORKS_TEST_OPEN_DIALOG === undefined ? dialog.showOpenDialog(state.window ?? undefined, options) : Promise.resolve(process.env.WORKS_TEST_OPEN_DIALOG ? { canceled: false, filePaths: [process.env.WORKS_TEST_OPEN_DIALOG] } : { canceled: true, filePaths: [] })),
  audit: async (entry) => {
    const response = await backendFetch("/api/audit/cookie-import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(entry) });
    if (!response.ok) logLine(`audit cookie gagal: ${response.status}`);
  },
});

// 34.6: tab browser `WebContentsView` (halaman web tidak tepercaya). Sesi partisi dibuat malas saat tab browser pertama dibuka. Port Works yang diblok
// dari partisi itu: backend, server hook 34.5b, dan dev UI; dihitung tiap permintaan karena hook/backend bisa berganti port.
let browserTabsInstance = null;
let browserTabAgent = null; // 34.9b/c: API loopback bertoken untuk agen; backend menerima alamat+token lewat POST berotentikasi (pushTabAgentConnection)
const browserBlockedPorts = () => {
  const ports = new Set();
  for (const origin of [state.backend?.origin, devUiUrl]) {
    try {
      if (origin) ports.add(Number(new URL(origin).port));
    } catch {
      /* origin belum ada */
    }
  }
  if (agentHooks.port) ports.add(agentHooks.port);
  if (browserTabAgent?.port) ports.add(browserTabAgent.port); // halaman web tidak boleh menjangkau API agen
  ports.delete(0);
  return ports;
};
const browserDownloadsTmp = () => join(app.getPath("userData"), "browser-downloads-tmp");
function browserTabs() {
  if (browserTabsInstance) return browserTabsInstance;
  const partition = session.fromPartition(BROWSER_PARTITION);
  const agentPartition = session.fromPartition(AGENT_PARTITION); // 34.9c: cookie/login terpisah dari tab pemilik
  const tabs = createBrowserTabs({
    blockedPorts: browserBlockedPorts,
    WebContentsView,
    session: partition,
    agentSession: agentPartition,
    clearBookmarks: (event) => bookmarkImport.remove(event), // G-1
    agentOwner: () => state.window?.webContents ?? null,
    history: historyStore, // 34.7: berkas riwayat di folder data Works, bukan SQLite
    getWindow: (sender) => BrowserWindow.fromWebContents(sender),
    assertTrusted: (event) => assertTrusted(event),
    log: (line) => logLine(line),
    openExternal: (url) => void shell.openExternal(url),
    // 34.17a: protokol aplikasi eksternal (mailto:, ms-settings:, ...) hanya dibuka setelah pemilik menyetujui dialog ini.
    confirmExternal: async (url, window) => {
      const { response } = await dialog.showMessageBox(window ?? state.window ?? undefined, {
        type: "question",
        buttons: ["Cancel", "Open"],
        defaultId: 0,
        cancelId: 0,
        title: "Open external application?",
        message: "A page wants to open an external application.",
        detail: url.length > 300 ? `${url.slice(0, 300)}…` : url,
        noLink: true,
      });
      return response === 1;
    },
    showSaveDialog: (options) => (app.isPackaged || process.env.WORKS_TEST_SAVE_DIALOG === undefined ? dialog.showSaveDialog(state.window ?? undefined, options) : Promise.resolve(process.env.WORKS_TEST_SAVE_DIALOG ? { canceled: false, filePath: join(process.env.WORKS_TEST_SAVE_DIALOG, options.defaultPath) } : { canceled: true })),
    files: {
      tempDir: browserDownloadsTmp(),
      move: async (from, to) => {
        try {
          await rename(from, to);
        } catch {
          await copyFile(from, to); // lintas drive
          await unlink(from);
        }
      },
      remove: (path) => rm(path, { force: true }),
      writeStream: (path, content) => writeFile(path, content),
    },
  });
  void mkdir(browserDownloadsTmp(), { recursive: true }).then(() => readdir(browserDownloadsTmp())).then((names) => Promise.all(names.map((name) => rm(join(browserDownloadsTmp(), name), { force: true })))).catch(() => undefined); // sisa unduhan yang terputus
  configureBrowserSession(partition, { blockedPorts: browserBlockedPorts, onDownload: (item, wc) => void tabs.handleDownload(item, wc).catch((error) => { logLine(`browser download gagal: ${error?.message ?? error}`); try { item.cancel(); } catch { /* selesai */ } }) });
  configureBrowserSession(agentPartition, { blockedPorts: browserBlockedPorts, onDownload: (item) => { try { item.cancel(); } catch { /* selesai */ } } }); // tab agen: tanpa unduhan; blokir port Works/API, izin, dll. sama
  // 36.10a: PID yang hanya diketahui proses main, diminta backend lewat API loopback bertoken yang sama.
  const processes = () => ({
    windows: app.getAppMetrics().map((m) => ({ pid: m.pid, startedAt: m.creationTime })),
    tabs: tabs.processList(),
    terminals: terminalPty.sessionList().map(({ id, pid, startedAt, busy }) => ({ id, pid, startedAt, busy })),
  });
  browserTabAgent = createBrowserTabAgent({ tabs, session: agentPartition, nativeImage, blockedPorts: browserBlockedPorts, log: (line) => logLine(line), processes, stopProcess: (kind, id) => (kind === "tab" ? tabs.stopProcess(id) : terminalPty.stopById(id)) });
  void browserTabAgent.ensure().then(() => {
    // Hanya uji/pengembangan (tidak pernah di aplikasi terpasang): tulis alamat+token ke berkas yang ditunjuk penguji. Tidak ada jalur ke renderer/log/PTY.
    const file = !app.isPackaged && process.env.WORKS_TEST_AGENT_API_FILE;
    if (file) writeFileSync(file, JSON.stringify(browserTabAgent.connection()), { mode: 0o600 });
  }).catch((error) => logLine(`agent-tab server gagal: ${error?.code ?? "error"}`));
  return (browserTabsInstance = tabs);
}

/** 34.9c: kirim alamat+token API tab agen ke backend (hanya memori di sana). Lewat `backendFetch` (token backend), tidak lewat env/berkas/renderer/log/PTY. Diulang tiap backend (re)start. */
async function pushTabAgentConnection() {
  try {
    browserTabs(); // membuat sesi + server API bila belum ada
    await browserTabAgent.ensure();
    const { port, token } = browserTabAgent.connection();
    const response = await backendFetch("/api/browser/tab-agent/connection", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ port, token }) });
    if (!response.ok) logLine(`koneksi tab agen ke backend ditolak: ${response.status}`);
  } catch (error) {
    logLine(`koneksi tab agen ke backend gagal: ${error?.code ?? "error"}`); // pesan galat tidak dicatat penuh: bisa memuat isi permintaan
  }
}

function showWindow(hash) {
  const window = state.window ?? createWindow();
  if (!window.isVisible()) window.show();
  if (window.isMinimized()) window.restore();
  window.focus();
  if (hash) void window.webContents.executeJavaScript(`location.hash = ${JSON.stringify(hash)}`).catch(() => undefined);
}

/** Satu kali saja: pengguna perlu tahu bahwa menutup jendela tidak mengakhiri Works. */
function showTrayHintOnce() {
  if (state.persisted.trayHintShown) return;
  state.persisted = { ...state.persisted, trayHintShown: true };
  saveState(statePath(), state.persisted);
  osNotify("Works is still running in the tray", "Scheduled tasks keep working. Use Quit in the tray menu to stop Works.", "#/");
}

// --- backend ---------------------------------------------------------------------------------------------------------------------

async function startBackend() {
  const port = await findFreePort();
  const token = generateToken();
  const backend = new BackendProcess({
    python: resolvePython({ env: process.env, resourcesPath: process.resourcesPath, repoRoot, packaged: app.isPackaged }),
    agentDir: resolveAgentDir({ resourcesPath: process.resourcesPath, repoRoot, packaged: app.isPackaged }),
    port,
    token,
    env: { ...process.env, WORKS_UI_DIR: uiRoot() ?? "" }, // listener remote melayani UI yang sama dengan aplikasi
    logPath: join(logsDir(), "backend.log"),
  });
  state.backend = backend;
  state.connection = { ...state.connection, apiBase: backend.origin, token };
  backend.start();
  backend.once("exit", (info) => {
    if (state.quitting || backend.stopping || state.backend !== backend) return;
    void onBackendCrashed(info);
  });
  await backend.waitHealthy();
  void pushTabAgentConnection();
}

/** Layar "Works stopped": Restart / Show log / Quit. Restart ditawarkan paling banyak 3 kali dalam 60 detik; tidak ada restart diam-diam. */
async function onBackendCrashed(info) {
  stopNotifier();
  for (;;) {
    const decision = restartDecision(state.restartHistory, Date.now());
    const buttons = decision.allowed ? ["Restart", "Show log", "Quit"] : ["Show log", "Quit"];
    const response = await ask(
      {
        type: "error",
        title: "Works",
        message: decision.allowed ? "The Works agent stopped unexpectedly." : "The Works agent keeps stopping.",
        detail: `Exit code: ${info.code ?? info.error ?? "unknown"}\nLog: ${join(logsDir(), "backend.log")}`,
        buttons,
        defaultId: 0,
        cancelId: buttons.length - 1,
      },
      "WORKS_TEST_CRASH_RESPONSE",
    );
    const choice = buttons[response] ?? "Quit";
    if (choice === "Show log") {
      void shell.openPath(logsDir());
      continue;
    }
    if (choice === "Restart") {
      state.restartHistory = decision.history;
      await restartBackend();
    } else if (await confirmLoseEdits("Quit")) quitApp();
    return;
  }
}

/** Database rusak (backend hidup dalam mode terkunci `db_corrupt`): tawarkan pemulihan dari backup. true = pulih dan backend sudah menyala lagi. */
async function offerRecovery(error) {
  if (!(error instanceof BlockedError) || error.code !== "db_corrupt") return false;
  const folder = join(app.getPath("userData"), "..", "backups");
  for (;;) {
    const buttons = error.backups.length ? ["Restore latest backup", "Show backups folder", "Quit"] : ["Show backups folder", "Quit"];
    const response = await ask(
      {
        type: "error",
        title: "Works",
        message: "Works cannot read its database.",
        detail: error.backups.length
          ? `The database file is damaged. Nothing was deleted. You can restore the latest healthy backup (${error.backups[0]}); the damaged files are kept next to it as works.db.korup-<date>. Changes made after that backup are not included.`
          : "The database file is damaged and no healthy backup was found. Nothing was deleted.",
        buttons,
        defaultId: 0,
        cancelId: buttons.length - 1,
      },
      "WORKS_TEST_RECOVERY_RESPONSE",
    );
    const choice = buttons[response] ?? "Quit";
    if (choice === "Show backups folder") {
      void shell.openPath(folder);
      continue;
    }
    if (choice !== "Restore latest backup") {
      quitApp();
      return false;
    }
    try {
      const result = await fetch(`${state.backend.origin}/api/recovery/restore`, { method: "POST", headers: { Authorization: `Bearer ${state.connection.token}` }, signal: AbortSignal.timeout(60_000) });
      if (!result.ok) throw new Error(`restore failed (${result.status})`);
      const summary = await result.json();
      logLine(`database restored from backup: ${JSON.stringify(summary)}`);
      if (summary.skipped_folders?.length) {
        const detail = `These folders could not be confirmed as allowed, so they were not turned back on. Add them again in Settings if you still need them.\n\n${summary.skipped_folders.join("\n")}`;
        await ask({ type: "info", title: "Works", message: "Some folders were not restored.", detail, buttons: ["OK"] }, "WORKS_TEST_RECOVERY_SKIPPED_RESPONSE");
      }
      await state.backend?.stop();
      await startBackend();
      return true;
    } catch (restoreError) {
      logLine(`database recovery failed: ${restoreError?.message ?? restoreError}`);
      await ask({ type: "error", title: "Works", message: "The backup could not be restored.", detail: String(restoreError?.message ?? restoreError), buttons: ["OK"] }, "WORKS_TEST_RECOVERY_FAILED_RESPONSE");
    }
  }
}

/** Suntingan berkas yang belum disimpan hanya diketahui halaman (34.19d). `true` = boleh dibuang. */
function confirmLoseEdits(action) {
  return confirmUnsaved({
    read: () => state.window?.webContents.executeJavaScript("window.__worksUnsaved?.() ?? 0"),
    ask: (options) => ask(options, "WORKS_TEST_UNSAVED_RESPONSE"),
    action,
    stopped: backendStopped(),
  });
}

function backendStopped() {
  return Boolean(state.backend?.exitInfo);
}

async function restartBackend() {
  if (!(await confirmLoseEdits("Restart"))) return;
  state.unloadApproved = true; // sudah ditanya: `will-prevent-unload` tidak bertanya lagi
  stopNotifier();
  await state.backend?.stop();
  state.window?.loadURL(SPLASH("Restarting Works…"));
  try {
    await startBackend();
    startNotifier();
    await loadUi();
  } catch (error) {
    state.window?.loadURL(SPLASH("Works could not start", String(error?.message ?? error), true));
  }
}

async function loadUi() {
  const window = state.window ?? createWindow();
  await fadeOutSplash(window);
  if (devUiUrl) return window.loadURL(devUiUrl);
  if (!uiRoot()) return window.loadURL(SPLASH("The Works interface is missing", "Build it first: npm run build in apps/ui.", true));
  return window.loadURL(`${APP_ORIGIN}/index.html`);
}

async function backendFetch(path, init = {}) {
  return fetch(`${state.backend.origin}${path}`, { ...init, headers: { ...init.headers, Authorization: `Bearer ${state.connection.token}` }, signal: AbortSignal.timeout(5000) });
}

// --- Quit ------------------------------------------------------------------------------------------------------------------------

function quitApp() {
  state.quitting = true;
  app.quit();
}

/** Quit: bila ada tugas berjalan, tanya dulu; "Stop tasks and quit" menghentikan tugas lewat backend lalu keluar. */
async function requestQuit({ install = false } = {}) {
  if (state.quitting) return true;
  if (!(await confirmLoseEdits("Quit"))) return false;
  let running = [];
  try {
    const response = await backendFetch("/api/tasks?limit=100");
    running = runningTasks((await response.json()).tasks);
  } catch {
    // backend tidak terjangkau: tidak ada tugas yang bisa ditanyakan
  }
  if (running.length > 0) {
    const response = await ask(quitDialogOptions(running.length), "WORKS_TEST_QUIT_RESPONSE");
    if (response !== 0) return false; // Cancel
    await Promise.allSettled(running.map((task) => backendFetch(`/api/tasks/${encodeURIComponent(task.id)}/stop`, { method: "POST" })));
  }
  state.installUpdateOnQuit = install && Boolean(state.updates); // "Restart and install": setelah backend berhenti, pasang pembaruan
  quitApp();
  return true;
}

// --- notifikasi OS ---------------------------------------------------------------------------------------------------------------

function osNotify(title, body, hash = "#/inbox") {
  // Hanya pengembangan/uji: catat notifikasi ke berkas supaya uji ujung-ke-ujung dapat memastikannya tanpa melihat layar OS.
  if (!app.isPackaged && process.env.WORKS_TEST_NOTIFY_LOG) appendFileSync(process.env.WORKS_TEST_NOTIFY_LOG, JSON.stringify({ title, body }) + "\n");
  if (!Notification.isSupported()) return;
  const notification = new Notification({ title: notificationText(title, 120) || "Works", body: notificationText(body, 300), icon: iconPath });
  notification.on("click", () => showWindow(hash));
  notification.show();
}

function startNotifier() {
  stopNotifier();
  if (!state.backend) return;
  const controller = new AbortController();
  state.notifier = controller;
  void watchNotifications({
    origin: state.backend.origin,
    token: state.connection.token,
    after: state.persisted.lastNotifiedId,
    signal: controller.signal,
    onNotification: (item) => {
      if (Number.isInteger(item.id) && item.id > state.persisted.lastNotifiedId) {
        state.persisted = { ...state.persisted, lastNotifiedId: item.id };
        saveState(statePath(), state.persisted);
      }
      // Id selalu dimajukan (tidak ada ledakan notifikasi lama saat dinyalakan lagi); yang ditampilkan mengikuti pengaturan.
      if (!state.settings.notifications) return;
      if (state.settings.notifyEvents[item.event] === false) return;
      if (isQuietNow(state.settings.quietHours)) return; // jam tenang: item tetap ada di Inbox
      osNotify(item.title, item.body);
    },
  });
}

function stopNotifier() {
  state.notifier?.abort();
  state.notifier = null;
}

// --- keep-awake -----------------------------------------------------------------------------------------------------------------

/** Cegah laptop tidur selama akses jarak jauh/Telegram menyala; dilepas begitu keduanya mati. Status dibaca dari backend tiap 30 dtk. */
async function refreshKeepAwake() {
  let wanted = false;
  if (state.backend && !state.quitting) {
    try {
      const [remote, telegram] = await Promise.all([backendFetch("/api/remote").then((r) => r.json()), backendFetch("/api/telegram").then((r) => r.json())]);
      wanted = needsKeepAwake(remote, telegram, state.settings.keepAwake);
      setRemoteOn(Boolean(remote?.enabled && remote?.listener?.running));
    } catch {
      wanted = state.settings.keepAwake; // backend tidak terjangkau: hanya pilihan manual yang tersisa
    }
  } else if (!state.quitting) {
    wanted = state.settings.keepAwake;
  }
  if (wanted && state.awakeId === null) {
    state.awakeId = powerSaveBlocker.start("prevent-app-suspension");
  } else if (!wanted && state.awakeId !== null) {
    powerSaveBlocker.stop(state.awakeId);
    state.awakeId = null;
  }
}

/** Tooltip tray: "remote access on" dari state.remoteOn (sumber yang sama dengan baris menu Remote), bukan keep-awake (R17). */
function updateTrayTooltip() {
  state.tray?.setToolTip(trayTooltip({ remoteOn: state.remoteOn === true, waitingCount: state.waitingCount }));
}

/** Status akses jarak jauh untuk menu tray (31.5): menu dibangun ulang hanya saat berubah. */
function setRemoteOn(on) {
  if (on === state.remoteOn) return;
  state.remoteOn = on;
  updateTrayTooltip();
  refreshTray();
}

/** Badge taskbar/dok = jumlah item Inbox terbuka: setBadgeCount (macOS/Linux) + titik merah overlay di Windows. */
function applyInboxBadge(count) {
  app.setBadgeCount(count);
  if (process.platform !== "win32" || !state.window) return;
  if (count === 0) return void state.window.setOverlayIcon(null, "");
  const size = 16;
  const bitmap = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if ((x - 7.5) ** 2 + (y - 7.5) ** 2 > 49) continue;
      bitmap.set([0x3b, 0x30, 0xff, 0xff], (y * size + x) * 4); // BGRA: merah
    }
  state.window.setOverlayIcon(nativeImage.createFromBitmap(bitmap, { width: size, height: size }), `${count} open in Inbox`);
}

async function refreshInboxBadge() {
  let count = 0;
  if (state.backend && !state.quitting) {
    try {
      count = inboxCountFrom(await backendFetch("/api/inbox").then((r) => r.json()));
    } catch {
      count = 0;
    }
  }
  if (count === state.inboxCount) return;
  state.inboxCount = count;
  applyInboxBadge(count);
}

/** Hitungan "Waiting for you" dan tugas berjalan untuk menu/tooltip tray (15.11-f, 31.5); backend tak terjangkau = 0. Menu hanya dibangun ulang saat hitungan berubah. */
async function refreshWaiting() {
  let count = 0;
  let running = 0;
  if (state.backend && !state.quitting) {
    try {
      count = waitingCountFrom(await backendFetch("/api/activity?status=waiting&limit=1").then((r) => r.json()));
      running = runningCountFrom(await backendFetch("/api/activity?status=running&limit=1").then((r) => r.json()));
    } catch {
      count = 0;
      running = 0;
    }
  }
  if (count === state.waitingCount && running === state.runningCount) return;
  const waitingChanged = count !== state.waitingCount;
  state.waitingCount = count;
  state.runningCount = running;
  if (waitingChanged) updateTrayTooltip();
  refreshTray();
}

/** Henti darurat otomasi (22.6-b): keadaan dibaca dari backend (satu sumber dengan Settings dan kanal); gagal dibaca = dianggap tidak dijeda dan menu tidak berubah. */
async function refreshPaused() {
  if (!state.backend || state.quitting) return;
  try {
    const paused = (await backendFetch("/api/ui-settings").then((r) => r.json())).automation_paused === true;
    if (paused === state.automationPaused) return;
    state.automationPaused = paused;
    refreshTray();
  } catch {
    // backend belum siap: biarkan keadaan terakhir
  }
}

async function toggleAutomationPause() {
  const next = !state.automationPaused;
  try {
    const response = await backendFetch("/api/ui-settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ automation_paused: next }) });
    if (response.ok) state.automationPaused = (await response.json()).automation_paused === true;
  } catch {
    logLine("pause automations: backend tidak terjangkau");
  }
  refreshTray();
}

function startKeepAwake() {
  if (state.awakeTimer) return;
  state.awakeTimer = setInterval(() => {
    void refreshKeepAwake();
    void refreshWaiting();
    void refreshInboxBadge();
    void refreshPaused();
  }, 30_000);
  state.awakeTimer.unref();
  void refreshKeepAwake();
  void refreshWaiting();
  void refreshInboxBadge();
  void refreshPaused();
}

// --- tray, autostart, perintah dari renderer -------------------------------------------------------------------------------------

function applyAutostart() {
  if (!app.isPackaged && process.env.WORKS_ALLOW_DEV_AUTOSTART !== "1") return; // jangan mendaftarkan electron.exe pengembangan ke Windows
  app.setLoginItemSettings({ openAtLogin: state.settings.autostart, args: state.settings.startInTray ? ["--hidden"] : [] });
}

function refreshTray() {
  if (!state.tray) return;
  state.tray.setContextMenu(
    Menu.buildFromTemplate(
      trayMenuTemplate({
        windowVisible: Boolean(state.window?.isVisible()),
        waitingCount: state.waitingCount,
        runningCount: state.runningCount,
        paused: state.automationPaused,
        remoteOn: state.remoteOn ?? undefined,
        onOpenRemote: () => showWindow("#/settings?section=remote"),
        onTogglePause: () => void toggleAutomationPause(),
        onOpenActivity: () => showWindow("#/tasks/activity"),
        onOpen: () => showWindow(),
        onClose: () => state.window?.close(),
        onQuit: () => void requestQuit(),
        onCheckUpdates: app.isPackaged ? () => void state.updates?.check({ manual: true }) : undefined,
      }),
    ),
  );
}

function logLine(line) {
  try {
    appendFileSync(join(logsDir(), "desktop.log"), `${new Date().toISOString()} ${line}
`);
  } catch {
    // log hanya bantuan diagnosis
  }
}

/** Kemajuan unduhan pembaruan: bilah tugas di jendela, petunjuk tray, dan satu notifikasi OS di awal dan akhir (dialog saja terasa mati). */
function showUpdateStatus(status) {
  const { phase, percent, version } = status;
  // Push ke jendela utama saja (tepercaya: dimuat dari APP_ORIGIN/UI dev), tanpa data dari renderer; hanya fase+angka+versi.
  const target = state.window?.webContents;
  if (target && !target.isDestroyed() && isTrustedUrl(target.getURL())) target.send("desktop:update-status", status);
  const progress = phase === "downloading" ? Math.max(0, Math.min(100, percent ?? 0)) / 100 : -1;
  state.window?.setProgressBar(progress);
  state.tray?.setToolTip(phase === "downloading" ? `Works - downloading update ${Math.round(progress * 100)}%` : "Works");
  if (phase === "downloading" && percent === 0 && version) osNotify("Works", `Downloading Works ${version}…`, "#/settings?section=desktop");
  if (phase === "ready" && version) osNotify("Works", `Works ${version} is ready to install.`, "#/settings?section=desktop");
}

/** Pembaruan (D10): hanya aplikasi terpasang; sumbernya dari WORKS_UPDATE_FEED atau desktop-settings.json, tidak dari renderer. */
async function setupUpdates() {
  if (!app.isPackaged) return;
  const { default: electronUpdater } = await import("electron-updater");
  const box = (options) => dialog.showMessageBox(state.window ?? undefined, { type: "info", noLink: true, defaultId: 0, cancelId: options.buttons?.length ? options.buttons.length - 1 : 0, ...options });
  state.updates = createUpdateController({
    updater: electronUpdater.autoUpdater,
    feedUrl: resolveFeedUrl({ env: process.env, settings: state.settings }),
    currentVersion: app.getVersion(),
    ask: async (options) => (await box(options)).response,
    inform: async (options) => void (await box({ ...options, buttons: ["OK"] })),
    requestQuit: (options) => requestQuit(options),
    onStatus: showUpdateStatus,
    log: (line) => logLine(line),
  });
  electronUpdater.autoUpdater.logger = { info: (m) => logLine(`updater: ${m}`), warn: (m) => logLine(`updater warn: ${m}`), error: (m) => logLine(`updater error: ${m}`), debug: () => {} };
  if (!state.updates.enabled) return;
  setTimeout(() => void state.updates.check(), 30_000).unref();
  setInterval(() => void state.updates.check(), CHECK_INTERVAL_MS).unref();
}

function buildTray() {
  // Ikon tray khusus: 16 px (100% DPI) dan 32 px (200% DPI), digambar terpisah supaya W tetap terbaca (14.4-e).
  const trayImage = nativeImage.createFromPath(join(here, "..", "assets", "tray-16.png"));
  trayImage.addRepresentation({ scaleFactor: 2, buffer: readFileSync(join(here, "..", "assets", "tray-32.png")) });
  const tray = new Tray(trayImage);
  tray.setToolTip("Works");
  tray.on("click", () => showWindow());
  state.tray = tray;
  refreshTray();
}

function currentSettingsView() {
  return {
    settings: state.settings,
    startup: startupStatus(app.getLoginItemSettings(), app.isPackaged),
    packaged: app.isPackaged,
    version: app.getVersion(),
    platform: process.platform,
  };
}

function updateSettings(patch) {
  const previous = state.settings;
  state.settings = applySettingsPatch(previous, patch);
  saveSettings(settingsPath(), state.settings);
  if (state.settings.autostart !== previous.autostart || state.settings.startInTray !== previous.startInTray) applyAutostart();
  if (state.settings.keepAwake !== previous.keepAwake) void refreshKeepAwake();
  if (state.settings.allowRemoteImages !== previous.allowRemoteImages) state.window?.webContents.reloadIgnoringCache(); // CSP dibangun per dokumen
  return currentSettingsView();
}

function assertTrusted(event) {
  if (!isTrustedUrl(event.senderFrame?.url ?? "")) throw new Error("pengirim tidak dipercaya");
}

/** Tombol jendela asli digambar OS dengan warna tetap: warna dihitung dari tema + status lapisan redup (P15). */
function applyTitleBarOverlay() {
  if (process.platform !== "win32") return;
  try {
    state.window?.setTitleBarOverlay(titleBarOverlay(resolveTheme(state.persisted.theme, nativeTheme.shouldUseDarkColors), state.titleBarDim === true, state.persisted.uiZoom));
  } catch (error) {
    logLine(`setTitleBarOverlay gagal: ${error?.message ?? error}`); // jendela tanpa overlay (mis. diuji): abaikan
  }
}

function setTitleBarDim(dim) {
  if (typeof dim !== "boolean") throw new Error("argumen harus boolean");
  state.titleBarDim = dim;
  applyTitleBarOverlay();
}

/** Pilihan tema dari renderer: disimpan, diteruskan ke Chromium (menu/dialog/scrollbar), dan dipakai untuk warna latar jendela. */
function setTheme(choice) {
  const theme = normalizeThemeChoice(choice);
  if (state.persisted.theme !== theme) {
    state.persisted.theme = theme;
    saveState(statePath(), state.persisted);
  }
  nativeTheme.themeSource = nativeThemeSource(theme);
  state.window?.setBackgroundColor(windowBackground(theme, nativeTheme.shouldUseDarkColors));
  applyTitleBarOverlay();
  return theme;
}

/** Menu aplikasi (14.4-a): perintah khusus dikirim ke UI (`desktop:command`); jendela yang tersembunyi di tray ditampilkan dulu. */
function buildAppMenu() {
  const sendCommand = (command) => {
    const window = state.window ?? createWindow();
    if (!window.isVisible()) window.show();
    if (window.isMinimized()) window.restore();
    window.focus();
    window.webContents.send("desktop:command", command);
  };
  Menu.setApplicationMenu(
    Menu.buildFromTemplate(
      appMenuTemplate({
        isPackaged: app.isPackaged,
        send: sendCommand,
        onZoom: zoomByMenu,
        onClose: () => state.window?.close(),
        onAbout: () => void dialog.showMessageBox(state.window ?? undefined, { type: "info", noLink: true, title: "About Works", message: "Works", detail: `Version ${app.getVersion()}`, buttons: ["OK"] }),
        onCheckUpdates: app.isPackaged ? () => void state.updates?.check({ manual: true }) : undefined,
      }),
    ),
  );
}

function pathDeps() {
  // Jawaban dialog palsu hanya untuk uji/pengembangan, tidak pernah di aplikasi terpasang.
  const testPick = !app.isPackaged ? process.env.WORKS_TEST_PICK_PATH : undefined;
  return { shell, dialog, spawn, platform: process.platform, window: state.window, testPick, home: app.getPath("home") };
}

/** 34.18a: proses utama membaca berkas sendiri; backend hanya memutuskan boleh atau tidak (folder kerja/izin + jalur terlarang). */
function createFilePreviewIpc() {
  let protectedRoot = dataRoot;
  try {
    protectedRoot = realpathSync.native(dataRoot);
  } catch {
    // folder data belum ada: tidak ada yang bisa dibaca di sana
  }
  const post = (route, body) => backendFetch(route, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const decide = async (path, conversationId, access) => {
    const response = await post("/api/permissions/file-access", { path, conversation_id: conversationId, access });
    return response.ok ? response.json() : null;
  };
  // 34.19c: rute cadangan hanya melayani proses ini; renderer memegang token yang sama tetapi tidak rahasianya.
  const stored = (route, path, extra) => post(`/api/checkpoints/${route}`, { path, proof: signProof(state.backend.folderSecret, { kind: "file_save", access: "readwrite", subject: path, conversationId: "" }, Date.now()), ...extra });
  return createFilePreview({
    getMain: () => state.window,
    isTrustedUrl,
    authorize: (path, conversationId) => decide(path, conversationId, "read"),
    onNetwork: async (path) => (await decide(path, null, "read"))?.network === true, // backend mati: jangan menghalangi Save As
    authorizeWrite: (path, conversationId) => decide(path, conversationId, "readwrite"),
    confirmEdit: async (path) => (await ask(editOptions(path), "WORKS_TEST_FILE_EDIT_CONFIRM")) === 1,
    showSaveDialog: async (options) => {
      const test = app.isPackaged ? undefined : process.env.WORKS_TEST_SAVE_PATH; // uji Electron: dialog sistem tidak bisa diklik lewat CDP
      if (test !== undefined) return { canceled: !test, filePath: test };
      return dialog.showSaveDialog(state.window ?? undefined, options);
    },
    backup: async (path) => {
      const response = await stored("file-backup", path);
      const body = await response.json().catch(() => null);
      return response.ok ? { ok: true, hash: body?.hash } : { ok: false, code: body?.detail?.code };
    },
    versions: async (path) => {
      const response = await stored("file-versions", path);
      if (!response.ok) throw new Error("daftar versi gagal");
      return (await response.json()).versions;
    },
    versionContent: async (path, id) => {
      const response = await stored("file-version", path, { version_id: id });
      return response.ok ? Buffer.from(await response.arrayBuffer()) : null;
    },
    showOpenDialog: async (options) => {
      const { testPick } = pathDeps();
      if (testPick !== undefined) return { canceled: !testPick, filePaths: testPick ? [testPick] : [] };
      return dialog.showOpenDialog(state.window ?? undefined, options);
    },
    grantsFile: join(app.getPath("userData"), "file-preview-grants.json"),
    protectedRoots: [protectedRoot],
    backendDead: backendStopped,
    log: (line) => logLine(line),
  });
}

function registerIpc() {
  const filePreview = createFilePreviewIpc();
  for (const name of ["read", "watch", "unwatch", "pick", "revoke"]) ipcMain.handle(`file:${name}`, (event, ...args) => filePreview[name](event, ...args));
  for (const [channel, method] of [["edit", "edit"], ["save", "save"], ["save-copy", "saveCopy"], ["versions", "versions"], ["restore", "restore"]]) ipcMain.handle(`file:${channel}`, (event, ...args) => filePreview[method](event, ...args));
  ipcMain.on("works:connection", (event) => {
    event.returnValue = isTrustedUrl(event.senderFrame?.url ?? "") ? state.connection : { apiBase: "", token: "", version: "", platform: "" };
  });
  ipcMain.handle("desktop:get-settings", (event) => (assertTrusted(event), currentSettingsView()));
  ipcMain.handle("desktop:set-settings", (event, patch) => (assertTrusted(event), updateSettings(patch)));
  ipcMain.handle("desktop:get-theme", (event) => (assertTrusted(event), state.persisted.theme));
  ipcMain.handle("desktop:set-theme", (event, choice) => (assertTrusted(event), setTheme(choice)));
  ipcMain.handle("desktop:get-zoom", (event) => (assertTrusted(event), state.persisted.uiZoom));
  ipcMain.handle("desktop:set-zoom", (event, level) => {
    assertTrusted(event);
    if (!Number.isFinite(level) || level < ZOOM_MIN || level > ZOOM_MAX) throw new Error("level zoom tidak valid");
    return setUiZoom(level);
  });
  ipcMain.handle("desktop:set-title-bar-dim", (event, dim) => (assertTrusted(event), setTitleBarDim(dim)));
  const listSystemFonts = createSystemFontsProvider();
  // Fase 28.3: hanya nama keluarga font OS, tanpa path/berkas dan tanpa argumen dari renderer.
  ipcMain.handle("desktop:list-system-fonts", async (event, ...args) => {
    assertTrusted(event);
    validateListSystemFontsArgs(args);
    return listSystemFonts();
  });
  // Side chat (L1.6): argumen hanya id tab (open-window) atau boolean (set-on-top); jendela sasaran = jendela pengirim.
  ipcMain.handle("export:pdf", (event, request) => (assertTrusted(event), exportPdf(request, {
    chooseTarget: async (name) => {
      if (!app.isPackaged && process.env.WORKS_TEST_PDF_PATH) return process.env.WORKS_TEST_PDF_PATH; // uji Electron: dialog sistem tidak bisa diklik lewat CDP
      const result = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender) ?? undefined, { defaultPath: join(app.getPath("documents"), name), filters: [{ name: "PDF", extensions: ["pdf"] }] });
      return result.canceled ? null : (result.filePath ?? null);
    },
    render: renderPdf,
    write: (path, data) => writeFile(path, data),
  })));
  ipcMain.handle("side-chat:open-window", (event, tabId) => (assertTrusted(event), sideChatWindows.open(tabId)));
  ipcMain.handle("side-chat:set-on-top", (event, onTop) => (assertTrusted(event), sideChatWindows.setOnTop(BrowserWindow.fromWebContents(event.sender), onTop)));
  // 34.4: terminal PTY. Semua handler memanggil assertTrusted + frame utama di terminal-pty.mjs; sesi hanya bisa dikendalikan webContents pemiliknya.
  ipcMain.handle("terminal:shells", (event) => terminalPty.shells(event));
  ipcMain.handle("terminal:agents", (event, refresh) => terminalPty.agents(event, refresh === true)); // 34.5c: agent CLI terpasang (id + label saja)
  ipcMain.handle("terminal:open", async (event, request) => {
    assertTrusted(event); // jangan menyalakan server untuk pengirim tak dipercaya; open() memeriksa ulang
    await agentHooks.ensure();
    return terminalPty.open(event, request);
  });
  ipcMain.handle("terminal:write", (event, id, data) => terminalPty.write(event, id, data));
  ipcMain.handle("terminal:resize", (event, id, cols, rows) => terminalPty.resize(event, id, cols, rows));
  ipcMain.handle("terminal:flow", (event, id, paused) => terminalPty.flow(event, id, paused));
  ipcMain.handle("terminal:kill", (event, id) => terminalPty.kill(event, id));
  ipcMain.handle("terminal:run-prepare", (event, request) => codeRun.prepare(event, request)); // 34.11: tanpa efek samping
  ipcMain.handle("terminal:run-start", (event, request) => codeRun.start(event, request));
  ipcMain.handle("terminal:run-deny", (event, token) => codeRun.deny(event, token));
  // 34.6: tab browser. Semua handler memanggil assertTrusted + frame utama di browser-tab.mjs; tab hanya bisa dikendalikan webContents pemiliknya.
  // 34.7: alat halaman (find/zoom/viewport/appearance/hardReload/devtools/openExternal) + riwayat + clearData. history/clearData juga valid sebelum tab pertama dibuka.
  for (const name of ["open", "navigate", "back", "forward", "reload", "stop", "setBounds", "setVisible", "close", "state", "find", "stopFind", "zoom", "viewport", "appearance", "hardReload", "devtools", "openExternal", "history", "clearData", "check", "grabStart", "grabCancel", "capture", "freeze", "agentStop", "agentResume"]) {
    ipcMain.handle(`browser:${name}`, (event, request) => (["open", "history", "clearData", "check"].includes(name) || browserTabsInstance ? browserTabs()[name](event, request) : (assertTrusted(event), undefined)));
  }
  // 34.7b: aplikasi lokal. `list` memindai hanya bila setelan aktif dan halaman terlihat (UI yang menjadwalkan); `stop` hanya menerima id entri dari `list`.
  ipcMain.handle("localApps:setEnabled", (event, value) => localApps.setEnabled(event, value));
  ipcMain.handle("localApps:list", (event) => localApps.list(event));
  ipcMain.handle("localApps:stop", (event, id) => localApps.stop(event, id));
  for (const name of ["pick", "commit", "cancel", "list", "remove", "profiles", "pickProfile"]) ipcMain.handle(`bookmarks:${name}`, (event, request) => bookmarkImport[name](event, request));
  for (const name of ["commit", "cancel", "status", "remove", "profiles", "pickProfile"]) ipcMain.handle(`historyImport:${name}`, (event, request) => historyImport[name](event, request));
  for (const name of ["pick", "commit", "cancel", "status", "remove", "profiles", "pickProfile"]) ipcMain.handle(`cookies:${name}`, (event, request) => cookieImport[name](event, request));
  ipcMain.handle("desktop:quit", (event) => (assertTrusted(event), requestQuit()));
  ipcMain.handle("desktop:open-folder", async (event, which) => {
    assertTrusted(event);
    if (which === "logs") return shell.openPath(logsDir());
    if (which === "data") return shell.openPath(dataRoot);
    return openPathFolder(pathDeps(), which); // undefined = home (proses utama); jalur absolut folder kerja; divalidasi di path-ipc.mjs
  });
  // L5.7: root folder (kerja percakapan + folder izin) diambil di sini dari backend; renderer hanya mengirim jalur berkas dan id percakapan.
  ipcMain.handle("desktop:open-file", async (event, path, conversationId) => {
    assertTrusted(event);
    if (typeof path !== "string" || (conversationId != null && typeof conversationId !== "string")) throw new Error("argumen tidak valid");
    // Kartu Output membawa salinan terkelola `ai-generated/<percakapan>/<uuid>.<ext>` (relatif ke folder files aplikasi); jalur absolut harus di folder kerja/izin.
    const filesRoot = process.env.WORKS_FILES_DIR || join(dataRoot, "files");
    const aiRoot = join(filesRoot, "ai-generated");
    if (!isAbsolute(path)) {
      if (!/^ai-generated\/[\w-]{1,64}\/[\w-]{1,64}\.\w{1,16}$/.test(path)) throw new Error("jalur tidak valid");
      path = join(filesRoot, path);
    }
    const roots = [aiRoot];
    const folders = await backendFetch("/api/permissions/folders").then((r) => (r.ok ? r.json() : { folders: [] }), () => ({ folders: [] }));
    for (const item of folders.folders ?? []) if (typeof item?.path === "string") roots.push(item.path);
    if (conversationId) {
      const work = await backendFetch(`/api/conversations/${encodeURIComponent(conversationId)}/work-folder`).then((r) => (r.ok ? r.json() : null), () => null);
      if (typeof work?.work_folder === "string") roots.push(work.work_folder);
    }
    return openFileInRoots(pathDeps(), path, roots);
  });
  ipcMain.handle("desktop:open-terminal", (event, path) => (assertTrusted(event), openTerminal(pathDeps(), path)));
  const grantFolder = createFolderGrant({
    assertTrusted: (event) => assertTrusted(event),
    connect: () => ({ origin: state.backend.origin, token: state.connection.token, secret: state.backend.folderSecret }),
    confirm: (options) => ask(options, "WORKS_TEST_FOLDER_CONFIRM"),
  });
  ipcMain.handle("desktop:grant-folder", (event, request) => grantFolder(event, request));
  ipcMain.handle("desktop:approve-card", (event, request) => grantFolder.card(event, request));
  ipcMain.handle("desktop:pick-folder", (event, defaultPath) => (assertTrusted(event), pickFolder(pathDeps(), defaultPath)));
  ipcMain.handle("desktop:pick-file", (event, filter, defaultPath) => (assertTrusted(event), pickFile(pathDeps(), filter, defaultPath)));
  // KL-4 (25.8): buka LM Studio dari jalur yang dipin; semua argumen dari renderer diabaikan.
  ipcMain.handle("local-app:open-lm-studio", (event) => (assertTrusted(event), openLmStudio({ shell, platform: process.platform, env: process.env })));
  ipcMain.handle("desktop:notify", (event, request) => {
    assertTrusted(event);
    const item = normalizeNotifyRequest(request);
    if (!item) throw new Error("argumen notifikasi tidak valid");
    const focused = Boolean(state.window?.isVisible() && state.window.isFocused());
    if (!shouldShowNotification(state.settings, item.category, focused)) return false;
    osNotify(item.title, item.body, item.route);
    return true;
  });
  ipcMain.handle("desktop:test-notification", (event) => (assertTrusted(event), osNotify("Works", "Notifications are working.", "#/settings?section=desktop")));
  ipcMain.handle("desktop:check-updates", async (event) => (assertTrusted(event), state.updates ? state.updates.check({ manual: true }) : "unavailable"));
  ipcMain.handle("desktop:update-status", (event) => (assertTrusted(event), state.updates ? state.updates.getStatus() : { phase: "idle" }));
  ipcMain.handle("desktop:install-update", async (event) => (assertTrusted(event), state.updates ? state.updates.installReady() : false));
  ipcMain.handle("desktop:restart-backend", async (event) => (assertTrusted(event), restartBackend()));
}

function configureSession() {
  session.defaultSession.setSpellCheckerLanguages([...SPELLCHECK_LANGUAGES]);
  // Tanpa unduhan kamus Hunspell dari CDN Google: ejaan memakai kamus OS; bila tidak tersedia, tidak ada saran (tidak ada permintaan keluar).
  session.defaultSession.setSpellCheckerDictionaryDownloadURL("app://works/dictionaries/");
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => callback(permissionAllowed(permission, details.requestingUrl ?? contents.getURL(), isTrustedUrl)));
  session.defaultSession.setPermissionCheckHandler((contents, permission, origin) => permissionAllowed(permission, origin.endsWith("/") ? origin : `${origin}/`, isTrustedUrl));
}

// --- siklus hidup ----------------------------------------------------------------------------------------------------------------

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => showWindow());
  app.on("before-quit", () => {
    state.quitting = true;
    // Jendela macet yang punya `beforeunload` tidak menjawab penutupan: Quit yang sudah disetujui tetap selesai.
    setTimeout(() => state.window?.destroy(), 3000).unref();
    sideChatWindows.closeAll();
    terminalPty.dispose();
    browserTabAgent?.dispose();
    browserTabsInstance?.dispose();
    agentHooks.dispose();
  });
  app.on("will-quit", (event) => {
    terminalPty.dispose();
    agentHooks.dispose(); // jaring kedua: sesi yang dibuka antara before-quit dan will-quit
    if (state.backend && !state.backend.exitInfo && !state.backendStopped) {
      event.preventDefault();
      state.backendStopped = true;
      stopNotifier();
      state.tray?.destroy();
      void state.backend.stop().finally(() => {
        if (!state.installUpdateOnQuit) return app.quit();
        try {
          state.updates.installNow();
        } catch (error) {
          logLine(`update install failed: ${error?.message ?? error}`);
          app.quit();
        }
        setTimeout(() => app.quit(), 8000).unref(); // jaring pengaman bila updater tidak menutup aplikasi
      });
    }
  });
  // Jendela hanya benar-benar tertutup saat Quit (X dicegat di atas): aplikasi selesai.
  app.on("window-all-closed", () => app.quit());

  app.whenReady().then(async () => {
    nativeTheme.themeSource = nativeThemeSource(state.persisted.theme); // sebelum jendela dibuat: latar dan kontrol asli langsung sesuai pilihan
    registerIpc();
    profileSnapshot.sweep().catch(() => logLine("sweep salinan profil gagal"));
    configureSession();
    buildTray();
    buildAppMenu();
    applyAutostart();
    const window = createWindow();
    window.loadURL(SPLASH("Starting Works…", "Starting the local agent. This can take a few seconds."));
    try {
      await startBackend();
    } catch (error) {
      window.loadURL(SPLASH("Works could not start", String(error?.message ?? error), true));
      window.show();
      if (!(await offerRecovery(error))) return;
    }
    registerAppProtocol();
    startNotifier();
    startKeepAwake();
    await loadUi();
    void setupUpdates().then(() => refreshTray()).catch((error) => logLine(`update setup failed: ${error?.message ?? error}`));
  });
}
