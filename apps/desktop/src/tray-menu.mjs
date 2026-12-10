/**
 * Menu tray Works (31.5, Usulan A): baris status (tak bisa diklik), Open Works, [Waiting for You (M)], pemisah,
 * [Pause Automations + info], [Remote access: on/off], pemisah, Close Window, [Check for Updates…], pemisah, Quit.
 * Label hanya berisi teks tetap dan angka; teks dari data pengguna (nama tugas, dsb.) tidak pernah masuk.
 */

const count = (value) => (Number.isInteger(value) && value > 0 ? value : 0);

/** @param {number} running @param {number} waiting */
export function trayStatusLabel(running, waiting) {
  const parts = [...(running > 0 ? [`${running} running`] : []), ...(waiting > 0 ? [`${waiting} waiting`] : [])];
  return parts.length ? `Works: ${parts.join(" · ")}` : "Works: idle";
}

/** @param {{ windowVisible: boolean, runningCount?: number, waitingCount?: number, paused?: boolean, remoteOn?: boolean, onOpenRemote?: () => void, onTogglePause?: () => void, onOpen: () => void, onClose: () => void, onQuit: () => void, onOpenActivity?: () => void, onCheckUpdates?: () => void }} options */
export function trayMenuTemplate({ windowVisible, runningCount = 0, waitingCount = 0, paused = false, remoteOn, onOpenRemote, onTogglePause, onOpen, onClose, onQuit, onOpenActivity, onCheckUpdates }) {
  const running = count(runningCount);
  const waiting = count(waitingCount);
  return [
    { label: trayStatusLabel(running, waiting), enabled: false },
    { label: "Open Works", click: onOpen },
    ...(waiting > 0 && onOpenActivity ? [{ label: `Waiting for You (${waiting})`, click: onOpenActivity }] : []),
    { type: "separator" },
    ...(onTogglePause
      ? [{ label: "Pause Automations", type: "checkbox", checked: paused === true, click: onTogglePause }, { label: `Automations: ${paused === true ? "paused" : "active"}`, enabled: false }]
      : []),
    // Status remote tak diketahui (bukan boolean) = baris disembunyikan, tidak ditebak.
    ...(typeof remoteOn === "boolean" ? [{ label: `Remote access: ${remoteOn ? "on" : "off"}`, ...(onOpenRemote ? { click: onOpenRemote } : { enabled: false }) }] : []),
    { type: "separator" },
    { label: "Close Window", enabled: windowVisible, click: onClose },
    ...(onCheckUpdates ? [{ label: "Check for Updates…", click: onCheckUpdates }] : []),
    { type: "separator" },
    { label: "Quit", click: onQuit },
  ];
}
