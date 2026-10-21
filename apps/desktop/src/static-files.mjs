/** Layani berkas statis UI dari satu folder akar dengan aman (tanpa keluar dari akar) untuk protokol app://works. */

import { extname, join, resolve, sep } from "node:path";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".zip": "application/zip",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

export function mimeFor(path) {
  return MIME[extname(path).toLowerCase()] ?? "application/octet-stream";
}

/**
 * Ubah path URL menjadi path berkas di dalam `root`, atau `null` bila keluar dari akar / berisi karakter berbahaya.
 * `/` dan path tanpa ekstensi yang tidak ada diarahkan oleh pemanggil ke `index.html` (hash routing, jadi jarang terjadi).
 */
export function resolveStaticPath(root, urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes("\0") || decoded.includes("\\")) return null;
  const relative = decoded.replace(/^\/+/, "") || "index.html";
  const absoluteRoot = resolve(root);
  const target = resolve(join(absoluteRoot, relative));
  if (target !== absoluteRoot && !target.startsWith(absoluteRoot + sep)) return null;
  return target;
}

/** Header tambahan per respons: CSP hanya untuk dokumen HTML; ACAO untuk /pyodide/ (iframe sandbox beroigin opak memuatnya). */
export function responseHeaders(urlPath, contentType, csp) {
  const headers = {
    "Content-Type": contentType,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-cache",
  };
  if (contentType.startsWith("text/html")) {
    headers["Content-Security-Policy"] = csp;
    headers["Referrer-Policy"] = "no-referrer";
  }
  if (urlPath.startsWith("/pyodide/")) headers["Access-Control-Allow-Origin"] = "*";
  return headers;
}
