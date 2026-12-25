import { readFileSync } from "node:fs";

/** Registri perintah bersama dengan UI (apps/ui/src/lib/desktop-commands.ts): satu sumber untuk kombinasi tombol dan menu. */
export const APP_COMMANDS = Object.freeze(JSON.parse(readFileSync(new URL("./app-commands.json", import.meta.url), "utf8")));

/** "mod+b" → "CommandOrControl+B"; "mod+\\" → "CommandOrControl+\\"; huruf tunggal dibesarkan. */
export const toAccelerator = (combo) => combo.replace(/^mod\+(.)$/, (_, key) => `CommandOrControl+${key.toUpperCase()}`);

/**
 * Menu aplikasi Works (14.4-a): berbasis `role` bila ada; perintah khusus dikirim ke UI lewat `send(command)` (IPC `desktop:command`).
 * Accelerator perintah khusus hanya ditampilkan (`registerAccelerator: false`): tombolnya ditangani registry shortcut UI (hooks/use-shortcut.ts),
 * jadi satu penekanan tidak pernah menjalankan perintah dua kali.
 */

export const MENU_COMMANDS = Object.freeze(APP_COMMANDS.filter((entry) => entry.menu).map((entry) => entry.command));

/**
 * @param {{ isPackaged: boolean, platform?: string, send: (command: string) => void, onAbout?: () => void, onCheckUpdates?: () => void, onClose?: () => void, onZoom?: (direction: -1 | 0 | 1) => void }} options
 */
export function appMenuTemplate({ isPackaged, platform = process.platform, send, onAbout, onCheckUpdates, onClose, onZoom }) {
  const commandItems = (menu) =>
    APP_COMMANDS.filter((entry) => entry.menu === menu).map((entry) => ({ label: entry.label, accelerator: toAccelerator(entry.combo), registerAccelerator: false, click: () => send(entry.command) }));
  // Zoom UI (36.0d): bukan role Electron, agar level disimpan. Item tersembunyi = tombol `=` dan numpad.
  const zoomItem = (label, accelerator, direction, visible = true) => ({ label, accelerator, visible, click: () => onZoom?.(direction) });
  const view = [
    ...commandItems("View"),
    { type: "separator" },
    zoomItem("Actual Size", "CommandOrControl+0", 0),
    zoomItem("Zoom In", "CommandOrControl+Plus", 1),
    zoomItem("Zoom Out", "CommandOrControl+-", -1),
    zoomItem("Zoom In", "CommandOrControl+=", 1, false),
    zoomItem("Zoom In", "CommandOrControl+numadd", 1, false),
    zoomItem("Zoom Out", "CommandOrControl+numsub", -1, false),
    zoomItem("Actual Size", "CommandOrControl+num0", 0, false),
    { type: "separator" },
    { role: "togglefullscreen", label: "Full Screen" },
    // Alat pengembang hanya saat pengembangan: build terpaket tidak menawarkannya.
    ...(isPackaged ? [] : [{ type: "separator" }, { role: "toggleDevTools" }]),
  ];
  return [
    {
      label: "File",
      submenu: [
        ...commandItems("File"),
        { type: "separator" },
        onClose ? { label: "Close Window", accelerator: "CommandOrControl+W", click: onClose } : { role: "close", label: "Close Window" },
      ],
    },
    { label: "Edit", submenu: [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }, { type: "separator" }, ...commandItems("Edit")] },
    { label: "View", submenu: view },
    { label: "Go", submenu: commandItems("Go") },
    { label: "Window", submenu: [{ role: "minimize" }, ...(platform === "darwin" ? [{ role: "zoom" }] : [])] },
    {
      label: "Help",
      submenu: [
        ...commandItems("Help"),
        ...(onAbout || onCheckUpdates ? [{ type: "separator" }] : []),
        ...(onAbout ? [{ label: "About Works", click: onAbout }] : []),
        ...(onCheckUpdates ? [{ label: "Check for Updates…", click: onCheckUpdates }] : []),
      ],
    },
  ];
}
