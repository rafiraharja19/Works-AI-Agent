// Run code block (Fase 34.11 🔒, ARCHITECTURE E-2/E-3/E-8). Alur dua langkah di proses main:
//   prepare (tanpa menjalankan apa pun) -> kartu izin di renderer -> start (Allow / Always allow) atau deny.
// Renderer hanya mengirim id bahasa dari daftar tetap + teks kode + id percakapan; interpreter, nama berkas, argv, dan cwd dipetakan di sini.
// Kode ditulis ke berkas sementara baru SETELAH Allow, dijalankan lewat mesin PTY 34.4 (batas 6 PTY + env tersaring dipakai bersama), dan
// berkas dihapus saat PTY selesai/dimatikan. Isi kode dan keluaran tidak pernah dicatat; audit hanya memuat bahasa, interpreter, hash.
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { resolveExecutable } from "./agent-catalog.mjs";
import { detectShells } from "./terminal-pty.mjs";

export const MAX_CODE_CHARS = 256 * 1024;
export const TOKEN_TTL_MS = 5 * 60 * 1000;
export const MAX_PENDING = 20;
// Tanpa batas waktu otomatis (keputusan pemilik 2026-12-16): hanya tombol Stop (terminal:kill).

const CONVERSATION_KEY = /^[A-Za-z0-9_-]{1,64}$/;
const WINDOWS_APPS_STUB = /[\\/]WindowsApps[\\/]/i; // alias Microsoft Store, bukan Python sungguhan

/** id bahasa -> cara mencari interpreter. `shell` memakai jalur shell tetap dari `detectShells`; `exes` dicari di PATH. */
export const RUN_LANGUAGES = {
  python: { label: "Python", ext: ".py", exes: [{ names: ["python"], args: [] }, { names: ["py"], args: ["-3"] }] },
  javascript: { label: "Node.js", ext: ".js", exes: [{ names: ["node"], args: [] }] },
  powershell: { label: "PowerShell", ext: ".ps1", shell: "powershell", args: ["-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File"] },
  bash: { label: "Bash", ext: ".sh", shell: "git-bash", args: [] },
  cmd: { label: "Command Prompt", ext: ".cmd", shell: "cmd", args: ["/d", "/c"] },
};
export const RUN_LANGUAGE_IDS = Object.keys(RUN_LANGUAGES);

export function resolveInterpreter(language, { env = process.env, detect = detectShells, find = resolveExecutable, platform = process.platform } = {}) {
  const def = RUN_LANGUAGES[language];
  if (!def || platform !== "win32") return null;
  if (def.shell) {
    const hit = detect({ env }).find((item) => item.id === def.shell);
    return hit ? { file: hit.file, args: def.args, label: def.label } : null;
  }
  for (const { names, args } of def.exes) {
    const file = find(names, { env });
    if (file && !WINDOWS_APPS_STUB.test(file)) return { file, args, label: def.label };
  }
  return null;
}

/**
 * @param {object} deps
 * @param {{ open: Function }} deps.terminal  `createTerminalPty` (open dengan argumen `launch`)
 * @param {(event: any) => void} deps.assertTrusted
 * @param {string} deps.runDir  folder berkas sementara (di bawah data dir Works)
 * @param {(entry: {language: string, interpreter: string, sha256: string, result: string}) => Promise<void>} deps.audit  metadata saja
 */
