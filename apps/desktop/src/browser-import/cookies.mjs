// Cookie langsung dari profil FIREFOX (Fase 34.14e, ADR impor-data-browser §0 butir 3, §3.1, §7 U-5). Hanya di proses main.
// - Firefox menyimpan nilai cookie sebagai teks biasa di `moz_cookies` (tanpa dekripsi). Chrome/Edge TIDAK didukung: cookie `v20` app-bound (ADR §4).
// - `cookies.sqlite` dibuka READ-ONLY pada SALINAN snapshot (node:sqlite bawaan); salinan dihapus di `finally` oleh snapshot.withSnapshot.
// - Validasi, penolakan host lokal/privat, batas 5.000 cookie / 200 domain: `collectCookies` dari cookie-import.mjs (tidak ada validator kedua).
// - NILAI cookie hanya hidup di memori main (hasil `parsed`); galat SQLite tidak diteruskan (pesan bisa memuat potongan data).
import { stat } from "node:fs/promises";
import { collectCookies, MAX_COOKIES } from "../cookie-import.mjs";
import { publicProfiles } from "./profiles.mjs";

const MAX_SCAN_ROWS = MAX_COOKIES * 4; // baris dibaca: DB cookie besar tidak boleh menahan main (host lokal/kedaluwarsa ikut terhitung)
// sameSite Firefox: 0 none, 1 lax, 2 strict. `expiry` bisa detik atau milidetik (versi berbeda) dan bisa > 2^53 (node:sqlite melempar): dibatasi di SQL;
// build() di cookie-import menormalkan milidetik. Hanya `originAttributes = ''`: cookie container/privat/terpartisi tidak diimpor.
const SQL = "SELECT name, value, host, path, MIN(expiry, 99999999999999) AS expiry, isSecure, isHttpOnly, sameSite FROM moz_cookies WHERE originAttributes = '' ORDER BY lastAccessed DESC LIMIT ?";
const SAME_SITE = ["no_restriction", "lax", "strict"];

/** Baris `moz_cookies` -> rekaman mentah untuk `collectCookies`. `host` berawalan titik = cookie domain; tanpa titik = hostOnly. */
export function* mozRows(rows) {
  for (const r of rows) {
    if (!r || typeof r.host !== "string") {
      yield null;
      continue;
    }
    yield { name: r.name, value: r.value, domain: r.host, hostOnly: !r.host.startsWith("."), path: r.path, expires: Number(r.expiry) || 0, secure: Number(r.isSecure) === 1, httpOnly: Number(r.isHttpOnly) === 1, sameSite: SAME_SITE[Number(r.sameSite)] ?? "unspecified" };
  }
}

/** `cookies.sqlite` Firefox pada salinan. Galat SQLite dilempar (pemanggil memetakan ke `unreadable` tanpa pesan). */
export async function parseFirefoxCookies(dbPath, { now, openDb = null, maxCookies, maxDomains } = {}) {
  const open = openDb ?? (async (path) => new (await import("node:sqlite")).DatabaseSync(path, { readOnly: true }));
  const db = await open(dbPath);
  let rows;
  try {
    rows = db.prepare(SQL).all(MAX_SCAN_ROWS);
  } finally {
    db.close(); // Windows: berkas salinan tidak bisa dihapus selama masih terbuka
  }
  return collectCookies(mozRows(rows), { now, maxCookies, maxDomains, format: "firefox" });
}

/** Sumber cookie dari profil Firefox: `list()` aman untuk renderer; `read(id)` = konfirmasi OS -> snapshot -> parse -> hapus salinan. */
export function createProfileCookieSource({ snapshot, detect, parse = parseFirefoxCookies, now }) {
  return {
    async list() {
      return publicProfiles((await detect()).filter((p) => p.browser === "firefox" && p.categories.includes("cookies")));
    },
    async read(profileId) {
      const info = (await detect()).find((p) => p.id === profileId);
      if (!info || info.browser !== "firefox") {
        const error = new Error("unknown-profile");
        error.code = "unknown-profile";
        throw error; // Chrome/Edge ditolak SEBELUM konfirmasi OS atau salinan
      }
      const profile = String(info.name ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 80);
      const { parsed, size } = await snapshot.withSnapshot(profileId, "cookies", async ({ files }) => {
        let result;
        try {
          result = await parse(files.main, { now: now?.() });
        } catch {
          result = null; // DB rusak: dilaporkan `unreadable`, bukan galat mentah
        }
        return { parsed: result, size: (await stat(files.main)).size };
      });
      return { parsed, browser: "Firefox", profile, size };
    },
  };
}
