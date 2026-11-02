"use strict";
// Preload (sandbox + contextIsolation): satu-satunya jembatan renderer <-> proses utama. Renderer hanya menerima alamat backend
// dan token sesi (acak, per proses) serta beberapa perintah sempit; tidak ada Node, tidak ada API key.

const { contextBridge, ipcRenderer } = require("electron");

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
    quit: () => ipcRenderer.invoke("desktop:quit"),
    testNotification: () => ipcRenderer.invoke("desktop:test-notification"),
    openFolder: (which) => ipcRenderer.invoke("desktop:open-folder", which),
    openEnvironmentFolder: () => ipcRenderer.invoke("desktop:open-environment-folder"),
    openTerminal: () => ipcRenderer.invoke("desktop:open-terminal"),
    restartBackend: () => ipcRenderer.invoke("desktop:restart-backend"),
    checkUpdates: () => ipcRenderer.invoke("desktop:check-updates"),
    // Perintah dari menu aplikasi (new-chat, settings, toggle-sidebar); mengembalikan fungsi untuk berhenti mendengarkan.
    onCommand: (listener) => {
      const handler = (_event, command) => listener(command);
      ipcRenderer.on("desktop:command", handler);
      return () => ipcRenderer.removeListener("desktop:command", handler);
    },
  },
});
