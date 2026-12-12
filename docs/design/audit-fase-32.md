# Audit Fase 32 (32.8): remote, Web Push, health checks, Brave, skill riset, sapuan teks, proxy gambar 31.11 B

Dokumen saja; tidak ada kode produk diubah. Basis: `origin/main` @ `54dff416` (setelah #957), tanggal 2026-12-12. Cakupan PR: #854 (ADR 32.0), #947 (32.4), #948 (32.6), #949 (32.5), #950 (32.1), #955 (32.2), #956 (32.3), #957 (32.7), serta 31.11 B proxy gambar (#954; belum masuk `audit-fase-31.md`, diperiksa di sini). Klaim diverifikasi dari kode di basis itu, bukan dari deskripsi PR. Tingkat: kritis / tinggi / sedang / rendah (S = sedang, R = rendah, sama dengan `audit-fase-31.md`). **Tidak ada temuan kritis atau tinggi.**

**Tidak dicek:** uji nyata di HP (iOS/Android) hanya berdasarkan laporan pemilik (spike dan 32.3 lolos); tidak ada pengiriman Web Push sungguhan dari audit ini; Electron (`apps/desktop/test/32-*`) tidak dijalankan ulang; kontras warna dan ukuran piksel tidak diukur; syarat layanan Brave tidak dibaca ulang (memakai catatan #949); `pip-audit`/`npm audit` tidak dijalankan.

## 1. Selesai-bila per irisan

| Irisan | Selesai-bila (rencana-fase-25-34) | Bukti | Hasil |
|---|---|---|---|
| 32.0 ADR | Pemilik menyetujui ADR + dependensi | `docs/ARCHITECTURE.md` §11 (`:338`); #854 merge; spike HP lolos (laporan pemilik) | Terpenuhi |
| 32.1 izin perangkat | View-only bisa membaca dan mengirim pesan, tidak bisa menyetujui; izin hanya dari desktop | `remote_access.py:64-72` (`APPROVAL_ROUTES`), `:238-240` (403 `device_read_only`); `PATCH /api/remote/devices/{id}` (`routers/remote.py:83`) tidak ada di `ALLOWED` (`remote_access.py:37-62`); migrasi 0081; `test_remote_access.py` (16 acuan `can_approve`/`device_read_only`); `remote-permissions.test.tsx` | Terpenuhi, **kecuali** butir "halaman remote menampilkan keadaan view-only" (S1) |
| 32.2 backend push | Satu push per perangkat per kartu menunggu; payload tanpa isi tool | `push_web.py:129-135` (payload: judul "Works" + jumlah + `navigate`), `:186-196` (`dedupe_key` wajib, hanya kanal `desktop`), `store/jobs.py:251`; `test_push_web.py` (24 kasus) | Terpenuhi |
| 32.3 PWA + UI | Pasang, terima push, ketuk membuka percakapan | `apps/ui/public/sw.js` (hanya `push` + `notificationclick`), `manifest.webmanifest`, `remote_access.py:333-335` (CSP `default-src 'none'` untuk `sw.js`), `push-card.tsx`, `lib/web-push.ts`; uji HP lolos (laporan pemilik) | Terpenuhi; D-3/D-4 ditunda terdokumentasi (`status/fase-32-3-pwa-ui.md:14`) |
| 32.4 health checks | Tiap pemeriksaan punya batas waktu; satu macet tidak menahan lain; tanpa rahasia di respons | `diagnostics.py:187-208` (9 pemeriksaan, batas per pemeriksaan, pool sendiri, galat jadi `warn/error` tanpa pesan), `routers/health.py:33`; rute tidak ada di `ALLOWED` | Terpenuhi |
| 32.5 Brave | Tanpa kunci Tavily, `web_search` tetap menjawab; bentuk hasil sama | `web_search.py:125-144, 195-200`; `test_web_search_brave_fallback.py`; `tool_activity.py:197-198`; `routers/secrets.py:104` | Terpenuhi; risiko ToS (S2) |
| 32.6 skill riset | Lulus gerbang katalog; contoh jawaban memuat sumber | `plugins/deep-research/` (`plugin.json` + `skills/deep-research/SKILL.md`, batas 6 `web_search` + 8 `web_extract`, bagian "Not answered yet"); `test_deep_research_plugin.py` | Terpenuhi; kasus `uji-kapabilitas.md` oleh pemilik belum tercatat |
| 32.7 sapuan teks | 0 "the agent"/"the assistant" di teks tampil | `apps/ui/src/lib/text-sweep.test.ts` lulus; namun `chat-file-changes.tsx:270` masih "Files the agent changed ..." | **Sebagian** (R1) |
| 31.11 B proxy gambar | (audit-fase-31 belum memuat) | `web_images.py`, `routers/web_images.py` | Sehat (lihat 2.5) |

## 2. Keamanan

### 2.1 32.1 izin per perangkat (`device_read_only`) — sehat, satu celah UI (S1)
- Gerbang jalan setelah allowlist dan sebelum `_forward` (`remote_access.py:234-240`); pola memakai `\Z`, jalur dinormalkan server sebelum dicocokkan (`%61sk-...` jatuh ke pola yang sama dengan `ALLOWED`), sehingga tidak ada selisih antara pemeriksa izin dan allowlist.
- Rute persetujuan lain tidak terjangkau remote: `/api/approvals/*`, `/api/background/processes/{id}/stop`, `/api/schedule/runs/{id}/stop`, `/api/subagents/runs/{id}/stop`, `/api/agent-runs/{id}/stop`, `/api/browser/stop` tidak ada di `ALLOWED`. Satu-satunya rute stop yang diizinkan (`/api/tasks/{id}/stop`) dan dua rute respons kartu ada di `APPROVAL_ROUTES`.
- Perangkat tidak bisa mengubah izinnya sendiri: `PATCH /api/remote/devices/{id}` hanya di listener desktop. Identitas perangkat untuk rute push dibaca dari `scope["works_device"]` yang ditulis gerbang (`remote_access.py:301`), bukan dari body/header (header `x-works-*` dibuang, `:287`).
- Migrasi 0081: lihat §5.
- **S1 (sedang) — Halaman remote tidak menampilkan keadaan view-only.** Rencana (`rencana-fase-25-34.md`, baris 32.1) mencantumkan "Halaman remote menampilkan keadaan view-only". Di `apps/ui/src` tidak ada pemakai `can_approve`/`device_read_only` di luar `components/settings/remote-section.tsx`; kartu persetujuan dan tombol Stop tetap tampil di HP view-only dan baru gagal dengan 403 `device_read_only` (`remote_access.py:238-240`) tanpa penjelasan. Keamanan tidak terpengaruh (penegakan di server). *Saran:* hubungkan `device_read_only` ke teks "View only on this device" pada kartu persetujuan dan tombol Stop, atau tulis sebagai irisan lanjutan; butuh keputusan pemilik (mockup halaman remote).

### 2.2 32.2 backend push — sehat
- **Anti-SSRF:** `validate_endpoint` (`push_web.py:62-78`) hanya menerima https, tanpa userinfo/port selain 443/backslash/`@`/spasi/kontrol/non-ASCII, dan host harus `fcm.googleapis.com` atau berakhiran `.push.apple.com`, `.push.services.mozilla.com`, `.notify.windows.com`. IP literal ditolak karena tidak cocok dengan daftar. Diperiksa dua kali: saat mendaftar (`routers/remote.py:138`) dan lagi sebelum kirim (`push_web.py:160`, termasuk baris lama). Pengirim memakai `_NoRedirectSession` (`:123-126`, `allow_redirects=False`), batas waktu 10 dtk. Karena host terbatas pada domain layanan push, DNS rebinding tidak relevan.
- **Kunci VAPID:** privat hanya di `secret_store` (`webpush_vapid_private`, `:31, 109`); keluar hanya kunci publik (`:114-117`, rute `push-public-key` hanya untuk perangkat berpasangan, `routers/remote.py:128-131`). Endpoint dan kunci langganan tidak ada di respons (`{"subscribed": ...}`) dan tidak di log (hanya `type(exc).__name__` dan status, `:175-182`). Kunci rusak/hilang: dibuat ulang dan semua langganan dihapus (`:106-111`), lalu HP mendaftar ulang.
- **Dedupe:** push hanya dari `add_notification` setelah baris BARU ditulis dan `dedupe_key` wajib (`:186-190`), hanya kanal `desktop` (`TRIGGER_CHANNEL`), sehingga restart tidak mengirim ulang dan kanal lain tidak menggandakan. Payload hanya judul "Works", jumlah, dan `navigate` (`:129-135`).
- Siklus hidup: langganan 404/410 dihapus (`:176-178`); perangkat dicabut/kedaluwarsa dihapus di `push_targets` (`store/remote.py:322-325`); satu langganan per perangkat.
- **R2** `VAPID_SUB = "mailto:works@example.com"` (`push_web.py:32`) adalah alamat placeholder; penerimaan Apple tidak terbukti (catatan di `status/fase-32-3-pwa-ui.md:15`). Bila pemilik memakai iPhone dan push tidak tiba, ganti alamat nyata milik pemilik.
- **R3** `endpoint`, `p256dh`, `auth` disimpan polos di tabel `push_subscriptions` (migrasi 0082) dan ikut di cadangan DB, bukan di `secret_store`. Untuk mengirim, penyerang juga butuh kunci VAPID privat, jadi risikonya kecil; dicatat saja.
- **R4** `send_kind` memanggil `remote.push_targets()` dua kali (`push_web.py:152, 155`) dan tiap panggilan menjalankan `DELETE`; tidak berbahaya.

### 2.3 32.3 service worker dan CSP — sehat
- `sw.js` hanya mendaftarkan `push` dan `notificationclick`: tanpa `fetch`, Cache API, IndexedDB, atau offline. `notificationclick` hanya membuka URL berasal-sama (`url.origin === self.location.origin`), jatuh ke `#/inbox` bila tidak valid. Isi notifikasi tidak disimpan.
- `sw.js` disajikan dengan `Content-Security-Policy: default-src 'none'` dan `Content-Type: text/javascript` (`remote_access.py:333-335`); `manifest-src 'self'` dan `worker-src 'self' blob: data:` (`:125-126`, `worker-src` sudah ada untuk Pyodide). Pendaftaran SW lewat `lib/web-push.ts:31` (scope `/`).
- **R5** `worker-src` mengizinkan `blob:` dan `data:` untuk seluruh halaman remote (dibutuhkan Pyodide, bukan baru di 32.3); tidak diubah di 32.3, dicatat sebagai permukaan yang ada.

### 2.4 32.5 Brave Search — sehat dari sisi kode, risiko ToS (S2)
- Kunci hanya di `secret_store` (`brave_api_key`), dibaca tiap panggilan (`resolve_env("BRAVE_API_KEY")`, `web_search.py:93-95`), dikirim sebagai header `X-Subscription-Token` ke `https://api.search.brave.com` saja (`:23, 134-139`), tidak di URL/log (hanya jenis galat, `:143`). Domain lewat `sanitize_domains` sebelum menjadi `site:` (`:131-132`); query dipotong 400 karakter. `BRAVE_API_KEY` masuk `WORKS_SECRET_ENV` (tidak bocor ke proses pihak ketiga).
- Cadangan hanya dipakai bila Tavily gagal (`:194-200`); bentuk hasil sama lewat `_normalize_results`; gambar kosong dari cadangan; baris aktivitas menyebut "via Brave Search" (`tool_activity.py:197-198`). Tidak ada kunci Tavily maupun Brave: galat jelas `SEARCH_FAILED_MESSAGE`.
- **S2 (sedang, keputusan pemilik) — ToS Brave melarang menyimpan hasil.** Menurut catatan #949 (ToS "diperbarui 1 Sep 2026"): dilarang "store, cache, or create a database of Search Results" kecuali penyimpanan transien; penyimpanan hasil hanya "dengan custom plan". Works menyimpan jawaban dan sumber chat di SQLite lokal (`trim_sources_for_ui`, `web_search.py:41-49`, "ukuran UI/penyimpanan"). PR meminta pemilik memutuskan sebelum merge; keputusan itu tidak tercatat di `status/fase-32-5-brave-search.md`. *Saran:* catat keputusan pemilik (terima risiko pemakaian pribadi jarang, atau tandai sumber Brave agar tidak disimpan, atau hapus cadangan sebelum rilis publik) di status dan `security-model.md`.
- **R6** Kueri pengguna kini juga dikirim ke pihak ketiga kedua (Brave) saat Tavily gagal; catat di teks privasi/`security-model.md` bila belum.

### 2.5 31.11 B proxy gambar (`web_images.py`) — sehat
- Hanya URL yang pernah muncul di `images` hasil `web_search` (registri memori; cadangan `messages.images`, `web_images.py:54-68`) yang boleh diambil; URL dari teks model tidak lolos (404 `web_image_unknown`).
- Pengaman jaringan memakai ulang `favicon._request` (`:82`): https, host publik bernama, semua IP DNS publik dan dipin (anti rebinding), redirect ≤ 3 divalidasi ulang, tanpa cookie/Referer; hanya JPEG/PNG/WebP/GIF dari isi (SVG ditolak), ≤ 5 MB, 8 dtk, ≤ 3 paralel; cache ≤ 50 berkas, incognito tanpa cache. Respons memakai `nosniff` dan `CSP default-src 'none'; sandbox` (`routers/web_images.py:22-24`). Rute tidak ada di `ALLOWED` remote.
- **R7** `is_known` memindai `messages.images` dengan `instr()` tanpa indeks (`:59`, `LIMIT 20`) bila URL tidak ada di registri (setelah restart); biaya linear terhadap jumlah pesan, hanya perangkat lokal.

### 2.6 32.4 health checks — sehat
- Tiap pemeriksaan di pool sendiri dengan batas waktu sendiri (`diagnostics.py:26-27, 187-208`); galat apa pun menjadi `warn/error` tanpa pesan (`:206-207`); respons hanya kode, angka, dan ID penyedia/peran, tanpa kunci atau URL. `PRAGMA quick_check` lewat sambungan `mode=ro` (`:153`). Rute `GET /api/diagnostics` tidak ada di `ALLOWED`.
- **R8** Pemeriksaan `provider_keys` memanggil `provider_admin.probe` ke tiap penyedia aktif (jaringan keluar, dengan kunci) setiap kali `GET /api/diagnostics`; tidak ada pembatas laju (hanya lokal). Thread yang macet baru berakhir lewat batas jaringan (`:26`).

## 3. Kontrak `ui-design`
- Token/komponen: `eslint src` 0 galat (73 peringatan `react-refresh/only-export-components`, semuanya jenis sama, bukan pelanggaran token). Tidak ada hex/`text-[px]` di `remote-section.tsx`, `web-push.ts` (grep).
- Teks Inggris: pemindai `text-sweep.test.ts` lulus, tetapi tidak sepenuhnya menutup (R1). `remote-section.tsx` memakai label "Notifications", "Revoke…", `ConfirmDialog`.
- Logo pihak ketiga: logo Brave sudah ada sejak 30.5b (provenance di `PROVENANCE.md`); 32.5 tidak menambah logo. Checklist lisensi logo rilis publik (`audit-fase-31.md` §7) tetap terbuka.
- **R1 (rendah) — Sapuan teks 32.7 belum 0.** `apps/ui/src/components/chat-file-changes.tsx:270` menampilkan "Files the agent changed in this conversation ...", padahal selesai-bila 32.7 meminta 0 "the agent". Pemindai tidak melihatnya: regex teks JSX (`text-sweep.test.ts:41`, `[^<>{}=;]*`) berhenti pada `;`, `=`, `{`, `}`, sehingga paragraf JSX bertanda titik koma lolos. *Saran:* ganti ke "Works" dan perluas pemindai (atau tambah tes khusus untuk berkas ini).

## 4. Tes (dijalankan di worktree audit)
Basis `origin/main` @ `54dff416`; `WORKS_DATA_DIR` terisolasi, `NO_PROXY=127.0.0.1,localhost`.

| Suite | Perintah | Hasil |
|---|---|---|
| Typecheck UI | `npm run typecheck -w @works/ui` | lulus (exit 0) |
| Lint UI | `npm run lint -w @works/ui` | 0 galat, 73 peringatan (`react-refresh/only-export-components`) |
| Vitest UI | `npx vitest run` (apps/ui) | 278 berkas, 2289 tes lulus |
| Backend offline | `.venv/Scripts/python.exe run_offline_tests.py` | 398 modul, 5907 tes, 0 failure, 1 error, 12 skip (3107 dtk). Satu error adalah `PermissionError` WinError 32 pada pembersihan berkas temp `secret-outside.txt` di `test_remote_access.DevicePermissionChecks` (berkas dipakai proses lain, lingkungan, bukan logika produk). Dijalankan ulang sendiri: `test_remote_access` 37 tes OK. Koneksi keluar: 0 |

Catatan lingkungan: `node_modules` checkout utama kosong, jadi `npm ci --ignore-scripts` dijalankan di worktree audit (tautan dilepas). Electron tidak dijalankan.

## 5. Migrasi 0081 dan 0082
Skrip sekali pakai (`store.migrate` pada SQLite 3.50.4): DB dibangun sampai versi 80, satu perangkat `d1` disisipkan, lalu `migrate()` ke 82.
- Naik: `d1.can_approve = 1` (perangkat lama tetap boleh menyetujui); sisipan tanpa kolom baru (kode lama) mendapat `can_approve = 1`; tabel `push_subscriptions` menerima baris dengan FK ke perangkat; `PRAGMA foreign_key_check` kosong, `integrity_check = ok`. Tes resmi: `test_migration_upgrade.py` `Migration0081DeviceCanApproveTests` dan `Migration0082PushSubscriptionsTests` (termasuk CHECK `can_approve IN (0,1)` dan FK).
- Rollback: `DROP TABLE push_subscriptions` + `ALTER TABLE remote_devices DROP COLUMN can_approve` berhasil (SQLite ≥ 3.35), dua perangkat utuh, FK dan integritas bersih. Komentar rollback di berkas migrasi akurat; kode lama berjalan di skema baru tanpa DROP.
- **R9** Migrasi hanya naik (tidak ada skrip turun otomatis); rollback bergantung pada petunjuk di komentar, konsisten dengan migrasi sebelumnya.

## 6. Dependensi baru dan lisensi
- `requirements.txt:18-20` dan `requirements.lock:2368-2373`: `pywebpush==2.5.0` (MPL-2.0), `py-vapid==1.9.6` (MPL-2.0), `http-ece==1.2.2` (MIT); versi dipin dengan hash; cocok dengan `THIRD_PARTY_NOTICES.md:45, 67, 84` ("dipakai tanpa modifikasi"). Metadata terpasang: py-vapid `MPL-2.0`; pywebpush dan http-ece tanpa bidang lisensi di metadata (lisensi dari repo upstream).
- **R10** `THIRD_PARTY_NOTICES.md` mencatat MPL-2.0 sebagai satu baris tabel tanpa teks lisensi dan tanpa tautan sumber, sama seperti `certifi`/`tld`. MPL-2.0 (kode tidak dimodifikasi, bentuk eksekutabel) mensyaratkan pemberitahuan bahwa kode sumber tersedia dan bagaimana mendapatkannya. Tambahkan tautan sumber upstream dan salinan MPL-2.0 di `docs/licenses/` sebelum rilis publik; aman untuk pemakaian pribadi. Masuk checklist prasyarat rilis publik `audit-fase-31.md` §7.
- Tanpa dependensi npm baru untuk Fase 32 (PWA dan push tanpa pustaka).

## 7. Residu terbuka lintas fase (diperiksa untuk rilis)
- Checklist rilis publik lisensi logo (`audit-fase-31.md` §7) tetap terbuka dan **bukan** syarat rilis 1.13.0 pribadi; rilis tetap installer tanpa tanda tangan untuk pemilik.
- Audit 31.9 (S1-S5, R1-R19) diselesaikan lewat irisan 31.9b-31.10 (lihat `PLAN.md`); tidak diperiksa ulang di sini.
- Uji manual pemilik untuk 32.5 (kasus `uji-kapabilitas.md` skill riset) belum tercatat; keputusan S2 sudah diputuskan pemilik 2026-12-12.

## Temuan ringkas

| Id | Tingkat | Ringkas | Lokasi | Keputusan pemilik |
|---|---|---|---|---|
| S1 | Sedang | Halaman remote tak menampilkan keadaan view-only (kartu persetujuan tampil lalu 403) | `apps/ui/src` (tanpa pemakai `can_approve`), `remote_access.py:238-240` | Ya (mockup) (diputuskan pemilik 2026-12-12: irisan lanjutan setelah rilis 1.13.0) |
| S2 | Sedang | ToS Brave melarang menyimpan hasil; Works menyimpan sumber chat; keputusan tak tercatat | `web_search.py:41-49, 194-200`, `status/fase-32-5-brave-search.md` | Ya (diputuskan pemilik 2026-12-12: risiko diterima, tinjau ulang sebelum rilis publik) |
| R1 | Rendah | "Files the agent changed" lolos pemindai teks; regex JSX berhenti pada `;`/`=` | `chat-file-changes.tsx:270`, `text-sweep.test.ts:41` | Tidak |
| R2 | Rendah | `VAPID_SUB` placeholder `mailto:works@example.com`, Apple belum terbukti | `push_web.py:32` | Ya (bila iPhone) |
| R3 | Rendah | Endpoint dan kunci langganan polos di DB dan cadangan | migrasi 0082, `store/remote.py` | Tidak |
| R4 | Rendah | `push_targets()` dipanggil dua kali, masing-masing `DELETE` | `push_web.py:152,155` | Tidak |
| R5 | Rendah | `worker-src blob: data:` pada halaman remote (ada sebelumnya) | `remote_access.py:125` | Tidak |
| R6 | Rendah | Kueri dikirim ke pihak ketiga kedua (Brave) saat cadangan; catat di teks privasi | `web_search.py:134` | Tidak |
| R7 | Rendah | `instr()` tanpa indeks pada `messages.images` | `web_images.py:59` | Tidak |
| R8 | Rendah | `GET /api/diagnostics` memanggil probe penyedia tiap kali, tanpa pembatas | `diagnostics.py:30-53` | Tidak |
| R9 | Rendah | Migrasi tanpa skrip turun otomatis (rollback manual terbukti jalan) | `store/migrations/0081`, `0082` | Tidak |
| R10 | Rendah | Pemberitahuan MPL-2.0 tanpa tautan sumber/teks lisensi (pywebpush, py-vapid) | `THIRD_PARTY_NOTICES.md:67, 84` | Ya (sebelum rilis publik) |

## Daftar irisan usulan

| Prioritas | Isi | Temuan | Ukuran |
|---|---|---|---|
| 1 | Keadaan view-only di halaman remote (teks + tombol nonaktif) | S1 | S-s |
| 2 | Catat keputusan Brave di status dan `security-model.md` (atau tandai sumber agar tak disimpan) | S2, R6 | S-s |
| 3 | Sapuan teks sisa + perluas pemindai JSX | R1 | S-s |
| 4 | Lisensi: MPL-2.0 tautan sumber + teks; `VAPID_SUB` nyata bila perlu | R10, R2 | S-s |
| 5 | Rendah: indeks/`instr`, pembatas diagnostics, `push_targets` | R4, R7, R8 | S-s |
