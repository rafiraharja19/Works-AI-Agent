// Pemindai profil browser (Fase 34.14b, ADR impor-data-browser §3.6). Hanya MENDAFTAR profil milik akun Windows yang sedang login:
// - akar standar `%LOCALAPPDATA%` (Chrome, Edge: `Local State`) dan `%APPDATA%` (Firefox: `profiles.ini`), semuanya wajib berada di folder pengguna;
// - isi DB (Bookmarks/History/places.sqlite/cookies.sqlite) TIDAK dibaca; hanya lstat untuk tahu kategori mana yang tersedia;
// - symlink/junction yang keluar dari akar profil, jalur di luar folder pengguna, dan nama profil bertanda path ditolak;
// - cookie Chrome/Edge tidak ditawarkan (v20 app-bound, ADR §4); cookie hanya untuk Firefox.
import { createHash } from "node:crypto";
import { lstat, open, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join, resolve, sep } from "node:path";

export const BROWSERS = ["chrome", "edge", "firefox"];
export const CATEGORIES = ["bookmarks", "history", "cookies"];
const MAX_PROFILES = 32;
const MAX_META_BYTES = 1024 * 1024;
const CHROMIUM_PROFILE_DIR = /^(Default|Profile [1-9]\d{0,2})$/;
const CHROMIUM_FILES = { bookmarks: "Bookmarks", history: "History" };
const FIREFOX_FILES = { bookmarks: "places.sqlite", history: "places.sqlite", cookies: "cookies.sqlite" };

/** Berkas sumber per browser + kategori (nama tetap; sidecar `-wal`/`-shm` ditangani snapshot). */
export function sourceFileFor(browser, category) {
  return (browser === "firefox" ? FIREFOX_FILES : CHROMIUM_FILES)[category] ?? null;
}

const cleanName = (value, fallback) => {
  const text = String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 80);
  return text || fallback;
};
const lower = (p) => p.toLowerCase();
/** `child` sama dengan atau berada di bawah `parent` (Windows: tanpa beda huruf besar/kecil). */
export const within = (child, parent) => lower(child) === lower(parent) || lower(child).startsWith(lower(parent.endsWith(sep) ? parent : parent + sep));

/** realpath(path) bila berada di dalam `parentReal`; selain itu null (tidak ada, symlink/junction keluar, atau galat). */
export async function realInside(path, parentReal) {
  try {
    const real = await realpath(path);
    return within(real, parentReal) ? real : null;
  } catch {
    return null;
  }
}

/** Kategori yang tersedia: berkas reguler (bukan symlink) yang realpath-nya masih di dalam folder profil. Isi tidak dibaca. */
async function availableCategories(browser, profileReal) {
  const out = [];
  for (const category of CATEGORIES) {
    const file = sourceFileFor(browser, category);
    if (!file) continue;
    try {
      const path = join(profileReal, file);
      const info = await lstat(path);
      if (info.isFile() && !info.isSymbolicLink() && (await realInside(path, profileReal))) out.push(category);
    } catch {
      /* tidak ada */
    }
  }
  return out;
}

/** Berkas metadata kecil (Local State / profiles.ini) dibaca terbatas; null bila tidak ada, bukan berkas biasa, atau terlalu besar. */
async function readSmallText(path) {
  let handle;
  try {
    if (!(await lstat(path)).isFile()) return null;
    handle = await open(path, "r");
    const { size } = await handle.stat();
    if (size > MAX_META_BYTES) return null;
    return (await handle.readFile("utf8")).replace(/^﻿/, "");
  } catch {
    return null;
  } finally {
    await handle?.close().catch(() => undefined);
  }
}

/** Id buram per profil: tidak membocorkan path/nama; stabil selama jalur sama. */
export const profileId = (browser, dir) => createHash("sha256").update(`${browser}\0${lower(dir)}`).digest("hex").slice(0, 16);

/** Parser `profiles.ini` minimal: bagian [ProfileN] dengan Name/Path/IsRelative. */
export function parseProfilesIni(text) {
  const profiles = [];
  let cur = null;
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const row = line.trim();
    if (!row || row.startsWith(";") || row.startsWith("#")) continue;
    const section = /^\[(.+)\]$/.exec(row);
    if (section) {
      cur = /^Profile\d+$/i.test(section[1]) ? { name: "", path: "", relative: true } : null;
      if (cur) profiles.push(cur);
      continue;
    }
    if (!cur) continue;
    const eq = row.indexOf("=");
    if (eq < 0) continue;
    const key = row.slice(0, eq).trim().toLowerCase();
    const value = row.slice(eq + 1).trim();
    if (key === "name") cur.name = value;
    else if (key === "path") cur.path = value;
    else if (key === "isrelative") cur.relative = value !== "0";
  }
  return profiles.filter((p) => p.path);
}

/**
 * Daftar profil terdeteksi. Setiap entri: {id, browser, name, categories, dir}; `dir` (realpath) HANYA untuk modul snapshot di main
 * dan tidak boleh keluar dari main: kirim ke renderer lewat `publicProfiles`.
 * Bukan Windows = daftar kosong.
 */
export async function detectProfiles({ env = process.env, home = homedir(), platform = process.platform } = {}) {
  if (platform !== "win32") return [];
  let homeReal;
  try {
    homeReal = await realpath(home);
  } catch {
    return [];
  }
  const rootOf = async (base, ...rest) => {
    if (!base || !isAbsolute(base)) return null;
    return realInside(join(resolve(base), ...rest), homeReal);
  };
  const found = [];
  const add = async (browser, name, dir) => {
    if (found.length >= MAX_PROFILES) return;
    const categories = await availableCategories(browser, dir);
    if (categories.length) found.push({ id: profileId(browser, dir), browser, name, categories, dir });
  };

  for (const [browser, vendor] of [["chrome", ["Google", "Chrome"]], ["edge", ["Microsoft", "Edge"]]]) {
    const root = await rootOf(env.LOCALAPPDATA, ...vendor, "User Data");
    if (!root) continue;
    let info = {};
    try {
      info = JSON.parse((await readSmallText(join(root, "Local State"))) ?? "{}")?.profile?.info_cache ?? {};
    } catch {
      /* Local State rusak: pakai nama folder */
    }
    const keys = Object.keys(info && typeof info === "object" ? info : {}).filter((key) => CHROMIUM_PROFILE_DIR.test(key));
    if (!keys.includes("Default")) keys.unshift("Default");
    for (const key of [...new Set(keys)].sort()) {
      const dir = await realInside(join(root, key), root);
      if (dir) await add(browser, cleanName(info[key]?.name, key), dir);
    }
  }

  const ffRoot = await rootOf(env.APPDATA, "Mozilla", "Firefox");
  if (ffRoot) {
    for (const entry of parseProfilesIni((await readSmallText(join(ffRoot, "profiles.ini"))) ?? "")) {
      // Relatif: harus di dalam akar Firefox. Absolut: cukup di dalam folder pengguna (profil Firefox boleh dipindah).
      const target = entry.relative ? join(ffRoot, entry.path.replace(/\//g, sep)) : entry.path;
      if (!entry.relative && !isAbsolute(target)) continue;
      const dir = await realInside(target, entry.relative ? ffRoot : homeReal);
      if (dir) await add("firefox", cleanName(entry.name, "Firefox"), dir);
    }
  }
  return found;
}

/** Bentuk aman untuk renderer: tanpa path absolut. */
export const publicProfiles = (profiles) => profiles.map(({ id, browser, name, categories }) => ({ id, browser, name, categories: [...categories] }));
