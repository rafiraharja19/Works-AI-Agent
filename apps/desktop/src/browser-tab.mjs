// Tab browser Works (Fase 34.6, ADR docs/ARCHITECTURE.md 15.1.B E-4/E-6/E-7, 15.3 butir 3). Halaman web TIDAK TEPERCAYA hidup di `WebContentsView`
// terisolasi: partisi persisten terpisah, sandbox, tanpa preload (jadi tanpa `window.works`), tanpa Node, hanya http/https, tanpa izin perangkat,
// tanpa akses ke port backend/hook Works. Renderer Works hanya memberi id tab, URL (divalidasi ulang di sini) dan bounds. Isi halaman, judul
// penuh, query, dan path TIDAK PERNAH dicatat atau dikirim ke DB/agent. Dependensi diinjeksi agar bisa diuji tanpa Electron.
import { randomUUID } from "node:crypto";

export const BROWSER_PARTITION = "persist:works-browser";
export const MAX_BROWSER_TABS = 8;
export const MAX_URL_LENGTH = 2048;
export const MAX_TITLE_LENGTH = 200;
export const MAX_HISTORY = 500;

const TAB_ID = /^[A-Za-z0-9_-]{1,80}$/;
const LOOPBACK = /^(localhost|.*\.localhost|0\.0\.0\.0|\[?::1?\]?|127(\.\d{1,3}){3})$/i;

// --- URL ---------------------------------------------------------------------------------------------------------------------------

/** URL tingkat atas yang boleh dimuat: hanya http/https, tanpa kredensial, panjang terbatas. Melempar bila tidak. */
export function parseBrowserUrl(raw) {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > MAX_URL_LENGTH) throw new Error("URL tidak valid");
  let url;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("URL tidak valid");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("skema tidak diizinkan");
  if (url.username || url.password) throw new Error("URL dengan kredensial tidak diizinkan");
  if (!url.hostname) throw new Error("URL tidak valid");
  return url.href;
}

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
 * Keputusan `onBeforeRequest` untuk partisi browser. Skema subresource: http/https/ws/wss/data/blob saja (file:, app:, chrome:, ftp: dll ditolak).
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
  if (url.protocol === "data:" || url.protocol === "blob:") return false;
  if (!["http:", "https:", "ws:", "wss:"].includes(url.protocol)) return true;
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
  if (input.shift) return key === "a";
  return ["w", "\\", ";", "/", "b", "n", "k", ",", "1", "2", "3", "4"].includes(key);
}

// --- Validasi argumen IPC ----------------------------------------------------------------------------------------------------------

const validateTabId = (id) => {
  if (typeof id !== "string" || !TAB_ID.test(id)) throw new Error("id tab tidak valid");
  return id;
};
const asRequest = (request) => {
  if (!request || typeof request !== "object" || Array.isArray(request)) throw new Error("permintaan tidak valid");
  return request;
};
export function validateBounds(bounds) {
  if (!bounds || typeof bounds !== "object") throw new Error("bounds tidak valid");
  const out = {};
  for (const key of ["x", "y", "width", "height"]) {
    const value = bounds[key];
    if (!Number.isFinite(value) || value < -1 || value > 20000) throw new Error("bounds tidak valid");
    out[key] = Math.max(0, Math.round(value));
  }
  return out;
}

// --- Sesi partisi ------------------------------------------------------------------------------------------------------------------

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
 * @param {(sender: any) => any} deps.getWindow  BrowserWindow pemilik `sender`
 * @param {(event: any) => void} deps.assertTrusted  melempar bila bukan jendela Works
 * @param {(url: string) => void} deps.openExternal  browser sistem (hanya http/https yang sudah divalidasi)
 * @param {(options: object) => Promise<{canceled: boolean, filePath?: string}>} deps.showSaveDialog
 * @param {object} deps.files  { tempDir, move(from,to), remove(path), writeStream(path,content) }
 */
