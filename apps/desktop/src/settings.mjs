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

export const NOTIFY_EVENTS = ["completed", "failed", "needs_approval", "missed", "response_done", "needs_answer", "background_done", "reminder", "inbox", "update"];

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const QUIET_HOURS_KEYS = ["enabled", "from", "to"];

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
  notifyEvents: Object.freeze({ completed: true, failed: true, needs_approval: true, missed: true, response_done: true, needs_answer: true, background_done: true, reminder: true, inbox: false, update: true }),
  /** Lewati notifikasi OS selagi jendela Works fokus. */
  notifyOnlyUnfocused: true,
  /** Bunyi notifikasi OS. */
  notifySound: false,
  /** Saklar global notifikasi Telegram; pilihan kanal per tugas tetap ada di Tasks. */
  notifyTelegram: true,
  /** Jam tenang (jam lokal "HH:MM"; boleh melewati tengah malam): notifikasi OS tidak tampil, item tetap masuk Inbox. */
  quietHours: Object.freeze({ enabled: false, from: "22:00", to: "07:00" }),
  /** Cegah komputer tidur selama Works terbuka (menu ⋯ percakapan, 14b.5g); terpisah dari penjaga otomatis untuk akses jarak jauh. */
  keepAwake: false,
  /** Izinkan gambar dari web di jawaban (dapat menyelundupkan data lewat URL; lihat csp.mjs). */
  allowRemoteImages: false,
  /** Sumber pembaruan (HTTPS). Hanya dari berkas ini atau WORKS_UPDATE_FEED; renderer tidak boleh mengubahnya. Kosong = sumber bawaan; "off" = pembaruan mati. */
  updateFeedUrl: "",
});

export const DEFAULT_STATE = Object.freeze({ lastNotifiedId: 0, trayHintShown: false, theme: "system", window: null });

const BOOLEAN_KEYS = ["autostart", "startInTray", "keepRunningOnClose", "notifications", "allowRemoteImages", "keepAwake", "notifyOnlyUnfocused", "notifySound", "notifyTelegram"];

/** Buang kunci tidak dikenal dan tipe yang salah; nilai tidak valid jatuh ke bawaan. */
export function normalizeSettings(raw) {
  const settings = { ...DEFAULT_SETTINGS, notifyEvents: { ...DEFAULT_SETTINGS.notifyEvents }, quietHours: { ...DEFAULT_SETTINGS.quietHours } };
  if (!raw || typeof raw !== "object") return settings;
  for (const key of BOOLEAN_KEYS) if (typeof raw[key] === "boolean") settings[key] = raw[key];
  settings.updateFeedUrl = typeof raw.updateFeedUrl === "string" && raw.updateFeedUrl.trim().toLowerCase() === "off" ? "off" : (validateFeedUrl(raw.updateFeedUrl) ?? "");
  if (raw.notifyEvents && typeof raw.notifyEvents === "object") {
    for (const event of NOTIFY_EVENTS) if (typeof raw.notifyEvents[event] === "boolean") settings.notifyEvents[event] = raw.notifyEvents[event];
  }
  if (raw.quietHours && typeof raw.quietHours === "object") {
    const { enabled, from, to } = raw.quietHours;
    if (typeof enabled === "boolean") settings.quietHours.enabled = enabled;
    if (TIME_PATTERN.test(from) && TIME_PATTERN.test(to)) Object.assign(settings.quietHours, { from, to }); // salah satu tidak valid: pasangan tetap bawaan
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
 * Terapkan perubahan dari renderer. Hanya kunci boolean yang dikenal, `notifyEvents.<kejadian>` boolean, dan `quietHours` (enabled boolean; from/to "HH:MM") yang diterima;
 * apa pun selain itu melempar, supaya renderer yang bermasalah tidak dapat menulis nilai sembarang.
 */
export function applySettingsPatch(settings, patch) {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw new Error("perubahan pengaturan tidak valid");
  const next = { ...settings, notifyEvents: { ...settings.notifyEvents }, quietHours: { ...settings.quietHours } };
  for (const [key, value] of Object.entries(patch)) {
    if (BOOLEAN_KEYS.includes(key) && typeof value === "boolean") next[key] = value;
    else if (key === "notifyEvents" && value && typeof value === "object" && !Array.isArray(value)) {
      for (const [event, enabled] of Object.entries(value)) {
        if (!NOTIFY_EVENTS.includes(event) || typeof enabled !== "boolean") throw new Error(`kejadian notifikasi tidak valid: ${event}`);
        next.notifyEvents[event] = enabled;
      }
    } else if (key === "quietHours" && value && typeof value === "object" && !Array.isArray(value)) {
      for (const [field, entry] of Object.entries(value)) {
        const valid = field === "enabled" ? typeof entry === "boolean" : (field === "from" || field === "to") && TIME_PATTERN.test(entry);
        if (!QUIET_HOURS_KEYS.includes(field) || !valid) throw new Error(`jam tenang tidak valid: ${field}`);
        next.quietHours[field] = entry;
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
