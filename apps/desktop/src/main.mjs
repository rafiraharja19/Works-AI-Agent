/** Proses utama Electron untuk Works: menyalakan backend lokal, memuat UI statis lewat app://works, tray, autostart, notifikasi OS. */

import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, net, Notification, protocol, session, shell, Tray } from "electron";
import { appendFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BackendProcess, findFreePort, generateToken, resolveAgentDir, resolvePython } from "./backend.mjs";
import { applyPrefChange, loadPrefs, savePrefs } from "./config.mjs";
import { buildCsp } from "./csp.mjs";
import { notificationText, watchNotifications } from "./notifications.mjs";
import { mimeFor, resolveStaticPath, responseHeaders } from "./static-files.mjs";

const SCHEME = "app";
const HOST = "works";
const APP_ORIGIN = `${SCHEME}://${HOST}`;
const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..", "..");
const iconPath = join(here, "..", "assets", "icon.png");
const devUiUrl = process.env.WORKS_UI_URL || null; // pengembangan: server Vite (http://127.0.0.1:5173)
const startHidden = process.argv.includes("--hidden");

protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

// Port debug hanya untuk pengembangan/uji (tidak pernah di aplikasi terpasang).
if (!app.isPackaged && process.env.WORKS_DEBUG_PORT) app.commandLine.appendSwitch("remote-debugging-port", process.env.WORKS_DEBUG_PORT);

const dataRoot = process.env.WORKS_DATA_DIR || join(app.getPath("appData"), "Works");
app.setPath("userData", join(dataRoot, "desktop"));
app.setAppUserModelId("com.works.desktop");

const state = {
  /** @type {import("./backend.mjs").BackendProcess | null} */ backend: null,
  /** @type {BrowserWindow | null} */ window: null,
  /** @type {Tray | null} */ tray: null,
  /** @type {AbortController | null} */ notifier: null,
  prefs: loadPrefs(join(app.getPath("userData"), "prefs.json")),
  connection: { apiBase: "", token: "", version: app.getVersion(), platform: process.platform },
  quitting: false,
};
const prefsPath = () => join(app.getPath("userData"), "prefs.json");
const logsDir = () => join(app.getPath("userData"), "logs");

// --- UI statis lewat app://works -------------------------------------------------------------------------------------------------

function uiRoot() {
  const configured = process.env.WORKS_UI_DIR;
  const candidates = [configured, app.isPackaged ? join(process.resourcesPath, "ui") : null, join(repoRoot, "apps", "ui", "dist")].filter(Boolean);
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
    const csp = buildCsp({ backendOrigin: state.backend.origin, allowRemoteImages: state.prefs.allowRemoteImages, sandboxFrame: url.pathname === "/python-frame.html" });
    return new Response(upstream.body, { status: 200, headers: responseHeaders(url.pathname, mimeFor(file), csp) });
  });
}

// --- jendela ---------------------------------------------------------------------------------------------------------------------

const SPLASH = (message, detail = "") =>
  "data:text/html;charset=utf-8," +
  encodeURIComponent(
    `<!doctype html><meta charset="utf-8"><title>Works</title><style>body{margin:0;height:100vh;display:grid;place-items:center;background:#1f1b18;color:#f3e9dc;font:15px system-ui,sans-serif}main{max-width:32rem;padding:2rem;text-align:center}h1{font-size:1.4rem;margin:0 0 .5rem}p{opacity:.75;white-space:pre-wrap;word-break:break-word}</style><main><h1>${message}</h1><p>${detail}</p></main>`,
  );

function isTrustedUrl(url) {
  return url.startsWith(`${APP_ORIGIN}/`) || (devUiUrl !== null && url.startsWith(devUiUrl));
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 360,
    minHeight: 560,
    show: false,
    backgroundColor: "#1f1b18",
    title: "Works",
    icon: iconPath,
    autoHideMenuBar: true,
    webPreferences: { preload: join(here, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, spellcheck: false },
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) void shell.openExternal(url); // tautan luar dibuka di browser, bukan di jendela ini
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (!isTrustedUrl(url) && !url.startsWith("data:text/html")) {
      event.preventDefault();
      if (/^https:\/\//i.test(url)) void shell.openExternal(url);
    }
  });
  window.on("close", (event) => {
    if (!state.quitting && state.prefs.keepRunningOnClose) {
      event.preventDefault();
      window.hide();
    }
  });
  window.on("closed", () => {
    state.window = null;
  });
  if (!startHidden) window.once("ready-to-show", () => window.show());
  state.window = window;
  return window;
}

