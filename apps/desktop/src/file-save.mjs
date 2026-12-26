// Simpan aman .docx/.xlsx/.csv (34.19c). Irisan keamanan, dipasang oleh file-preview-ipc.mjs sehingga memakai `locate` yang sama.
// Renderer tidak pernah mengirim jalur untuk menulis: `file:edit` memberi id izin tulis (hanya di memori), dan semua IPC lain memakai id itu.
import { createHash, randomUUID } from "node:crypto";
import { lstat, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";

import { MEDIA_LIMITS, checkMedia, hasSignatureOrMacro } from "./file-media.mjs";
import { visiblePath } from "./folder-confirm.mjs";

const KINDS = { ".docx": "docx", ".xlsx": "xlsx", ".csv": "csv" };
const MACRO_EXTENSIONS = [".docm", ".xlsm"];
const LIMITS = { docx: MEDIA_LIMITS.docx, xlsx: MEDIA_LIMITS.xlsx, csv: 50 * 1024 * 1024 };
const FILTERS = { docx: "Word document", xlsx: "Excel workbook", csv: "CSV file" };
const MAX_WRITE_GRANTS = 32;
const COOLDOWN_MS = 5000;
const HASH = /^[0-9a-f]{64}$/;

const sha256 = (data) => createHash("sha256").update(data).digest("hex");

/** Dialog izin tulis untuk berkas di luar folder baca-tulis. Tombol bawaan Cancel. */
export const editOptions = (path) => ({ type: "warning", noLink: true, buttons: ["Cancel", "Allow"], defaultId: 0, cancelId: 0, title: "Works", message: "Allow Works to change this file?", detail: visiblePath(path) });

/**
 * @param {object} core bagian file-preview-ipc.mjs yang dipakai ulang
 * @param {object} deps
 * @param {(path: string, conversationId: string|null) => Promise<{inside: boolean, forbidden: boolean, canonical: boolean}|null>} deps.authorizeWrite keputusan backend untuk TULIS
 * @param {(path: string) => Promise<boolean>} deps.confirmEdit dialog Windows
 * @param {(options: object) => Promise<{canceled: boolean, filePath?: string}>} deps.showSaveDialog
 * @param {(path: string) => Promise<{ok: boolean, hash?: string, code?: string}>} deps.backup salinan isi sekarang (store/checkpoints.py)
 * @param {(path: string) => Promise<object[]>} deps.versions
 * @param {(path: string, id: number) => Promise<Buffer|null>} deps.versionContent
 * @param {() => boolean} [deps.backendDead] true hanya bila proses backend sudah keluar
 * @param {(line: string) => void} [deps.log] log desktop; tanpa nama berkas atau isi
 */
export function createFileSave({ assertOwner, answer, locate, localPath, refuseNetworkLinks, track, Refused, open, protectedRoots, within }, { authorizeWrite, confirmEdit, showSaveDialog, backup, versions, versionContent, backendDead = () => false, log = () => {} }) {
  const grants = new Map(); // id -> { real, conversationId, kind, confirmed }
  const queues = new Map(); // jalur -> penulisan terakhir
  let asking = false;
  let quietUntil = 0;

  /** Satu penulisan per berkas pada satu waktu. */
  function serial(path, work) {
    const run = (queues.get(path.toLowerCase()) ?? Promise.resolve()).catch(() => {}).then(work);
    queues.set(path.toLowerCase(), run);
    return run;
  }

  async function writeDecision(real, conversationId) {
    const decision = await authorizeWrite(real, conversationId).catch(() => null);
    if (!decision) throw new Refused("unavailable");
    if (decision.forbidden !== false) throw new Refused("forbidden");
    return decision;
  }

  const fileError = (error, fallback) => {
    if (error instanceof Refused) return error;
    if (error.code === "ENOSPC" || error.code === "EDQUOT") return new Refused("disk_full");
    // shortcut: ACL yang menolak juga muncul sebagai EPERM dan dilaporkan "locked"; bedakan bila UI perlu pesan lain.
    if (["EBUSY", "EPERM", "EACCES"].includes(error.code)) return new Refused("locked");
    return new Refused(fallback);
  };

  async function regular(real) {
    const info = await lstat(real, { bigint: true });
    if (!info.isFile()) throw new Refused("not_file");
    return info;
  }

  /** Isi berkas sekarang, dari satu handle yang dicocokkan dengan jalur yang sudah diperiksa. */
  async function readCurrent(real, limit) {
    let handle;
    try {
      if ((await regular(real)).size > limit) throw new Refused("too_large");
      handle = await open(real, "r");
      const info = await handle.stat({ bigint: true });
      const current = await lstat(real, { bigint: true });
      if (!info.isFile() || current.ino !== info.ino || current.dev !== info.dev || (await realpath(real)) !== real) throw new Refused("changed");
      const buffer = Buffer.alloc(Number(info.size));
      let length = 0;
      while (length < buffer.length) {
        const { bytesRead } = await handle.read(buffer, length, buffer.length - length, length);
        if (!bytesRead) break;
        length += bytesRead;
      }
      return buffer.subarray(0, length);
    } catch (error) {
      throw fileError(error, error.code === "ENOENT" ? "not_found" : "unreadable");
    } finally {
      await handle?.close();
    }
  }

  /** Isi harus sesuai ekstensi. Berkas bertanda tangan atau bermakro hanya boleh dilihat. */
  async function checkContent(kind, value) {
    if (!(value instanceof Uint8Array)) throw new Refused("mismatch");
    const data = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
    if (data.length > LIMITS[kind]) throw new Refused("too_large");
    if (kind === "csv") {
      const utf16 = (data[0] === 0xff && data[1] === 0xfe) || (data[0] === 0xfe && data[1] === 0xff);
      const binary = ["PK\x03\x04", "%PDF-", "MZ\x90\x00", "\xd0\xcf\x11\xe0"].some((magic) => data.toString("latin1", 0, magic.length) === magic);
      if (binary || (!utf16 && data.includes(0))) throw new Refused("mismatch");
      return data;
    }
    const verdict = await checkMedia(kind, data);
    if (verdict !== "ok") throw new Refused(verdict === "expands_too_much" ? "too_large" : "mismatch");
    if (await hasSignatureOrMacro(data)) throw new Refused("read_only");
    return data;
  }

  /** Diperiksa ulang tepat sebelum menulis: symlink/junction, jalur terlarang, izin baca, dan izin tulis (34.18a). */
  async function gate(grant) {
    const { real } = await locate(grant.real, grant.conversationId);
    if (real !== grant.real) throw new Refused("denied");
    const decision = await writeDecision(real, grant.conversationId);
    if (decision.canonical !== true || (!grant.confirmed && decision.inside !== true)) throw new Refused("denied");
  }

  /** Berkas yang ada dan akan diganti: bukan read-only, dan tidak sedang dipegang aplikasi lain untuk ditulis. */
  async function writable(real) {
    if (!((await regular(real)).mode & 0o200n)) throw new Refused("denied");
    try {
      await (await open(real, "r+")).close();
    } catch (error) {
      throw fileError(error, "write_failed");
    }
  }

  async function saveBackup(real) {
    const saved = await backup(real).catch(() => null);
    if (!saved?.ok) throw new Refused(saved?.code === "disk_full" ? "disk_full" : "backup_failed");
    return saved.hash;
  }

  async function writeAll(handle, data) {
    let written = 0;
    while (written < data.length) written += (await handle.write(data, written, data.length - written, written)).bytesWritten;
    await handle.sync();
  }

  const openNew = (path) =>
    open(path, "wx").catch((error) => {
      throw error.code === "EPERM" || error.code === "EACCES" ? new Refused("denied") : error;
    });

  /** Hanya berkas baru (`wx`, tanpa celah waktu): tidak pernah menimpa. Gagal di tengah = berkas buatan sendiri dihapus. */
  async function createNew(target, data) {
    let handle;
    try {
      handle = await openNew(target);
      await writeAll(handle, data);
      await handle.close();
    } catch (error) {
      if (handle) {
        await handle.close().catch(() => {});
        await rm(target, { force: true }).catch(() => {});
      }
      throw error.code === "EEXIST" ? new Refused("exists") : fileError(error, "write_failed");
    }
  }

  /** Tulis ke berkas sementara di folder yang sama, fsync, jalankan `check`, lalu ganti. Gagal di mana pun = sementara terhapus. */
  async function writeAtomic(target, data, check) {
    const temp = join(dirname(target), `.~works-${randomUUID()}.tmp`);
    // Tanda "diunduh dari internet" ikut pindah, supaya Word/Excel tetap membukanya di Protected View.
    const zone = process.platform === "win32" ? await readFile(`${target}:Zone.Identifier`).catch(() => null) : null;
    let handle;
    try {
      handle = await openNew(temp);
      await writeAll(handle, data);
      await handle.close();
      handle = null;
      if (zone) await writeFile(`${temp}:Zone.Identifier`, zone);
      await check();
      // shortcut: antara `check` dan `rename` masih ada celah beberapa milidetik; menutupnya butuh ReplaceFileW/kunci berkas native.
      await rename(temp, target);
    } catch (error) {
      throw fileError(error, "write_failed");
    } finally {
      await handle?.close().catch(() => {});
      await rm(temp, { force: true }).catch(() => {});
    }
  }

  async function replace(grant, data, baseHash, overwrite) {
    const { real, kind } = grant;
    await gate(grant);
    const disk = await readCurrent(real, LIMITS[kind]);
    const diskHash = sha256(disk);
    if (!overwrite && diskHash !== baseHash) throw new Refused("changed");
    const hash = sha256(data);
    if (hash === diskHash) return { ok: true, hash, unchanged: true };
    if (kind !== "csv" && (await hasSignatureOrMacro(disk))) throw new Refused("read_only");
    await writable(real);
    if ((await saveBackup(real)) !== diskHash) throw new Refused("changed");
    await writeAtomic(real, data, async () => {
      await gate(grant);
      if (sha256(await readCurrent(real, LIMITS[kind])) !== diskHash) throw new Refused("changed");
    });
    return { ok: true, hash };
  }

  /** Semua IPC sesudah `edit`: pengirim tepercaya dan id izin yang memang pernah diberikan. */
  function withGrant(event, id, work) {
    return answer(event, null, async () => {
      const grant = grants.get(id);
      if (!grant) throw new Refused("denied");
      return work(grant);
    });
  }

  return {
    releaseAll: () => grants.clear(),

    /** Izin tulis diminta di sini (tombol Edit). Byte dan hash-nya dikembalikan sekaligus, jadi hash itu pasti milik isi yang disunting. */
    edit: (event, path, conversationId) =>
      answer(event, conversationId, async () => {
        track(event.sender);
        const { real } = await locate(path, conversationId);
        const extension = extname(real).toLowerCase();
        if (MACRO_EXTENSIONS.includes(extension)) throw new Refused("read_only");
        if (!Object.hasOwn(KINDS, extension)) throw new Refused("unsupported");
        const kind = KINDS[extension];
        const decision = await writeDecision(real, conversationId ?? null);
        const confirmed = decision.inside !== true;
        if (confirmed) {
          // Satu dialog pada satu waktu, dan jeda sesudah Cancel: skrip di UI tidak bisa membanjiri pemilik.
          if (asking || Date.now() < quietUntil) throw new Refused("canceled");
          asking = true;
          try {
            if (!(await confirmEdit(real))) {
              quietUntil = Date.now() + COOLDOWN_MS;
              throw new Refused("canceled");
            }
          } finally {
            asking = false;
          }
        }
        const grant = { real, conversationId: conversationId ?? null, kind, confirmed };
        await gate(grant);
        const data = await checkContent(kind, await readCurrent(real, LIMITS[kind]));
        const id = randomUUID();
        grants.set(id, grant);
        while (grants.size > MAX_WRITE_GRANTS) grants.delete(grants.keys().next().value);
        return { ok: true, id, path: real, hash: sha256(data), data };
      }),

    save: (event, id, content, baseHash, options) =>
      withGrant(event, id, async (grant) => {
        const data = await checkContent(grant.kind, content);
        const overwrite = options?.overwrite === true;
        if (!overwrite && !HASH.test(baseHash)) throw new Refused("changed");
        return serial(grant.real, () => replace(grant, data, baseHash, overwrite));
      }),

    /**
     * Tujuan hanya dari dialog simpan Windows. Berkas yang sudah ada di sana dicadangkan dulu.
     * Backend mati (34.19): tanpa `writeDecision` dan tanpa cadangan, jadi hanya berkas baru.
     */
    saveCopy: (event, id, content) =>
      withGrant(event, id, async (grant) => {
        const data = await checkContent(grant.kind, content);
        const extension = extname(grant.real);
        const result = await showSaveDialog({ defaultPath: join(dirname(grant.real), `${basename(grant.real, extension)} (copy)${extension}`), filters: [{ name: FILTERS[grant.kind], extensions: [grant.kind] }] });
        if (result.canceled || !result.filePath) throw new Refused("canceled");
        const chosen = localPath(result.filePath);
        if (extname(chosen).toLowerCase() !== extension.toLowerCase()) throw new Refused("unsupported");
        const examine = async () => {
          await refuseNetworkLinks(chosen);
          const target = join(await realpath(dirname(chosen)), basename(chosen));
          localPath(target);
          if (protectedRoots.some((root) => within(root, target))) throw new Refused("forbidden");
          const dead = backendDead();
          const decision = dead ? null : await writeDecision(target, grant.conversationId);
          const info = await lstat(target).catch((error) => {
            if (error.code === "ENOENT") return null;
            throw error;
          });
          if (info && dead) throw new Refused("exists");
          if (info && (!info.isFile() || decision.canonical !== true)) throw new Refused("denied");
          return { target, exists: Boolean(info), dead };
        };
        const { target, exists, dead } = await examine();
        return serial(target, async () => {
          if (dead) {
            if ((await examine()).target !== target) throw new Refused("denied");
            await createNew(target, data);
            log(`${grant.kind} copy saved while the Works service was stopped`);
            return { ok: true, path: target, hash: sha256(data) };
          }
          let before = null;
          if (exists) {
            await writable(target);
            before = await saveBackup(target);
          }
          await writeAtomic(target, data, async () => {
            const now = await examine();
            if (now.target !== target) throw new Refused("denied");
            if (now.exists !== exists || (exists && sha256(await readCurrent(target, LIMITS[grant.kind])) !== before)) throw new Refused("changed");
          });
          return { ok: true, path: target, hash: sha256(data) };
        });
      }),

    versions: (event, id) =>
      withGrant(event, id, async (grant) => {
        await gate(grant);
        return { ok: true, versions: await versions(grant.real) };
      }),

    /** Versi sekarang dicadangkan dulu (lewat `replace`), lalu diganti versi yang dipilih. */
    restore: (event, id, versionId, baseHash) =>
      withGrant(event, id, async (grant) => {
        await gate(grant);
        if (!Number.isSafeInteger(versionId)) throw new Refused("not_found");
        const stored = await versionContent(grant.real, versionId).catch(() => null);
        if (!stored) throw new Refused("not_found");
        const data = await checkContent(grant.kind, stored);
        const result = await serial(grant.real, () => replace(grant, data, baseHash, false));
        return { ...result, data };
      }),
  };
}
