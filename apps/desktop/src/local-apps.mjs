// Aplikasi lokal di halaman tab baru (Fase 34.7b): atribusi port ke tab terminal, label URL dari keluaran PTY (baca-saja), probe, dan Stop.
// Renderer hanya mengirim id entri yang dikeluarkan modul ini; PID/port tidak pernah datang dari renderer. Keluaran PTY tidak ditulis ke log/DB/agent.
import { randomUUID } from "node:crypto";
import { userInfo } from "node:os";
import { createPortScanner } from "./local-ports.mjs";
import { probePage } from "./local-probe.mjs";

export const TAP_TAIL_CHARS = 512; // sisa baris yang belum selesai (URL bisa terpotong antar potongan data)
export const MAX_LABELS_PER_SESSION = 8;
export const LABEL_TTL_MS = 5 * 60_000;
export const PROBE_CACHE_MS = 10_000;
export const SCAN_CACHE_MS = 2_000;
const MAX_STOP_AGE_MS = 10 * 60_000;
// Proses sistem/layanan yang tidak pernah dihentikan, apa pun pemilik port-nya.
const PROTECTED_NAMES = new Set(["system", "system idle process", "registry", "smss.exe", "csrss.exe", "wininit.exe", "winlogon.exe", "services.exe", "lsass.exe", "svchost.exe", "explorer.exe", "dwm.exe", "fontdrvhost.exe", "spoolsv.exe", "memory compression"]);

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[@-Z\\-_]/g;
const URL_PATTERN = /\bhttps?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]):(\d{2,5})\b[^\s"'<>)\]]*/gi;

/** Buang escape ANSI/OSC dan kontrol lain sebelum pencocokan. */
// eslint-disable-next-line no-control-regex
export const stripTerminal = (data) => String(data).replace(ANSI, "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");

/** URL dev server loopback http(s) dari teks bersih → `[{ port, url }]`; url = origin saja (tanpa path/query/fragmen), 0.0.0.0 dipetakan ke localhost. */
export function extractLoopbackUrls(text) {
  const out = [];
  for (const match of String(text).matchAll(URL_PATTERN)) {
    const port = Number(match[1]);
    if (!Number.isInteger(port) || port < 1 || port > 65535) continue;
    const scheme = match[0].slice(0, match[0].indexOf(":"));
    out.push({ port, url: `${scheme.toLowerCase()}://localhost:${port}` });
  }
  return out;
}

/**
 * Tap baca-saja keluaran PTY: hanya URL loopback yang diambil, buffer berbatas, tidak menyimpan isi. `labels`: sessionId -> Map(port -> { url, pid, at }).
 * @param {() => boolean} enabled  setelan "Show local apps"; mati = tidak membaca apa pun
 */
export function createPtyTap({ enabled, now = Date.now }) {
  const tails = new Map();
  const labels = new Map();
  return {
    feed(sessionId, data) {
      if (!enabled() || typeof data !== "string") return;
      const text = (tails.get(sessionId) ?? "") + stripTerminal(data);
      const cut = text.lastIndexOf("\n");
      const complete = cut >= 0 ? text.slice(0, cut + 1) : "";
      tails.set(sessionId, text.slice(Math.max(cut + 1, text.length - TAP_TAIL_CHARS)));
      const found = extractLoopbackUrls(complete + tails.get(sessionId));
      if (found.length === 0) return;
      const map = labels.get(sessionId) ?? new Map();
      labels.set(sessionId, map);
      for (const { port, url } of found) {
        const previous = map.get(port);
        map.set(port, { url, pid: previous?.pid ?? null, at: now() });
      }
      while (map.size > MAX_LABELS_PER_SESSION) map.delete(map.keys().next().value);
    },
    prune(liveIds) {
      for (const id of [...labels.keys(), ...tails.keys()]) if (!liveIds.has(id)) this.forget(id);
    },
    labelsFor: (sessionId) => labels.get(sessionId) ?? new Map(),
    forget(sessionId) {
      tails.delete(sessionId);
      labels.delete(sessionId);
    },
    clear() {
      tails.clear();
      labels.clear();
    },
  };
}

const userMatches = (user, me) => typeof user === "string" && typeof me === "string" && user.split("\\").pop().toLowerCase() === me.split("\\").pop().toLowerCase();

/**
 * @param {object} deps
 * @param {(event:any)=>void} deps.assertTrusted
 * @param {() => { id: string, owner: any, pid: number }[]} deps.ptySessions  sesi PTY hidup (id, webContents pemilik, PID shell)
 * @param {() => Set<number>} deps.ownPids  PID proses Works sendiri (main, renderer, backend)
 * @param {() => Set<number>} deps.blockedPorts  port Works (backend, hook 34.5b, dev UI)
 * @param {(info:{name:string,port:number}) => Promise<boolean>} deps.confirm  dialog native
 * @param {(entry:{process:string,port:number,result:string}) => Promise<void>} deps.audit
 * @param {(pid:number) => void} deps.kill
 */
export function createLocalApps({ assertTrusted, ptySessions, ownPids, blockedPorts, confirm, audit, kill = (pid) => process.kill(pid), scanner = createPortScanner(), probe = probePage, currentUser = () => userInfo().username, now = Date.now, log = () => {} }) {
  let enabled = true;
  const tap = createPtyTap({ enabled: () => enabled, now });
  const registry = new Map(); // id -> { pid, port, name, at }
  const probeCache = new Map(); // `${pid}:${port}` -> { at, value }
  let cache = null;
  let inflight = null;

  const trusted = (event) => {
    assertTrusted(event);
    if (event.senderFrame?.parent) throw new Error("hanya frame utama");
    return event.sender;
  };

  async function snapshot(force = false) {
    if (!force && cache && now() - cache.at < SCAN_CACHE_MS) return cache.value;
    if (inflight && !force) return inflight;
    const task = scanner.scan().then((value) => {
      cache = { at: now(), value };
      return value;
    });
    if (!force) inflight = task.finally(() => (inflight = null));
    return task;
  }

  /** Port listen yang boleh ditampilkan: bukan proses/port Works, unik per pid+port. */
  function candidates(scan) {
    const own = ownPids();
    const blocked = blockedPorts();
    const seen = new Set();
    const out = [];
    for (const s of scan.sockets) {
      if (own.has(s.pid) || blocked.has(s.port) || seen.has(`${s.pid}:${s.port}`)) continue;
      seen.add(`${s.pid}:${s.port}`);
      const info = scan.names.get(s.pid);
      out.push({ pid: s.pid, port: s.port, name: info?.name ?? "unknown", session: info?.sessionNumber ?? null });
    }
    return out;
  }

  function reconcileLabels(scan, sessions) {
    const t = now();
    for (const session of sessions) {
      const map = tap.labelsFor(session.id);
      for (const [port, label] of [...map]) {
        const listener = scan.sockets.find((s) => s.port === port);
        if (!listener) {
          if (label.pid !== null || t - label.at > LABEL_TTL_MS) map.delete(port); // proses hilang (atau tidak pernah listen)
        } else if (label.pid === null) label.pid = listener.pid;
        else if (label.pid !== listener.pid) map.delete(port); // PID berubah: label dibuang
      }
    }
  }

  async function decorate(entry, label) {
    const key = `${entry.pid}:${entry.port}`;
    const hit = probeCache.get(key);
    if (hit && now() - hit.at < PROBE_CACHE_MS) return hit.value;
    const url = label?.url ?? `http://127.0.0.1:${entry.port}`;
    let value = { ...(await probe(url)), url };
    if (!value.title && label) {
      // "localhost" bisa me-resolve ke ::1 padahal server mendengar di 127.0.0.1 (atau sebaliknya): coba alamat literal; URL yang dibuka tetap url label.
      const parsed = new URL(url);
      for (const host of ["127.0.0.1", "[::1]"]) {
        parsed.hostname = host;
        const alt = await probe(parsed.href);
        if (alt.title) {
          value = { ...alt, url };
          break;
        }
      }
    }
    if (!value.title && !label) {
      const secure = `https://127.0.0.1:${entry.port}`; // tanpa label dari terminal skemanya tidak diketahui: coba TLS (self-signed) bila http kosong
      const tls = await probe(secure);
      if (tls.title) value = { ...tls, url: secure };
    }
    probeCache.set(key, { at: now(), value });
    return value;
  }

  return {
    tap,
    tapFeed: (sessionId, data) => tap.feed(sessionId, data),
    tapForget: (sessionId) => tap.forget(sessionId),
    /** Setelan "Show local apps": mati = tap dikosongkan dan tidak ada pemindaian. */
    setEnabled(event, value) {
      trusted(event);
      if (typeof value !== "boolean") throw new Error("argumen tidak valid");
      enabled = value;
      if (!value) {
        tap.clear();
        registry.clear();
        probeCache.clear();
        cache = null;
      }
      return enabled;
    },
    /** @returns {Promise<{ supported: boolean, enabled: boolean, apps: object[], others: { name: string, port: number }[] }>} */
    async list(event) {
      const sender = trusted(event);
      const result = { supported: scanner.supported, enabled, apps: [], others: [] };
      if (!scanner.supported || !enabled) return result;
      const scan = await snapshot();
      if (!scan.ok) return result;
      const sessions = ptySessions();
      tap.prune(new Set(sessions.map((s) => s.id)));
      reconcileLabels(scan, sessions);
      const mine = sessions.filter((s) => s.owner === sender);
      const mineByPid = new Map(mine.map((s) => [s.pid, s]));
      const nextRegistry = new Map();
      const apps = [];
      for (const entry of candidates(scan)) {
        const root = mineByPid.get(entry.pid);
        const label = mine.map((s) => tap.labelsFor(s.id).get(entry.port)).find((l) => l?.pid === entry.pid) ?? null;
        if (!root && !label) {
          result.others.push({ name: entry.name, port: entry.port });
          continue;
        }
        const previous = [...registry].find(([, rec]) => rec.pid === entry.pid && rec.port === entry.port);
        const id = previous?.[0] ?? randomUUID();
        nextRegistry.set(id, { ...entry, at: now() });
        apps.push({ ...entry, id, label });
      }
      registry.clear();
      for (const [id, rec] of nextRegistry) registry.set(id, rec);
      result.apps = await Promise.all(
        apps.map(async (app) => {
          const meta = await decorate(app, app.label);
          return { id: app.id, name: app.name, port: app.port, url: meta.url, title: meta.title, favicon: meta.favicon };
        }),
      );
      result.others.sort((a, b) => a.port - b.port);
      return result;
    },
    /** Stop: cek kepemilikan ulang (dua kali, sebelum dan sesudah dialog), konfirmasi native, hanya PID itu, lalu audit tanpa command line/judul. */
    async stop(event, id) {
      trusted(event);
      if (typeof id !== "string" || id.length > 64) throw new Error("argumen tidak valid");
      const rec = registry.get(id);
      if (!rec || now() - rec.at > MAX_STOP_AGE_MS) return { ok: false, reason: "That app is no longer listed. Refresh the page." };
      const refuse = async (reason) => {
        await audit({ process: rec.name, port: rec.port, result: "refused" }).catch(() => undefined);
        return { ok: false, reason };
      };
      const verify = async () => {
        const scan = await snapshot(true);
        if (!scan.ok) return "Could not check the process.";
        if (ownPids().has(rec.pid) || blockedPorts().has(rec.port)) return "Works processes cannot be stopped.";
        const holder = scan.sockets.find((s) => s.pid === rec.pid && s.port === rec.port);
        if (!holder) return "That app is no longer listening on this port.";
        const info = await scanner.inspect(rec.pid);
        if (!info || info.name !== rec.name) return "The process changed. Refresh the page.";
        if (PROTECTED_NAMES.has(info.name.toLowerCase()) || info.sessionNumber === 0 || /service/i.test(info.sessionName)) return "System processes cannot be stopped.";
        if (!userMatches(info.user, currentUser())) return "That process belongs to another user.";
        return null;
      };
      const first = await verify();
      if (first) return refuse(first);
      if (!(await confirm({ name: rec.name, port: rec.port }))) return { ok: false, cancelled: true };
      const second = await verify(); // dialog bisa terbuka lama: PID/port diperiksa lagi tepat sebelum kill
      if (second) return refuse(second);
      try {
        kill(rec.pid);
      } catch (error) {
        log(`local app stop gagal: ${error?.code ?? "kill"}`);
        await audit({ process: rec.name, port: rec.port, result: "failed" }).catch(() => undefined);
        return { ok: false, reason: "Could not stop the process." };
      }
      registry.delete(id);
      cache = null;
      probeCache.delete(`${rec.pid}:${rec.port}`);
      await audit({ process: rec.name, port: rec.port, result: "stopped" }).catch(() => undefined);
      return { ok: true };
    },
  };
}