function showWindow(hash) {
  const window = state.window ?? createWindow();
  if (!window.isVisible()) window.show();
  if (window.isMinimized()) window.restore();
  window.focus();
  if (hash) void window.webContents.executeJavaScript(`location.hash = ${JSON.stringify(hash)}`).catch(() => undefined);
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
    env: process.env,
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
}

async function onBackendCrashed(info) {
  const choice = await dialog.showMessageBox({
    type: "error",
    title: "Works",
    message: "The Works backend stopped unexpectedly.",
    detail: `Exit code: ${info.code ?? info.error ?? "unknown"}\nLog: ${join(logsDir(), "backend.log")}`,
    buttons: ["Restart", "Quit"],
    defaultId: 0,
    cancelId: 1,
  });
  if (choice.response === 0) await restartBackend();
  else quitApp();
}

async function restartBackend() {
  stopNotifier();
  await state.backend?.stop();
  state.window?.loadURL(SPLASH("Restarting Works…"));
  try {
    await startBackend();
    startNotifier();
    await loadUi();
  } catch (error) {
    state.window?.loadURL(SPLASH("Works could not start", String(error?.message ?? error)));
  }
}

async function loadUi() {
  const window = state.window ?? createWindow();
  if (devUiUrl) return window.loadURL(devUiUrl);
  if (!uiRoot()) return window.loadURL(SPLASH("The Works interface is missing", "Build it first: npm run build in apps/ui."));
  return window.loadURL(`${APP_ORIGIN}/index.html`);
}

// --- notifikasi OS ---------------------------------------------------------------------------------------------------------------

function osNotify(title, body, hash = "#/tasks?tab=notifications") {
  // Hanya pengembangan/uji: catat notifikasi ke berkas supaya uji ujung-ke-ujung dapat memastikannya tanpa melihat layar OS.
  if (!app.isPackaged && process.env.WORKS_TEST_NOTIFY_LOG) appendFileSync(process.env.WORKS_TEST_NOTIFY_LOG, JSON.stringify({ title, body }) + "\n");
  if (!Notification.isSupported()) return;
  const notification = new Notification({ title: notificationText(title, 120) || "Works", body: notificationText(body, 300), icon: iconPath });
  notification.on("click", () => showWindow(hash));
  notification.show();
}

function startNotifier() {
  stopNotifier();
  if (!state.prefs.osNotifications || !state.backend) return;
  const controller = new AbortController();
  state.notifier = controller;
  void watchNotifications({
    origin: state.backend.origin,
    token: state.connection.token,
    after: state.prefs.lastNotifiedId,
    signal: controller.signal,
    onNotification: (item) => {
      if (Number.isInteger(item.id) && item.id > state.prefs.lastNotifiedId) {
        state.prefs = { ...state.prefs, lastNotifiedId: item.id };
        savePrefs(prefsPath(), state.prefs);
      }
      osNotify(item.title, item.body);
    },
  });
}

function stopNotifier() {
  state.notifier?.abort();
  state.notifier = null;
}

// --- tray, autostart, perintah dari renderer -------------------------------------------------------------------------------------

function applyAutostart() {
  if (!app.isPackaged && process.env.WORKS_ALLOW_DEV_AUTOSTART !== "1") return; // jangan mendaftarkan electron.exe pengembangan ke Windows
  app.setLoginItemSettings({ openAtLogin: state.prefs.autostart, args: ["--hidden"] });
}

function quitApp() {
  state.quitting = true;
  app.quit();
}

