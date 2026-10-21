/** Preferensi aplikasi desktop (bukan rahasia): disimpan sebagai JSON di folder data Electron, hanya diubah oleh proses utama. */

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export const DEFAULT_PREFS = Object.freeze({
  /** Jalankan Works saat Windows dimulai (dalam keadaan tersembunyi di tray). */
  autostart: false,
  /** Menutup jendela hanya menyembunyikannya; agent dan tugas terjadwal tetap berjalan. */
  keepRunningOnClose: true,
  /** Izinkan gambar dari web di jawaban (dapat dipakai menyelundupkan data lewat URL; lihat csp.mjs). */
  allowRemoteImages: false,
  /** Notifikasi OS untuk tugas terjadwal. */
  osNotifications: true,
  /** Id notifikasi desktop terakhir yang sudah ditampilkan (supaya tidak diulang saat start). */
  lastNotifiedId: 0,
});

const BOOLEAN_KEYS = ["autostart", "keepRunningOnClose", "allowRemoteImages", "osNotifications"];

/** Buang kunci yang tidak dikenal dan tipe yang salah; nilai tidak valid jatuh ke bawaan. */
export function normalizePrefs(raw) {
  const prefs = { ...DEFAULT_PREFS };
  if (!raw || typeof raw !== "object") return prefs;
  for (const key of BOOLEAN_KEYS) if (typeof raw[key] === "boolean") prefs[key] = raw[key];
  if (Number.isInteger(raw.lastNotifiedId) && raw.lastNotifiedId >= 0) prefs.lastNotifiedId = raw.lastNotifiedId;
  return prefs;
}

export function loadPrefs(path) {
  try {
    return normalizePrefs(JSON.parse(readFileSync(path, "utf8")));
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

/** Tulis atomik (berkas sementara lalu rename) agar prefs tidak rusak bila aplikasi mati saat menulis. */
export function savePrefs(path, prefs) {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.tmp`;
  writeFileSync(temporary, JSON.stringify(normalizePrefs(prefs), null, 2));
  renameSync(temporary, path);
}

/** Terapkan satu perubahan dari renderer: hanya kunci boolean yang dikenal yang boleh diubah dari luar. */
export function applyPrefChange(prefs, key, value) {
  if (!BOOLEAN_KEYS.includes(key) || typeof value !== "boolean") throw new Error(`preferensi tidak valid: ${key}`);
  return { ...prefs, [key]: value };
}
