/**
 * Content-Security-Policy untuk dokumen UI (dilayani lewat protokol app://works).
 *
 * Prinsip: renderer hanya boleh bicara ke dirinya sendiri dan ke backend lokal. Gambar dari web DIBLOKIR secara bawaan karena
 * jawaban model dapat memuat tautan gambar yang menyelundupkan isi file ke server lain lewat URL (eksfiltrasi lewat prompt injection);
 * pengguna dapat mengizinkannya di Settings > App.
 */

const PYODIDE_CDN = "https://cdn.jsdelivr.net/pyodide/";

/**
 * @param {{ backendOrigin: string, allowRemoteImages?: boolean, sandboxFrame?: boolean }} options
 * `sandboxFrame`: dokumen iframe sandbox runner Python (/python-frame.html). Dokumen itu beroigin opak tanpa akses ke aplikasi
 * (tanpa allow-same-origin), jadi hanya di sana `unsafe-eval` diizinkan (Pyodide memerlukannya); koneksinya dibatasi ke berkas
 * aplikasi dan CDN wheel Pyodide, tanpa backend lokal.
 */
export function buildCsp({ backendOrigin, allowRemoteImages = false, sandboxFrame = false }) {
  if (!/^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(backendOrigin)) {
    throw new Error(`backendOrigin harus alamat loopback: ${backendOrigin}`);
  }
  const directives = {
    "default-src": ["'none'"],
    // wasm: Pyodide. Tanpa unsafe-eval dan tanpa skrip inline di dokumen aplikasi.
    "script-src": ["'self'", "'wasm-unsafe-eval'", ...(sandboxFrame ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"], // gaya inline dipakai React/Tailwind/animasi
    "img-src": ["'self'", "data:", "blob:", ...(allowRemoteImages && !sandboxFrame ? ["https:"] : [])],
    "media-src": ["'self'", "blob:", "data:"],
    "font-src": ["'self'", "data:"],
    "connect-src": sandboxFrame ? ["'self'", PYODIDE_CDN] : ["'self'", backendOrigin, PYODIDE_CDN],
    "worker-src": ["'self'", "blob:", "data:"],
    "frame-src": ["'self'", "blob:", "data:", "about:"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'none'"],
    "frame-ancestors": [sandboxFrame ? "'self'" : "'none'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");
}
