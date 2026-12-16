// Pemindai port listen (Fase 34.7b, pola Orca `src/main/ports/`). Hanya Windows: `netstat.exe -ano` + `tasklist.exe`, semuanya lewat
// `execFile` dengan argv tetap (tanpa shell, tanpa PowerShell, tanpa interpolasi string dari data proses). Platform lain: daftar kosong, bukan galat.
// `wmic` tidak dipakai (dihapus dari Windows 11 baru); cwd dan command line proses TIDAK tersedia tanpa PowerShell/WMI, jadi tidak dibaca (lihat docs/status).
import { execFile } from "node:child_process";

export const SCAN_TIMEOUT_MS = 8000;
const MAX_BUFFER = 8 * 1024 * 1024;
const LOOPBACK_BINDS = new Set(["127.0.0.1", "::1", "0.0.0.0", "::"]);

/**
 * Parser `netstat -ano`. Tahan teks Inggris/Jerman (status tidak dibaca: TCP listen = alamat jauh `*:0`), IPv4/IPv6, baris rusak, dan masukan bukan string.
 * @returns {{ address: string, port: number, pid: number }[]} unik per address+port+pid
 */
export function parseNetstat(text) {
  if (typeof text !== "string") return [];
  const seen = new Set();
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 5 || !/^TCP(v6)?$/i.test(cols[0])) continue; // TCP / TCPv6; UDP tidak punya status listen
    const local = splitEndpoint(cols[1]);
    const remote = splitEndpoint(cols[2]);
    const pid = Number(cols[cols.length - 1]);
    if (!local || !remote || remote.port !== 0 || !Number.isInteger(pid) || pid <= 0) continue;
    const key = `${local.address}|${local.port}|${pid}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ address: local.address, port: local.port, pid });
  }
  return out;
}

function splitEndpoint(value) {
  const index = value.lastIndexOf(":");
  if (index <= 0) return null;
  const port = Number(value.slice(index + 1));
  let address = value.slice(0, index);
  if (!Number.isInteger(port) || port < 0 || port > 65535) return null;
  if (address.startsWith("[") && address.endsWith("]")) address = address.slice(1, -1);
  address = address.replace(/%\d+$/, ""); // zona IPv6
  return { address, port };
}

/** Hanya soket yang bisa dijangkau dari loopback (loopback atau semua antarmuka); soket yang terikat ke alamat LAN tertentu diabaikan. */
export const isLoopbackReachable = (address) => LOOPBACK_BINDS.has(address);

/** Satu baris CSV sederhana (tasklist mengutip tiap kolom; tanpa koma di dalam nama yang relevan). */
function csvRow(line) {
  const cells = [];
  const pattern = /"((?:[^"]|"")*)"|([^,]+)/g;
  let match;
  while ((match = pattern.exec(line))) cells.push((match[1] ?? match[2]).replace(/""/g, '"'));
  return cells;
}

/** Parser `tasklist /FO CSV /NH` (kolom posisional, bebas bahasa): `{ pid, name, session }`; `/V` menambah `user` (kolom ke-7). */
export function parseTasklist(text) {
  const out = new Map();
  if (typeof text !== "string") return out;
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('"')) continue;
    const cells = csvRow(line);
    const pid = Number(cells[1]);
    if (cells.length < 5 || !Number.isInteger(pid) || pid <= 0) continue;
    out.set(pid, { pid, name: cells[0].replace(/[\p{Cc}\p{Cf}]/gu, "").slice(0, 64) || "unknown", sessionName: cells[2] ?? "", sessionNumber: Number(cells[3]), user: cells.length >= 7 ? cells[6] : null });
  }
  return out;
}

const run = (file, args, { exec = execFile, timeout = SCAN_TIMEOUT_MS } = {}) =>
  new Promise((resolve) => {
    try {
      exec(file, args, { windowsHide: true, timeout, maxBuffer: MAX_BUFFER, encoding: "utf8" }, (error, stdout) => resolve(error ? null : String(stdout ?? "")));
    } catch {
      resolve(null);
    }
  });

/** Pemindai: seluruh pemanggilan bisa disuntik untuk uji; tidak melempar (gagal = hasil kosong + `ok:false`). */
export function createPortScanner({ platform = process.platform, exec = execFile, now = Date.now } = {}) {
  const supported = platform === "win32";
  return {
    supported,
    /** @returns {Promise<{ ok: boolean, sockets: { address: string, port: number, pid: number }[], names: Map<number, any> }>} */
    async scan() {
      const empty = { ok: false, sockets: [], names: new Map() };
      if (!supported) return empty;
      // Paralel: tasklist lambat di mesin sibuk (beberapa detik); berurutan bisa melewati SCAN_TIMEOUT_MS total.
      const [netstat, v6, tasklist] = await Promise.all([
        run("netstat.exe", ["-ano", "-p", "tcp"], { exec }),
        run("netstat.exe", ["-ano", "-p", "tcpv6"], { exec }),
        run("tasklist.exe", ["/FO", "CSV", "/NH"], { exec }),
      ]);
      if (netstat === null) return empty;
      const sockets = parseNetstat(netstat).filter((s) => isLoopbackReachable(s.address));
      if (v6 !== null) for (const s of parseNetstat(v6)) if (isLoopbackReachable(s.address)) sockets.push(s);
      const names = parseTasklist(tasklist ?? "");
      return { ok: true, sockets, names };
    },
    /** Nama + pengguna satu PID (tasklist /V, filter angka); null bila proses sudah tidak ada atau tidak terbaca. */
    async inspect(pid) {
      if (!supported || !Number.isInteger(pid) || pid <= 0) return null;
      const text = await run("tasklist.exe", ["/V", "/FO", "CSV", "/NH", "/FI", `PID eq ${pid}`], { exec });
      return parseTasklist(text ?? "").get(pid) ?? null;
    },
  };
}
