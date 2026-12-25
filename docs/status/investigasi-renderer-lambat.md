# Investigasi: renderer menunggu data belasan sampai seratus detik

Selesai 25 Desember 2026. Tidak ada kode produk yang diubah. Basis: `191ebf18a`.

## Kesimpulan

1. **Penyebab langsung (terbukti):** layanan jaringan Chromium belum selesai membuat backend cache HTTP di disk (`<userData>/Cache/Cache_Data`). Semua permintaan renderer, termasuk preflight `OPTIONS`, antre di fase netlog `HTTP_CACHE_GET_BACKEND` selama 20 sampai 96 detik. Fetch di Node tidak memakai cache itu, sehingga tetap cepat.
2. **Mengapa pembuatan cache selambat itu (belum terbukti):** kejadian panjang muncul saat mesin sibuk. Pada run tenang, cache jadi dalam kurang dari 1 detik.
3. **Penyebab kedua, terpisah:** FastAPI 0.142.2 membangun konteks rute secara malas pada permintaan pertama, di event loop backend. Ini menahan semua klien, termasuk Node, sekali per peluncuran: sekitar 2 detik untuk semua rute pada mesin tenang, sampai 14 detik saat sibuk.
4. **Penyebab ketiga, hanya saat memori habis:** thread renderer macet 2 sampai 8 detik berulang (satu run sampai 84 detik), tanpa berkaitan dengan cache.

## Cara ukur

Electron 44.9.2 tidak dipaket, `userData` = `<WORKS_DATA_DIR>/desktop` di folder sementara, UI dari `dist` worktree `fase-36-10b-stop` (hanya dibaca). Diukur bersamaan: CDP dan pembungkus `fetch` di renderer, jeda event loop di proses utama, pencatat ASGI dan jeda event loop di backend (lewat `PYTHONPATH`), poller Node ke endpoint yang sama, netlog Chromium, dan isi folder cache. Semua alat ukur ada di scratchpad sesi, tidak di repo.

## Linimasa terukur (run `b1`, detik sejak Electron dijalankan)

| Detik | Kejadian |
|---|---|
| 7,7 | Python backend mulai |
| 52,8 | Event loop backend jalan (impor 45 detik) |
| 57,9 | Halaman `app://works/` muncul |
| 58,8 | Renderer mengirim permintaan API pertama; semuanya, termasuk `OPTIONS`, masuk `HTTP_CACHE_GET_BACKEND` |
| 58,8 sampai 151 | Tidak satu pun dijawab. Node pada saat yang sama: median `/api/conversations` 37 ms, `/api/resources` 354 ms |
| 61,2 | Jeda terpanjang event loop proses utama: 1,6 detik |
| 151,4 | Berkas cache muncul di disk |
| 151 sampai 158 | Permintaan renderer selesai |

## Semua run

"Impor" = waktu dari Python mulai sampai event loop jalan, dipakai sebagai petunjuk kesibukan mesin. "Tunggu cache" = `HTTP_CACHE_GET_BACKEND` terpanjang.

