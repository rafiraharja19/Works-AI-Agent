// Impor bookmark dari berkas HTML (Fase 34.10, E-5 butir 2, ADR impor-data-browser §3.4). Seluruhnya di proses main:
// - berkas dipilih lewat dialog OS (renderer tidak pernah memberi path); >5 MB ditolak sebelum dibaca penuh, parse berhenti di 5.000 entri;
// - hanya URL http/https tanpa kredensial; judul = teks polos (tag dibuang, kontrol dibuang, dipangkas); folder dipertahankan;
// - hasil parse ditahan di memori sampai pemilik konfirmasi; batal/ganti berkas = tidak ada yang tertulis;
// - penyimpanan = berkas JSON milik proses main (pola browser-history.mjs), BUKAN works.db; tidak pernah ke agen/model/log;
// - audit hanya jumlah (tanpa URL, judul, folder, nama berkas).
import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname } from "node:path";

export const MAX_BOOKMARK_BYTES = 5 * 1024 * 1024;
export const MAX_BOOKMARK_ENTRIES = 5000;
export const MAX_BOOKMARK_TITLE = 200;
export const MAX_BOOKMARK_FOLDER = 100;
export const MAX_BOOKMARK_DEPTH = 12;
const MAX_URL = 2048;

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (text) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });

