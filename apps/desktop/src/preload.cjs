"use strict";
// Preload (sandbox + contextIsolation): satu-satunya jembatan renderer <-> proses utama. Renderer hanya menerima alamat backend
// dan token sesi (acak, per proses) serta beberapa perintah sempit; tidak ada Node, tidak ada API key.

const { contextBridge, ipcRenderer } = require("electron");

const subscribe = (channel, listener) => {
  // Argumen kedua (teks untuk composer, hanya dari "Send to main chat") diteruskan bila string.
  const handler = (_event, tabId, text) => listener(String(tabId), typeof text === "string" ? text : undefined);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

const connection = ipcRenderer.sendSync("works:connection");

contextBridge.exposeInMainWorld("works", {
  apiBase: connection.apiBase,
  token: connection.token,
  desktop: {
    version: connection.version,
    platform: connection.platform,
    getSettings: () => ipcRenderer.invoke("desktop:get-settings"),
    setSettings: (patch) => ipcRenderer.invoke("desktop:set-settings", patch),
    getTheme: () => ipcRenderer.invoke("desktop:get-theme"),
    setTheme: (choice) => ipcRenderer.invoke("desktop:set-theme", choice),
    setTitleBarDim: (dim) => ipcRenderer.invoke("desktop:set-title-bar-dim", dim),
    // Zoom UI (36.0d): satu angka level (-3..5); proses utama memvalidasi ulang.
    getZoom: () => ipcRenderer.invoke("desktop:get-zoom"),
    setZoom: (level) => ipcRenderer.invoke("desktop:set-zoom", level),
    onZoomChanged: (listener) => {
      const handler = (_event, level) => listener(Number(level));
      ipcRenderer.on("desktop:zoom-changed", handler);
      return () => ipcRenderer.removeListener("desktop:zoom-changed", handler);
    },
    // Daftar nama keluarga font OS (Fase 28.3): tanpa argumen, proses utama hanya mengembalikan nama keluarga aman.
    listSystemFonts: () => ipcRenderer.invoke("desktop:list-system-fonts"),
    quit: () => ipcRenderer.invoke("desktop:quit"),
    notify: (request) => ipcRenderer.invoke("desktop:notify", request),
    testNotification: () => ipcRenderer.invoke("desktop:test-notification"),
    openFolder: (which) => ipcRenderer.invoke("desktop:open-folder", which),
    openFile: (path, conversationId) => ipcRenderer.invoke("desktop:open-file", path, conversationId),
    openTerminal: (path) => ipcRenderer.invoke("desktop:open-terminal", path),
    // Tambah folder izin / folder kerja / pindah worktree: proses utama menampilkan dialog Windows dan memanggil backend sendiri.
    grantFolder: (request) => ipcRenderer.invoke("desktop:grant-folder", request),
    // Kartu akses di luar folder: dialog Windows dulu, jawaban kartunya baru dikirim sesudah `ok`.
    approveCard: (request) => ipcRenderer.invoke("desktop:approve-card", request),
    // Pratinjau berkas (34.18a). Proses utama memeriksa izin pada setiap pembacaan; `pick` tanpa argumen (izin hanya dari dialog sistem).
    files: {
      read: (path, conversationId) => ipcRenderer.invoke("file:read", path, conversationId),
      watch: (path, conversationId) => ipcRenderer.invoke("file:watch", path, conversationId),
      unwatch: (id) => ipcRenderer.invoke("file:unwatch", id),
      pick: () => ipcRenderer.invoke("file:pick"),
      revoke: (path) => ipcRenderer.invoke("file:revoke", path),
      // Simpan (34.19c): hanya `edit` menerima jalur; yang lain memakai id izin tulis darinya.
      edit: (path, conversationId) => ipcRenderer.invoke("file:edit", path, conversationId),
      save: (id, data, baseHash, options) => ipcRenderer.invoke("file:save", id, data, baseHash, options),
      saveCopy: (id, data) => ipcRenderer.invoke("file:save-copy", id, data),
      versions: (id) => ipcRenderer.invoke("file:versions", id),
      restore: (id, versionId, baseHash) => ipcRenderer.invoke("file:restore", id, versionId, baseHash),
      onChanged: (listener) => {
        const handler = (_event, id) => listener(Number(id));
        ipcRenderer.on("file:changed", handler);
        return () => ipcRenderer.removeListener("file:changed", handler);
      },
    },
    openLmStudio: () => ipcRenderer.invoke("local-app:open-lm-studio"),
    pickFolder: (defaultPath) => ipcRenderer.invoke("desktop:pick-folder", defaultPath),
    pickFile: (filter, defaultPath) => ipcRenderer.invoke("desktop:pick-file", filter, defaultPath),
    restartBackend: () => ipcRenderer.invoke("desktop:restart-backend"),
    checkUpdates: () => ipcRenderer.invoke("desktop:check-updates"),
    // Status pembaruan (hanya baca; tanpa argumen): keadaan sekarang + push tiap perubahan. "Restart and install" hanya jalan bila unduhan selesai.
    getUpdateStatus: () => ipcRenderer.invoke("desktop:update-status"),
    installUpdate: () => ipcRenderer.invoke("desktop:install-update"),
    onUpdateStatus: (listener) => {
      const handler = (_event, status) => listener(status);
      ipcRenderer.on("desktop:update-status", handler);
      return () => ipcRenderer.removeListener("desktop:update-status", handler);
    },
    // Ekspor PDF (L3.15b): hanya { html, filename }; jalur tujuan dipilih pengguna di dialog simpan sistem. Hasil { saved }.
    exportPdf: (request) => ipcRenderer.invoke("export:pdf", request),
    // Jendela OS side chat (L1.6): argumen hanya id tab / boolean; proses utama memvalidasi ulang.
    openSideChatWindow: (tabId) => ipcRenderer.invoke("side-chat:open-window", tabId),
    setSideChatOnTop: (onTop) => ipcRenderer.invoke("side-chat:set-on-top", onTop),
    // Jendela utama: tab kembali ke panel (jendela ditutup / "kembali ke chat utama"); listener hanya menerima id tab.
    onSideChatWindowClosed: (listener) => subscribe("side-chat:window-closed", listener),
    // Terminal PTY (34.4): argumen hanya id shell dari daftar tetap, cwd, ukuran, dan teks input; proses utama memvalidasi ulang dan memeriksa kepemilikan sesi.
    // Aplikasi lokal (34.7b): hanya boolean setelan dan id entri yang dikeluarkan proses main; tidak ada PID/port/jalur dari renderer.
    bookmarks: Object.fromEntries(["pick", "commit", "cancel", "list", "remove", "profiles", "pickProfile"].map((name) => [name, (request) => ipcRenderer.invoke(`bookmarks:${name}`, request)])),
    historyImport: Object.fromEntries(["commit", "cancel", "status", "remove", "profiles", "pickProfile"].map((name) => [name, (request) => ipcRenderer.invoke(`historyImport:${name}`, request)])),
    cookies: Object.fromEntries(["pick", "commit", "cancel", "status", "remove", "profiles", "pickProfile"].map((name) => [name, (request) => ipcRenderer.invoke(`cookies:${name}`, request)])),
    localApps: {
      setEnabled: (value) => ipcRenderer.invoke("localApps:setEnabled", value),
      list: () => ipcRenderer.invoke("localApps:list"),
      stop: (id) => ipcRenderer.invoke("localApps:stop", id),
    },
    terminal: {
      shells: () => ipcRenderer.invoke("terminal:shells"),
      agents: (refresh) => ipcRenderer.invoke("terminal:agents", refresh === true),
      open: (request) => ipcRenderer.invoke("terminal:open", request),
      write: (id, data) => ipcRenderer.invoke("terminal:write", id, data),
      resize: (id, cols, rows) => ipcRenderer.invoke("terminal:resize", id, cols, rows),
      flow: (id, paused) => ipcRenderer.invoke("terminal:flow", id, paused),
      kill: (id) => ipcRenderer.invoke("terminal:kill", id),
      // Run code block (34.11): prepare tidak menjalankan apa pun; start hanya setelah Allow di kartu; deny tidak menjalankan apa pun.
      runPrepare: (request) => ipcRenderer.invoke("terminal:run-prepare", request),
      runStart: (request) => ipcRenderer.invoke("terminal:run-start", request),
      runDeny: (token) => ipcRenderer.invoke("terminal:run-deny", token),
      onData: (listener) => {
        const handler = (_event, id, data) => listener(String(id), String(data));
        ipcRenderer.on("terminal:data", handler);
        return () => ipcRenderer.removeListener("terminal:data", handler);
      },
      onExit: (listener) => {
        const handler = (_event, id, exitCode, signal) => listener(String(id), exitCode, signal);
        ipcRenderer.on("terminal:exit", handler);
        return () => ipcRenderer.removeListener("terminal:exit", handler);
      },
      // Status agent per pane (34.5b): hanya id, status dari set tetap, dan sumber; tanpa isi hook/terminal.
      onAgentStatus: (listener) => {
        const handler = (_event, id, status, source) => listener(String(id), String(status), source === null ? null : String(source));
        ipcRenderer.on("terminal:agent-status", handler);
        return () => ipcRenderer.removeListener("terminal:agent-status", handler);
      },
    },
    // Tab browser (34.6): hanya kontrol tab milik jendela Works (id tab, URL, bounds, boolean). Halaman web TIDAK punya jembatan ini (tanpa preload di view).
    browser: {
      ...Object.fromEntries(["open", "navigate", "back", "forward", "reload", "stop", "setBounds", "setVisible", "close", "state", "find", "stopFind", "zoom", "viewport", "appearance", "hardReload", "devtools", "openExternal", "history", "clearData", "check", "grabStart", "grabCancel", "capture", "freeze", "agentStop", "agentResume"].map((name) => [name, (request) => ipcRenderer.invoke(`browser:${name}`, request)])),
      onState: (listener) => {
        const handler = (_event, id, snapshot) => listener(String(id), snapshot);
        ipcRenderer.on("browser:state", handler);
        return () => ipcRenderer.removeListener("browser:state", handler);
      },
      onFind: (listener) => {
        const handler = (_event, id, result) => listener(String(id), { active: Number(result?.active) || 0, matches: Number(result?.matches) || 0 });
        ipcRenderer.on("browser:find", handler);
        return () => ipcRenderer.removeListener("browser:find", handler);
      },
      onGrab: (listener) => {
        const handler = (_event, id, payload) => listener(String(id), payload);
        ipcRenderer.on("browser:grab", handler);
        return () => ipcRenderer.removeListener("browser:grab", handler);
      },
      onPopup: (listener) => {
        const handler = (_event, id, url) => listener(String(id), String(url));
        ipcRenderer.on("browser:popup", handler);
        return () => ipcRenderer.removeListener("browser:popup", handler);
      },
      onNav: (listener) => {
        const handler = (_event, id, direction) => {
          if (direction === "back" || direction === "forward") listener(id === null ? null : String(id), direction);
        };
        ipcRenderer.on("browser:nav", handler);
        return () => ipcRenderer.removeListener("browser:nav", handler);
      },
      onAgentTab: (listener) => {
        const handler = (_event, id, state) => listener(String(id), state);
        ipcRenderer.on("browser:agent-tab", handler);
        return () => ipcRenderer.removeListener("browser:agent-tab", handler);
      },
      onAgentControl: (listener) => {
        const handler = (_event, id, state) => listener(String(id), String(state));
        ipcRenderer.on("browser:agent-control", handler);
        return () => ipcRenderer.removeListener("browser:agent-control", handler);
      },
      onDownload: (listener) => {
        const handler = (_event, info) => listener({ name: String(info?.name ?? "") });
        ipcRenderer.on("browser:download", handler);
        return () => ipcRenderer.removeListener("browser:download", handler);
      },
    },
    // Perintah dari menu aplikasi (new-chat, settings, toggle-sidebar); mengembalikan fungsi untuk berhenti mendengarkan.
    onCommand: (listener) => {
      const handler = (_event, command) => listener(command);
      ipcRenderer.on("desktop:command", handler);
      return () => ipcRenderer.removeListener("desktop:command", handler);
    },
  },
});
