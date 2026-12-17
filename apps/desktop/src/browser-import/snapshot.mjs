// Snapshot profil browser (Fase 34.14b, ADR impor-data-browser §0 + §3.6). Hanya di proses main; tidak ada IPC renderer.
// Urutan WAJIB: (1) profil dipilih lewat id dari hasil deteksi segar, (2) konfirmasi OS, (3) baru salin. Tanpa konfirmasi = tidak ada berkas profil dibuka.
// - hanya berkas yang dibutuhkan kategori (+ `-wal`/`-shm` bila ada) disalin ke folder unik di bawah `<dataDir>/browser-import-tmp`;
// - sumber dibuka read-only (flag "r"), tidak pernah ditulis/dihapus/dikunci; batas ukuran per berkas (juga saat menyalin);
// - folder salinan dihapus di `finally`; sisa (keluar paksa) dibersihkan oleh `sweep()` saat start;
// - berkas terkunci (browser berjalan) = galat `locked`; proses browser tidak disentuh;
// - audit hanya {action, browser, category, files}: tanpa path, nama profil, atau isi.
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { lstat, mkdir, readdir, realpath, rm } from "node:fs/promises";
import { join } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { detectProfiles, sourceFileFor } from "./profiles.mjs";

export const TMP_DIR_NAME = "browser-import-tmp";
export const MAX_JSON_BYTES = 5 * 1024 * 1024;
export const MAX_SQLITE_BYTES = 128 * 1024 * 1024;
export const MAX_COOKIE_DB_BYTES = 32 * 1024 * 1024;
const LOCKED_CODES = new Set(["EBUSY", "EPERM", "EACCES", "EAGAIN", "ETXTBSY"]);

export class SnapshotError extends Error {
  /** @param {"os-denied"|"os-unavailable"|"unknown-profile"|"unavailable-category"|"locked"|"too-large"|"unsafe"|"busy"|"failed"} code */
  constructor(code, message) {
    super(message);
    this.name = "SnapshotError";
    this.code = code;
  }
}

const MESSAGES = {
  "os-denied": "Konfirmasi Windows dibatalkan atau gagal. Tidak ada data profil yang dibaca.",
  "os-unavailable": "Konfirmasi Windows (Windows Hello/PIN) tidak tersedia di perangkat ini. Tidak ada data profil yang dibaca.",
  "unknown-profile": "Profil tidak dikenal.",
  "unavailable-category": "Kategori ini tidak tersedia untuk profil tersebut.",
  locked: "Berkas profil sedang dipakai browser. Tutup browser itu sepenuhnya lalu coba lagi; Works tidak menutup browser Anda.",
  "too-large": "Berkas profil terlalu besar untuk diimpor.",
  unsafe: "Berkas profil ditolak karena jalurnya tidak aman.",
  busy: "Impor profil lain sedang berjalan.",
  failed: "Gagal menyalin berkas profil.",
};
const fail = (code) => new SnapshotError(code, MESSAGES[code]);

function limitFor(browser, category, name) {
  if (!name.endsWith(".sqlite") && !/History$/.test(name)) return MAX_JSON_BYTES; // Bookmarks (JSON)
  return category === "cookies" ? MAX_COOKIE_DB_BYTES : MAX_SQLITE_BYTES;
}

/** Galat salin -> SnapshotError: kode kunci Windows (browser sedang berjalan) = `locked`; sisanya `failed`. */
export function classifyCopyError(error) {
  if (error instanceof SnapshotError) return error;
  return fail(LOCKED_CODES.has(error?.code) ? "locked" : "failed");
}

/** Salin satu berkas sumber (read-only) dengan batas ukuran keras; galat kunci dipetakan ke `locked`. */
async function copyLimited(src, dest, limit) {
  let seen = 0;
  const cap = new Transform({
    transform(chunk, _enc, cb) {
      seen += chunk.length;
      cb(seen > limit ? fail("too-large") : null, chunk);
    },
  });
  try {
    await pipeline(createReadStream(src, { flags: "r" }), cap, createWriteStream(dest, { flags: "wx", mode: 0o600 }));
  } catch (error) {
    throw classifyCopyError(error);
  }
}

