// Impor cookie dari berkas ekspor (Fase 34.14, ADR impor-data-browser §3.1 / U-4). Seluruhnya di proses main:
// - berkas dipilih lewat dialog OS (renderer tidak pernah memberi path); >5 MB ditolak; parse berhenti di 5.000 cookie, maks 200 domain;
// - format Netscape `cookies.txt` dan JSON ekspor ekstensi (array atau {cookies:[...]}); kedaluwarsa, host lokal/loopback/privat dan nilai tak sah dibuang;
// - NILAI cookie hanya hidup di memori main (`pending`) sampai ditulis ke sesi `persist:works-browser` lalu dilepas. Renderer hanya melihat domain + jumlah;
//   audit, log, dan pesan galat tidak pernah memuat nilai, nama cookie, atau nama berkas; tidak ke works.db, agen, atau berkas lain;
// - persetujuan per domain (default kosong ada di UI; di sini domain terpilih wajib subset dari berkas dan minimal satu);
// - manifest berkas (domain/path/nama, TANPA nilai) hanya untuk "Delete imported data".
import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { isIP } from "node:net";
import { cleanText, readTextLimited } from "./bookmark-import.mjs";

export const MAX_COOKIE_BYTES = 5 * 1024 * 1024;
export const MAX_COOKIES = 5000;
export const MAX_COOKIE_DOMAINS = 200;
const MAX_NAME = 256;
const MAX_VALUE = 4096;
const MAX_PATH = 1024;
const MAX_HOST = 253;
const CONTROL = /[\u0000-\u001f\u007f]/;
const LABEL = /^[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?$/;
const SAME_SITE = { no_restriction: "no_restriction", none: "no_restriction", lax: "lax", strict: "strict", unspecified: "unspecified", "": "unspecified" };

/** Host yang tidak boleh menerima cookie impor: loopback, lokal, privat, link-local, satu label (intranet), IPv6, atau memuat port. */
export function isBlockedHost(host) {
  if (!host || host.includes(":") || host.includes("[")) return true;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".lan") || host.endsWith(".home.arpa")) return true;
  if (isIP(host) === 4) {
    const [a, b] = host.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
  }
  return !host.includes(".");
}

/** Domain cookie ternormalisasi (tanpa titik awal, huruf kecil) atau null bila tidak sah/diblokir. */
export function normalizeDomain(raw) {
  const host = String(raw ?? "").trim().replace(/^\./, "").toLowerCase();
  if (!host || host.length > MAX_HOST || isBlockedHost(host)) return null;
  if (isIP(host) === 4) return host;
  return host.split(".").every((label) => LABEL.test(label)) ? host : null;
}

const toBool = (v) => v === true || (typeof v === "string" && v.trim().toUpperCase() === "TRUE") || v === 1;

