# Deployment Backend yang Dapat Direproduksi

> **Catatan Fase 1a (Works):** Supabase, auth (`auth.py`), kuota (`usage.py`), penyapu cloud, `tools_rooms.py`, dan retrieval agenda kelas (`rag.py` beserta intent `REMINDER_QUERY`/`TASK_QUERY`/`CALENDAR_QUERY`) sudah dihapus. Bagian dokumen ini yang menyebutnya adalah catatan sejarah; data kini di SQLite lokal ([database.md](database.md)).

Panduan ini mencatat rekomendasi audit M7 (Phase 252). Keputusan K8 mengenai
konfigurasi Render masih menunggu user. Build command, start command, versi
Python, health check, dan environment pada Render harus diubah oleh user di
dashboard Render; perubahan konfigurasi layanan tersebut tidak dilakukan dari repo.

## Python dan dependensi

Gunakan Python 3.14; baseline yang sudah diuji adalah **Python 3.14.6** dalam venv
bersih. Samakan runtime deployment dengan baseline tersebut.

Build command berikut dijalankan dari root repo:

```bash
pip install -r Backend/ai/requirements.lock
```

`requirements.lock` sudah dibuat dari venv bersih Python 3.14.6 setelah suite
offline lulus. File ini mengunci versi dependensi langsung dan transitif dari
baseline yang teruji; isinya tidak diperbarui pada Phase 252. `requirements.txt`
masih memuat sejumlah dependensi tanpa pin, sehingga instalasi baru dapat menarik
versi berbeda. Contohnya, lock memakai `fastapi==0.142.2` dan
`google-genai==2.28.0`, sedangkan venv pengembangan sebelumnya memakai
`fastapi==0.141.1` dan `google-genai==2.24.0`.

Alternatif `pip install -r Backend/ai/requirements.txt` digunakan saat sengaja
menyusun baseline dependensi baru, lalu mengikuti prosedur pembaruan lock di
bawah. Untuk deployment baseline saat ini, gunakan lock.

## Start command produksi (rekomendasi K8)

Dari direktori `Backend/ai`, jalankan:

```bash
uvicorn main:app --host 0.0.0.0 --port $PORT --workers 2
```

Command ini untuk shell POSIX pada Render dan dijalankan tanpa `--reload`.
`PORT` harus disediakan oleh lingkungan layanan. Setiap worker memasang executor I/O sendiri (`ASYNC_THREAD_POOL_SIZE`, default 64 thread maksimum; lihat [capacity.md](capacity.md)). Dua worker adalah rekomendasi
awal, bukan keputusan konfigurasi Render yang sudah diterapkan; sesuaikan jumlah
worker dengan RAM dan beban layanan. Setiap worker menjalankan proses serta
lifespan sendiri: penyapu yang aktif dimulai saat startup, lalu seluruh task
penyapu dibatalkan dan ditunggu selesai saat shutdown. Penyapu yang ada: lampiran chat + antrean storage (`chat_files_sweeper`), gambar incognito (`ai_generated_sweeper`), status `generating` basi (`conversation_status`), dan retensi `pending_tool_calls`/`visual_events` (`retention_sweeper`, Phase 270). Semua idempoten; dengan banyak worker, `sweeper_lease.py` (Phase 273, tabel `sweeper_leases` + RPC `try_acquire_sweeper_lease`, migrasi `20261008120000`) membuat hanya satu worker yang menyapu per interval. Bila migrasi belum diterapkan atau RPC gagal, lease fail-open (semua worker menyapu, aman karena idempoten).

Jika direktori kerja layanan adalah root repo, Start Command yang setara adalah:

```bash
cd Backend/ai && uvicorn main:app --host 0.0.0.0 --port $PORT --workers 2
```

`python main.py` dipakai hanya untuk pengembangan lokal. Defaultnya menggunakan
host `127.0.0.1` (di Render, yang mengisi `RENDER`, default `0.0.0.0`), port `8000`, dan reload mati. `HOST` serta `PORT` dapat mengganti
default tersebut; `UVICORN_RELOAD=1` hanya untuk mengaktifkan reload di pengembangan.

## Environment yang harus tersedia

Variabel wajib untuk mengimpor dan menjalankan aplikasi:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `GEMINI_API_KEY`

Start command produksi di atas juga membutuhkan `PORT`. Atur environment melalui
pengelola secret/environment layanan; jangan menaruh nilai kredensial di repo.
`TAVILY_API_KEY` bersifat opsional untuk fitur pencarian web.

## Health check dan jejak build

Gunakan `GET /health` sebagai health check layanan; endpoint publik ini
mengembalikan HTTP 200 dengan status `healthy`. Respons memuat `build.commit`,
`build.service`, serta snapshot konfigurasi rollout.

Nilai `build.commit` diambil dari `RENDER_GIT_COMMIT`, lalu `GIT_COMMIT`, lalu
`SOURCE_VERSION` menurut urutan prioritas. Jika ketiganya tidak tersedia, nilainya
`null`. `build.service` diambil dari `RENDER_SERVICE_NAME`. Setelah user menerapkan
konfigurasi dan melakukan deployment, pastikan `build.commit` sama dengan commit
yang dimaksud. HTTP 200 dari endpoint ini tidak menguji koneksi ke layanan eksternal.