| Run | Profil | Cache disk | Impor | Tunggu cache | Catatan |
|---|---|---|---|---|---|
| `base` | baru | ada | 48 s | tidak selesai | run dipotong |
| `r2` | baru | ada | 57 s | 63,5 s | |
| `r3` | baru | ada | 50 s | 20,6 s | |
| `b1` | baru | ada | 45 s | 92,4 s | |
| `w2` | baru | ada | 43 s | 96,4 s | |
| `b2` | baru | ada | 47 s | 66,4 s | |
| `warm1` | baru | ada | 70 s | 80,0 s | |
| `t1` | baru | ada | 44 s | 70,9 s | thread layanan jaringan disampel |
| `f1` | baru | ada | 3 s | tidak selesai | pengecualian: lambat walau impor cepat |
| `w1` | baru | ada | 3 s | 9 ms | tenang |
| `fresh4` | baru | ada | 4 s | 15 ms | tenang |
| `load2` | baru | ada | 3 s | 8 ms | 2 pembakar CPU, mulai setelah cache jadi |
| `s2` | sudah ada | ada | 45 s | 58,9 s | tepat sesudah app sebelumnya dimatikan paksa |
| `again1` | sudah ada | ada | 4 s | 15 ms | 249 fetch, 0 di atas 1 s |
| `again2` | sudah ada | ada | 4 s | 37 ms | 216 fetch, 0 di atas 1 s |
| `hidden1` | sudah ada | ada | 4 s | 12 ms | jendela disembunyikan |
| `r4` | baru | **mati** | 20 s | fase tidak ada | tunggu terpanjang 5,2 s |
| `nocache1` | baru | **mati** | 5 s | fase tidak ada | 25 s: renderer macet, memori < 900 MB |
| `nocache2` | baru | **mati** | 69 s | fase tidak ada | tunggu terpanjang 5,9 s |

Run `s1` (halaman tidak muncul dalam 120 detik), `reuse1` (batal, memori < 900 MB), `reuse2` (renderer beku 84 dan 70 detik saat memori habis), dan `fresh3` (terpotong batas waktu) tidak dipakai. Argumen pemanasan cache pada `w1`, `w2`, dan `warm1` tidak sah: permintaan pemanasnya tidak pernah tercatat di netlog, jadi ketiganya setara run biasa.

## Hipotesis

| | Hipotesis | Hasil | Bukti |
|---|---|---|---|
| a | Badan respons lewat proxy `protocol` di proses utama yang tersumbat | **Gugur** | `protocol.handle` (`apps/desktop/src/main.mjs:112-114`) hanya melayani berkas statis. Netlog: renderer meminta langsung ke `http://127.0.0.1:<port>`. Jeda proses utama paling lama 2,6 s. |
| b | Thread utama renderer tersumbat | **Gugur** untuk gejala utama | Pada run lambat karena cache, jeda renderer paling lama 0,9 s. Macet panjang hanya pada run dengan memori habis (penyebab ketiga). |
| c | Batas 6 koneksi habis oleh SSE | **Gugur** | Permintaan tertahan sebelum sampai ke koneksi. SSE notifikasi dibaca proses utama (`apps/desktop/src/notifications.mjs:82`), bukan renderer. |
| d | Backend menahan event loop | **Benar sebagian** | Jeda sampai 14,5 s dengan stack di pembangunan rute FastAPI/pydantic. Tidak menjelaskan tunggu puluhan detik: Node tetap dijawab sementara renderer masih antre. |
| e | Pembatasan jendela latar Chromium | **Bukan syarat** | Semua run lambat memakai jendela terlihat. `hidden1` tidak lambat. Jendela tertutup jendela lain (occluded) tidak diuji. |

## Tentang "header di bawah 100 ms, badan terlambat"

Bentuk itu tidak terulang sebagaimana ditulis. Di sini seluruh permintaan yang menunggu. Namun angka CDP bisa terbaca demikian: untuk `GET` di atas 10 detik (`t1`, `r2`), median total 52,5 dan 49,9 s, median dari kirim sampai header hanya 131 dan 230 ms, dan sisanya habis sebelum permintaan dikirim. Apakah pengukuran lama memakai angka itu tidak diketahui.

## Yang belum diketahui

- Apa yang membuat pembuatan cache selambat itu. Sampel thread `t1`: proses layanan jaringan berprioritas AboveNormal dan thread sibuknya tetap mendapat CPU, tetapi sampel tidak bisa menunjuk operasi yang ditunggu. Langkah berikutnya: rekam Process Monitor atau `wpr` (butuh hak admin) pada folder `Cache` selama kemacetan.
- `f1` lambat walau impor backend hanya 3 detik, jadi "mesin sibuk" bukan penjelasan lengkap.
- Sesudah `s2`, tiga proses Electron uji masing-masing tersisa 1 thread dan sempat bertahan dari `taskkill` sebelum hilang sendiri. Belum dijelaskan.

