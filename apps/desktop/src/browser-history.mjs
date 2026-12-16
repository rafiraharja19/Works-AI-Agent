// Riwayat tab browser Works (Fase 34.7, ADR 15.3 butir 3). Data sensitif: berkas JSON milik proses main di folder data Works, terpisah dari SQLite,
// log, konteks, dan agent. Keputusan privasi: URL disimpan TANPA query dan fragment (token/ID sesi sering ada di sana), tanpa kredensial, hanya
// http/https; judul dipotong. Tulis atomik (berkas sementara + rename); berkas rusak atau galat I/O tidak pernah menjatuhkan aplikasi.
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export const MAX_HISTORY = 500;
export const MAX_HISTORY_TITLE = 200;
export const MAX_HISTORY_QUERY = 200;

/** URL aman untuk disimpan: http/https, tanpa kredensial, query, dan fragment. `null` bila tidak memenuhi syarat. */
export function historyUrl(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    return url.href.length <= 2048 ? url.href : null;
  } catch {
    return null;
  }
}

const cleanTitle = (title) => String(title ?? "").replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").trim().slice(0, MAX_HISTORY_TITLE);

function sanitizeEntries(data) {
  if (!Array.isArray(data)) return [];
  const out = [];
  for (const item of data) {
    const url = historyUrl(item?.url);
    if (!url || typeof item.id !== "string" || !Number.isFinite(item.at)) continue;
    out.push({ id: item.id.slice(0, 80), url, title: cleanTitle(item.title), at: item.at });
  }
  return out.slice(-MAX_HISTORY);
}

/** @param {{ file: string, now?: () => number, fs?: object }} options */
export function createHistoryStore({ file, now = Date.now, fs = { mkdir, readFile, rename, rm, writeFile } }) {
  let entries = null; // dimuat malas
  let chain = Promise.resolve();

  const load = async () => {
    if (entries) return entries;
    try {
      entries = sanitizeEntries(JSON.parse(await fs.readFile(file, "utf8")));
    } catch {
      entries = []; // tidak ada / rusak: mulai kosong
    }
    return entries;
  };
  const persist = () => {
    const snapshot = JSON.stringify(entries);
    const tmp = `${file}.${randomUUID()}.tmp`;
    chain = chain
      .then(async () => {
        await fs.mkdir(dirname(file), { recursive: true });
        await fs.writeFile(tmp, snapshot, { encoding: "utf8", mode: 0o600 });
        await fs.rename(tmp, file);
      })
      .catch(async () => {
        await fs.rm(tmp, { force: true }).catch(() => undefined); // galat tulis tidak boleh menjatuhkan app
      });
    return chain;
  };

  return {
    /** Catat kunjungan; kunjungan beruntun ke URL yang sama digabung. */
    async add(rawUrl, title = "") {
      const url = historyUrl(rawUrl);
      if (!url) return;
      const list = await load();
      const last = list.at(-1);
      if (last?.url === url) {
        last.at = now();
        if (title) last.title = cleanTitle(title);
      } else {
        list.push({ id: randomUUID(), url, title: cleanTitle(title), at: now() });
        if (list.length > MAX_HISTORY) list.splice(0, list.length - MAX_HISTORY);
      }
      await persist();
    },
    /** Perbarui judul entri terakhir untuk URL ini (judul sering datang setelah navigasi). */
    async setTitle(rawUrl, title) {
      const url = historyUrl(rawUrl);
      const list = await load();
      const last = list.at(-1);
      if (!url || last?.url !== url) return;
      const next = cleanTitle(title);
      if (next === last.title) return;
      last.title = next;
      await persist();
    },
    /** Terbaru dulu; `query` memfilter judul/URL. Jumlah dibatasi. */
    async list(query = "") {
      const list = await load();
      const q = String(query ?? "").slice(0, MAX_HISTORY_QUERY).toLowerCase();
      return list
        .filter((e) => !q || e.url.toLowerCase().includes(q) || e.title.toLowerCase().includes(q))
        .slice(-MAX_HISTORY)
        .reverse()
        .map((e) => ({ ...e }));
    },
    async remove(id) {
      const list = await load();
      const index = list.findIndex((e) => e.id === id);
      if (index >= 0) {
        list.splice(index, 1);
        await persist();
      }
    },
    async clear() {
      entries = [];
      await persist();
    },
    flush: () => chain,
  };
}
