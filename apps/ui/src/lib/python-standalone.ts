/**
 * Phase 208/209: deteksi kode Python yang aman dijalankan langsung (tombol Jalankan di header). Dipisah dari runner
 * supaya chunk chat tidak ikut memuat kode runner Pyodide.
 */

// ---------------------------------------------------------------------------------------------------------------
// Fungsi murni untuk phase 208: kapan tombol Jalankan boleh tampil langsung di header.
// ---------------------------------------------------------------------------------------------------------------

/** Modul yang aman dijalankan tanpa jaringan/berkas: stdlib umum + paket Pyodide populer. */
const RUNNABLE_MODULES = new Set([
  "math",
  "cmath",
  "random",
  "statistics",
  "datetime",
  "time",
  "itertools",
  "functools",
  "collections",
  "re",
  "json",
  "string",
  "decimal",
  "fractions",
  "typing",
  "dataclasses",
  "enum",
  "textwrap",
  "heapq",
  "bisect",
  "operator",
  "copy",
  "pprint",
  "calendar",
  "hashlib",
  "base64",
  "uuid",
  "array",
  "abc",
  "contextlib",
  "unicodedata",
  "io",
  "csv",
  "numbers",
  "secrets",
  "struct",
  "zoneinfo",
  "difflib",
  "numpy",
  "pandas",
  "matplotlib",
  "scipy",
  "sympy",
  "networkx",
  "sklearn",
  "PIL",
  "seaborn",
]);

const UNSAFE_PATTERNS: RegExp[] = [
  /\binput\s*\(/, // butuh stdin interaktif
  /\bopen\s*\(/, // berkas lokal
  /\bos\.(?:system|popen|remove|unlink|rmdir|listdir|walk|chdir)\b/,
  /\bsubprocess\b/,
  /\bsocket\b/,
  /\burllib\b/,
  /\brequests\b/,
  /\bhttpx\b/,
  /YOUR_[A-Z0-9_]+/,
  /<[A-Za-z_][\w -]*>/, // placeholder <nama-file>
  /^\s*\.\.\.\s*$/m, // baris "..." = potongan kode
  /^\s*#\s*\.\.\./m,
];

/** Modul top-level yang di-import (`import a.b`, `from a.b import c`). */
export function importedModules(code: string): string[] {
  const modules = new Set<string>();
  for (const line of code.split("\n")) {
    const fromMatch = /^\s*from\s+([A-Za-z_][\w.]*)\s+import\b/.exec(line);
    if (fromMatch) {
      modules.add(fromMatch[1].split(".")[0]);
      continue;
    }
    const importMatch = /^\s*import\s+(.+)$/.exec(line);
    if (importMatch) {
      for (const part of importMatch[1].split(",")) {
        const name = part.trim().split(/\s+/)[0];
        if (name) modules.add(name.split(".")[0]);
      }
    }
  }
  return [...modules];
}

/**
 * true = kode berdiri sendiri dan aman dijalankan langsung (tombol Jalankan terlihat di header).
 * false = tetap bisa dijalankan dari menu ⋯ (mis. potongan kode, placeholder, input(), akses jaringan/berkas).
 */
export function isStandalonePython(code: string): boolean {
  const body = code.trim();
  if (!body || body.split("\n").length > 400) return false;
  if (UNSAFE_PATTERNS.some((pattern) => pattern.test(body))) return false;
  return importedModules(body).every((module) => RUNNABLE_MODULES.has(module));
}
