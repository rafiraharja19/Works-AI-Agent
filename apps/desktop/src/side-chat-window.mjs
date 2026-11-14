// Jendela OS untuk side chat (14b-L L1.6). Satu-satunya data dari renderer adalah id tab yang divalidasi formatnya di sini;
// tidak ada URL, jalur, atau teks pesan yang lewat. Dependensi diinjeksi agar bisa diuji tanpa Electron.

const TAB_ID = /^[A-Za-z0-9_-]{1,64}$/; // UUID atau cadangan `<ms>-<acak>` dari store side chat

export function validateTabId(value) {
  if (typeof value !== "string" || !TAB_ID.test(value)) throw new Error("id tab tidak valid");
  return value;
}

/**
 * @param {object} deps
 * @param {(tabId: string) => import("electron").BrowserWindow} deps.createWindow  membuat jendela tepercaya yang memuat rute `side-chat-window`
 * @param {() => import("electron").BrowserWindow | null} deps.getMain  jendela utama (untuk memberi tahu tab kembali ke panel)
 */
export function createSideChatWindows({ createWindow, getMain }) {
  const windows = new Map(); // tabId -> jendela

  const notifyMain = (channel, tabId) => {
    const main = getMain();
    if (main && !main.isDestroyed()) main.webContents.send(channel, tabId);
  };
  const tabOf = (window) => [...windows].find(([, candidate]) => candidate === window)?.[0] ?? null;

  return {
    /** Buka jendela untuk tab; bila sudah ada, fokuskan (tidak pernah dua jendela untuk satu tab). */
    open(tabIdValue) {
      const tabId = validateTabId(tabIdValue);
      const existing = windows.get(tabId);
      if (existing && !existing.isDestroyed()) {
        if (existing.isMinimized()) existing.restore();
        existing.focus();
        return true;
      }
      const window = createWindow(tabId);
      windows.set(tabId, window);
      window.on("closed", () => {
        if (windows.get(tabId) !== window) return; // sudah dikembalikan lewat sendToMain
        windows.delete(tabId);
        notifyMain("side-chat:window-closed", tabId); // tab kembali ke panel
      });
      return true;
    },
    /** Selalu-di-atas hanya untuk jendela side chat milik pengirim; pengirim lain (jendela utama) ditolak. */
    setOnTop(senderWindow, onTop) {
      if (typeof onTop !== "boolean") throw new Error("argumen harus boolean");
      if (!tabOf(senderWindow)) throw new Error("bukan jendela side chat");
      senderWindow.setAlwaysOnTop(onTop);
      return onTop;
    },
    /** "Kembali ke chat utama": jendela pengirim ditutup, jendela utama diminta mengaktifkan tab itu di panel. */
    sendToMain(senderWindow) {
      const tabId = tabOf(senderWindow);
      if (!tabId) throw new Error("bukan jendela side chat");
      const main = getMain();
      if (main && !main.isDestroyed()) {
        if (!main.isVisible()) main.show();
        if (main.isMinimized()) main.restore();
        main.focus();
      }
      notifyMain("side-chat:returned-to-main", tabId);
      windows.delete(tabId); // sudah dikembalikan: penutupan di bawah tidak memicu `window-closed` kedua
      senderWindow.close();
      return true;
    },
    isSideChatWindow: (window) => tabOf(window) !== null,
    closeAll() {
      for (const window of windows.values()) if (!window.isDestroyed()) window.destroy();
      windows.clear();
    },
  };
}
