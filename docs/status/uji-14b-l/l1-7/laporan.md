# L1.7 WebAppFrame Electron (10d-1, 10d-2) — tinjauan keamanan

Branch `fase-14b-l1-7-webapp-frame`. **Titik berhenti: tinjauan keamanan ulang oleh pemilik.** PR tidak di-merge.

## Masalah
CSP aplikasi (`script-src 'self' 'wasm-unsafe-eval'`) memblokir skrip inline widget web-app, dan `srcdoc` mewarisi CSP induk, jadi widget interaktif mati di Electron (fail-closed, diuji 14b.10b). CSP aplikasi **tidak dilonggarkan**.

## Perubahan
- `apps/ui/public/webapp-frame.html` (baru; jadi `app://works/webapp-frame.html`, juga dilayani FastAPI/Vite): dokumen kecil dengan satu skrip inline. Skrip mengirim `__works_webapp_ready__` ke induk, lalu menerima **sekali** `{source:"__works_webapp_html__", html}` hanya bila `event.source === window.parent`, dan menulisnya ke dokumen (`document.open/write/close`).
- `chat-artifact-webapp.tsx` (hanya mekanisme muat): `srcDoc` diganti `src=webapp-frame.html`; induk membalas "ready" dari `contentWindow` iframe itu dengan HTML (+ jembatan `sendPrompt`/tinggi/tema seperti sebelumnya). `sandbox="allow-scripts"` tetap, tanpa `allow-same-origin`.
- `csp.mjs`: `buildCsp({ webappFrame: true })` mengembalikan CSP tetap `WEBAPP_FRAME_CSP`; `main.mjs` memakainya untuk `/webapp-frame.html`. CSP dokumen lain tidak berubah.
- `services/agent/remote_access.py` (10d-2): `csp(webapp_frame=True)` memberi header yang sama persis untuk `webapp-frame.html` di jalur remote.

CSP dokumen widget:
`default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'`

## Ancaman dan mitigasi
| Ancaman | Mitigasi |
|---|---|
| Skrip widget membaca/mengubah aplikasi induk, token, backend | Iframe `sandbox="allow-scripts"` tanpa `allow-same-origin` → origin opak; `window.parent.document` ditolak; tidak ada akses `localStorage` |
| Eksfiltrasi lewat jaringan | `connect-src 'none'` (fetch/XHR/WebSocket), `img-src data: blob:` (tanpa piksel pelacak), `form-action 'none'`, `frame-src`/`object-src 'none'`, `default-src 'none'`; tanpa `script-src` ke host luar |
| Navigasi halaman atas | Sandbox tanpa `allow-top-navigation`; navigasi dari main process tetap diblokir (`isTrustedUrl`) |
| Dokumen widget disematkan situs lain | `frame-ancestors 'self'` |
| Pesan palsu ke dokumen frame | Hanya `event.source === window.parent`, hanya satu kali |
| Pesan palsu ke induk | Induk tetap memvalidasi `event.source === iframe.contentWindow` (bukan `event.origin`); izin saran draft tidak berubah |
| Pelonggaran CSP utama | Tidak ada; unit memastikan `script-src` dokumen utama tanpa `unsafe-inline` dan `frame-ancestors 'none'` |

Sisa risiko: skrip inline widget boleh jalan (tujuan fase ini) sehingga widget bisa memakai CPU/memori; font Google dan CDN yang dulu dipakai widget kini diblokir (`font-src data:`, tanpa skrip eksternal). Widget yang bergantung CDN (Tailwind Play, Chart.js) tidak akan jalan; keputusan pustaka lokal di luar fase ini.

## Yang diuji
- Unit `apps/desktop/test/units.test.mjs`: CSP frame (token tiap direktif) + CSP utama tanpa `unsafe-inline`, `frame-ancestors 'none'`. Merah dulu (opsi belum ada), lalu hijau (77 lulus).
- Python `test_remote_access.py` (29 lulus): header `webapp-frame.html` sama dengan Electron; dokumen utama tetap ketat.
- Vitest `chat-artifact-webapp-frame.test.tsx`: iframe `src` (bukan srcdoc), sandbox persis `allow-scripts`, HTML dikirim hanya setelah "ready" dari iframe itu.
- e2e Electron nyata (`test/e2e.mjs`, data dir sementara, bukan DB pemilik): langkah "widget web-app" lulus — skrip inline jalan dan mengirim pesan balik, tinggi dilaporkan, `parent.document`, `top.location`, `localStorage`, gambar `https://`, dan `fetch` ke backend lokal semuanya ditolak/diblokir. Hasil 15/17.

## Tidak lulus / tidak diperiksa
- e2e: 2 langkah lain gagal di lingkungan ini, tidak terkait berkas yang diubah: "jendela Windows: bilah judul…" dan "Python berjalan di iframe sandbox…" (`bootFailed`, kemungkinan inti Pyodide tidak ada di build lokal). Belum dibandingkan dengan `main`.
- e2e memakai harness iframe yang meniru protokol komponen, bukan merender kartu chat nyata; komponen diuji lewat Vitest. Tangkapan layar terang/gelap tidak ada (tampilan = L5.6).
- Tes merah e2e dicatat secara konsep (dokumen belum ada → 404); tidak dijalankan terpisah sebelum implementasi. Unit merah dijalankan.