function buildTray() {
  const image = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
  const tray = new Tray(image);
  tray.setToolTip("Works");
  const render = () =>
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: "Open Works", click: () => showWindow() },
        { label: "Notifications", click: () => showWindow("#/tasks?tab=notifications") },
        { type: "separator" },
        {
          label: "Start with Windows",
          type: "checkbox",
          checked: state.prefs.autostart,
          click: (item) => updatePref("autostart", item.checked).then(render),
        },
        { label: "Keep running when the window is closed", type: "checkbox", checked: state.prefs.keepRunningOnClose, click: (item) => updatePref("keepRunningOnClose", item.checked).then(render) },
        { type: "separator" },
        { label: "Quit Works", click: quitApp },
      ]),
    );
  render();
  tray.on("click", () => showWindow());
  state.tray = tray;
  state.renderTray = render;
}

async function updatePref(key, value) {
  state.prefs = applyPrefChange(state.prefs, key, value);
  savePrefs(prefsPath(), state.prefs);
  if (key === "autostart") applyAutostart();
  if (key === "osNotifications") (value ? startNotifier : stopNotifier)();
  if (key === "allowRemoteImages") state.window?.webContents.reloadIgnoringCache(); // CSP dibangun per dokumen
  state.renderTray?.();
  return state.prefs;
}

function assertTrusted(event) {
  const url = event.senderFrame?.url ?? "";
  if (!isTrustedUrl(url)) throw new Error("pengirim tidak dipercaya");
}

function registerIpc() {
  ipcMain.on("works:connection", (event) => {
    event.returnValue = isTrustedUrl(event.senderFrame?.url ?? "") ? state.connection : { apiBase: "", token: "", version: "", platform: "" };
  });
  ipcMain.handle("desktop:get-prefs", (event) => (assertTrusted(event), { ...state.prefs, packaged: app.isPackaged }));
  ipcMain.handle("desktop:set-pref", (event, key, value) => (assertTrusted(event), updatePref(key, value)));
  ipcMain.handle("desktop:open-folder", async (event, which) => {
    assertTrusted(event);
    const target = which === "logs" ? logsDir() : which === "data" ? dataRoot : null;
    if (!target) throw new Error("folder tidak dikenal");
    return shell.openPath(target);
  });
  ipcMain.handle("desktop:test-notification", (event) => (assertTrusted(event), osNotify("Works", "Notifications are working.", "#/settings?section=app")));
  ipcMain.handle("desktop:restart-backend", async (event) => (assertTrusted(event), restartBackend()));
}

function configureSession() {
  const allowed = new Set(["media", "notifications", "clipboard-sanitized-write", "fullscreen"]);
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => callback(allowed.has(permission) && isTrustedUrl(details.requestingUrl ?? contents.getURL())));
  session.defaultSession.setPermissionCheckHandler((contents, permission, origin) => allowed.has(permission) && isTrustedUrl(origin.endsWith("/") ? origin : `${origin}/`));
}

// --- siklus hidup ----------------------------------------------------------------------------------------------------------------

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => showWindow());
  app.on("before-quit", () => {
    state.quitting = true;
  });
  app.on("will-quit", (event) => {
    if (state.backend && !state.backend.exitInfo && !state.backendStopped) {
      event.preventDefault();
      state.backendStopped = true;
      stopNotifier();
      void state.backend.stop().finally(() => app.quit());
    }
  });
  // Jendela hanya benar-benar tertutup bila "tetap berjalan di tray" dimatikan (atau saat keluar): saat itu aplikasi selesai.
  app.on("window-all-closed", () => app.quit());

  app.whenReady().then(async () => {
    registerIpc();
    configureSession();
    buildTray();
    applyAutostart();
    const window = createWindow();
    window.loadURL(SPLASH("Starting Works…", "Starting the local agent. This can take a few seconds."));
    try {
      await startBackend();
    } catch (error) {
      window.loadURL(SPLASH("Works could not start", String(error?.message ?? error)));
      if (startHidden) window.show();
      return;
    }
    registerAppProtocol();
    startNotifier();
    await loadUi();
  });
}
