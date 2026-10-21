/** Menu tray Works: Open Works, Close window, Quit (keputusan pemilik; tanpa "Pause scheduled tasks": jeda ada per tugas di halaman Tasks). */

/** @param {{ windowVisible: boolean, onOpen: () => void, onClose: () => void, onQuit: () => void }} options */
export function trayMenuTemplate({ windowVisible, onOpen, onClose, onQuit }) {
  return [
    { label: "Open Works", click: onOpen },
    { label: "Close window", enabled: windowVisible, click: onClose },
    { type: "separator" },
    { label: "Quit", click: onQuit },
  ];
}
