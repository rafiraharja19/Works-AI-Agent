/** Menyalakan dan menjaga backend FastAPI lokal: port acak, token sesi acak, tunggu /health, dan mematikannya bersih. */

import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { EventEmitter } from "node:events";
import { createWriteStream, existsSync, mkdirSync, renameSync, statSync } from "node:fs";
import { Writable } from "node:stream";
import net from "node:net";
import { dirname, join } from "node:path";

const IS_WINDOWS = process.platform === "win32";
const MAX_LOG_BYTES = 5 * 1024 * 1024;

export function generateToken() {
  return randomBytes(32).toString("base64url");
}

/** Port bebas di loopback (dilepas lagi sebelum backend memakainya; balapan sangat kecil dan ditangani start ulang). */
export function findFreePort() {
  return new Promise((resolvePort, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolvePort(port));
    });
  });
}

/**
 * Lokasi Python backend. Urutan: `WORKS_PYTHON` -> Python yang dibundel (terpasang) -> venv repo (pengembangan).
 * @param {{ env: Record<string,string|undefined>, resourcesPath?: string, repoRoot: string, packaged: boolean, exists?: (p: string) => boolean }} options
 */
export function resolvePython({ env, resourcesPath, repoRoot, packaged, exists = existsSync }) {
  const candidates = [];
  if (env.WORKS_PYTHON) candidates.push(env.WORKS_PYTHON);
  if (packaged && resourcesPath) candidates.push(join(resourcesPath, "python", IS_WINDOWS ? "python.exe" : "bin/python3"));
  candidates.push(join(repoRoot, "services", "agent", ".venv", ...(IS_WINDOWS ? ["Scripts", "python.exe"] : ["bin", "python"])));
  const found = candidates.find((candidate) => exists(candidate));
  if (!found) throw new Error(`Python untuk backend tidak ditemukan. Dicari di: ${candidates.join(" | ")}`);
  return found;
}

export function resolveAgentDir({ resourcesPath, repoRoot, packaged, exists = existsSync }) {
  const candidates = [];
  if (packaged && resourcesPath) candidates.push(join(resourcesPath, "agent"));
  candidates.push(join(repoRoot, "services", "agent"));
  const found = candidates.find((candidate) => exists(join(candidate, "main.py")));
  if (!found) throw new Error(`Kode backend tidak ditemukan. Dicari di: ${candidates.join(" | ")}`);
  return found;
}

/** Lingkungan proses backend: warisi lingkungan pengguna, tetapi token dan port ditentukan di sini, bukan dari luar. */
export function backendEnv(base, { port, token, folderSecret, parentPid = process.pid }) {
  // WORKS_PARENT_PID: backend memantau proses ini dan keluar sendiri bila ia mati mendadak (services/agent/parent_watch.py).
  const env = { ...base, PORT: String(port), WORKS_API_TOKEN: token, WORKS_PARENT_PID: String(parentPid), PYTHONUNBUFFERED: "1", PYTHONUTF8: "1" };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.WORKS_DISABLE_LOCAL_ACCESS; // kunci akses tidak boleh dimatikan lewat lingkungan pengguna
  delete env.UVICORN_RELOAD;
  // Rahasia konfirmasi folder hanya diberikan ke backend (yang membuangnya dari lingkungannya sendiri); tidak pernah di process.env.
  delete env.WORKS_FOLDER_CONFIRM_SECRET;
  if (folderSecret) env.WORKS_FOLDER_CONFIRM_SECRET = folderSecret;
  return env;
}

/** Log yang berputar SAAT berjalan: lewat `maxBytes` berkas dipindah ke `<nama>.1` (satu salinan lama) dan dibuka lagi, jadi sesi panjang tidak membesar tanpa batas. */
export class RotatingLog extends Writable {
  constructor(path, maxBytes = MAX_LOG_BYTES) {
    super();
    this.path = path;
    this.maxBytes = maxBytes;
    this.size = existsSync(path) ? statSync(path).size : 0;
    this.stream = createWriteStream(path, { flags: "a" });
  }

  _write(chunk, _encoding, callback) {
    if (this.size + chunk.length > this.maxBytes && this.size > 0) {
      this.stream.end();
      try {
        renameSync(this.path, `${this.path}.1`);
      } catch {
        // tidak bisa dipindah (mis. terkunci): lanjut menulis ke berkas yang sama
      }
      this.stream = createWriteStream(this.path, { flags: "a" });
      this.size = 0;
    }
    this.size += chunk.length;
    this.stream.write(chunk, callback);
  }

