// Riwayat langsung dari profil browser (Fase 34.14d, ADR impor-data-browser §0 butir 5, §3 ancaman riwayat, §7 U-3). Hanya di proses main.
// - Chromium: `History` (tabel `urls`); Firefox: `places.sqlite` (`moz_places`), dibuka READ-ONLY pada SALINAN snapshot (node:sqlite bawaan).
// - Normalisasi DIPAKAI ULANG dari browser-history.mjs (historyUrl: hanya http(s), tanpa kredensial, query DAN fragment dibuang): tidak ada normalizer kedua.
// - Disimpan lewat store riwayat tab browser (berkas milik main), TIDAK PERNAH ke works.db, agen/model, log, atau audit (audit = jumlah saja).
// - Renderer hanya menerima jumlah + catatan; daftar URL tidak pernah keluar dari main.
import { randomUUID } from "node:crypto";
import { stat } from "node:fs/promises";
import { MAX_HISTORY, cleanTitle, historyUrl } from "../browser-history.mjs";
import { publicProfiles } from "./profiles.mjs";

export const MAX_IMPORT_HISTORY = 2000; // ADR §0 butir 5
const MAX_SCAN_ROWS = 50_000; // batas baris dibaca: DB riwayat besar tidak boleh menahan main
const BROWSER_LABEL = { chrome: "Chrome", edge: "Edge", firefox: "Firefox" };
const CHROMIUM_EPOCH_MS = 11_644_473_600_000; // 1601-01-01 -> 1970-01-01

/** Baris terbaru-dulu -> entri unik per URL ternormalisasi, maks `maxEntries`. `at` = ms epoch. */
function collect(rows, toMs, maxEntries) {
  const seen = new Map();
  let skipped = 0;
  let truncated = false;
  for (const row of rows) {
    const url = historyUrl(row.url);
    const at = toMs(row.at);
    if (!url || !Number.isFinite(at) || at <= 0) {
      skipped += 1;
      continue;
    }
    if (seen.has(url)) continue; // baris terbaru sudah masuk lebih dulu
    if (seen.size >= maxEntries) {
      truncated = true;
      break;
    }
    seen.set(url, { url, title: cleanTitle(row.title) || url.slice(0, 200), at });
  }
  return { items: [...seen.values()], skipped, truncated };
}

async function readRows(dbPath, sql, openDb) {
  const open = openDb ?? (async (path) => new (await import("node:sqlite")).DatabaseSync(path, { readOnly: true }));
  const db = await open(dbPath);
  try {
    return db.prepare(sql).all(MAX_SCAN_ROWS);
  } finally {
    db.close(); // Windows: berkas salinan tidak bisa dihapus selama masih terbuka
  }
}

/** `History` Chromium pada salinan. `last_visit_time` = mikrodetik sejak 1601 (~1,3e16 > 2^53: node:sqlite melempar bila dibaca mentah, jadi dibagi 1000 di SQL). Galat SQLite dilempar (pemanggil memetakan ke `unreadable`). */
export async function parseChromiumHistory(dbPath, { maxEntries = MAX_IMPORT_HISTORY, openDb = null } = {}) {
  const rows = await readRows(dbPath, "SELECT url, title, CAST(last_visit_time / 1000 AS INTEGER) AS at FROM urls WHERE hidden = 0 ORDER BY last_visit_time DESC LIMIT ?", openDb);
  return collect(rows, (ms) => Number(ms) - CHROMIUM_EPOCH_MS, maxEntries);
}

/** `places.sqlite` Firefox pada salinan. `last_visit_date` = mikrodetik sejak 1970; tanpa kunjungan = dilewati. */
export async function parseFirefoxHistory(dbPath, { maxEntries = MAX_IMPORT_HISTORY, openDb = null } = {}) {
  const rows = await readRows(dbPath, "SELECT url, title, CAST(last_visit_date / 1000 AS INTEGER) AS at FROM moz_places WHERE hidden = 0 AND last_visit_date IS NOT NULL ORDER BY last_visit_date DESC LIMIT ?", openDb);
  return collect(rows, (ms) => Number(ms), maxEntries);
}

