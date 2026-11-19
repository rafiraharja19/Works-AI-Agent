/** Menu tray Works: Open Works, [Waiting for You (N)], Close Window, [Check for Updates…], [Pause Automations (butir bercentang, 22.6-b, K-V5)], Quit. Jeda per tugas tetap di halaman Tasks. */

/** @param {{ windowVisible: boolean, waitingCount?: number, paused?: boolean, onTogglePause?: () => void, onOpen: () => void, onClose: () => void, onQuit: () => void, onOpenActivity?: () => void, onCheckUpdates?: () => void }} options */
export function trayMenuTemplate({ windowVisible, waitingCount = 0, paused = false, onTogglePause, onOpen, onClose, onQuit, onOpenActivity, onCheckUpdates }) {
  const waiting = Number.isInteger(waitingCount) && waitingCount > 0 && onOpenActivity;
  return [
    { label: "Open Works", click: onOpen },
    ...(waiting ? [{ label: `Waiting for You (${waitingCount})`, click: onOpenActivity }] : []),
    { label: "Close Window", enabled: windowVisible, click: onClose },
    ...(onCheckUpdates ? [{ label: "Check for Updates…", click: onCheckUpdates }] : []),
    { type: "separator" },
    ...(onTogglePause ? [{ label: "Pause Automations", type: "checkbox", checked: paused === true, click: onTogglePause }, { type: "separator" }] : []),
    { label: "Quit", click: onQuit },
  ];
}
