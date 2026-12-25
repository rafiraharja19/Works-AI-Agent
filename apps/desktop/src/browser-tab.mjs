// Tab browser Works (Fase 34.6, ADR docs/ARCHITECTURE.md 15.1.B E-4/E-6/E-7, 15.3 butir 3). Halaman web TIDAK TEPERCAYA hidup di `WebContentsView`
// terisolasi: partisi persisten terpisah, sandbox, tanpa preload (jadi tanpa `window.works`), tanpa Node, hanya http/https, tanpa izin perangkat,
// tanpa akses ke port backend/hook Works. Renderer Works hanya memberi id tab, URL (divalidasi ulang di sini) dan bounds. Isi halaman, judul
// penuh, query, dan path TIDAK PERNAH dicatat atau dikirim ke DB/agent. Dependensi diinjeksi agar bisa diuji tanpa Electron.
import { randomUUID } from "node:crypto";
import { MAX_HISTORY } from "./browser-history.mjs";
import { encodePng, GRAB_CANCEL_SCRIPT, GRAB_SCRIPT, GRAB_WORLD_ID, sanitizeGrabResult } from "./browser-grab.mjs";

export const BROWSER_PARTITION = "persist:works-browser";
export const AGENT_PARTITION = "persist:works-agent-tab"; // 34.9c: tab yang dikendalikan agen; cookie/login TIDAK dibagi dengan BROWSER_PARTITION milik pemilik
export const MAX_BROWSER_TABS = 8;
export const MAX_URL_LENGTH = 2048;
export const MAX_TITLE_LENGTH = 200;
export { MAX_HISTORY };
export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 5;
export const MAX_FIND_LENGTH = 200;
// Preset emulasi viewport (34.7). Responsive = tanpa emulasi.
export const VIEWPORTS = { responsive: null, desktop: { width: 1280, height: 800, mobile: false }, tablet: { width: 768, height: 1024, mobile: true }, mobile: { width: 390, height: 844, mobile: true } };
export const APPEARANCES = ["system", "light", "dark"];

const TAB_ID = /^[A-Za-z0-9_-]{1,80}$/;
const LOOPBACK = /^(localhost|.*\.localhost|0\.0\.0\.0|\[?::1?\]?|127(\.\d{1,3}){3})$/i;

// --- URL ---------------------------------------------------------------------------------------------------------------------------

/** URL tingkat atas yang boleh dimuat: skema apa pun (34.17a, keputusan pemilik 2026-12-18), tanpa kredensial, panjang terbatas. Melempar bila tidak. */
export function parseBrowserUrl(raw) {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > MAX_URL_LENGTH) throw new Error("URL tidak valid");
  let url;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("URL tidak valid");
  }
  if (url.username || url.password) throw new Error("URL dengan kredensial tidak diizinkan");
  if (isHttpUrl(url.href) && !url.hostname) throw new Error("URL tidak valid");
  return url.href;
}

/** Skema yang dirender Chromium di dalam tab. Selain ini = protokol aplikasi eksternal (dialog konfirmasi + `shell.openExternal`). */
const RENDERABLE = new Set(["http:", "https:", "file:", "data:", "blob:", "view-source:", "ftp:", "chrome:", "about:", "javascript:"]);
export const isExternalScheme = (raw) => {
  try {
    return !RENDERABLE.has(new URL(raw).protocol);
  } catch {
    return false;
  }
};
export const isHttpUrl = (raw) => /^https?:\/\//i.test(String(raw));

export const isAllowedTopLevelUrl = (raw) => {
  try {
    parseBrowserUrl(raw);
    return true;
  } catch {
    return false;
  }
};

/** Hanya nama host untuk log (tanpa path, query, atau judul). */
export function safeHost(raw) {
  try {
    return new URL(raw).hostname.slice(0, 100) || "-";
  } catch {
    return "-";
  }
}

/**
 * Keputusan `onBeforeRequest` untuk partisi browser. Hanya port Works yang diblokir (http/https/ws/wss); skema lain lolos (34.17a).
 * Port yang dipakai Works (backend, server hook, dev UI) ditolak untuk HOST APA PUN: rebinding DNS (host publik yang menunjuk ke 127.0.0.1) tidak
 * bisa lolos lewat nama host. Konsekuensi: situs nyata yang memakai nomor port yang sama dengan port acak Works juga ikut terblokir (sangat jarang).
 */
export function shouldBlockRequest(rawUrl, blockedPorts) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return true;
  }
  if (!["http:", "https:", "ws:", "wss:"].includes(url.protocol)) return false; // 34.17a: skema lain tidak ditolak (hanya port Works yang diblokir)
  const port = Number(url.port || (url.protocol === "https:" || url.protocol === "wss:" ? 443 : 80));
  return blockedPorts.has(port);
}

export const isLoopbackHost = (host) => LOOPBACK.test(host);

// --- Unduhan (E-6) -----------------------------------------------------------------------------------------------------------------

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])$/i;
const RUNNABLE_EXT = new Set(["exe", "scr", "bat", "cmd", "com", "msi", "msix", "ps1", "psm1", "vbs", "vbe", "js", "jse", "wsf", "wsh", "lnk", "hta", "cpl", "reg", "dll", "jar", "appx", "pif", "msc", "url", "iso", "vhd"]);
export const MAX_FILENAME = 120;

