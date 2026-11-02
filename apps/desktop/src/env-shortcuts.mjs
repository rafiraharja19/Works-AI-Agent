/**
 * Pintasan toolbar chat (Folder, Terminal): folder yang dibuka SELALU folder izin pertama dari backend, tidak pernah jalur kiriman UI.
 * Fungsi murni agar bisa diuji tanpa Electron.
 */

import { existsSync } from "node:fs";

/** Jalur folder izin pertama dari `GET /api/permissions/folders` yang masih ada di disk, atau null. */
export function firstAllowedFolder(rows, exists = existsSync) {
  if (!Array.isArray(rows)) return null;
  for (const row of rows) {
    const path = row && typeof row.path === "string" ? row.path : "";
    if (path && exists(path)) return path;
  }
  return null;
}

/** Perintah tetap untuk membuka PowerShell di `folder` (jendela konsol baru). Null di luar Windows. argv tetap, tanpa shell, tanpa argumen dari UI. */
export function terminalLaunch(folder, platform = process.platform) {
  if (platform !== "win32" || !folder) return null;
  return { command: "cmd.exe", args: ["/d", "/c", "start", "", "powershell.exe", "-NoExit"], options: { cwd: folder, detached: true, stdio: "ignore", windowsHide: true, shell: false } };
}