/** Judul/nama folder tidak tepercaya: tag dibuang, entitas didekode, kontrol dibuang, dipangkas. Hasil selalu teks polos (UI merender sebagai teks React). */
export const cleanText = (raw, max) =>
  decode(String(raw ?? "").replace(/<[^>]*>/g, ""))
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/** URL bookmark: hanya http/https; kredensial dibuang; query dan fragment dipertahankan (bookmark harus membuka halaman yang sama). */
export function bookmarkUrl(raw) {
  try {
    const url = new URL(decode(String(raw ?? "")).trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.username = "";
    url.password = "";
    return url.href.length <= MAX_URL ? url.href : null;
  } catch {
    return null;
  }
}

const hrefOf = (attrs) => /(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs)?.slice(1).find((v) => v !== undefined) ?? "";

/**
 * Parser format Netscape (ekspor Chrome/Edge/Firefox) tanpa DOM dan tanpa eksekusi: hanya memindai tag DL/H3/A.
 * Berhenti setelah MAX_BOOKMARK_ENTRIES tag <A> (diterima atau dilewati).
 * @returns {{ folders: {id: string, name: string, parent: string|null}[], items: {url: string, title: string, folder: string}[], skipped: number, truncated: boolean }}
 */
export function parseBookmarkHtml(html, { maxEntries = MAX_BOOKMARK_ENTRIES } = {}) {
  const folders = [{ id: "f0", name: "", parent: null }]; // f0 = akar virtual (bookmark tanpa folder)
  const items = [];
  const stack = ["f0"];
  let pending = null; // folder dari H3 yang menunggu DL-nya
  let skipped = 0;
  let seen = 0;
  let truncated = false;
  const re = /<(\/?)(dl|h3|a)\b([^>]*)>/gi;
  let match;
  while ((match = re.exec(html))) {
    const [, close, tag, attrs] = match;
    const name = tag.toLowerCase();
    if (name === "dl") {
      if (close) {
        if (stack.length > 1) stack.pop();
      } else {
        stack.push(pending ?? stack.at(-1));
        pending = null;
      }
    } else if (!close) {
      const end = html.slice(re.lastIndex).search(name === "h3" ? /<\/h3\s*>/i : /<\/a\s*>/i);
      const inner = end < 0 ? "" : html.slice(re.lastIndex, re.lastIndex + end);
      if (name === "h3") {
        const parent = stack.at(-1);
        if (stack.length > MAX_BOOKMARK_DEPTH) {
          pending = parent; // terlalu dalam: isi digabung ke folder induk
        } else {
          const id = `f${folders.length}`;
          folders.push({ id, name: cleanText(inner, MAX_BOOKMARK_FOLDER) || "Folder", parent });
          pending = id;
        }
      } else {
        if (seen >= maxEntries) {
          truncated = true;
          break;
        }
        seen += 1;
        const url = bookmarkUrl(hrefOf(attrs));
        if (url) items.push({ url, title: cleanText(inner, MAX_BOOKMARK_TITLE) || url.slice(0, MAX_BOOKMARK_TITLE), folder: stack.at(-1) });
        else skipped += 1;
      }
    }
  }
  return { folders, items, skipped, truncated };
}

/** Pratinjau untuk renderer: hanya nama folder dan jumlah (tanpa URL/judul). Folder kosong (tanpa bookmark langsung dan tanpa turunan berisi) dibuang. */
export function previewOf(parsed) {
  const count = new Map();
  for (const item of parsed.items) count.set(item.folder, (count.get(item.folder) ?? 0) + 1);
  const keep = new Set();
  for (const f of parsed.folders) {
    if (!count.get(f.id)) continue;
    for (let cur = f; cur; cur = parsed.folders.find((p) => p.id === cur.parent)) if (cur.id !== "f0" || count.get("f0")) keep.add(cur.id); // akar virtual hanya bila punya bookmark sendiri
  }
  return parsed.folders.filter((f) => keep.has(f.id)).map((f) => ({ id: f.id, name: f.id === "f0" ? "" : f.name, parent: keep.has(f.parent) ? f.parent : null, count: count.get(f.id) ?? 0 }));
}

function sanitizeStored(data) {
  if (!data || !Array.isArray(data.folders) || !Array.isArray(data.items)) return { folders: [], items: [] };
  const folders = [];
  const ids = new Set();
  for (const f of data.folders.slice(0, MAX_BOOKMARK_ENTRIES + 1)) {
    if (typeof f?.id !== "string" || ids.has(f.id)) continue;
    ids.add(f.id);
    folders.push({ id: f.id.slice(0, 20), name: cleanText(f.name, MAX_BOOKMARK_FOLDER), parent: typeof f.parent === "string" ? f.parent.slice(0, 20) : null });
  }
  const items = [];
  for (const item of data.items.slice(0, MAX_BOOKMARK_ENTRIES)) {
    const url = bookmarkUrl(item?.url);
    if (url && ids.has(item.folder)) items.push({ url, title: cleanText(item.title, MAX_BOOKMARK_TITLE) || url.slice(0, MAX_BOOKMARK_TITLE), folder: item.folder });
  }
  return { folders, items };
}

/** @param {{ file: string, fs?: object }} options */
export function createBookmarkStore({ file, fs = { mkdir, readFile, rename, rm, writeFile } }) {
  let data = null;
  const load = async () => {
    if (data) return data;
    try {
      data = sanitizeStored(JSON.parse(await fs.readFile(file, "utf8")));
    } catch {
      data = { folders: [], items: [] }; // tidak ada / rusak: mulai kosong
    }
    return data;
  };
  const write = async (next) => {
    const tmp = `${file}.${randomUUID()}.tmp`;
    try {
      await fs.mkdir(dirname(file), { recursive: true });
      await fs.writeFile(tmp, JSON.stringify(next), { encoding: "utf8", mode: 0o600 });
      await fs.rename(tmp, file); // atomik: berkas lama utuh bila gagal
    } catch (error) {
      await fs.rm(tmp, { force: true }).catch(() => undefined);
      throw error;
    }
    data = next;
  };
  return {
    async view() {
      const { folders, items } = await load();
      return { folders: folders.map((f) => ({ ...f })), items: items.map((i) => ({ ...i })) };
    },
    /** Ganti seluruh isi (impor baru menggantikan impor lama). Galat tulis dilempar dan isi lama tidak berubah. */
    replace: (next) => write(sanitizeStored(next)),
    async clear() {
      const { items } = await load();
      await write({ folders: [], items: [] });
      return items.length;
    },
  };
}

/** Baca berkas teks dengan batas ukuran: null bila bukan berkas biasa atau lebih besar dari `maxBytes` (tidak pernah membaca lebih dari maxBytes+1). Dipakai juga oleh impor cookie (34.14). */
export async function readTextLimited(fs, path, maxBytes) {
  const info = await fs.stat(path);
  if (!info.isFile() || info.size > maxBytes) return null;
  const handle = await fs.open(path, "r");
  try {
    const buffer = Buffer.alloc(maxBytes + 1);
    const { bytesRead } = await handle.read(buffer, 0, maxBytes + 1, 0);
    return bytesRead > maxBytes ? null : { text: buffer.subarray(0, bytesRead).toString("utf8"), size: bytesRead };
  } finally {
    await handle.close();
  }
}

/**
 * @param {object} deps
 * @param {(event: object) => void} deps.assertTrusted   melempar bila pengirim bukan jendela Works
 * @param {(options: object) => Promise<{canceled: boolean, filePaths: string[]}>} deps.showOpenDialog
 * @param {ReturnType<typeof createBookmarkStore>} deps.store
 * @param {(entry: {action: string, imported?: number, skipped?: number}) => Promise<void>} deps.audit  jumlah saja
 */
export function createBookmarkImport({ assertTrusted, showOpenDialog, store, audit = async () => {}, log = () => {}, fs = { open, stat }, maxBytes = MAX_BOOKMARK_BYTES, profileSource = null }) {
  let pending = null; // { token, parsed } : satu-satunya hasil parse yang menunggu konfirmasi
  let generation = 0; // naik tiap pick/cancel: hasil baca profil yang terlambat (setelah batal) dibuang
  const record = (entry) => void Promise.resolve(audit(entry)).catch((error) => log(`audit bookmark gagal: ${error?.message ?? "?"}`));

  const readLimited = (path) => readTextLimited(fs, path, maxBytes);

  return {
    /** Dialog berkas OS + parse + pratinjau. Tidak menulis apa pun. */
    async pick(event) {
      assertTrusted(event);
      generation += 1;
      pending = null;
      const chosen = await showOpenDialog({ title: "Import bookmarks", properties: ["openFile"], filters: [{ name: "Bookmarks (HTML)", extensions: ["html", "htm"] }] });
      if (chosen.canceled || !chosen.filePaths?.[0]) return { status: "cancelled" };
      const path = chosen.filePaths[0];
      let file;
      try {
        file = await readLimited(path);
      } catch {
        record({ action: "rejected" });
        return { status: "rejected", reason: "unreadable" };
      }
      if (!file) {
        record({ action: "rejected" });
        return { status: "rejected", reason: "too-large" };
      }
      const parsed = parseBookmarkHtml(file.text);
      if (parsed.items.length === 0) {
        record({ action: "rejected" });
        return { status: "rejected", reason: "empty" };
      }
      pending = { token: randomUUID(), parsed };
      return { status: "preview", token: pending.token, fileName: cleanText(basename(path), 120), size: file.size, total: parsed.items.length, skipped: parsed.skipped, truncated: parsed.truncated, folders: previewOf(parsed) };
    },
    /** Konfirmasi: hanya folder yang dipilih; menulis sekali (atomik) lalu melepas hasil parse. */
    async commit(event, request) {
      assertTrusted(event);
      const { token, folders } = request && typeof request === "object" ? request : {};
      if (!pending || typeof token !== "string" || token !== pending.token) throw new Error("tidak ada impor yang menunggu");
      if (!Array.isArray(folders) || folders.length > MAX_BOOKMARK_ENTRIES + 1 || !folders.every((f) => typeof f === "string")) throw new Error("pilihan folder tidak valid");
      const chosen = new Set(folders);
      const { parsed } = pending;
      const items = parsed.items.filter((item) => chosen.has(item.folder));
      if (items.length === 0) throw new Error("pilih minimal satu folder");
      const used = new Set(items.map((i) => i.folder));
      const keep = new Set();
      for (const f of parsed.folders) if (used.has(f.id)) for (let cur = f; cur; cur = parsed.folders.find((p) => p.id === cur.parent)) keep.add(cur.id);
      await store.replace({ folders: parsed.folders.filter((f) => keep.has(f.id)), items }); // galat = tidak ada data parsial, pending tetap
      const result = { imported: items.length, skipped: parsed.skipped + (parsed.items.length - items.length) };
      pending = null;
      record({ action: "import", ...result });
      return result;
    },
    /** 34.14c: profil browser terdeteksi (id buram + nama; tanpa path). Kosong bila sumber tidak ada. */
    async profiles(event) {
      assertTrusted(event);
      return profileSource ? profileSource.list() : [];
    },
    /** 34.14c: konfirmasi OS -> salinan profil -> parse -> hapus salinan -> pratinjau yang sama dengan impor berkas. Tidak menulis apa pun. */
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
        const reason = typeof error?.code === "string" ? error.code : "failed";
        return { status: "error", reason };
      }
      if (mine !== generation) return { status: "cancelled" }; // dibatalkan saat menunggu konfirmasi OS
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
      return { status: "preview", token: pending.token, fileName: read.profile, browser: read.browser, profile: read.profile, size: read.size, total: parsed.items.length, skipped: parsed.skipped, truncated: parsed.truncated, folders: previewOf(parsed) };
    },
    cancel(event) {
      assertTrusted(event);
      generation += 1;
      if (pending) record({ action: "cancel" });
      pending = null;
    },
    async list(event) {
      assertTrusted(event);
      return store.view();
    },
    async remove(event) {
      assertTrusted(event);
      const removed = await store.clear();
      record({ action: "delete", imported: Math.min(removed, MAX_BOOKMARK_ENTRIES) });
      return { removed };
    },
  };
}
