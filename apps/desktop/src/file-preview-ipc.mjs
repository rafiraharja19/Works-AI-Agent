// Baca dan pantau berkas untuk tab `file-preview` (34.18a). Irisan keamanan.
// Simpan (34.19c) ada di file-save.mjs, yang memakai `locate` di sini.
// Renderer hanya meminta; proses utama menyelesaikan jalur nyata, bertanya ke backend (folder kerja/izin + jalur terlarang),
// lalu membaca dari satu handle. Berkas di luar folder itu hanya terbaca bila dipilih pemilik lewat dialog (dicatat di sini).
import { readFileSync, unwatchFile, watchFile, writeFileSync } from "node:fs";
import { lstat, open as openHandle, readlink, realpath } from "node:fs/promises";
import { dirname, isAbsolute, join, parse, relative, resolve, sep } from "node:path";

import { MEDIA_LIMITS, checkMedia, mediaByName } from "./file-media.mjs";
import { createFileSave } from "./file-save.mjs";
import { rejectDevicePath } from "./path-ipc.mjs";

export { MAX_ZIP_EXPANDED, MEDIA_LIMITS } from "./file-media.mjs";

export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_WATCHES = 32;
// Sama dengan batas tabel di FileTab: di atasnya CSV hanya baca, jadi byte aslinya tidak diperlukan.
const CSV_BYTES_LIMIT = 5 * 1024 * 1024;
const BINARY_PROBE = 8 * 1024;
const MAX_GRANTS = 500;
const WIN = process.platform === "win32";

class Refused extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

const key = (path) => (WIN ? path.toLowerCase() : path);
const within = (root, path) => {
  const rel = relative(root, path);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
};

/** Pemeriksaan teks saja: huruf drive (bukan UNC, `\\?\`, `\??\`, atau `C:nama`), tanpa nama perangkat dan aliran data. */
function localPath(value) {
  if (typeof value !== "string" || !value || value.length > 4096 || value.includes("\0")) throw new Refused("invalid_path");
  if (WIN ? !/^[a-z]:[\\/]/i.test(value) : !isAbsolute(value) || value.startsWith("//")) throw new Refused("invalid_path");
  try {
    rejectDevicePath(value);
  } catch {
    throw new Refused("invalid_path");
  }
  return resolve(value);
}

/** Symlink ke UNC memicu akses jaringan begitu diikuti: target tiap tautan diperiksa sebelum `realpath`. */
async function refuseNetworkLinks(path, readLink, depth = 0) {
  if (depth > 32) throw new Refused("invalid_path");
  const { root } = parse(path);
  const parts = path.slice(root.length).split(sep).filter(Boolean);
  let current = root;
  for (const [index, part] of parts.entries()) {
    current = join(current, part);
    const info = await lstat(current).catch(() => null);
    if (!info) return;
    if (!info.isSymbolicLink()) continue;
    const target = (await readLink(current)).replace(/^\\\\\?\\(?=[a-z]:)/i, "");
    if (/^([\\/]{2}|\\\?\?\\)/.test(target)) throw new Refused("invalid_path");
    return refuseNetworkLinks(resolve(dirname(current), target, ...parts.slice(index + 1)), readLink, depth + 1);
  }
}

/**
 * @param {object} deps
 * @param {() => any} deps.getMain jendela utama Works; hanya frame utamanya yang boleh memanggil
 * @param {(url: string) => boolean} deps.isTrustedUrl
 * @param {(path: string, conversationId: string|null) => Promise<{inside: boolean, forbidden: boolean, canonical: boolean}>} deps.authorize keputusan backend
 * @param {(options: object) => Promise<{canceled: boolean, filePaths: string[]}>} deps.showOpenDialog
 * @param {string} deps.grantsFile catatan berkas pilihan dialog (di folder data Works, tidak terjangkau UI)
 * @param {string[]} deps.protectedRoots folder yang tidak pernah dibaca apa pun jawaban backend
 * Dependensi lain (izin tulis, dialog simpan, cadangan) diteruskan ke createFileSave.
 */