## Apakah pemilik bisa mengalaminya

- **Uji dan verifikasi PR: ya, paling rentan.** Folder data sementara selalu berarti cache baru, dan uji biasanya berjalan saat banyak worker aktif. Ketiga laporan gejala berasal dari uji PR.
- **Aplikasi terpasang, pertama kali dibuka atau sesudah folder cache terhapus:** mungkin, bila mesin sedang sibuk.
- **Pemakaian harian dengan cache yang sudah ada:** tidak terulang pada mesin tenang (`again1`, `again2`). Belum bisa dinyatakan aman saat sibuk: satu-satunya contoh (`s2`) lambat 59 detik, tetapi terjadi tepat sesudah app lama dimatikan paksa. Folder data asli pemilik tidak diperiksa.

## Usul perbaikan terkecil (belum dikerjakan)

1. **Matikan cache HTTP disk pada peluncuran tidak dipaket**, di dekat `apps/desktop/src/main.mjs:65`:
   `if (!app.isPackaged) app.commandLine.appendSwitch("disable-http-cache");`
   Menutup kasus uji dan dev tanpa mengubah aplikasi terpasang. Terukur lewat sakelar yang sama di `r4`, `nocache1`, `nocache2`; baris itu sendiri belum diuji.
   Bila pemilik mengalaminya di aplikasi terpasang, syarat `!app.isPackaged` dibuang, dengan ongkos: tab browser (`apps/desktop/src/browser-tab.mjs:9-10`) juga kehilangan cache disk. Itu keputusan pemilik.
   `cache: "no-store"` pada `fetch` kemungkinan tidak menolong, karena preflight ikut antre. Ini dugaan, tidak diuji.
2. **Bangun rute backend sebelum siap**, sebelum `yield` di `services/agent/main.py:407`:
   `list(iter_route_contexts(app.routes))` dari `fastapi.routing`.
   Diukur terpisah: 485 rute dalam 2,09 s, panggilan ulang 0,004 s. Menambah waktu start sebesar itu. Belum diuji di dalam aplikasi. Fungsi ini bergantung pada versi FastAPI, jadi perlu tes yang gagal bila perilakunya berubah.

## Tindak lanjut: kedua usul selesai (`2f694f9ee`)

1. `apps/desktop/src/main.mjs`: `disable-http-cache` hanya bila `!app.isPackaged`. Aplikasi terpasang tidak berubah. Tes: `apps/desktop/test/dev-cache.test.mjs`.
2. `services/agent/main.py`: `_prebuild_route_contexts` dipanggil di `lifespan` sebelum siap; bila fungsi FastAPI hilang, hanya peringatan di log. Tes: `services/agent/test_route_prebuild.py`.

Ukuran backend, tiga kali bergantian, profil baru (detik):

| | `/health` pertama | `/api/conversations` pertama | Permintaan yang memindai semua rute (404) | Port terbuka (didominasi impor) |
|---|---|---|---|---|
| Sebelum | 0,41 sampai 0,75 | 0,012 sampai 0,69 | 2,8 sampai 3,9 | 22,3 sampai 26,1 |
| Sesudah | 0,008 sampai 0,022 | 0,011 sampai 0,028 | 0,003 sampai 0,023 | 28,0 sampai 32,1 |

Biaya pembangunan rute pindah ke sebelum port terbuka. Selisih "port terbuka" bercampur derau mesin sibuk, jadi ongkos pastinya tidak bisa dipisahkan dari angka ini.

Satu jalan Electron (tidak dipaket, profil baru, UI `dist` dari worktree `fase-34-19b-tampilan-asli`): halaman muncul 7,8 s, `/api/conversations` pertama 24 ms, 28 permintaan API terlama 92 ms, folder `Cache_Data` tidak dibuat. Netlog kosong (proses dimatikan sebelum tertulis), jadi tidak dipakai.