/** Sumber riwayat dari profil: `list()` aman untuk renderer; `read(id)` = konfirmasi OS -> snapshot -> parse -> hapus salinan. */
export function createProfileHistorySource({ snapshot, detect, parseChromium = parseChromiumHistory, parseFirefox = parseFirefoxHistory }) {
  return {
    async list() {
      return publicProfiles((await detect()).filter((p) => p.categories.includes("history")));
    },
    async read(profileId) {
      const info = (await detect()).find((p) => p.id === profileId);
      const browser = info?.browser ?? "";
      const profile = String(info?.name ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 80);
      const { parsed, size } = await snapshot.withSnapshot(profileId, "history", async ({ files }) => {
        let result;
        try {
          result = browser === "firefox" ? await parseFirefox(files.main) : await parseChromium(files.main);
        } catch {
          result = null; // DB rusak/terkunci mode journal: dilaporkan `unreadable`, bukan galat mentah
        }
        return { parsed: result, size: (await stat(files.main)).size };
      });
      return { parsed, browser: BROWSER_LABEL[browser] ?? "", profile, size };
    },
  };
}

/**
 * Pengendali impor riwayat (IPC `historyImport:*`). Satu hasil parse menunggu konfirmasi di memori main; renderer hanya memegang token + jumlah.
 * @param {{ assertTrusted: Function, store: { importMany: Function, removeImported: Function, hasImported: Function }, profileSource: object|null, audit?: Function, log?: Function }} deps
 */
export function createHistoryImport({ assertTrusted, store, profileSource, audit = async () => {}, log = () => {} }) {
  let pending = null; // { token, parsed }
  let generation = 0; // naik tiap pick/cancel: hasil terlambat (batal saat menunggu konfirmasi OS) dibuang
  const record = (entry) => void Promise.resolve(audit(entry)).catch((error) => log(`audit riwayat gagal: ${error?.message ?? "?"}`));
  return {
    async profiles(event) {
      assertTrusted(event);
      return profileSource ? profileSource.list() : [];
    },
    /** Konfirmasi OS -> salinan -> parse -> hapus salinan -> pratinjau (jumlah saja). Tidak menulis apa pun. */
    async pickProfile(event, request) {
      assertTrusted(event);
      const id = request && typeof request === "object" && typeof request.id === "string" ? request.id.slice(0, 64) : "";
      generation += 1;
      const mine = generation;
      pending = null;
      if (!profileSource || !id) return { status: "error", reason: "unknown-profile" };
      let read;
      try {
        read = await profileSource.read(id);
      } catch (error) {
        return { status: "error", reason: typeof error?.code === "string" ? error.code : "failed" };
      }
      if (mine !== generation) return { status: "cancelled" };
      if (!read.parsed) {
        record({ action: "rejected" });
        return { status: "error", reason: "unreadable" };
      }
      if (read.parsed.items.length === 0) {
        record({ action: "rejected" });
        return { status: "error", reason: "empty" };
      }
      const { parsed } = read;
      pending = { token: randomUUID(), parsed };
      return { status: "preview", token: pending.token, browser: read.browser, profile: read.profile, size: read.size, total: parsed.items.length, skipped: parsed.skipped, truncated: parsed.truncated, limit: MAX_IMPORT_HISTORY, stored: Math.min(MAX_HISTORY, parsed.items.length) };
    },
    async commit(event, request) {
      assertTrusted(event);
      const token = request && typeof request === "object" ? request.token : undefined;
      if (!pending || typeof token !== "string" || token !== pending.token) throw new Error("tidak ada impor yang menunggu");
      const { parsed } = pending;
      const imported = await store.importMany(parsed.items); // galat tulis ditelan store (pola 34.7): app tidak jatuh
      const result = { imported, skipped: parsed.skipped + (parsed.items.length - imported) };
      pending = null;
      record({ action: "import", ...result });
      return result;
    },
    cancel(event) {
      assertTrusted(event);
      generation += 1;
      if (pending) record({ action: "cancel" });
      pending = null;
    },
    async status(event) {
      assertTrusted(event);
      return { imported: await store.hasImported() };
    },
    async remove(event) {
      assertTrusted(event);
      const removed = await store.removeImported();
      record({ action: "delete", imported: Math.min(removed, MAX_IMPORT_HISTORY) });
      return { removed };
    },
  };
}