/** Nama berkas aman: tanpa jalur, karakter terlarang/kontrol/bidi, nama cadangan Windows, titik/spasi akhir, ekstensi ganda berbahaya, panjang terbatas. */
export function sanitizeDownloadName(input) {
  let name = String(input ?? "").normalize("NFC");
  name = name.split(/[\\/]/).pop() ?? "";
  name = name.replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿<>:"|?*]/g, "_");
  name = name.replace(/\s+/g, " ").replace(/^[ .]+/, "").replace(/[ .]+$/, "");
  if (!name) return "download";
  const dot = name.lastIndexOf(".");
  let stem = dot > 0 ? name.slice(0, dot) : name;
  let ext = dot > 0 ? name.slice(dot + 1) : "";
  // "invoice.pdf.exe": titik di dalam nama dibuang agar ekstensi palsu tidak menipu pengguna.
  if (ext && RUNNABLE_EXT.has(ext.toLowerCase())) stem = stem.replace(/\./g, "_");
  if (WINDOWS_RESERVED.test(stem.split(".")[0])) stem = `_${stem}`;
  ext = ext.slice(0, 16);
  const room = MAX_FILENAME - (ext ? ext.length + 1 : 0);
  stem = stem.slice(0, Math.max(1, room)).replace(/[ .]+$/, "") || "download";
  return ext ? `${stem}.${ext}` : stem;
}

const httpOnly = (raw) => {
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.username = "";
    url.password = "";
    return url.href;
  } catch {
    return null;
  }
};

/** Isi ADS `Zone.Identifier` (Mark-of-the-Web, zona Internet = 3) dengan HostUrl/ReferrerUrl http(s) tanpa kredensial. */
export function zoneIdentifierContent({ hostUrl, referrerUrl } = {}) {
  const lines = ["[ZoneTransfer]", "ZoneId=3"];
  const referrer = httpOnly(referrerUrl);
  const host = httpOnly(hostUrl);
  if (referrer) lines.push(`ReferrerUrl=${referrer}`);
  if (host) lines.push(`HostUrl=${host}`);
  return `${lines.join("\r\n")}\r\n`;
}

// --- Pintasan aplikasi ---------------------------------------------------------------------------------------------------------------

/**
 * Satu aturan (sama dengan terminal 34.5): semua tombol milik halaman, kecuali pintasan aplikasi yang tetap milik Works dan diteruskan ke jendela
 * Works: Ctrl+Tab, Ctrl+Shift+Tab, Ctrl+W, Ctrl+\, Ctrl+;, Ctrl+/, Ctrl+Shift+A, Ctrl+B, Ctrl+N, Ctrl+K, Ctrl+, dan Ctrl+1..4.
 */
export function isAppShortcut(input) {
  if (input.type !== "keyDown" || !input.control || input.alt || input.meta) return false;
  const key = String(input.key).toLowerCase();
  if (key === "tab") return true;
  if (input.shift) return key === "a" || key === "r" || key === "c"; // Ctrl+Shift+R = hard reload (34.7), Ctrl+Shift+C = Grab element (34.9)
  return ["w", "\\", ";", "/", "b", "n", "k", ",", "1", "2", "3", "4", "f", "h"].includes(key); // Ctrl+F = Find, Ctrl+H = History (34.7)
}

/** Alt+← / Alt+→ polos = back / forward; selain itu null. */
export function altArrowDirection(input) {
  if (input.type !== "keyDown" || !input.alt || input.control || input.shift || input.meta) return null;
  return input.key === "ArrowLeft" ? "back" : input.key === "ArrowRight" ? "forward" : null;
}

/** `app-command` Windows (tombol mouse samping 4/5, tombol Back/Forward papan ketik) -> arah; selain itu null. */
export const appCommandDirection = (command) => (command === "browser-backward" ? "back" : command === "browser-forward" ? "forward" : null);

/** F12 polos atau Ctrl+Shift+I/J (Ctrl+Shift+C = Grab, lihat isAppShortcut): DevTools hanya dibuka oleh kita (aksi pengguna), tidak oleh pintasan bawaan Chromium. */
export const isDevToolsShortcut = (input) =>
  input.type === "keyDown" && !input.alt && !input.meta && (input.key === "F12" ? !input.control && !input.shift : Boolean(input.control && input.shift && ["i", "j"].includes(String(input.key).toLowerCase())));

// --- Validasi argumen IPC ----------------------------------------------------------------------------------------------------------

const validateTabId = (id) => {
  if (typeof id !== "string" || !TAB_ID.test(id)) throw new Error("id tab tidak valid");
  return id;
};
const asRequest = (request) => {
  if (!request || typeof request !== "object" || Array.isArray(request)) throw new Error("permintaan tidak valid");
  return request;
};
export function validateBounds(bounds, factor = 1) {
  if (!bounds || typeof bounds !== "object") throw new Error("bounds tidak valid");
  const out = {};
  for (const key of ["x", "y", "width", "height"]) {
    const value = bounds[key];
    if (!Number.isFinite(value) || value < -1 || value > 20000) throw new Error("bounds tidak valid");
    out[key] = Math.max(0, Math.round(value * factor)); // piksel CSS renderer -> piksel jendela (zoom UI)
  }
  return out;
}