/**
 * @param {object} deps
 * @param {string} deps.dataDir   `WORKS_DATA_DIR` / userData Works: folder sementara dibuat DI BAWAH ini
 * @param {() => Promise<"verified"|"denied"|"unavailable">} deps.confirmOs   konfirmasi OS; apa pun selain "verified" = tidak membaca
 * @param {(entry: {action: string, browser: string, category: string, files: number}) => Promise<void>} deps.audit   metadata saja
 * @param {() => Promise<object[]>} deps.detect   hasil `detectProfiles` (dengan path internal)
 */
export function createProfileSnapshot({ dataDir, confirmOs, audit = async () => {}, log = () => {}, detect = detectProfiles, maxBytes = null }) {
  const root = join(dataDir, TMP_DIR_NAME);
  let busy = false;
  const record = (entry) => void Promise.resolve(audit(entry)).catch(() => log("audit impor profil gagal"));

  return {
    /** Hapus sisa folder salinan (keluar paksa sebelumnya). Panggil sekali saat start. */
    async sweep() {
      let names;
      try {
        names = await readdir(root);
      } catch {
        return 0;
      }
      let removed = 0;
      for (const name of names) {
        try {
          await rm(join(root, name), { recursive: true, force: true });
          removed += 1;
        } catch {
          log("sisa salinan profil tidak bisa dihapus");
        }
      }
      return removed;
    },

    /** Daftar profil tanpa path absolut (aman untuk renderer bila nanti diperlukan). Tidak membaca isi DB. */
    async list() {
      return (await detect()).map(({ id, browser, name, categories }) => ({ id, browser, name, categories: [...categories] }));
    },

    /**
     * Konfirmasi OS -> salin berkas kategori ke folder unik -> `fn({ dir, files })` -> hapus folder (finally).
     * `files` = { main, wal?, shm? } berupa path SALINAN. Hasil `fn` dikembalikan; nilai/isi tidak dicatat.
     */
    async withSnapshot(profileId, category, fn) {
      if (busy) throw fail("busy");
      busy = true;
      let tmp = null;
      let profile = null;
      let copied = 0;
      try {
        profile = (await detect()).find((p) => p.id === profileId);
        if (!profile) throw fail("unknown-profile");
        const name = sourceFileFor(profile.browser, category);
        if (!name || !profile.categories.includes(category)) throw fail("unavailable-category");

        const verdict = await confirmOs();
        if (verdict !== "verified") throw fail(verdict === "unavailable" ? "os-unavailable" : "os-denied");

        // Setelah konfirmasi: periksa ulang jalur sumber (TOCTOU kecil) sebelum membuka apa pun.
        const profileReal = await realpath(profile.dir).catch(() => null);
        if (!profileReal || profileReal.toLowerCase() !== profile.dir.toLowerCase()) throw fail("unsafe"); // jalur berubah (junction) sejak deteksi
        await mkdir(root, { recursive: true, mode: 0o700 });
        tmp = join(root, randomUUID());
        await mkdir(tmp, { mode: 0o700 });
        const files = {};
        for (const [key, suffix] of [["main", ""], ["wal", "-wal"], ["shm", "-shm"]]) {
          const src = join(profileReal, name + suffix);
          let info;
          try {
            info = await lstat(src);
          } catch (error) {
            if (key === "main") throw fail(error?.code === "ENOENT" ? "unavailable-category" : "failed");
            continue; // sidecar opsional
          }
          if (!info.isFile() || info.isSymbolicLink() || (await realpath(src).catch(() => "")).toLowerCase() !== src.toLowerCase()) throw fail("unsafe");
          const limit = maxBytes ?? limitFor(profile.browser, category, name);
          if (info.size > limit) throw fail("too-large");
          const dest = join(tmp, name + suffix);
          await copyLimited(src, dest, limit);
          files[key] = dest;
          copied += 1;
        }
        const result = await fn({ dir: tmp, files });
        record({ action: "snapshot", browser: profile.browser, category, files: copied });
        return result;
      } catch (error) {
        if (profile && category) {
          const code = error instanceof SnapshotError ? error.code : "failed";
          const action = code === "os-denied" || code === "os-unavailable" ? "denied" : code === "locked" ? "locked" : code === "failed" ? "failed" : "rejected";
          if (!["unknown-profile", "busy"].includes(code)) record({ action, browser: profile.browser, category, files: 0 });
        }
        throw error instanceof SnapshotError ? error : fail("failed");
      } finally {
        if (tmp) await rm(tmp, { recursive: true, force: true }).catch(() => log("salinan profil tidak terhapus; dibersihkan saat start berikutnya"));
        busy = false;
      }
    },
  };
}
