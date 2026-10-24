/**
 * Menu aplikasi Works (14.4-a): berbasis `role` bila ada; perintah khusus dikirim ke UI lewat `send(command)` (IPC `desktop:command`).
 * Accelerator perintah khusus hanya ditampilkan (`registerAccelerator: false`): tombolnya ditangani registry shortcut UI (hooks/use-shortcut.ts),
 * jadi satu penekanan tidak pernah menjalankan perintah dua kali.
 */

export const MENU_COMMANDS = Object.freeze(["new-chat", "settings", "toggle-sidebar"]);

/**
 * @param {{ isPackaged: boolean, platform?: string, send: (command: string) => void, onAbout?: () => void, onCheckUpdates?: () => void, onClose?: () => void }} options
 */
export function appMenuTemplate({ isPackaged, platform = process.platform, send, onAbout, onCheckUpdates, onClose }) {
  const view = [
    { label: "Toggle Sidebar", accelerator: "CommandOrControl+\\", registerAccelerator: false, click: () => send("toggle-sidebar") },
    { type: "separator" },
    { role: "resetZoom", label: "Actual Size" },
    { role: "zoomIn", label: "Zoom In" },
    { role: "zoomOut", label: "Zoom Out" },
    { type: "separator" },
    { role: "togglefullscreen", label: "Full Screen" },
    // Alat pengembang hanya saat pengembangan: build terpaket tidak menawarkannya.
    ...(isPackaged ? [] : [{ type: "separator" }, { role: "toggleDevTools" }]),
  ];
  return [
    {
      label: "File",
      submenu: [
        { label: "New Chat", accelerator: "CommandOrControl+N", registerAccelerator: false, click: () => send("new-chat") },
        { label: "Settings", accelerator: "CommandOrControl+,", registerAccelerator: false, click: () => send("settings") },
        { type: "separator" },
        onClose ? { label: "Close Window", accelerator: "CommandOrControl+W", click: onClose } : { role: "close", label: "Close Window" },
      ],
    },
    { label: "Edit", submenu: [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }] },
    { label: "View", submenu: view },
    { label: "Window", submenu: [{ role: "minimize" }, ...(platform === "darwin" ? [{ role: "zoom" }] : [])] },
    {
      label: "Help",
      submenu: [
        ...(onAbout ? [{ label: "About Works", click: onAbout }] : []),
        ...(onCheckUpdates ? [{ label: "Check for Updates…", click: onCheckUpdates }] : []),
      ],
    },
  ];
}