## 🗺️ Diagram Alur Deploy dan Health Check

Sumber: bagian di atas, `Backend/ai/main.py` `lifespan()`, dan `Backend/ai/routers/health.py`.

```mermaid
flowchart TD
    GIT["Push ke branch yang terhubung Render (main = auto-deploy)"] --> BLD["Build: pip install -r Backend/ai/requirements.lock (Python 3.14.6)"]
    BLD --> ENV{"Env wajib ada? SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY, PORT"}
    ENV -- "tidak" --> FAIL["config.py RuntimeError saat import: server tidak start"]
    ENV -- "ya" --> START["uvicorn main:app --host 0.0.0.0 --port $PORT --workers 2"]
    START --> LS["Per worker: lifespan memasang ThreadPoolExecutor (ASYNC_THREAD_POOL_SIZE)"]
    LS --> SW["Mulai penyapu yang aktif: chat_files, ai_generated, status generating basi, retensi"]
    SW --> HC["Render memanggil GET /health"]
    HC --> OK{"HTTP 200 status healthy?"}
    OK -- "tidak" --> RB["Deploy dianggap gagal / rollback di Render"]
    OK -- "ya" --> VER{"build.commit sama dengan commit yang dimaksud? (RENDER_GIT_COMMIT)"}
    VER -- "ya" --> LIVE["Live; cek rollout.canary_mode di respons"]
    VER -- "tidak" --> INV["Selidiki: deploy belum selesai atau salah commit"]
    LIVE --> SD["Shutdown: batalkan semua task penyapu, tunggu selesai, tutup executor"]
```

Catatan: `/health` hanya memeriksa proses hidup dan jejak build; koneksi Supabase/Gemini tidak diuji. Konfigurasi Render (build/start command, health check) diubah user di dashboard, bukan dari repo.

> **Aturan:** ubah build, start command, lifespan, atau /health → ubah diagram ini dalam commit yang sama.

## Memperbarui lock

Prosedur berikut untuk pemelihara ketika perubahan dependensi memang diperlukan;
prosedur ini tidak dijalankan pada Phase 252. Gunakan venv baru yang kosong dan
Python 3.14.6, bukan hasil freeze dari venv pengembangan yang lama.

1. Buat venv bersih, lalu instal `Backend/ai/requirements.txt` ke venv tersebut.
2. Kompilasi kode dan jalankan seluruh suite offline dalam urutan normal serta
   terbalik, dengan interpreter venv bersih. Runner menggunakan klien palsu,
   environment dummy, menonaktifkan pembacaan `.env`, dan memblokir koneksi
   non-loopback. Kedua urutan harus menghasilkan `failure=0`, `error=0`, serta
   nol percobaan koneksi non-loopback.
3. Hanya setelah gate lulus, jalankan `pip freeze` dari venv bersih dan simpan
   hasilnya ke `Backend/ai/requirements.lock` dengan encoding UTF-8 dan akhir baris LF.
4. Buat venv bersih kedua, instal dari lock baru, lalu ulangi kompilasi dan kedua
   urutan suite offline. Review perubahan versi sebelum baseline dipakai untuk build.

Contoh persiapan serta gate di shell POSIX, dari root repo:

```bash
python --version
python -m venv .venv-lock
.venv-lock/bin/python -m pip install -r Backend/ai/requirements.txt
.venv-lock/bin/python -m compileall -q Backend/ai
cd Backend/ai
../../.venv-lock/bin/python run_offline_tests.py
../../.venv-lock/bin/python run_offline_tests.py --reverse
```

Di Windows, gunakan `.venv-lock/Scripts/python.exe` sebagai interpreter venv dari
root repo, atau `../../.venv-lock/Scripts/python.exe` dari `Backend/ai`. Untuk
langkah freeze, kembali ke root repo dan jalankan `pip freeze` menggunakan
interpreter venv tersebut. Saat memvalidasi lock, gunakan venv bersih kedua dan
ganti sumber instalasi menjadi `Backend/ai/requirements.lock`.

## Pengunci tahap rilis produksi

`WORKS_RELEASE_STAGE` default ke `foundation`. Pada Render atau `APP_ENV=production`, capability dibuka berurutan: `foundation` menahan semuanya; `tree` hanya membuka pohon; `research` juga membuka riset; `canary` membuka canary, protokol respons v2, outline, dan artifact tools. Nilai kosong/tidak dikenal gagal aman ke `foundation`. Ini menjaga deploy R09 aman ketika environment hosting masih memuat flag fase lama. Tahap berikutnya harus mengubah nilai ini secara eksplisit bersama flag fitur dan verifikasi live pada fase yang sama.

## Checkpoint rilis R11

R09-R11 menerapkan scope produksi yang disetujui user melalui Render existing srv-d9spq8mgekts73957s70. Tiga migrasi riset diterapkan terpisah dan diverifikasi; worker memakai lifespan existing. Restart service dilakukan saat job aktif dan hasil tetap tersimpan, namun takeover fence karena lease expiry dibuktikan melalui rehearsal SQL produksi rollback, bukan restart hard-kill. Rollback riset mematikan flag dan menjaga graph reader/jobs/results; laporan scope dan bukti ada pada report-R11-RELEASE-RESEARCH.md di folder Astra root container.