  _final(callback) {
    this.stream.end(callback);
  }
}

function rotateLog(path) {
  try {
    if (statSync(path).size > MAX_LOG_BYTES) renameSync(path, `${path}.1`);
  } catch {
    // belum ada
  }
}

/** Backend hidup tetapi menolak membuka data (mis. database dibuat versi Works yang lebih baru). */
export class BlockedError extends Error {
  /** @param {string} code @param {{ backups?: string[], message?: string }} [details] */
  constructor(code, details = {}) {
    super(
      code === "db_newer"
        ? "Your data was created by a newer version of Works. Install the latest version of Works to open it. Nothing was changed."
        : code === "db_corrupt"
          ? "Works cannot read its database because the file is damaged. Nothing was deleted."
          : (details.message ?? `Works cannot open your data (${code ?? "unknown"}).`),
    );
    this.code = code;
    this.backups = Array.isArray(details.backups) ? details.backups : [];
  }
}

export class BackendProcess extends EventEmitter {
  /** @param {{ python: string, agentDir: string, port: number, token: string, env: Record<string,string|undefined>, logPath: string }} options */
  constructor({ python, agentDir, port, token, env, logPath }) {
    super();
    this.python = python;
    this.agentDir = agentDir;
    this.port = port;
    this.token = token;
    this.folderSecret = generateToken();
    this.env = backendEnv(env, { port, token, folderSecret: this.folderSecret });
    this.logPath = logPath;
    this.child = null;
    this.exitInfo = null;
    this.stopping = false;
  }

  get origin() {
    return `http://127.0.0.1:${this.port}`;
  }

  start() {
    mkdirSync(dirname(this.logPath), { recursive: true });
    rotateLog(this.logPath);
    const log = new RotatingLog(this.logPath);
    log.write(`\n=== ${new Date().toISOString()} start backend ${this.python} di ${this.agentDir} (port ${this.port}) ===\n`);
    this.child = spawn(this.python, ["main.py"], { cwd: this.agentDir, env: this.env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    log.write(`pid backend: ${this.child.pid}\n`);
    this.pid = this.child.pid;
    this.child.stdout.pipe(log, { end: false });
    this.child.stderr.pipe(log, { end: false });
    this.child.once("error", (error) => {
      this.exitInfo = { code: null, signal: null, error: error.message };
      log.write(`spawn gagal: ${error.message}\n`);
      this.emit("exit", this.exitInfo);
    });
    this.child.once("exit", (code, signal) => {
      this.exitInfo = { code, signal };
      log.end(`=== backend berhenti (code=${code} signal=${signal}) ===\n`);
      this.emit("exit", this.exitInfo);
    });
  }

  /** Tunggu /health 200; gagal cepat bila proses sudah berhenti, atau setelah `timeoutMs`. */
  async waitHealthy(timeoutMs = 120_000, fetchImpl = fetch) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (this.exitInfo) throw new Error(`Works stopped while starting (exit code ${this.exitInfo.code ?? "?"}). Quit Works and open it again. Details are in the log file: ${this.logPath}`);
      try {
        const response = await fetchImpl(`${this.origin}/health`, { signal: AbortSignal.timeout(2000) });
        if (response.ok) {
          const body = await response.json().catch(() => ({}));
          if (body?.status === "blocked") throw new BlockedError(body.code, body.message ? { ...body, message: `${body.message}\n\nDetails are in the log file: ${this.logPath}` } : body);
          return;
        }
      } catch (error) {
        if (error instanceof BlockedError) throw error;
        // belum siap
      }
      await new Promise((resolveWait) => setTimeout(resolveWait, 300));
    }
    throw new Error(`Backend tidak siap dalam ${Math.round(timeoutMs / 1000)} detik. Lihat ${this.logPath}`);
  }

  /** Matikan backend beserta anak prosesnya (MCP stdio, shell). Aman dipanggil berulang. */
  async stop(graceMs = 6000) {
    const child = this.child;
    if (!child || this.exitInfo) return;
    this.stopping = true;
    const exited = new Promise((resolveExit) => this.once("exit", resolveExit));
    if (IS_WINDOWS) {
      spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
    } else {
      child.kill("SIGTERM");
      setTimeout(() => this.exitInfo || child.kill("SIGKILL"), graceMs).unref();
    }
    await Promise.race([exited, new Promise((resolveWait) => setTimeout(resolveWait, graceMs + 2000))]);
  }
}
