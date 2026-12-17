// Bookmark langsung dari profil browser (Fase 34.14c, ADR impor-data-browser §0/§3.4/§3.6/§7 U-2). Hanya di proses main.
// - Chromium: JSON `Bookmarks`; Firefox: `places.sqlite` (+ -wal/-shm) dibuka READ-ONLY pada SALINAN snapshot (node:sqlite bawaan runtime).
// - Keamanan URL/judul/batas DIPAKAI ULANG dari bookmark-import.mjs (bookmarkUrl, cleanText, MAX_*): tidak ada parser keamanan kedua.
// - Hasil memakai bentuk yang sama dengan parseBookmarkHtml ({folders, items, skipped, truncated}) sehingga pratinjau/commit/penyimpanan 34.10 dipakai ulang.
// - Renderer hanya menerima id profil buram + nama tampilan; path absolut tidak pernah keluar dari main.
import { readFile, stat } from "node:fs/promises";
import { MAX_BOOKMARK_DEPTH, MAX_BOOKMARK_ENTRIES, MAX_BOOKMARK_FOLDER, MAX_BOOKMARK_TITLE, bookmarkUrl, cleanText } from "../bookmark-import.mjs";
import { publicProfiles } from "./profiles.mjs";

const BROWSER_LABEL = { chrome: "Chrome", edge: "Edge", firefox: "Firefox" };
const CHROMIUM_ROOTS = [["bookmark_bar", "Bookmarks bar"], ["other", "Other bookmarks"], ["synced", "Mobile bookmarks"]];
const FIREFOX_ROOTS = [["menu________", "Bookmarks menu"], ["toolbar_____", "Bookmarks bar"], ["unfiled_____", "Other bookmarks"], ["mobile______", "Mobile bookmarks"]];

/** Penampung hasil: folder f0 = akar virtual (sama dengan parser HTML), batas entri/kedalaman seragam. */
function createCollector(maxEntries) {
  const folders = [{ id: "f0", name: "", parent: null }];
  const items = [];
  let skipped = 0;
  let seen = 0;
  let truncated = false;
  return {
    folders,
    items,
    result: () => ({ folders, items, skipped, truncated }),
    /** Folder baru di bawah `parent`; terlalu dalam = isinya digabung ke induk (id induk dikembalikan). */
    folder(name, parent, depth) {
      if (depth > MAX_BOOKMARK_DEPTH || folders.length > maxEntries) return parent;
      const id = `f${folders.length}`;
      folders.push({ id, name: cleanText(name, MAX_BOOKMARK_FOLDER) || "Folder", parent });
      return id;
    },
    /** false = batas tercapai, berhenti. */
    entry(rawUrl, rawTitle, folder) {
      if (seen >= maxEntries) {
        truncated = true;
        return false;
      }
      seen += 1;
      const url = bookmarkUrl(rawUrl);
      if (url) items.push({ url, title: cleanText(rawTitle, MAX_BOOKMARK_TITLE) || url.slice(0, MAX_BOOKMARK_TITLE), folder });
      else skipped += 1;
      return true;
    },
  };
}

/** JSON `Bookmarks` Chromium: akar bookmark_bar/other/synced, folder bersarang, hanya node `url` http(s). */
export function parseChromiumBookmarks(text, { maxEntries = MAX_BOOKMARK_ENTRIES } = {}) {
  let root;
  try {
    root = JSON.parse(String(text).replace(/^﻿/, ""))?.roots;
  } catch {
    return null;
  }
  if (!root || typeof root !== "object") return null;
  const out = createCollector(maxEntries);
  let stop = false;
  const walk = (node, folder, depth) => {
    for (const child of Array.isArray(node?.children) ? node.children : []) {
      if (stop) return;
      if (child?.type === "url") stop = !out.entry(child.url, child.name, folder);
      else if (child?.type === "folder") walk(child, out.folder(child.name, folder, depth), depth + 1);
    }
  };
  for (const [key, label] of CHROMIUM_ROOTS) {
    if (stop) break;
    const node = root[key];
    if (node && typeof node === "object" && Array.isArray(node.children)) walk(node, out.folder(label, "f0", 1), 2);
  }
  return out.result();
}