export function createFilePreview({ getMain, isTrustedUrl, authorize, showOpenDialog, grantsFile, protectedRoots = [], onNetwork = async () => false, open = openHandle, readLink = readlink, interval = 500, ...saveDeps }) {
  const watches = new Map(); // id -> () => void
  const tracked = new WeakSet();
  let nextId = 0;
  let pending = 0;
  let generation = 0;
  let grants = null;

  const loadGrants = () => {
    if (grants) return grants;
    try {
      const saved = JSON.parse(readFileSync(grantsFile, "utf8"));
      grants = new Map(saved.filter((path) => typeof path === "string").map((path) => [key(path), path]));
    } catch {
      grants = new Map();
    }
    return grants;
  };

  function addGrant(path) {
    const list = loadGrants();
    list.delete(key(path));
    list.set(key(path), path);
    while (list.size > MAX_GRANTS) list.delete(list.keys().next().value);
    saveGrants();
  }

  const saveGrants = () => writeFileSync(grantsFile, JSON.stringify([...loadGrants().values()]));

  function assertOwner(event) {
    const contents = getMain()?.webContents;
    const frame = event.senderFrame;
    if (!contents || event.sender !== contents || !frame || frame.parent || !isTrustedUrl(frame.url ?? "")) throw new Error("pengirim tidak dipercaya");
  }

  /** Jalur nyata + keputusan akses. `picked` = baru dipilih di dialog, jadi tidak perlu berada di dalam folder. */
  async function locate(value, conversationId, picked = false) {
    const asked = localPath(value);
    // Drive terpetakan ke jaringan hanya dikenali backend (olah teks): ditanya sebelum `lstat`/`realpath` menghubungi servernya.
    if (await onNetwork(asked).catch(() => false)) throw new Refused("invalid_path");
    await refuseNetworkLinks(asked, readLink);
    let real = asked;
    let missing = false;
    try {
      real = await realpath(asked);
    } catch (error) {
      if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw new Refused("unreadable");
      missing = true;
    }
    localPath(real); // drive terpetakan jaringan baru ketahuan sebagai UNC di sini
    if (protectedRoots.some((root) => within(root, real))) throw new Refused("forbidden");
    const answer = await authorize(real, conversationId ?? null).catch(() => null);
    if (!answer) throw new Refused("unavailable");
    if (answer.forbidden !== false) throw new Refused("forbidden");
    if (!missing && answer.canonical !== true) throw new Refused("denied");
    const granted = answer.inside !== true && loadGrants().has(key(real));
    if (!picked && answer.inside !== true && !granted) throw new Refused("denied");
    if (missing) throw new Refused("not_found"); // keberadaan hanya diberitahukan untuk jalur yang boleh dilihat
    return { real, granted };
  }

  async function regularFile(real) {
    const info = await lstat(real, { bigint: true });
    if (!info.isFile()) throw new Refused("not_file");
    return info;
  }

  async function readReal({ real, granted }) {
    const media = mediaByName(real);
    const limit = BigInt(media ? MEDIA_LIMITS[media] : MAX_FILE_BYTES);
    if ((await regularFile(real)).size > limit) throw new Refused("too_large");
    const handle = await open(real, "r");
    try {
      const info = await handle.stat({ bigint: true });
      // Handle harus berkas yang sekarang ada di jalur nyata yang sudah diperiksa: kalau ditukar di antaranya, salah satunya meleset.
      const current = await lstat(real, { bigint: true });
      if (!info.isFile() || !current.isFile() || current.ino !== info.ino || current.dev !== info.dev || (await realpath(real)) !== real) throw new Refused("changed");
      if (info.size > limit) throw new Refused("too_large");
      const buffer = Buffer.alloc(Number(info.size));
      let length = 0;
      while (length < buffer.length) {
        const { bytesRead } = await handle.read(buffer, length, buffer.length - length, length);
        if (!bytesRead) break;
        length += bytesRead;
      }
      const data = buffer.subarray(0, length);
      const result = { ok: true, path: real, size: length, mtimeMs: Number(info.mtimeMs), granted };
      if (media) {
        // Ekstensi gambar/PDF/Office tidak pernah dikirim sebagai teks: `.env` yang diganti nama tidak ikut terbaca.
        const verdict = await checkMedia(media, data);
        if (verdict === "expands_too_much") throw new Refused(verdict);
        return { ...result, binary: true, content: null, ...(verdict === "ok" && { media, bytes: data }) };
      }
      const csv = /\.csv$/i.test(real);
      // CSV UTF-16 berisi byte NUL tetapi tetap teks.
      const wide = csv && ((data[0] === 0xff && data[1] === 0xfe) || (data[0] === 0xfe && data[1] === 0xff));
      const binary = !wide && data.subarray(0, BINARY_PROBE).includes(0);
      const content = binary ? null : wide ? new TextDecoder(data[0] === 0xff ? "utf-16le" : "utf-16be").decode(data) : data.toString("utf8");
      // Byte asli CSV dipakai editor untuk mengenali perubahan di disk.
      return { ...result, binary, content, ...(csv && !binary && data.length <= CSV_BYTES_LIMIT && { bytes: data }) };
    } finally {
      await handle.close();
    }
  }

  async function answer(event, conversationId, work) {
    assertOwner(event);
    if (conversationId != null && (typeof conversationId !== "string" || conversationId.length > 64)) throw new Error("argumen tidak valid");
    try {
      return await work();
    } catch (error) {
      return { ok: false, code: error instanceof Refused ? error.code : "unreadable" };
    }
  }

  function release(id) {
    watches.get(id)?.();
    watches.delete(id);
  }

  const saving = createFileSave(
    { assertOwner, answer, locate, localPath, refuseNetworkLinks: (path) => refuseNetworkLinks(path, readLink), track, Refused, open, protectedRoots, within },
    saveDeps,
  );

  function releaseAll() {
    saving.releaseAll();
    generation += 1;
    for (const id of [...watches.keys()]) release(id);
  }

  function track(contents) {
    if (tracked.has(contents)) return;
    tracked.add(contents);
    contents.on("destroyed", releaseAll);
    contents.on("did-start-navigation", (details) => {
      if (details.isMainFrame && !details.isSameDocument) releaseAll();
    });
  }

  return {
    edit: saving.edit,
    save: saving.save,
    saveCopy: saving.saveCopy,
    versions: saving.versions,
    restore: saving.restore,
    read: (event, path, conversationId) => answer(event, conversationId, async () => readReal(await locate(path, conversationId))),

    /** Tanda `file:changed` saja; isi selalu lewat `read`, yang memeriksa izin lagi. */
    watch: (event, path, conversationId) =>
      answer(event, conversationId, async () => {
        const { sender } = event;
        track(sender);
        if (watches.size + pending >= MAX_WATCHES) throw new Refused("limit");
        const started = generation;
        pending += 1;
        try {
          const { real } = await locate(path, conversationId);
          await regularFile(real);
          if (started !== generation || sender.isDestroyed()) throw new Refused("unavailable");
          const id = (nextId += 1);
          const listener = (now, before) => {
            if (sender.isDestroyed()) return release(id);
            if (now.mtimeMs !== before.mtimeMs || now.size !== before.size || now.ino !== before.ino) sender.send("file:changed", id);
          };
          // Polling: tidak mengunci folder induk di Windows dan tetap jalan setelah berkas dihapus lalu dibuat lagi.
          watchFile(real, { interval, persistent: false }, listener);
          watches.set(id, () => unwatchFile(real, listener));
          return { ok: true, id };
        } finally {
          pending -= 1;
        }
      }),

    unwatch(event, id) {
      assertOwner(event);
      release(id);
    },

    /** Satu-satunya cara memberi izin: dialog sistem. Tidak menerima jalur dari renderer. */
    pick: (event) =>
      answer(event, null, async () => {
        const result = await showOpenDialog({ properties: ["openFile"] });
        const chosen = result.canceled ? null : result.filePaths[0];
        if (!chosen) throw new Refused("canceled");
        const { real } = await locate(chosen, null, true);
        await regularFile(real);
        addGrant(real);
        return { ok: true, path: real };
      }),

    /** Hanya mengurangi daftar izin; jalur dari renderer tidak pernah ditambahkan. */
    revoke(event, path) {
      assertOwner(event);
      if (typeof path !== "string" || !path || path.length > 4096) return;
      const list = loadGrants();
      if (list.delete(key(resolve(path)))) saveGrants();
    },

    releaseAll,
    watchCount: () => watches.size,
  };
}
