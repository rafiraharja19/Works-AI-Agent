/** Menu tray Works: Open Works, Close window, [Check for updates…], Quit (keputusan pemilik; tanpa "Pause scheduled tasks": jeda ada per tugas di halaman Tasks). */

/** @param {{ windowVisible: boolean, onOpen: () => void, onClose: () => void, onQuit: () => void }} options */
export function trayMenuTemplate({ windowVisible, onOpen, onClose, onQuit, onCheckUpdates }) {
  return [
    { label: "Open Works", click: onOpen },
    { label: "Close window", enabled: windowVisible, click: onClose },
    ...(onCheckUpdates ? [{ label: "Check for updates…", click: onCheckUpdates }] : []),
    { type: "separator" },
    { label: "Quit", click: onQuit },
  ];
}
