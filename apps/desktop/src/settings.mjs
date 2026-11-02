/**
 * Pengaturan aplikasi desktop (bukan rahasia). Disimpan proses utama sebagai JSON di folder data Electron, BUKAN di database
 * backend, karena harus terbaca sebelum backend hidup. Dua berkas: `desktop-settings.json` (yang diatur pengguna lewat
 * Settings > Desktop) dan `desktop-state.json` (catatan internal, mis. notifikasi terakhir yang sudah ditampilkan).
 */

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { normalizeThemeChoice } from "./theme.mjs";
import { normalizeWindowState } from "./window-state.mjs";
import { validateFeedUrl } from "./updates.mjs";

export const NOTIFY_EVENTS = ["completed", "failed", "needs_approval", "missed"];

export const DEFAULT_SETTINGS = Object.freeze({
  /** Jalankan Works saat Windows dimulai (opt-in; hanya aplikasi terpasang). */
  autostart: false,
  /** Saat login otomatis: mulai di tray tanpa membuka jendela (hanya berarti bila autostart menyala). */
  startInTray: true,
  /** Tombol X hanya menutup jendela; tray, backend, dan penjadwal tetap jalan. Bila mati, X sama dengan Quit. */
  keepRunningOnClose: true,
  /** Notifikasi OS untuk tugas terjadwal. */
  notifications: true,
  /** Kejadian yang memunculkan notifikasi OS (tugas tetap memilih sendiri kejadian apa yang dikirim ke kanal desktop). */
  notifyEvents: Object.freeze({ completed: true, failed: true, needs_approval: true, missed: false }),
  /** Cegah komputer tidur selama Works terbuka (menu ⋯ percakapan, 14b.5g); terpisah dari penjaga otomatis untuk akses jarak jauh. */
  keepAwake: false,
  /** Izinkan gambar dari web di jawaban (dapat menyelundupkan data lewat URL; lihat csp.mjs). */
  allowRemoteImages: false,
  /** Sumber pembaruan (HTTPS). Hanya dari berkas ini atau WORKS_UPDATE_FEED; renderer tidak boleh mengubahnya. Kosong = sumber bawaan; "off" = pembaruan mati. */
  updateFeedUrl: "",
});

export const DEFAULT_STATE = Object.freeze({ lastNotifiedId: 0, trayHintShown: false, theme: "system", window: null });

const BOOLEAN_KEYS = ["autostart", "startInTray", "keepRunningOnClose", "notifications", "allowRemoteImages", "keepAwake"];

/** Buang kunci tidak dikenal dan tipe yang salah; nilai tidak valid jatuh ke bawaan. */
export function normalizeSettings(raw) {
  const settings = { ...DEFAULT_SETTINGS, notifyEvents: { ...DEFAULT_SETTINGS.notifyEvents } };
  if (!raw || typeof raw !== "object") return settings;
  for (const key of BOOLEAN_KEYS) if (typeof raw[key] === "boolean") settings[key] = raw[key];
  settings.updateFeedUrl = typeof raw.updateFeedUrl === "string" && raw.updateFeedUrl.trim().toLowerCase() === "off" ? "off" : (validateFeedUrl(raw.updateFeedUrl) ?? "");
  if (raw.notifyEvents && typeof raw.notifyEvents === "object") {
    for (const event of NOTIFY_EVENTS) if (typeof raw.notifyEvents[event] === "boolean") settings.notifyEvents[event] = raw.notifyEvents[event];
  }
  return settings;
}

export function normalizeState(raw) {
  const state = { ...DEFAULT_STATE };
  if (raw && typeof raw === "object") {
    if (Number.isInteger(raw.lastNotifiedId) && raw.lastNotifiedId >= 0) state.lastNotifiedId = raw.lastNotifiedId;
    if (typeof raw.trayHintShown === "boolean") state.trayHintShown = raw.trayHintShown;
    state.theme = normalizeThemeChoice(raw.theme);
    state.window = normalizeWindowState(raw.window);
  }
  return state;
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

/** Tulis atomik (berkas sementara lalu rename) agar berkas tidak rusak bila aplikasi mati saat menulis. */
function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.tmp`;
  writeFileSync(temporary, JSON.stringify(value, null, 2));
  renameSync(temporary, path);
}

export const loadSettings = (path) => normalizeSettings(readJson(path));
export const saveSettings = (path, settings) => writeJson(path, normalizeSettings(settings));
export const loadState = (path) => normalizeState(readJson(path));
export const saveState = (path, state) => writeJson(path, normalizeState(state));

/**
 * Terapkan perubahan dari renderer. Hanya kunci boolean yang dikenal (dan `notifyEvents.<kejadian>` boolean) yang diterima;
 * apa pun selain itu melempar, supaya renderer yang bermasalah tidak dapat menulis nilai sembarang.
 */
export function applySettingsPatch(settings, patch) {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw new Error("perubahan pengaturan tidak valid");
  const next = { ...settings, notifyEvents: { ...settings.notifyEvents } };
  for (const [key, value] of Object.entries(patch)) {
    if (BOOLEAN_KEYS.includes(key) && typeof value === "boolean") next[key] = value;
    else if (key === "notifyEvents" && value && typeof value === "object" && !Array.isArray(value)) {
      for (const [event, enabled] of Object.entries(value)) {
        if (!NOTIFY_EVENTS.includes(event) || typeof enabled !== "boolean") throw new Error(`kejadian notifikasi tidak valid: ${event}`);
        next.notifyEvents[event] = enabled;
      }
    } else throw new Error(`pengaturan tidak valid: ${key}`);
  }
  return next;
}

/**
 * Status entri startup Windows untuk ditampilkan di GUI, dibaca dari OS (bukan dari saklar kita) supaya tidak berbohong bila
 * pengguna mematikannya di Task Manager. `login` = hasil `app.getLoginItemSettings()`.
 * @returns {"on" | "off" | "blocked" | "unavailable"}
 */
export function startupStatus(login, packaged) {
  if (!packaged) return "unavailable"; // build pengembangan tidak mendaftarkan electron.exe ke Windows
  if (!login?.openAtLogin) return "off";
  return login.executableWillLaunchAtLogin === false ? "blocked" : "on";
}
