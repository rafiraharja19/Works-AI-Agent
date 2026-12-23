// IPC jalur (3.9 + A4): buka folder, buka terminal, pilih folder/berkas. Semua argumen dari renderer divalidasi DI SINI (proses utama);
// jalur tidak pernah diinterpolasi ke string perintah. Dependensi (shell, spawn, dialog) diinjeksi agar bisa diuji tanpa Electron.
import { realpathSync, statSync } from "node:fs";
import { extname, isAbsolute, join, relative, resolve } from "node:path";

const MAX_PATH = 4096;

/** Daftar tetap filter dialog berkas; renderer hanya memilih kuncinya, tidak pernah mengirim filter sendiri. */
export const FILE_FILTERS = {
  all: [],
  documents: [{ name: "Documents", extensions: ["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "md", "csv", "rtf"] }],
  images: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "gif", "webp", "bmp"] }],
};

// CON, NUL, COM1 dst. (dicocokkan ke satu komponen; titik/spasi di belakang dibuang Windows).
const SPECIAL_NAME = /^(con|prn|aux|nul|conin\$|conout\$|clock\$|(com|lpt)[0-9\u00b9\u00b2\u00b3])$/i;

/**
 * Galat bila jalur memuat nama perangkat Windows atau aliran data NTFS (`a.txt::$DATA`). Tidak menyentuh disk.
 * `withExtension`: `aux.txt` juga dianggap perangkat (ketat, untuk pratinjau berkas); tanpa itu hanya komponen yang seluruhnya nama perangkat.
 */
export function rejectDevicePath(path, { withExtension = true } = {}) {
  if (/^[a-z]:/i.test(path) && path.slice(2).includes(":")) throw new Error("aliran data tidak diizinkan");
  const name = (part) => (withExtension ? part.split(".")[0].trimEnd() : part.replace(/[. ]+$/, ""));
  if (path.split(/[\\/]/).some((part) => SPECIAL_NAME.test(name(part)))) throw new Error("nama khusus Windows tidak diizinkan");
}

/**
 * Jalur absolut lokal yang sah, atau galat. Menolak: bukan string, kosong, panjang berlebih, karakter NUL, jalur relatif,
 * dan UNC/perangkat (`\\server\share`, `\\?\`, `//host`) agar pembukaan tidak memicu akses jaringan.
 * `kind`: "dir" (harus folder yang ada), "file" (harus berkas), "any" (harus ada).
 */
export function validatePath(value, kind = "dir") {
  if (typeof value !== "string" || !value || value.length > MAX_PATH || value.includes("\0")) throw new Error("jalur tidak valid");
  if (/^[\\/]{2}/.test(value)) throw new Error("jalur jaringan/perangkat tidak diizinkan");
  if (!isAbsolute(value)) throw new Error("jalur harus absolut");
  rejectDevicePath(value, { withExtension: false });
  const path = resolve(value);
  let info;
  try {
    info = statSync(path);
  } catch {
    throw new Error("jalur tidak ada");
  }
  if (kind === "dir" && !info.isDirectory()) throw new Error("bukan folder");
  if (kind === "file" && !info.isFile()) throw new Error("bukan berkas");
  return path;
}

/** Jalur awal dialog: dipakai bila sah, selain itu diabaikan (bukan galat). */
function safeDefault(value) {
  try {
    return validatePath(value, "dir");
  } catch {
    return undefined;
  }
}

/** `undefined` = folder home pengguna, ditentukan proses utama (`deps.home`); nilai lain tetap lewat validatePath (kosong/null ditolak). */
const target = (deps, path) => validatePath(path === undefined ? deps.home : path, "dir");

export function openFolder(deps, path) {
  return deps.shell.openPath(target(deps, path)); // "" bila sukses, selain itu teks galat
}

/** Jenis berkas yang boleh dibuka dari kartu Output (L5.7). Daftar putih: berkas yang dieksekusi shell (exe, bat, ps1, lnk, js...) tidak pernah dibuka. */
export const OPENABLE_EXTENSIONS = new Set([".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".txt", ".md", ".csv", ".rtf", ".json", ".log", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp"]);

const inside = (root, path) => {
  const rel = relative(root, path);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
};

/**
 * Buka berkas dengan aplikasi bawaan (L5.7). `roots` = folder kerja + folder izin, diambil proses utama dari backend (bukan dari renderer).
 * Berkas harus ada, ekstensinya di daftar putih, dan jalur nyatanya (symlink/`..` diselesaikan) berada di dalam salah satu root.
 * Mengembalikan "" bila sukses, selain itu teks galat dari shell.
 */