/** `places.sqlite` Firefox pada salinan, read-only. Tag (`tags________`) dan URL `place:`/`javascript:` dibuang; separator diabaikan. */
export async function parseFirefoxPlaces(dbPath, { maxEntries = MAX_BOOKMARK_ENTRIES, openDb = null } = {}) {
  const open = openDb ?? (async (path) => new (await import("node:sqlite")).DatabaseSync(path, { readOnly: true }));
  const db = await open(dbPath);
  try {
    const rootRow = db.prepare("SELECT id FROM moz_bookmarks WHERE guid = 'root________'").get();
    if (!rootRow) return null;
    const tags = db.prepare("SELECT id FROM moz_bookmarks WHERE guid = 'tags________'").get()?.id ?? -1;
    const folderRows = db.prepare("SELECT id, parent, title, guid FROM moz_bookmarks WHERE type = 2 AND id != ? AND parent != ? ORDER BY parent, position LIMIT ?").all(tags, tags, maxEntries + 1);
    const bookmarkRows = db
      .prepare("SELECT b.parent AS parent, b.title AS title, p.url AS url FROM moz_bookmarks b JOIN moz_places p ON p.id = b.fk WHERE b.type = 1 AND b.parent != ? ORDER BY b.parent, b.position LIMIT ?")
      .all(tags, maxEntries + 1);
    const childrenOf = new Map();
    for (const f of folderRows) childrenOf.set(f.parent, [...(childrenOf.get(f.parent) ?? []), f]);
    const itemsOf = new Map();
    for (const b of bookmarkRows) itemsOf.set(b.parent, [...(itemsOf.get(b.parent) ?? []), b]);
    const out = createCollector(maxEntries);
    let stop = false;
    const walk = (rowId, folder, depth) => {
      for (const b of itemsOf.get(rowId) ?? []) {
        if (stop) return;
        stop = !out.entry(b.url, b.title, folder);
      }
      for (const f of childrenOf.get(rowId) ?? []) {
        if (stop) return;
        walk(f.id, out.folder(f.title, folder, depth), depth + 1);
      }
    };
    for (const [guid, label] of FIREFOX_ROOTS) {
      if (stop) break;
      const row = folderRows.find((f) => f.parent === rootRow.id && f.guid === guid);
      if (row) walk(row.id, out.folder(label, "f0", 1), 2);
    }
    return out.result();
  } finally {
    db.close(); // Windows: berkas salinan tidak bisa dihapus selama masih terbuka
  }
}

/**
 * Sumber bookmark dari profil: `list()` aman untuk renderer; `read(profileId)` = konfirmasi OS -> snapshot -> parse -> hapus salinan.
 * @param {{ list: () => Promise<object[]>, withSnapshot: (id: string, category: string, fn: Function) => Promise<any> }} snapshot hasil createProfileSnapshot
 * @param {() => Promise<object[]>} detect  profil dengan path internal (hanya untuk mencari browser + nama; path tidak dikembalikan)
 */
export function createProfileBookmarkSource({ snapshot, detect, parseChromium = parseChromiumBookmarks, parseFirefox = parseFirefoxPlaces, readText = (path) => readFile(path, "utf8") }) {
  return {
    async list() {
      return publicProfiles((await detect()).filter((p) => p.categories.includes("bookmarks")));
    },
    /** @returns {Promise<{ parsed: object|null, browser: string, profile: string, size: number }>} galat snapshot dilempar apa adanya (SnapshotError). */
    async read(profileId) {
      const info = (await detect()).find((p) => p.id === profileId);
      const browser = info?.browser ?? "";
      const profile = cleanText(info?.name ?? "", 80);
      const { parsed, size } = await snapshot.withSnapshot(profileId, "bookmarks", async ({ files }) => {
        if (browser === "firefox") return { parsed: await parseFirefox(files.main), size: (await stat(files.main)).size };
        const text = await readText(files.main);
        return { parsed: parseChromium(text), size: Buffer.byteLength(text) };
      });
      return { parsed, browser: BROWSER_LABEL[browser] ?? "", profile, size };
    },
  };
}