export function createCodeRun({ terminal, assertTrusted, runDir, audit, log = () => {}, env = () => process.env, now = Date.now, resolve = resolveInterpreter, fs = { mkdirSync, mkdtempSync, rmSync, writeFileSync } }) {
  try {
    fs.rmSync(runDir, { recursive: true, force: true }); // sisa dari proses sebelumnya (crash); hanya satu instans Works berjalan
  } catch {
    /* best-effort */
  }
  const pending = new Map(); // token -> { owner, language, interpreter, code, sha256, expires, key }
  const trustedAlways = new Set(); // `${conversation}:${language}` sampai Works ditutup (E-8)

  const trusted = (event) => {
    assertTrusted(event);
    if (event.senderFrame?.parent) throw new Error("hanya frame utama");
    return event.sender;
  };
  const sweep = () => {
    for (const [token, entry] of pending) if (entry.expires <= now()) pending.delete(token);
  };
  const record = (entry, result) => {
    void Promise.resolve(audit({ language: entry.language, interpreter: entry.interpreter.label, sha256: entry.sha256, result })).catch((error) => log(`audit code-run gagal: ${error?.message ?? "?"}`));
  };
  const take = (event, token) => {
    const owner = trusted(event);
    sweep();
    const entry = typeof token === "string" ? pending.get(token) : undefined;
    if (!entry || entry.owner !== owner) throw new Error("permintaan tidak ditemukan");
    pending.delete(token); // sekali pakai
    return entry;
  };

  return {
    /** Tanpa efek samping: validasi, pilih interpreter, kembalikan data untuk kartu. Tidak menulis berkas, tidak menjalankan apa pun. */
    prepare(event, request) {
      const owner = trusted(event);
      if (request === null || typeof request !== "object" || Array.isArray(request)) throw new Error("argumen tidak valid");
      const { language, code, conversation } = request;
      if (typeof language !== "string" || !Object.hasOwn(RUN_LANGUAGES, language)) throw new Error("bahasa tidak didukung");
      if (typeof code !== "string" || code.length === 0 || code.length > MAX_CODE_CHARS || code.includes("\0")) throw new Error("kode tidak valid");
      if (typeof conversation !== "string" || !CONVERSATION_KEY.test(conversation)) throw new Error("argumen tidak valid");
      const interpreter = resolve(language, { env: env() });
      if (!interpreter) throw new Error("interpreter tidak terpasang");
      sweep();
      if (pending.size >= MAX_PENDING) throw new Error("terlalu banyak permintaan");
      const sha256 = createHash("sha256").update(code, "utf8").digest("hex");
      const token = randomUUID();
      const key = `${conversation}:${language}`;
      pending.set(token, { owner, language, interpreter, code, sha256, key, expires: now() + TOKEN_TTL_MS });
      const fileName = `run-${token.slice(0, 8)}${RUN_LANGUAGES[language].ext}`;
      return { token, language, interpreter: interpreter.label, fileName, sha256, preapproved: trustedAlways.has(key) };
    },
    /** Deny: tidak menulis berkas dan tidak menjalankan apa pun; hanya dicatat. */
    deny(event, token) {
      const entry = take(event, token);
      record(entry, "denied");
      return true;
    },
    /** Allow / Always allow / preapproved (hanya bila main memang mencatat Always allow untuk percakapan+bahasa itu). */
    start(event, request) {
      if (request === null || typeof request !== "object" || Array.isArray(request)) throw new Error("argumen tidak valid");
      const { token, decision, cwd, cols, rows } = request;
      if (!["allow", "always", "preapproved"].includes(decision)) throw new Error("argumen tidak valid");
      const entry = take(event, token);
      if (decision === "preapproved" && !trustedAlways.has(entry.key)) throw new Error("belum disetujui");
      if (decision === "always") trustedAlways.add(entry.key);
      const dir = join(runDir, randomUUID());
      const file = join(dir, `run${RUN_LANGUAGES[entry.language].ext}`);
      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
      };
      try {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(file, entry.code, { encoding: "utf8", mode: 0o600 });
        const launch = { file: entry.interpreter.file, args: [...entry.interpreter.args, file], cleanup };
        // cwd: folder kerja percakapan bila ada (divalidasi ulang di terminal.open), selain itu folder sementara per run.
        const result = terminal.open(event, { cwd: typeof cwd === "string" && cwd ? cwd : dir, cols, rows }, launch);
        record(entry, { allow: "allowed", always: "always_allowed", preapproved: "preapproved" }[decision]);
        return result;
      } catch (error) {
        cleanup();
        record(entry, "failed");
        throw error;
      }
    },
    /** Untuk uji. */
    get pendingCount() {
      return pending.size;
    },
  };
}
