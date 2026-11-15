/**
 * Content-Security-Policy untuk dokumen UI (dilayani lewat protokol app://works).
 *
 * Prinsip: renderer hanya boleh bicara ke dirinya sendiri dan ke backend lokal. Gambar dari web DIBLOKIR secara bawaan karena
 * jawaban model dapat memuat tautan gambar yang menyelundupkan isi file ke server lain lewat URL (eksfiltrasi lewat prompt injection);
 * pengguna dapat mengizinkannya di Settings > App.
 */

const PYODIDE_CDN = "https://cdn.jsdelivr.net/pyodide/";

/**
 * Dokumen iframe widget web-app (/webapp-frame.html). HTML dari model ditulis ke dokumen ini lewat postMessage; iframe ber-sandbox
 * `allow-scripts` tanpa `allow-same-origin` (origin opak). Skrip inline diizinkan HANYA di sini; jaringan (fetch/XHR/WebSocket), gambar web,
 * skrip/bingkai/objek/form luar semuanya mati, jadi widget tidak bisa mengirim data keluar. Harus sama dengan `csp(webapp_frame=True)`
 * di services/agent/remote_access.py.
 */
export const WEBAPP_FRAME_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "media-src data: blob:",
  "font-src data:",
  "connect-src 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join("; ");

/**
 * Halaman splash (data URL, dimuat sebelum UI). Tanpa skrip, jaringan, gambar luar, bingkai, atau form. Gaya inline diizinkan karena
 * data URL tidak punya berkas CSS dan keyframe loader ada di dokumen itu; SVG logo inline. Dipasang lewat <meta> (data URL tanpa header).
 * CSP dokumen UI utama (buildCsp) tidak berubah.
 */
export const SPLASH_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";

/**
 * @param {{ backendOrigin: string, allowRemoteImages?: boolean, sandboxFrame?: boolean }} options
 * `sandboxFrame`: dokumen iframe sandbox runner Python (/python-frame.html). Dokumen itu beroigin opak tanpa akses ke aplikasi
 * (tanpa allow-same-origin), jadi hanya di sana `unsafe-eval` diizinkan (Pyodide memerlukannya); koneksinya dibatasi ke berkas
 * aplikasi dan CDN wheel Pyodide, tanpa backend lokal.
 */
export function buildCsp({ backendOrigin, allowRemoteImages = false, sandboxFrame = false, webappFrame = false }) {
  if (!/^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(backendOrigin)) {
    throw new Error(`backendOrigin harus alamat loopback: ${backendOrigin}`);
  }
  if (webappFrame) return WEBAPP_FRAME_CSP;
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