export function openFileInRoots(deps, path, roots) {
  const file = validatePath(path, "file");
  if (!OPENABLE_EXTENSIONS.has(extname(file).toLowerCase())) throw new Error("jenis berkas tidak boleh dibuka");
  const real = realpathSync(file);
  const ok = roots.some((root) => {
    try {
      return inside(realpathSync(validatePath(root, "dir")), real);
    } catch {
      return false;
    }
  });
  if (!ok) throw new Error("berkas di luar folder kerja/izin");
  return deps.shell.openPath(real);
}

/** Argumen tetap; jalur hanya lewat `cwd` dan variabel lingkungan WORKS_CWD, dibaca PowerShell sebagai data. */
export const TERMINAL_ARGS = ["-NoExit", "-Command", "Set-Location -LiteralPath $env:WORKS_CWD"];

// stdio "ignore" membuat stdin PowerShell = NUL; dengan -NoExit ia membaca EOF lalu keluar sendiri 1-3 detik kemudian (11.2m butir 2).
// `cmd /c start` membuka jendela konsol baru dengan stdin konsol sungguhan, terlepas dari proses Works (bertahan walau Works ditutup).
// cwd dan env diwarisi PowerShell lewat `start`; jalur tidak pernah masuk argumen.
export function openTerminal(deps, path) {
  if (deps.platform !== "win32") throw new Error("terminal hanya didukung di Windows");
  const cwd = target(deps, path);
  const child = deps.spawn("cmd.exe", ["/d", "/c", "start", "", "powershell.exe", ...TERMINAL_ARGS], { cwd, env: { ...process.env, WORKS_CWD: cwd }, shell: false, windowsHide: true, stdio: "ignore" });
  child.on?.("error", () => {});
  child.unref?.();
  return { pid: child.pid ?? null };
}

/** `deps.testPick` hanya diisi pada build pengembangan (jawaban dialog palsu untuk uji). */
export async function pickFolder(deps, defaultPath) {
  if (deps.testPick !== undefined) return deps.testPick || null;
  const result = await deps.dialog.showOpenDialog(deps.window ?? undefined, { properties: ["openDirectory"], defaultPath: safeDefault(defaultPath) });
  return result.canceled || !result.filePaths.length ? null : result.filePaths[0];
}

export async function pickFile(deps, filter = "all", defaultPath) {
  if (typeof filter !== "string" || !Object.hasOwn(FILE_FILTERS, filter)) throw new Error("filter tidak dikenal");
  if (deps.testPick !== undefined) return deps.testPick || null;
  const result = await deps.dialog.showOpenDialog(deps.window ?? undefined, { properties: ["openFile"], filters: FILE_FILTERS[filter], defaultPath: safeDefault(defaultPath) });
  return result.canceled || !result.filePaths.length ? null : result.filePaths[0];
}

/**
 * Lokasi pasang resmi LM Studio di Windows (25.8, KL-4). Jalur dipin di kode; tidak pernah menerima argumen dari renderer.
 * Mengembalikan jalur berkas yang ada atau `null`.
 */
export function findLmStudioExe(env = process.env) {
  const local = env?.LOCALAPPDATA;
  if (typeof local !== "string" || !local.trim() || local.includes("\0") || /^[\\/]{2}/.test(local) || !isAbsolute(local)) return null;
  const base = resolve(local);
  const candidates = [
    join(base, "Programs", "LM Studio", "LM Studio.exe"),
    join(base, "LM-Studio", "LM Studio.exe"),
  ];
  for (const candidate of candidates) {
    try {
      if (statSync(candidate).isFile()) return candidate;
    } catch {
      // lanjut ke kandidat berikutnya
    }
  }
  return null;
}

/** Buka aplikasi desktop LM Studio dari lokasi yang dipin (25.8, KL-4). Semua argumen renderer diabaikan. */
export async function openLmStudio(deps) {
  if (deps.platform !== "win32") return { ok: false, code: "unsupported" };
  const exe = findLmStudioExe(deps.env ?? process.env);
  if (!exe) return { ok: false, code: "not_installed" };
  const error = await deps.shell.openPath(exe);
  return error ? { ok: false, code: "open_failed" } : { ok: true };
}