export function createBrowserTabs({ WebContentsView, getWindow, assertTrusted, openExternal, showSaveDialog, files, log = () => {}, session, max = MAX_BROWSER_TABS }) {
  const tabs = new Map(); // tabId -> { view, owner, window, visible, state }
  const history = []; // disiapkan untuk 34.7: maks MAX_HISTORY, hanya di memori proses main (bukan SQLite/log/agent)
  const wiredOwners = new WeakSet();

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
    };
  };
  const push = (tab, tabId) => send(tab, "browser:state", tabId, snapshot(tab));

  const remember = (url) => {
    const safe = httpOnly(url);
    if (!safe) return;
    history.push({ url: safe, at: Date.now() });
    if (history.length > MAX_HISTORY) history.splice(0, history.length - MAX_HISTORY);
  };

  const destroy = (tabId, tab) => {
    if (tabs.get(tabId) === tab) tabs.delete(tabId);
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

  const guardNavigation = (tabId, tab) => {
    const wc = tab.view.webContents;
    const check = (event, url) => {
      if (!isAllowedTopLevelUrl(url)) {
        event.preventDefault();
        tab.error = "blocked-scheme";
        push(tab, tabId);
      }
    };
    wc.on("will-navigate", (event, url) => check(event, url));
    wc.on("will-redirect", (event, url) => check(event, url));
    wc.on("will-frame-navigate", (event) => {
      if (event.isMainFrame) return;
      if (!/^(https?:|about:blank$|data:|blob:)/i.test(event.url)) event.preventDefault();
    });
    wc.on("will-attach-webview", (event) => event.preventDefault());
    wc.setWindowOpenHandler(({ url }) => {
      if (isAllowedTopLevelUrl(url)) send(tab, "browser:popup", tabId, parseBrowserUrl(url)); // tab browser baru milik Works; tidak ada BrowserWindow
      return { action: "deny" };
    });
    wc.on("before-input-event", (event, input) => {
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
          remember(wc.getURL());
          log(`browser tab ${tabId} host=${safeHost(wc.getURL())}`);
        }
        push(tab, tabId);
      });
    }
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
  };

  const api = {
    /** Buka tab baru (atau muat ulang URL di tab yang sudah ada milik pemilik yang sama). */
    open(event, request) {
      const sender = trusted(event);
      const { tabId, url, bounds } = asRequest(request);
      const id = validateTabId(tabId);
      const href = parseBrowserUrl(url);
      const rect = validateBounds(bounds);
      let tab = tabs.get(id);
      if (tab && tab.owner !== sender) throw new Error("tab tidak ditemukan");
      if (!tab) {
        if (tabs.size >= max) throw new Error(`tab-limit:${max}`);
        const window = getWindow(sender);
        if (!window) throw new Error("jendela tidak ditemukan");
        const view = new WebContentsView({
          webPreferences: { session, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, devTools: false, spellcheck: false, nodeIntegrationInSubFrames: false, webSecurity: true, allowRunningInsecureContent: false },
        });
        tab = { view, owner: sender, window, visible: true, bounds: rect, error: null };
        tabs.set(id, tab);
        wireOwner(sender);
        guardNavigation(id, tab);
        window.contentView.addChildView(view);
      }
      applyBounds(tab, rect);
      tab.view.setVisible(true);
      tab.visible = true;
      tab.error = null;
      void tab.view.webContents.loadURL(href).catch(() => undefined); // galat muat dilaporkan lewat did-fail-load
      return snapshot(tab);
    },
    navigate(event, request) {
      const { tabId, url } = asRequest(request);
      const tab = owned(event, tabId);
      const href = parseBrowserUrl(url);
      tab.error = null;
      void tab.view.webContents.loadURL(href).catch(() => undefined);
      return snapshot(tab);
    },
    back: (event, request) => (owned(event, asRequest(request).tabId).view.webContents.navigationHistory.goBack(), undefined),
    forward: (event, request) => (owned(event, asRequest(request).tabId).view.webContents.navigationHistory.goForward(), undefined),
    reload: (event, request) => (owned(event, asRequest(request).tabId).view.webContents.reload(), undefined),
    stop: (event, request) => (owned(event, asRequest(request).tabId).view.webContents.stop(), undefined),
    setBounds(event, request) {
      const { tabId, bounds } = asRequest(request);
      applyBounds(owned(event, tabId), validateBounds(bounds));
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
    history: () => history.map((entry) => ({ ...entry })),
    dispose() {
      for (const [id, tab] of [...tabs]) destroy(id, tab);
    },
  };
  return api;
}