// --- Sesi partisi ------------------------------------------------------------------------------------------------------------------

const CLEAR_STORAGES = ["cookies", "localstorage", "indexdb", "serviceworkers", "cachestorage", "filesystem", "websql", "shadercache"];
const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

/** Kunci sesi partisi: izin ditolak semua, permintaan terlarang diblok, unduhan lewat `onDownload`. */
export function configureBrowserSession(ses, { blockedPorts, onDownload }) {
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  ses.setDevicePermissionHandler?.(() => false);
  ses.setDisplayMediaRequestHandler?.((_request, callback) => callback({}));
  ses.webRequest.onBeforeRequest((details, callback) => callback({ cancel: shouldBlockRequest(details.url, blockedPorts()) }));
  ses.on("will-download", (_event, item, wc) => onDownload(item, wc));
}

// --- Pengendali tab ----------------------------------------------------------------------------------------------------------------

/**
 * @param {object} deps
 * @param {new (options: object) => any} deps.WebContentsView
 * @param {any} deps.session  sesi partisi browser (sudah dikunci oleh configureBrowserSession)
 * @param {any} [deps.agentSession]  34.9c: sesi partisi tab agen (dikunci configureBrowserSession yang sama)
 * @param {(event: any) => Promise<unknown>} [deps.clearBookmarks]  G-1: hapus bookmark hasil impor (fungsi "Delete imported data" 34.10)
 * @param {() => any} [deps.agentOwner]  34.9c: webContents jendela Works pemilik tab agen
 * @param {(sender: any) => any} deps.getWindow  BrowserWindow pemilik `sender`
 * @param {(event: any) => void} deps.assertTrusted  melempar bila bukan jendela Works
 * @param {(url: string) => void} deps.openExternal  browser sistem (hanya http/https yang sudah divalidasi)
 * @param {(url: string, window: any) => Promise<boolean>} [deps.confirmExternal]  34.17a: dialog konfirmasi sebelum protokol aplikasi eksternal dibuka (default: tolak)
 * @param {(options: object) => Promise<{canceled: boolean, filePath?: string}>} deps.showSaveDialog
 * @param {object} deps.files  { tempDir, move(from,to), remove(path), writeStream(path,content) }
 * @param {(pid: number) => void} [deps.killProcess]  36.10b: mematikan renderer tab (diinjeksi untuk tes)
 */
