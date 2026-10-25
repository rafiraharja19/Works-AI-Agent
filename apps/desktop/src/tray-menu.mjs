/** Menu tray Works: Open Works, [Waiting for you (N)], Close window, [Check for updates…], Quit (keputusan pemilik; tanpa "Pause scheduled tasks": jeda ada per tugas di halaman Tasks). */

/** @param {{ windowVisible: boolean, waitingCount?: number, onOpen: () => void, onClose: () => void, onQuit: () => void, onOpenActivity?: () => void, onCheckUpdates?: () => void }} options */
export function trayMenuTemplate({ windowVisible, waitingCount = 0, onOpen, onClose, onQuit, onOpenActivity, onCheckUpdates }) {
  const waiting = Number.isInteger(waitingCount) && waitingCount > 0 && onOpenActivity;
  return [
    { label: "Open Works", click: onOpen },
    ...(waiting ? [{ label: `Waiting for you (${waitingCount})`, click: onOpenActivity }] : []),
    { label: "Close window", enabled: windowVisible, click: onClose },
    ...(onCheckUpdates ? [{ label: "Check for updates…", click: onCheckUpdates }] : []),
    { type: "separator" },
    { label: "Quit", click: onQuit },
  ];
}