/** Satu rekaman mentah -> cookie bersih atau {skip:reason}. `expires` dalam detik epoch (0/kosong = cookie sesi). */
function build(raw, now) {
  const name = String(raw.name ?? "");
  const value = String(raw.value ?? "");
  if (!name || name.length > MAX_NAME || CONTROL.test(name) || /[\s;=,"]/.test(name)) return { skip: "invalid" };
  if (value.length > MAX_VALUE || CONTROL.test(value) || value.includes(";")) return { skip: "invalid" };
  const domain = normalizeDomain(raw.domain);
  if (!domain) return { skip: "host" };
  let path = String(raw.path ?? "/") || "/";
  if (!path.startsWith("/") || path.length > MAX_PATH || CONTROL.test(path) || path.includes(";")) path = "/";
  let expires = Number(raw.expires ?? 0);
  if (!Number.isFinite(expires) || expires < 0) return { skip: "invalid" };
  if (expires > 1e11) expires = Math.floor(expires / 1000); // ekspor dalam milidetik
  if (expires > 0 && expires <= now) return { skip: "expired" };
  const sameSite = SAME_SITE[String(raw.sameSite ?? "").toLowerCase()];
  if (!sameSite) return { skip: "invalid" };
  return { cookie: { name, value, domain, path, secure: toBool(raw.secure), httpOnly: toBool(raw.httpOnly), sameSite, hostOnly: Boolean(raw.hostOnly), expires } };
}

function* netscapeRows(text) {
  for (const line of text.split(/\r?\n/)) {
    let row = line.trim();
    if (!row) continue;
    let httpOnly = false;
    if (row.startsWith("#HttpOnly_")) {
      httpOnly = true;
      row = row.slice("#HttpOnly_".length);
    } else if (row.startsWith("#")) continue;
    const f = row.split("\t");
    if (f.length < 7) {
      yield null;
      continue;
    }
    // Nilai boleh memuat tab: gabungkan sisa kolom.
    yield { domain: f[0], hostOnly: !toBool(f[1]), path: f[2], secure: f[3], expires: f[4], name: f[5], value: f.slice(6).join("\t"), httpOnly };
  }
}

function* jsonRows(data) {
  const list = Array.isArray(data) ? data : Array.isArray(data?.cookies) ? data.cookies : null;
  if (!list) return;
  for (const c of list) {
    if (!c || typeof c !== "object" || Array.isArray(c)) {
      yield null;
      continue;
    }
    yield { name: c.name, value: c.value, domain: c.domain ?? c.host, path: c.path, secure: c.secure, httpOnly: c.httpOnly, sameSite: c.sameSite, expires: c.session ? 0 : (c.expirationDate ?? c.expires ?? c.expiry ?? 0), hostOnly: c.hostOnly === true || (typeof c.domain === "string" && !c.domain.startsWith(".") && c.hostOnly !== false) };
  }
}

/**
 * Parser tanpa efek samping. Berhenti setelah MAX_COOKIES rekaman (diterima atau dilewati); cookie dari domain ke-201 dst dilewati.
 * @returns {{ cookies: object[], skipped: number, truncated: boolean, domainsTruncated: boolean, format: "netscape"|"json"|"unknown" }}
 */
export function parseCookieFile(text, { now = Math.floor(Date.now() / 1000), maxCookies = MAX_COOKIES, maxDomains = MAX_COOKIE_DOMAINS } = {}) {
  const body = String(text ?? "").replace(/^﻿/, "");
  const head = body.trimStart()[0];
  let rows;
  let format = "netscape";
  if (head === "[" || head === "{") {
    format = "json";
    try {
      rows = jsonRows(JSON.parse(body));
    } catch {
      return { cookies: [], skipped: 0, truncated: false, domainsTruncated: false, format: "unknown" };
    }
  } else rows = netscapeRows(body);
  return collectCookies(rows, { now, maxCookies, maxDomains, format });
}

/**
 * Validator + penghitung batas BERSAMA untuk semua sumber (berkas dan profil Firefox 34.14e): satu jalur, tidak ada validator kedua.
 * `rows` = iterable rekaman mentah ({name, value, domain, path, secure, httpOnly, sameSite, expires, hostOnly}) atau null (rusak).
 */
export function collectCookies(rows, { now = Math.floor(Date.now() / 1000), maxCookies = MAX_COOKIES, maxDomains = MAX_COOKIE_DOMAINS, format = "netscape" } = {}) {
  const cookies = [];
  const domains = new Set();
  const seen = new Set();
  let skipped = 0;
  let count = 0;
  let truncated = false;
  let domainsTruncated = false;
  for (const raw of rows) {
    if (count >= maxCookies) {
      truncated = true;
      break;
    }
    count += 1;
    const result = raw ? build(raw, now) : { skip: "invalid" };
    if (!result.cookie) {
      skipped += 1;
      continue;
    }
    const c = result.cookie;
    if (!domains.has(c.domain) && domains.size >= maxDomains) {
      domainsTruncated = true;
      skipped += 1;
      continue;
    }
    const key = `${c.domain}\t${c.path}\t${c.name}\t${c.hostOnly}`;
    if (seen.has(key)) {
      skipped += 1; // duplikat: yang pertama menang
      continue;
    }
    seen.add(key);
    domains.add(c.domain);
    cookies.push(c);
  }
  return { cookies, skipped, truncated, domainsTruncated, format };
}

/** Pratinjau untuk renderer: hanya domain + jumlah, urut abjad. */
export function previewOf(cookies) {
  const count = new Map();
  for (const c of cookies) count.set(c.domain, (count.get(c.domain) ?? 0) + 1);
  return [...count].sort(([a], [b]) => a.localeCompare(b)).map(([domain, n]) => ({ domain, count: n }));
}

const urlOf = (c) => `${c.secure ? "https" : "http"}://${c.domain}${c.path}`;

/** Manifest impor (domain/path/nama/secure, TANPA nilai) di berkas JSON milik proses main; hanya untuk menghapus apa yang kita impor. */
export function createCookieManifest({ file, fs = { mkdir, readFile, rename, rm, writeFile } }) {
  const clean = (data) =>
    (Array.isArray(data) ? data : [])
      .filter((e) => typeof e?.name === "string" && typeof e?.domain === "string" && typeof e?.path === "string")
      .slice(0, MAX_COOKIES * 4)
      .map((e) => ({ name: e.name, domain: e.domain, path: e.path, secure: Boolean(e.secure) }));
  return {
    async load() {
      try {
        return clean(JSON.parse(await fs.readFile(file, "utf8")));
      } catch {
        return [];
      }
    },
    async save(entries) {
      const tmp = `${file}.${randomUUID()}.tmp`;
      try {
        await fs.mkdir(dirname(file), { recursive: true });
        await fs.writeFile(tmp, JSON.stringify(clean(entries)), { encoding: "utf8", mode: 0o600 });
        await fs.rename(tmp, file);
      } catch (error) {
        await fs.rm(tmp, { force: true }).catch(() => undefined);
        throw error;
      }
    },
  };
}

/**
 * @param {object} deps
 * @param {(event: object) => void} deps.assertTrusted
 * @param {(options: object) => Promise<{canceled: boolean, filePaths: string[]}>} deps.showOpenDialog
 * @param {() => {cookies: {set: Function, get: Function, remove: Function}}} deps.getSession   sesi `persist:works-browser` SAJA (bukan partisi agen)
 * @param {ReturnType<typeof createCookieManifest>} deps.manifest
 * @param {(entry: {action: string, imported?: number, skipped?: number, domains?: number}) => Promise<void>} deps.audit  jumlah saja
 */
export function createCookieImport({ assertTrusted, showOpenDialog, getSession, manifest, profileSource = null, audit = async () => {}, log = () => {}, fs = { open, stat }, maxBytes = MAX_COOKIE_BYTES, now = () => Math.floor(Date.now() / 1000) }) {
  let pending = null; // { token, parsed }: satu-satunya hasil parse (dengan nilai) yang menunggu persetujuan
  let generation = 0; // naik tiap pick/pickProfile/cancel: hasil terlambat (batal saat menunggu konfirmasi OS) dibuang
  const record = (entry) => void Promise.resolve(audit(entry)).catch(() => log("audit cookie gagal"));

  async function verify(session, cookie) {
    const found = await session.cookies.get({ url: urlOf(cookie), name: cookie.name });
    return found.some((f) => f.name === cookie.name && f.domain.replace(/^\./, "") === cookie.domain);
  }

  return {
    /** Dialog berkas OS + parse + pratinjau (domain + jumlah). Tidak menulis apa pun. */
    async pick(event) {
      assertTrusted(event);
      generation += 1;
      pending = null;
      const chosen = await showOpenDialog({ title: "Import cookies", properties: ["openFile"], filters: [{ name: "Cookie file (cookies.txt, JSON)", extensions: ["txt", "json"] }, { name: "All files", extensions: ["*"] }] });
      if (chosen.canceled || !chosen.filePaths?.[0]) return { status: "cancelled" };
      const path = chosen.filePaths[0];
      let file;
      try {
        file = await readTextLimited(fs, path, maxBytes);
      } catch {
        record({ action: "rejected" });
        return { status: "rejected", reason: "unreadable" };
      }
      if (!file) {
        record({ action: "rejected" });
        return { status: "rejected", reason: "too-large" };
      }
      const parsed = parseCookieFile(file.text, { now: now() });
      if (parsed.cookies.length === 0) {
        record({ action: "rejected" });
        return { status: "rejected", reason: parsed.format === "unknown" ? "format" : "empty" };
      }
      pending = { token: randomUUID(), parsed };
      return { status: "preview", token: pending.token, fileName: cleanText(basename(path), 120), size: file.size, total: parsed.cookies.length, skipped: parsed.skipped, truncated: parsed.truncated, domainsTruncated: parsed.domainsTruncated, domains: previewOf(parsed.cookies) };
    },
    /** Profil Firefox saja (34.14e); tanpa path. */
    async profiles(event) {
      assertTrusted(event);
      return profileSource ? profileSource.list() : [];
    },
    /** Konfirmasi OS -> salinan -> baca `moz_cookies` -> hapus salinan -> pratinjau domain yang SAMA dengan impor berkas (default kosong). Tidak menulis apa pun. */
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
        return { status: "error", reason: typeof error?.code === "string" ? error.code : "failed" }; // pesan galat tidak diteruskan
      }
      if (mine !== generation) return { status: "cancelled" };
      if (!read.parsed) {
        record({ action: "rejected" });
        return { status: "error", reason: "unreadable" };
      }
      if (read.parsed.cookies.length === 0) {
        record({ action: "rejected" });
        return { status: "error", reason: "empty" };
      }
      const { parsed } = read;
      pending = { token: randomUUID(), parsed };
      return { status: "preview", token: pending.token, fileName: "", browser: read.browser, profile: read.profile, size: read.size, total: parsed.cookies.length, skipped: parsed.skipped, truncated: parsed.truncated, domainsTruncated: parsed.domainsTruncated, domains: previewOf(parsed.cookies) };
    },
    /** Hanya domain terpilih ditulis; verifikasi jar; manifest ditulis setelahnya (gagal manifest = cookie yang baru ditulis dicabut). Nilai dilepas di akhir. */
    async commit(event, request) {
      assertTrusted(event);
      const { token, domains } = request && typeof request === "object" ? request : {};
      if (!pending || typeof token !== "string" || token !== pending.token) throw new Error("tidak ada impor yang menunggu");
      if (!Array.isArray(domains) || domains.length === 0 || domains.length > MAX_COOKIE_DOMAINS || !domains.every((d) => typeof d === "string")) throw new Error("pilihan domain tidak valid");
      const known = new Set(pending.parsed.cookies.map((c) => c.domain));
      if (!domains.every((d) => known.has(d))) throw new Error("pilihan domain tidak valid");
      const chosen = new Set(domains);
      const { parsed } = pending;
      const selected = parsed.cookies.filter((c) => chosen.has(c.domain));
      const session = getSession();
      const written = [];
      let failed = 0;
      for (const c of selected) {
        try {
          await session.cookies.set({ url: urlOf(c), name: c.name, value: c.value, ...(c.hostOnly ? {} : { domain: c.domain }), path: c.path, secure: c.secure, httpOnly: c.httpOnly, sameSite: c.sameSite, ...(c.expires > 0 ? { expirationDate: c.expires } : {}) });
          (await verify(session, c)) ? written.push(c) : (failed += 1);
        } catch {
          failed += 1; // pesan galat Chromium bisa memuat nilai: dibuang
        }
      }
      const entries = written.map((c) => ({ name: c.name, domain: c.domain, path: c.path, secure: c.secure }));
      try {
        const old = await manifest.load();
        const keyOf = (e) => `${e.domain}\t${e.path}\t${e.name}`;
        const have = new Set(entries.map(keyOf));
        await manifest.save([...old.filter((e) => !have.has(keyOf(e))), ...entries]);
      } catch {
        for (const e of entries) await session.cookies.remove(`${e.secure ? "https" : "http"}://${e.domain}${e.path}`, e.name).catch(() => undefined);
        throw new Error("impor dibatalkan: manifest tidak tersimpan");
      }
      const result = { imported: written.length, skipped: parsed.skipped + (parsed.cookies.length - selected.length), failed, domains: new Set(written.map((c) => c.domain)).size };
      pending = null;
      record({ action: "import", imported: result.imported, skipped: result.skipped, failed, domains: result.domains });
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
      return { count: (await manifest.load()).length };
    },
    /** Hapus hanya cookie yang kita impor (manifest); cookie lain di sesi itu tidak disentuh. */
    async remove(event) {
      assertTrusted(event);
      const entries = await manifest.load();
      const session = getSession();
      let removed = 0;
      const left = [];
      for (const e of entries) {
        try {
          await session.cookies.remove(`${e.secure ? "https" : "http"}://${e.domain}${e.path}`, e.name);
          removed += 1;
        } catch {
          left.push(e);
        }
      }
      await manifest.save(left);
      record({ action: "delete", imported: removed });
      return { removed, failed: left.length };
    },
  };
}
