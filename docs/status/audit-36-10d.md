# 36.10d: audit penutup resource manager

Tanggal: 2026-12-25. Basis kode: `origin/main` `96ea09069` (#1152). Auditor bukan penulis kode. Tidak ada kode yang diubah.

## Kesimpulan

- Temuan **tinggi: tidak ada** pada hal yang diperiksa.
- Temuan sedang: 2 (A-1, A-2). Temuan rendah: 4 (A-3 sampai A-6).
- Stop tidak bisa dipanggil web remote, halaman web, tab browser, atau perintah agen (dibaca dari kode; hanya `remote_access.ALLOWED` yang diuji jalan).

## Temuan

### A-1 (sedang): sesi agen yang menganggur dengan proses anak berhenti tanpa konfirmasi

- Lokasi: `services/agent/resource_usage.py:234`.
- Aturan `busy` hanya memakai `len(members) > 1` untuk `terminal`. Untuk `session`, `busy` hanya dari status giliran. Server yang dilepas agen di latar (`&`) masih hidup, lalu ikut mati saat baris sesi di-Stop, tanpa dialog.
- Ulang: panggil `collect_roots`, `attribute`, lalu `_rows` dengan tabel tiruan `claude.exe` (PID 200) beranak `node.exe` (PID 201), `_cli_processes` mengembalikan `[("c1", 200)]`, `_session_busy` mengembalikan `False`. Hasil: `processes 2 confirm False`.
- Batas: hanya tabel tiruan, belum CLI sungguhan. Tugas latar bawaan CLI sudah dimatikan (`CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1`).
- Usul terkecil: `busy = root.busy or (kind in ("terminal", "session") and len(members) > 1)`. Risikonya, server MCP sebagai anak sesi membuat konfirmasi muncul lebih sering dari perlu.

### A-2 (sedang): memori Ollama dan LM Studio ikut memicu peringatan "Works has reserved"

- Lokasi: `services/agent/resource_usage.py:246-248` dan `:256`, `apps/ui/src/lib/resources.ts:48-51`.
- Model lokal masuk `memory` dan `committed_memory` tampilan Works. Akibatnya titik peringatan dan kalimat "Works has reserved … Stop something you do not need" bisa muncul karena program yang menurut RM-4 berjalan sendiri dan tidak punya tombol Stop.
- Di This PC, program yang sama tidak dihitung ke Works, jadi total "Works" kedua tampilan berbeda.
- Ulang: tabel tiruan `ollama.exe` 4096 MB. `works_view` memberi `memory` 4096 MB dan `committed_memory` 4096 MB; `pc_view` memberi `works` 0 MB.
- Sebagian sudah diketahui (`docs/status/fase-36-10a-pembaca-proses.md:16`), dan mockup memang menghitung Local models di bilah memori. Efek pada peringatan tidak tercatat.
- Usul terkecil: keluarkan kelompok `models` dari `committed_memory` saja; bilah tetap seperti mockup. Apakah This PC harus menghitungnya ke Works (seperti mockup) perlu keputusan pemilik.

### A-3 (rendah, laten): dua tab pada satu proses renderer jadi satu baris

- Lokasi: `services/agent/resource_usage.py:55` (`marks.setdefault`) dan `:165-166`; `apps/desktop/src/browser-tab.mjs` (`stopProcess`).
- Bila dua tab berbagi PID, hanya akar pertama yang dipakai. Status sibuk tab kedua hilang, dan Stop mematikan keduanya tanpa konfirmasi.
- Ulang: tabel tiruan satu PID, tab `idle` (`busy False`) lalu tab `playing` (`busy True`). Hasil: satu baris `idle`, `confirm False`.
- **Tidak terjadi di Electron sungguhan pada uji ini:** delapan `WebContentsView` se-origin, partisi sama, dengan sandbox, mendapat delapan PID berbeda. Popup tab juga ditolak.
- Usul terkecil: saat mengumpulkan akar tab, gabungkan `busy` (OR) untuk PID yang sama.

### A-4 (rendah): kepala panel tanpa label "Works" / "This PC"

- Lokasi: `apps/ui/src/components/resources/resource-panel.tsx:456-458`.
- Mockup menulis `Resources Works` atau `Resources This PC`. Kode hanya `Resources`, ditambah CPU di This PC. Beda ini tidak tercatat sebagai beda yang disetujui di `docs/status/fase-36-10c-panel.md`.
- Ulang: bandingkan `docs/design/screenshots/fase-36-10c-panel/works-1280-light.png` dengan `panel()` di `docs/design/mockup-resource-manager.html`.
- Usul terkecil: tambah teks kecil `Works` / `This PC` di `h2`, atau catat sebagai beda yang disetujui.

### A-5 (rendah): "Stop all" bisa menghentikan lebih banyak daripada yang disebut dialog

- Lokasi: `services/agent/resource_stop.py:91-106`, `apps/ui/src/components/resources/resource-panel.tsx:225-230`.
- Dialog menyebut daftar saat tombol diklik. Server menghitung ulang "Not in use" sesudah konfirmasi, jadi baris yang baru masuk ikut berhenti.
- Ulang: dari pembacaan kode. Buka dialog, hapus chat lain yang punya proses latar, lalu konfirmasi. Belum dijalankan.
- Usul terkecil: kirim daftar id bersama `stop-unused`, server menghentikan irisannya.

### A-6 (rendah, dokumen): `security-model.md` belum membahas pembacaan daftar

- Lokasi: `services/agent/docs/security-model.md:164`.
- Bagian resource manager hanya membahas Stop. `GET /api/resources`, termasuk daftar semua program PC di This PC (rencana §6: tidak disimpan, tidak masuk log, tidak ke model, tidak ada di web remote), belum ditulis. Baris 36.10d di rencana meminta dokumen ini diperbarui.
- Usul terkecil: tambah satu paragraf di bagian itu.

## Hasil per pertanyaan

| # | Yang dicoba dibuktikan | Hasil |
|---|---|---|
| 1 | Stop mengenai proses bukan milik Works atau PID pakai ulang | Tidak terbukti. Proses, browser, dan sesi memegang handle; `_end` memeriksa ulang waktu mulai; PID tab dibaca ulang tepat sebelum `process.kill`. Lihat A-3 |
| 2 | Agen, remote, halaman web, atau tab bisa memanggil Stop atau membaca daftar | Tidak terbukti. Tiga rute tidak ada di `remote_access.ALLOWED` (diuji); API wajib Bearer lokal; RPC desktop menolak `Origin`; `run_shell` memakai `minimal_env`; mesin CLI mengosongkan variabel di luar daftar izin (`cli_engine/transport/agent_sdk.py:12`) |
| 3 | Pekerjaan berhenti tanpa konfirmasi, atau yang dipakai masuk "Not in use" | A-1, A-3, A-5. Chat diarsipkan, side chat, chat Bot, incognito, dan galat database tidak masuk "Not in use" (dibaca dari kode; galat database membuat permintaan gagal) |
| 4 | Nama, perintah, atau jalur bocor ke log, audit, atau model | Tidak terbukti. Audit hanya jenis dan id internal; log hanya jenis galat |
| 5 | Biaya pembacaan | Lihat di bawah |
| 6 | Beda dari mockup | A-4. Lebar 352 px (`w-88`), Stop ikon saja, dan Stop pada tab pemilik sesuai keputusan pemilik |

### Biaya (50 bacaan per tampilan, `WORKS_DATA_DIR` sementara, tanpa RPC Electron)

| Tampilan | Waktu rata-rata | Median | Maksimum | CPU per bacaan |
|---|---|---|---|---|
| Works | 119 ms | 119 ms | 163 ms | 29,4 ms |
| This PC | 154 ms | 145 ms | 299 ms | 33,4 ms |

- Tiap 2 detik: sekitar 1,5 sampai 1,7% dari satu inti. Tiap menit: dapat diabaikan.
- Berhenti saat panel ditutup (komponen dilepas) dan saat jendela tersembunyi (bawaan TanStack Query; tidak ada `refetchIntervalInBackground`, `focusManager`, atau `backgroundThrottling` yang menimpanya). Kesimpulan ini dari kode; **tidak diukur di Electron**.

## Perilaku yang sesuai rancangan (bukan temuan)

- Program yang dijalankan dari terminal atau agen Works (misalnya `code .`) adalah keturunannya, jadi ikut berhenti bersama baris itu.
- Tab pemilik yang menganggur (misalnya formulir belum dikirim) berhenti tanpa konfirmasi; sibuk hanya berarti dipakai agen, memuat, atau bersuara.
- Terminal yang menjalankan perintah bawaan shell tanpa proses anak dianggap menganggur (komentar `shortcut:` di `resource_usage.py:233`).
- Stop per baris di "Not in use" tanpa konfirmasi untuk proses dari chat yang sudah dihapus.
- Terminal tanpa tab tidak masuk "Not in use" (rencana §8.3).

## Tidak diperiksa

- Serangan langsung ke API atau RPC yang sedang hidup.
- Akses token dari isi tertanam di renderer (iframe artifact atau plugin), proses lain milik pengguna yang sama, dan lingkungan server MCP.
- `taskkill /T` tidak membandingkan waktu buat saat menelusuri pohon; jalur lama, tidak diulang.
- Berhentinya polling saat jendela diminimalkan di Electron sungguhan.
- Sesi CLI sungguhan dengan proses latar (A-1).
- Kecocokan angka This PC dengan Task Manager (tidak diukur ulang).
- Screenshot selain `works-1280-light.png`; sisanya dibandingkan lewat kode dan sumber mockup.
- Suite tes, typecheck, lint, dan build tidak dijalankan lokal (PR hanya dokumen).

## Catatan sampingan

`docs/design/works-design.md:906` masih menulis "Belum ada kode" untuk 36.10.

## Penutupan (2026-12-25)

Semua butir disetujui pemilik dan diperbaiki di `2f2c9ba45` (cabang `fase-36-10-temuan-audit`).

| Temuan | Status | Catatan |
|---|---|---|
| A-1 | Ditutup, `2f2c9ba45` | Sesi CLI memakai `strict_mcp_config` tanpa `mcp_servers`, jadi tidak ada anak server MCP yang perlu dikecualikan (dibaca dari `cli_engine/claude.py`, belum diamati pada CLI sungguhan). Anak sementara lain (misalnya hook) juga memicu konfirmasi |
| A-2 | Ditutup, `2f2c9ba45` | `models` keluar dari `committed_memory`; bilah, daftar, dan This PC tidak berubah |
| A-3 | Ditutup, `2f2c9ba45` | `busy` tab digabung per PID |
| A-4 | Ditutup, `2f2c9ba45` | Screenshot di `docs/design/screenshots/36-10-temuan-audit/`; muat di 352 px dengan `CPU 100%` |
| A-5 | Ditutup, `2f2c9ba45` | `stop-unused` wajib `ids` (maks 500); inventaris route tidak berubah karena hash kontrak tidak mencakup isi skema badan |
| A-6 | Ditutup, `2f2c9ba45` | Juga `works-design.md` baris 36.10 |
