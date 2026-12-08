// IPC daftar font OS (Fase 28.3): hanya mengembalikan nama keluarga font aman (tanpa path atau nama berkas).
// Argumen dari renderer ditolak; perintah OS memakai jalur absolut yang dipin dengan shell: false.
import { execFile as nodeExecFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(nodeExecFile);

/** Hanya huruf, angka, spasi, tanda hubung, dan apostrof; diawali alfanumerik, maks 80 karakter. */
export const FONT_FAMILY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 '-]{0,79}$/;
const FILE_EXT_PATTERN = /\.(ttf|otf|ttc|woff2?|fon|pfm|pfb)$/i;
const MAX_FONTS = 1500;
const DEFAULT_TTL_MS = 60_000;
const COMMAND_TIMEOUT_MS = 5_000;
const COMMAND_MAX_BUFFER = 2 * 1024 * 1024;

/** Validasi sisi utama: IPC daftar font OS tidak menerima argumen dari renderer. */
export function validateListSystemFontsArgs(args) {
  if (!Array.isArray(args) || args.length > 0) throw new Error("argumen tidak diizinkan");
}

/**
 * Bersihkan daftar mentah menjadi nama keluarga font yang aman: tanpa jalur, tanpa ekstensi berkas,
 * lolos FONT_FAMILY_PATTERN, unik (tanpa peka huruf besar/kecil), terurut abjad, dibatasi MAX_FONTS.
 */
export function sanitizeFontFamilies(entries) {
  const seen = new Set();
  const out = [];
  for (const raw of entries ?? []) {
    if (typeof raw !== "string") continue;
    const name = raw.trim();
    if (!name || FILE_EXT_PATTERN.test(name) || !FONT_FAMILY_PATTERN.test(name)) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length >= MAX_FONTS) break;
  }
  return out.sort((a, b) => a.localeCompare(b));
}

/** Jalur eksekusi terpin per OS tanpa shell; null bila OS tidak didukung. */
export function resolveFontCommand(platform = process.platform, env = process.env) {
  if (platform === "win32") {
    const root = typeof env?.SystemRoot === "string" && env.SystemRoot.trim() ? env.SystemRoot.trim() : "C:\\Windows";
    return {
      command: join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
      args: [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "Add-Type -AssemblyName System.Drawing; (New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }",
      ],
      parse: (stdout) => String(stdout ?? "").split(/\r?\n/),
    };
  }
  if (platform === "darwin") {
    return {
      command: "/usr/sbin/system_profiler",
      args: ["SPFontsDataType", "-json"],
      parse: (stdout) => {
        try {
          const parsed = JSON.parse(String(stdout ?? "{}"));
          const families = [];
          for (const item of parsed?.SPFontsDataType ?? []) {
            for (const face of item?.typefaces ?? []) {
              if (typeof face?.family === "string") families.push(face.family);
            }
          }
          return families;
        } catch {
          return [];
        }
      },
    };
  }
  if (platform === "linux") {
    return {
      command: "/usr/bin/fc-list",
      args: [":", "family"],
      parse: (stdout) =>
        String(stdout ?? "")
          .split(/\r?\n/)
          .flatMap((line) => line.split(",")),
    };
  }
  return null;
}

/** Penyedia daftar font OS dengan cache TTL dan fallback aman `[]` saat gagal. */
export function createSystemFontsProvider(deps = {}) {
  const exec = deps.execFile ?? ((cmd, args, opts) => execFileAsync(cmd, args, opts).then((r) => r.stdout));
  const platform = deps.platform ?? process.platform;
  const env = deps.env ?? process.env;
  const now = deps.now ?? Date.now;
  const ttlMs = deps.ttlMs ?? DEFAULT_TTL_MS;

  /** @type {{ value: string[]; expiresAt: number } | null} */
  let cached = null;
  /** @type {Promise<string[]> | null} */
  let inflight = null;

  return async function listSystemFonts() {
    if (cached && now() < cached.expiresAt) return [...cached.value];
    if (inflight) return inflight.then((list) => [...list]);

    const spec = resolveFontCommand(platform, env);
    if (!spec) return [];

    inflight = Promise.resolve()
      .then(() => exec(spec.command, spec.args, { windowsHide: true, timeout: COMMAND_TIMEOUT_MS, maxBuffer: COMMAND_MAX_BUFFER }))
      .then((stdout) => {
        const clean = sanitizeFontFamilies(spec.parse(stdout));
        cached = { value: clean, expiresAt: now() + ttlMs };
        return clean;
      })
      .catch(() => [])
      .finally(() => {
        inflight = null;
      });

    return inflight.then((list) => [...list]);
  };
}