export function createBrowserTabs({ WebContentsView, getWindow, assertTrusted, openExternal, confirmExternal = async () => false, showSaveDialog, files, log = () => {}, session, agentSession, agentOwner = () => null, clearBookmarks = async () => {}, history, blockedPorts = () => new Set(), max = MAX_BROWSER_TABS, killProcess = (pid) => process.kill(pid) }) {
  const tabs = new Map(); // tabId -> { view, owner, window, visible, state }
  // `history` = createHistoryStore (berkas milik proses main; tidak pernah ke SQLite/log/agent). Galatnya tidak boleh menjatuhkan tab.
  const store = history ?? { add: async () => {}, setTitle: async () => {}, list: async () => [], remove: async () => {}, clear: async () => {} };
  const quiet = (promise) => void Promise.resolve(promise).catch(() => undefined);
  const wiredOwners = new WeakSet();
  const wiredWindows = new WeakSet();
  let agentController = null; // 34.9d

  const trusted = (event) => {
    assertTrusted(event);
    if (event.senderFrame?.parent) throw new Error("hanya frame utama");
    return event.sender;
  };
  const owned = (event, tabId) => {
    const sender = trusted(event);
    const tab = tabs.get(validateTabId(tabId));
    if (!tab || tab.owner !== sender) throw new Error("tab tidak ditemukan");
    return tab;
  };
  const send = (tab, channel, ...args) => {
    if (!tab.owner.isDestroyed()) tab.owner.send(channel, ...args);
  };
  const snapshot = (tab) => {
    const wc = tab.view.webContents;
    const nav = wc.navigationHistory;
    return {
      url: wc.getURL(),
      title: String(wc.getTitle() ?? "").slice(0, MAX_TITLE_LENGTH),
      loading: wc.isLoading(),
      canGoBack: nav.canGoBack(),
      canGoForward: nav.canGoForward(),
      error: tab.error,
      visible: tab.visible,
      bounds: tab.bounds,
      zoom: tab.zoom,
      viewport: tab.viewport,
      appearance: tab.appearance,
      agent: tab.agent === true,
    };
  };
  const push = (tab, tabId) => send(tab, "browser:state", tabId, snapshot(tab));

  const closeListeners = new Set(); // 34.9b: sewa debugger agen dilepas saat tab ditutup
  const destroy = (tabId, tab) => {
    if (tabs.get(tabId) === tab) tabs.delete(tabId);
    for (const listener of closeListeners) {
      try {
        listener(tabId);
      } catch {
        /* pendengar tidak boleh menggagalkan penutupan tab */
      }
    }
    try {
      if (tab.view.webContents.debugger?.isAttached()) tab.view.webContents.debugger.detach();
      tab.view.webContents.closeDevTools?.();
    } catch {
      /* sudah hancur */
    }
    try {
      tab.window?.contentView.removeChildView(tab.view);
    } catch {
      /* jendela sudah hancur */
    }
    if (!tab.view.webContents.isDestroyed()) tab.view.webContents.close({ waitForBeforeUnload: false });
  };
  const destroyOwner = (owner) => {
    for (const [id, tab] of [...tabs]) if (tab.owner === owner) destroy(id, tab);
  };
  const wireOwner = (owner) => {
    if (wiredOwners.has(owner)) return;
    wiredOwners.add(owner);
    owner.once("destroyed", () => destroyOwner(owner));
    owner.on("did-start-navigation", (_e, _url, inPlace, isMainFrame) => {
      if (isMainFrame && !inPlace) destroyOwner(owner); // reload/navigasi UI Works: view lama tidak boleh yatim
    });
  };

  // Mouse 4/5 di atas halaman web maupun UI tiba sebagai app-command pada jendela Works; UI memilih pane browser yang sedang tampil.
  const wireWindow = (window, owner) => {
    if (!window?.on || wiredWindows.has(window)) return;
    wiredWindows.add(window);
    window.on("app-command", (_event, command) => {
      const direction = appCommandDirection(command);
      if (direction && !owner.isDestroyed()) owner.send("browser:nav", null, direction);
    });
  };

  /** Protokol aplikasi eksternal (mailto:, ms-settings:, ...): dialog konfirmasi dulu; satu dialog per tab pada satu waktu. */
  const openExternalApp = async (tab, href) => {
    if (tab.externalPending) return;
    tab.externalPending = true;
    try {
      if (await confirmExternal(href, tab.window)) openExternal(href);
    } catch {
      // dialog gagal = tidak dibuka
    } finally {
      tab.externalPending = false;
    }
  };

  const guardNavigation = (tabId, tab) => {
    const wc = tab.view.webContents;
    const check = (event, url) => {
      if (!isAllowedTopLevelUrl(url)) {
        event.preventDefault();
        tab.error = "blocked-scheme";
        push(tab, tabId);
      } else if (isExternalScheme(url)) {
        event.preventDefault();
        void openExternalApp(tab, url);
      }
    };
    wc.on("will-navigate", (event, url) => check(event, url));
    wc.on("will-redirect", (event, url) => check(event, url));
    wc.on("will-frame-navigate", (event) => {
      if (event.isMainFrame) return;
      if (isExternalScheme(event.url)) event.preventDefault(); // 34.17a: subframe tidak memicu aplikasi eksternal
    });
    wc.on("will-attach-webview", (event) => event.preventDefault());
    wc.setWindowOpenHandler(({ url }) => {
      if (isAllowedTopLevelUrl(url) && isExternalScheme(url)) void openExternalApp(tab, url);
      else if (isAllowedTopLevelUrl(url)) send(tab, "browser:popup", tabId, parseBrowserUrl(url)); // tab browser baru milik Works; tidak ada BrowserWindow
      return { action: "deny" };
    });
    wc.on("before-input-event", (event, input) => {
      if (isDevToolsShortcut(input)) {
        event.preventDefault();
        if (input.key === "F12") openDevTools(tab); // input.key dari event input asli browser process; skrip halaman tidak bisa memalsukannya
        return;
      }
      const direction = altArrowDirection(input);
      if (direction) {
        event.preventDefault(); // Alt+←/→ dari halaman web: UI Works memutuskan (halaman awal adalah entri pertama riwayat)
        send(tab, "browser:nav", tabId, direction);
        return;
      }
      if (!isAppShortcut(input)) return;
      event.preventDefault();
      if (tab.owner.isDestroyed()) return;
      const modifiers = ["control", ...(input.shift ? ["shift"] : [])];
      tab.owner.focus();
      tab.owner.sendInputEvent({ type: "keyDown", keyCode: input.key, modifiers });
      tab.owner.sendInputEvent({ type: "keyUp", keyCode: input.key, modifiers });
    });
    for (const name of ["did-start-loading", "did-stop-loading", "did-navigate", "did-navigate-in-page", "page-title-updated"]) {
      wc.on(name, () => {
        if (name === "did-start-loading") tab.error = null;
        if (name === "did-navigate") {
          wc.setZoomFactor?.(tab.zoom); // zoom Chromium tersimpan per-origin; paksa ikut state tab (bukan sisa sesi lalu)
          if (!tab.agent) quiet(store.add(wc.getURL(), wc.getTitle())); // riwayat milik pemilik, bukan sesi agen
          log(`browser tab ${tabId} host=${safeHost(wc.getURL())}`);
        }
        if (name === "page-title-updated" && !tab.agent) quiet(store.setTitle(wc.getURL(), wc.getTitle()));
        push(tab, tabId);
      });
    }
    wc.on("found-in-page", (_event, result) => {
      if (result.finalUpdate) send(tab, "browser:find", tabId, { active: Number(result.activeMatchOrdinal) || 0, matches: Number(result.matches) || 0 });
    });
    wc.on("did-fail-load", (_event, code, _description, _url, isMainFrame) => {
      if (!isMainFrame || code === -3) return; // -3 = dibatalkan (navigasi baru)
      tab.error = code === -20 ? "blocked" : "load-failed";
      push(tab, tabId);
    });
    wc.on("render-process-gone", () => {
      tab.error = "crashed";
      push(tab, tabId);
    });
  };

  const applyBounds = (tab, bounds) => {
    tab.bounds = bounds;
    tab.view.setBounds(bounds);
    if (tab.viewport !== "responsive") applyViewport(tab);
  };

  // Emulasi perangkat milik webContents: bounds native view tidak berubah; pratinjau diskalakan agar muat di pane.
  function applyViewport(tab) {
    const wc = tab.view.webContents;
    const preset = VIEWPORTS[tab.viewport];
    if (!preset) return wc.disableDeviceEmulation();
    const scale = Math.min(1, tab.bounds.width / preset.width, tab.bounds.height / preset.height) || 1;
    wc.enableDeviceEmulation({ screenPosition: preset.mobile ? "mobile" : "desktop", screenSize: { width: preset.width, height: preset.height }, viewPosition: { x: 0, y: 0 }, deviceScaleFactor: 0, viewSize: { width: preset.width, height: preset.height }, scale });
  }

  // DevTools: hanya untuk view web ini, jendela terpisah, hanya atas aksi pengguna (IPC terpercaya atau F12 asli). Tidak pernah untuk renderer Works.
  function openDevTools(tab) {
    const wc = tab.view.webContents;
    if (!wc.isDestroyed() && !wc.isDevToolsOpened?.()) wc.openDevTools({ mode: "detach", activate: true });
  }

  const newView = (ses) =>
    new WebContentsView({
      webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, devTools: true, spellcheck: false, nodeIntegrationInSubFrames: false, webSecurity: true, allowRunningInsecureContent: false },
    });

  const api = {
    /** 34.8: pra-cek tautan dari konten tidak tepercaya sebelum UI membuat tab. Tidak membuat apa pun; hasil tanpa URL. */
    check(event, request) {
      trusted(event);
      const { url } = asRequest(request);
      let href;
      try {
        href = parseBrowserUrl(url);
      } catch {
        return { ok: false, reason: "invalid" };
      }
      if (shouldBlockRequest(href, blockedPorts())) return { ok: false, reason: "blocked" };
      if (tabs.size >= max) return { ok: false, reason: "limit" };
      return { ok: true };
    },
    /** Buka tab baru (atau muat ulang URL di tab yang sudah ada milik pemilik yang sama). */
    open(event, request) {
      const sender = trusted(event);
      const { tabId, url, bounds } = asRequest(request);
      const id = validateTabId(tabId);
      const href = parseBrowserUrl(url);
      const rect = validateBounds(bounds, sender.getZoomFactor?.());
      let tab = tabs.get(id);
      if (tab && (tab.owner !== sender || tab.agent)) throw new Error("tab tidak ditemukan"); // tab agen tidak dimuat ulang dari renderer
      const created = !tab;
      if (!tab) {
        if (tabs.size >= max) throw new Error(`tab-limit:${max}`);
        const window = getWindow(sender);
        if (!window) throw new Error("jendela tidak ditemukan");
        const view = newView(session);
        tab = { view, owner: sender, window, visible: true, bounds: rect, error: null, zoom: 1, viewport: "responsive", appearance: "system" };
        tabs.set(id, tab);
        wireOwner(sender);
        wireWindow(window, sender);
        guardNavigation(id, tab);
        window.contentView.addChildView(view);
      }
      applyBounds(tab, rect);
      tab.view.setVisible(true);
      tab.visible = true;
      tab.error = null;
      if (isExternalScheme(href)) void openExternalApp(tab, href);
      else void tab.view.webContents.loadURL(href).catch(() => undefined); // galat muat dilaporkan lewat did-fail-load
      if (created) {
        // 34.8: view baru tidak mencuri fokus papan ketik dari composer Works (pemuatan halaman memindahkan fokus ke view; kembalikan sekali).
        const back = () => void (!sender.isDestroyed() && sender.focus());
        back();
        tab.view.webContents.once("dom-ready", back);
      }
      return snapshot(tab);
    },
    navigate(event, request) {
      const { tabId, url } = asRequest(request);
      const tab = owned(event, tabId);
      const href = parseBrowserUrl(url);
      tab.error = null;
      if (isExternalScheme(href)) void openExternalApp(tab, href);
      else void tab.view.webContents.loadURL(href).catch(() => undefined);
      return snapshot(tab);
    },
    back: (event, request) => (owned(event, asRequest(request).tabId).view.webContents.navigationHistory.goBack(), undefined),
    forward: (event, request) => (owned(event, asRequest(request).tabId).view.webContents.navigationHistory.goForward(), undefined),
    reload: (event, request) => (owned(event, asRequest(request).tabId).view.webContents.reload(), undefined),
    stop: (event, request) => (owned(event, asRequest(request).tabId).view.webContents.stop(), undefined),
    setBounds(event, request) {
      const { tabId, bounds } = asRequest(request);
      applyBounds(owned(event, tabId), validateBounds(bounds, event.sender.getZoomFactor?.()));
    },
    setVisible(event, request) {
      const { tabId, visible } = asRequest(request);
      if (typeof visible !== "boolean") throw new Error("visible harus boolean");
      const tab = owned(event, tabId);
      tab.visible = visible;
      tab.view.setVisible(visible);
    },
    close(event, request) {
      const tabId = validateTabId(asRequest(request).tabId);
      const tab = tabs.get(tabId);
      if (!tab) return;
      owned(event, tabId);
      destroy(tabId, tab);
    },
    state: (event, request) => snapshot(owned(event, asRequest(request).tabId)),

    // --- Alat halaman (menu ⋯, 34.7): semua lewat owned() = jendela Works terpercaya + pemilik tab ----------------------------------
    find(event, request) {
      const { tabId, text, forward, findNext } = asRequest(request);
      const tab = owned(event, tabId);
      if (typeof text !== "string" || text.length === 0 || text.length > MAX_FIND_LENGTH) throw new Error("teks cari tidak valid");
      tab.view.webContents.findInPage(text, { forward: forward !== false, findNext: findNext === true });
    },
    stopFind: (event, request) => (owned(event, asRequest(request).tabId).view.webContents.stopFindInPage("clearSelection"), undefined),
    zoom(event, request) {
      const { tabId, factor } = asRequest(request);
      const tab = owned(event, tabId);
      if (!Number.isFinite(factor)) throw new Error("zoom tidak valid");
      tab.zoom = Math.round(clamp(factor, MIN_ZOOM, MAX_ZOOM) * 100) / 100;
      tab.view.webContents.setZoomFactor(tab.zoom);
      push(tab, tabId);
      return tab.zoom;
    },
    viewport(event, request) {
      const { tabId, preset } = asRequest(request);
      const tab = owned(event, tabId);
      if (typeof preset !== "string" || !Object.hasOwn(VIEWPORTS, preset)) throw new Error("viewport tidak valid");
      tab.viewport = preset;
      applyViewport(tab);
      push(tab, tabId);
    },
    // Emulasi prefers-color-scheme butuh protokol DevTools (tidak ada API lain); emulasi hilang saat debugger dilepas, jadi tetap terpasang selama
    // mode bukan "system". Hanya satu perintah tetap yang pernah dikirim; argumen dari renderer hanya `mode` dari daftar tertutup.
    async appearance(event, request) {
      const { tabId, mode } = asRequest(request);
      const tab = owned(event, tabId);
      if (!APPEARANCES.includes(mode)) throw new Error("tampilan tidak valid");
      const dbg = tab.view.webContents.debugger;
      if (mode === "system") {
        if (dbg.isAttached()) dbg.detach();
      } else {
        if (!dbg.isAttached()) dbg.attach("1.3");
        await dbg.sendCommand("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: mode }] });
      }
      tab.appearance = mode;
      push(tab, tabId);
    },
    // --- Grab element & Draw (34.9): hanya IPC terpercaya dari jendela Works yang memulai; skrip berjalan di dunia terisolasi, tanpa jembatan IPC dari halaman -------
    grabStart(event, request) {
      const tab = owned(event, asRequest(request).tabId);
      const tabId = asRequest(request).tabId;
      const wc = tab.view.webContents;
      if (!isHttpUrl(wc.getURL())) throw new Error("tidak ada halaman web");
      const seq = (tab.grabSeq = (tab.grabSeq ?? 0) + 1);
      const done = (payload) => tab.grabSeq === seq && send(tab, "browser:grab", tabId, payload);
      void wc
        .executeJavaScriptInIsolatedWorld(GRAB_WORLD_ID, [{ code: GRAB_SCRIPT }])
        .then(async (raw) => {
          const picked = raw === null ? null : sanitizeGrabResult(raw);
          if (!picked) return done({ cancelled: true });
          let screenshot = null;
          if (tab.viewport === "responsive") {
            try {
              const z = tab.zoom;
              const rect = { x: Math.max(0, Math.round(picked.rect.x * z)), y: Math.max(0, Math.round(picked.rect.y * z)), width: Math.round(picked.rect.width * z), height: Math.round(picked.rect.height * z) };
              if (rect.width > 0 && rect.height > 0) screenshot = encodePng(await wc.capturePage(rect))?.dataUrl ?? null;
            } catch {
              screenshot = null; // lampiran tetap terkirim tanpa gambar
            }
          }
          const { rect: _rect, ...fields } = picked;
          done({ cancelled: false, kind: "grab", untrusted: true, source: "web", url: wc.getURL(), ...fields, screenshot });
        })
        .catch(() => done({ cancelled: true })); // navigasi/penutupan membatalkan skrip
    },
    grabCancel(event, request) {
      const tab = owned(event, asRequest(request).tabId);
      if (tab.view.webContents.isDestroyed()) return;
      tab.view.webContents.executeJavaScriptInIsolatedWorld(GRAB_WORLD_ID, [{ code: GRAB_CANCEL_SCRIPT }]).catch(() => undefined);
    },
    /** Draw: screenshot seluruh viewport halaman (PNG dalam batas ukuran). Skrip halaman tidak dijalankan. */
    async capture(event, request) {
      const tab = owned(event, asRequest(request).tabId);
      const wc = tab.view.webContents;
      if (!isHttpUrl(wc.getURL())) throw new Error("tidak ada halaman web");
      const image = encodePng(await wc.capturePage());
      if (!image) throw new Error("screenshot terlalu besar");
      return { kind: "draw", untrusted: true, source: "web", url: wc.getURL(), ...image };
    },
    /** 34.17b: cuplikan beku untuk pane saat pop up Works menutupi view. Hanya di memori renderer pemilik; null bila tak ada halaman/terlalu besar. */
    async freeze(event, request) {
      const wc = owned(event, asRequest(request).tabId).view.webContents;
      const url = wc.isDestroyed() ? "" : wc.getURL();
      if (!url || url === "about:blank" || !isAllowedTopLevelUrl(url)) return null; // 34.17a: skema bebas (file:, view-source:) boleh dibekukan; halaman awal/kosong tidak
      return encodePng(await wc.capturePage())?.dataUrl ?? null;
    },
    hardReload: (event, request) => (owned(event, asRequest(request).tabId).view.webContents.reloadIgnoringCache(), undefined),
    devtools: (event, request) => (openDevTools(owned(event, asRequest(request).tabId)), undefined),
    openExternal(event, request) {
      const tab = owned(event, asRequest(request).tabId);
      const current = tab.view.webContents.getURL();
      if (!isHttpUrl(current)) throw new Error("tidak ada halaman web"); // 34.17a: "buka di browser sistem" tetap http/https saja
      openExternal(parseBrowserUrl(current)); // URL diambil dari view (bukan dari renderer) dan divalidasi ulang
    },

    // --- Riwayat & hapus data (hanya jendela Works terpercaya, frame utama) ------------------------------------------------------------
    async history(event, request) {
      trusted(event);
      const { action, id, query } = asRequest(request);
      if (action === "list") return store.list(typeof query === "string" ? query : "");
      if (action === "remove") {
        if (typeof id !== "string" || id.length > 80) throw new Error("id tidak valid");
        await store.remove(id);
      } else if (action === "clear") await store.clear();
      else throw new Error("aksi tidak valid");
      return [];
    },
    /** Hanya partisi browser Works + partisi tab agen (`agentSession`) dan berkas milik Works; sesi/data Works lain tidak pernah disentuh. G-1: cookie/cache ikut ke partisi agen (tab agen ditutup dulu), bookmark impor lewat fungsi hapus 34.10. */
    async clearData(event, request) {
      trusted(event);
      const { history: h, cookies, cache, bookmarks } = asRequest(request);
      const flags = [h, cookies, cache, bookmarks];
      if (!flags.every((v) => v === undefined || typeof v === "boolean") || !flags.some(Boolean)) throw new Error("pilih data yang dihapus");
      if (h) await store.clear(); // termasuk riwayat hasil impor 34.14d
      if (cookies || cache) for (const [id, tab] of [...tabs]) if (tab.agent) destroy(id, tab); // lepas sewa + tutup tab agen sebelum datanya dihapus
      if (cookies) {
        await session.clearStorageData({ storages: CLEAR_STORAGES });
        await agentSession?.clearStorageData({ storages: CLEAR_STORAGES });
      }
      if (cache) {
        await session.clearCache();
        await agentSession?.clearCache();
      }
      if (bookmarks) await clearBookmarks(event);
      return { history: h === true, cookies: cookies === true, cache: cache === true, bookmarks: bookmarks === true };
    },

    // --- Unduhan: selalu dialog simpan, nama disanitasi, tidak pernah dibuka otomatis, Mark-of-the-Web ----------------------------------
    async handleDownload(item, wc) {
      const owner = [...tabs.values()].find((tab) => tab.view.webContents === wc)?.owner;
      const tmp = `${files.tempDir}/${randomUUID()}.part`;
      item.setSavePath(tmp); // tanpa dialog bawaan: berkas sementara di folder privat; pindah ke pilihan pengguna setelah dialog
      const hostUrl = item.getURLChain().at(-1) ?? item.getURL();
      const referrerUrl = wc.getURL();
      const name = sanitizeDownloadName(item.getFilename());
      const chosen = showSaveDialog({ title: "Save download", defaultPath: name, properties: ["showOverwriteConfirmation", "createDirectory"] });
      let target = null;
      const finished = new Promise((resolve) => item.once("done", (_e, state) => resolve(state)));
      const choice = await chosen;
      if (choice.canceled || !choice.filePath) {
        item.cancel();
        await finished;
        await files.remove(tmp);
        return;
      }
      target = choice.filePath;
      const state = await finished;
      if (state !== "completed") {
        await files.remove(tmp);
        return;
      }
      await files.move(tmp, target);
      try {
        await files.writeStream(`${target}:Zone.Identifier`, zoneIdentifierContent({ hostUrl, referrerUrl }));
      } catch (error) {
        log(`browser download MotW gagal: ${error?.code ?? "error"}`);
      }
      if (owner && !owner.isDestroyed()) owner.send("browser:download", { name: sanitizeDownloadName(target.split(/[\\/]/).pop()) });
      log(`browser download host=${safeHost(hostUrl)}`);
    },

    count: () => tabs.size,
    /** 36.10a: BUKAN IPC. Id tab dan PID renderer-nya, untuk atribusi panel resource. PID <= 0 = renderer mati. */
    processList: () =>
      [...tabs]
        .filter(([, tab]) => !tab.view.webContents.isDestroyed())
        .map(([id, tab]) => {
          const wc = tab.view.webContents;
          return { id, pid: wc.getOSProcessId(), busy: tab.agent === true || wc.isLoading() || wc.isCurrentlyAudible?.() === true };
        })
        .filter(({ pid }) => pid > 0),
    /** 36.10b: BUKAN IPC. Mematikan renderer tab (tab lain yang berbagi renderer ikut mati); `render-process-gone` menampilkan status crash.
     *  Bukan `forcefullyCrashRenderer()`: di Windows ia memblokir proses main ~10 detik menunggu crash dump. */
    stopProcess(tabId) {
      const wc = tabs.get(tabId)?.view.webContents;
      const pid = wc && !wc.isDestroyed() ? wc.getOSProcessId() : 0;
      if (!(pid > 0)) return false;
      try {
        killProcess(pid);
      } catch {
        return false; // sudah keluar sendiri
      }
      return true;
    },
    // 34.9b: BUKAN IPC (tidak ada di daftar `browser:*` main.mjs). Hanya kode proses main (API loopback agen) yang memanggil; peta `tabs` hanya berisi view tab browser.
    agentTarget(tabId) {
      const tab = tabs.get(tabId);
      // Hanya tab agen (partisi `persist:works-agent-tab`): tab pemilik tidak pernah bisa disewa API agen.
      return tab?.agent && !tab.view.webContents.isDestroyed() ? { wc: tab.view.webContents, appearance: tab.appearance } : null;
    },
    /** 34.9c: BUKAN IPC. Proses main membuat tab agen sendiri (partisi terpisah, dihitung dalam batas tab), lalu memberi tahu renderer pemilik agar menampilkannya. */
    openAgent({ tabId, url }) {
      const id = validateTabId(tabId);
      const href = parseBrowserUrl(url);
      if (shouldBlockRequest(href, blockedPorts())) throw new Error("URL tidak diizinkan");
      if (!agentSession) throw new Error("sesi agen tidak tersedia");
      if (tabs.has(id)) throw new Error("tab sudah ada");
      if (tabs.size >= max) throw new Error(`tab-limit:${max}`);
      const owner = agentOwner();
      const window = owner && !owner.isDestroyed() ? getWindow(owner) : null;
      if (!window) throw new Error("jendela tidak ditemukan");
      const view = newView(agentSession);
      const tab = { view, owner, window, visible: true, bounds: { x: 0, y: 0, width: 0, height: 0 }, error: null, zoom: 1, viewport: "responsive", appearance: "system", agent: true };
      tabs.set(id, tab);
      wireOwner(owner);
      guardNavigation(id, tab);
      window.contentView.addChildView(view);
      view.setBounds(tab.bounds); // renderer memberi ukuran sebenarnya lewat setBounds begitu tab tampil
      void view.webContents.loadURL(href).catch(() => undefined);
      const back = () => void (!owner.isDestroyed() && owner.focus());
      back();
      view.webContents.once("dom-ready", back);
      send(tab, "browser:agent-tab", id, snapshot(tab)); // hanya ke webContents jendela Works pemilik
      return id;
    },
    closeAgent(tabId) {
      const tab = tabs.get(tabId);
      if (!tab?.agent) return false;
      destroy(tabId, tab);
      return true;
    },
    /** 34.9d: BUKAN IPC. Status kendali tab agen ("running" | "paused" | "idle") hanya ke webContents jendela pemilik. */
    sendAgentControl(tabId, state) {
      const tab = tabs.get(tabId);
      if (tab?.agent) send(tab, "browser:agent-control", tabId, state);
    },
    /** 34.9d: pengendali (Stop/Continue) dipasang `createBrowserTabAgent`; hanya proses main yang memasang. */
    setAgentController(controller) {
      agentController = controller;
    },
    /** 34.9d IPC: pemilik menekan Stop di banner. Hanya jendela pemilik tab agen; melepas sewa di proses main. */
    agentStop(event, request) {
      const tab = owned(event, asRequest(request).tabId);
      if (!tab.agent) throw new Error("tab tidak ditemukan");
      return { stopped: agentController?.stop(request.tabId) === true };
    },
    /** 34.9d IPC: pemilik menekan Continue setelah jeda. */
    agentResume(event, request) {
      const tab = owned(event, asRequest(request).tabId);
      if (!tab.agent) throw new Error("tab tidak ditemukan");
      return { resumed: agentController?.resume(request.tabId) === true };
    },
    onTabClosed(listener) {
      closeListeners.add(listener);
      return () => closeListeners.delete(listener);
    },
    dispose() {
      for (const [id, tab] of [...tabs]) destroy(id, tab);
    },
  };
  return api;
}
