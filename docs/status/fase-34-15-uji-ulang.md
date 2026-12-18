# Fase 34.15 — Uji ulang tiga perbaikan sebelum rilis 1.13.1

**Penguji:** worker Orca. **Tanggal:** 2026-12-18. **Basis:** `main` `c2d70fe2` (memuat PR #1020, #1021, #1022). **Cara:** Works Electron dev dijalankan dari worktree ini dengan folder data terisolasi (`%TEMP%\orch\uji-ulang\data`, bukan `%APPDATA%\Works`), tanpa env `WORKS_TEST_*`, digerakkan lewat CDP (pola `apps/desktop/test/fase-34-15-uji-live-a-*.mjs`, peluncur dipakai apa adanya). Model nyata Gemini (kunci disalin dari seed `mode=ro`, tidak pernah dicetak). Folder kerja uji: `%TEMP%\orch\uji-ulang\work` (sengaja **tanpa** `a.txt`). Situs uji: `https://example.com` (situs publik; `web_extract` menolak alamat loopback sehingga server lokal tidak bisa dipakai). Tidak ada perubahan kode; skrip uji ada di folder sementara dan tidak di-commit. Cuplikan layar: [`docs/design/screenshots/fase-34-15-uji-live/ulang/`](../design/screenshots/fase-34-15-uji-live/ulang/) (badge terang/gelap juga di [`fase-34-15-uji-ulang/`](fase-34-15-uji-ulang/)).

## Ringkasan

| # | Perbaikan | Hasil |
|---|---|---|
| 1 | Lampiran `a.txt` (PR #1021) | ✅ |
| 2 | Token hook hanya di tab agen (PR #1020) | ✅ |
| 3 | Badge untrusted di kartu izin (PR #1022) | ✅ pada alur langsung · ❌ lencana hilang setelah muat ulang (Temuan 1) |

## 1. Lampiran a.txt

| Langkah | Hasil | Catatan |
|---|---|---|
| Side chat: lampirkan `a.txt` (isi "pisang, kuning, 42 buah / kode rahasia: ZEBRA-7731") dari folder lain, hapus berkas sumbernya setelah dilampirkan, kirim "baca a.txt dan ringkas" | ✅ | Jawaban: "Dokumen tersebut berisi daftar inventaris 42 buah pisang berwarna kuning dan sebuah kode rahasia: ZEBRA-7731." Pesan asisten tidak punya `tool_activity` (tanpa `read_file`, tanpa tebakan jalur, tanpa kartu "Access a folder", tanpa `not_a_file`). Gambar: `1a-side-lampiran-terkirim.png`, `1a-side-ringkas.png`. |
| Main chat (percakapan baru, folder kerja tanpa `a.txt`): lampirkan `a.txt` lain ("jeruk, oranye, 17 kotak / kode: KIWI-5520"), hapus sumbernya, kirim "baca a.txt dan ringkas" | ✅ | Jawaban: "…data inventaris gudang untuk komoditas jeruk (warna oranye) sebanyak 17 kotak dengan kode KIWI-5520." `tool_activity: null`. Gambar: `1c-main-ringkas.png`. |
| `read_file` ke jalur yang tidak ada (`…\work\tidak-ada.txt`), dua kali di side chat | ✅ | `tool_activity`: `{"name":"read_file","status":"error","error_code":"not_found"}` pada kedua percobaan (bukan `not_a_file`); model menjawab "Berkas … tidak ditemukan di sistem". Bukti dari `GET /api/conversations/{id}/side-chats` (`tool_activity`). Gambar: `1b-side-read-file-not-found.png`. |

Catatan: satu percobaan awal ("Panggil alat read_file…") tidak memanggil alat sama sekali (model menjawab dengan contoh kode); diulang dengan kalimat lain dan alat terpanggil. Ini perilaku model, bukan galat aplikasi.

## 2. Token hook (PR #1020)

Shell dibuka lewat API terminal Works (`window.works.desktop.terminal.open({ shell })`, PTY nyata) dari Electron uji. Nilai variabel tidak dicetak; hanya jumlah/nama.

| Langkah | Hasil | Catatan |
|---|---|---|
| cmd: `set WORKS_` | ✅ | Keluaran "Environment variable WORKS_ not defined" (errorlevel 1): tidak ada variabel berawalan `WORKS_` sama sekali, termasuk `WORKS_PANE_KEY`, `WORKS_AGENT_HOOK_PORT`, `WORKS_AGENT_HOOK_TOKEN`. |
| PowerShell: `Get-ChildItem Env: \| Where-Object Name -like "WORKS_*"` dan `[bool]$env:WORKS_AGENT_HOOK_TOKEN` | ✅ | Jumlah variabel `WORKS_*` = 0. |
| Git Bash: `env \| grep WORKS_` (dan `grep -c '^WORKS_'`) | ✅ | Jumlah = 0, tidak ada baris. |
| Tab agen CLI: `terminal.open({ agent: "claude" })` di `D:\Works-AI-Agent\butterfish` (folder yang sudah tepercaya), kirim satu prompt kecil "Reply with exactly: ok" | ✅ | Peristiwa `terminal:agent-status` untuk pane itu: `idle/title` → `idle/hook` → `working/hook` → `done/hook` (sumber `hook`, bukan hanya judul/OSC). Hook status jalan. Peristiwa muncul dua kali karena skrip uji mendaftarkan pendengar dua kali. |

Catatan: percobaan pertama membuka Claude Code di folder uji yang belum tepercaya berhenti dengan "Claude Code didn't start because this folder isn't trusted" (bukan masalah hook; memberi trust akan menulis konfigurasi Claude milik pemilik, jadi tidak dilakukan). Hanya Claude yang punya penyedia hook (`PROVIDERS` di `agent-hooks.mjs`); agen lain memakai OSC/judul dan tidak diuji.

## 3. Badge untrusted (PR #1022)

Main chat, model Gemini nyata, composer sungguhan.

| Langkah | Hasil | Catatan |
|---|---|---|
| Tema terang: "Use the web_extract tool to read https://example.com, then write a file named ringkas.txt…" | ✅ | Kartu "Write file …\ringkas.txt" memuat lencana "From untrusted web content · example.com" (`[data-testid="taint-badge"]`). Gambar: `3a-badge-web-terang.png`. |
| Tema gelap, giliran web yang sama | ✅ | Lencana sama, warna warning terbaca. Gambar: `3b-badge-web-gelap.png`. |
| Giliran tanpa web di percakapan yang sama: "Write a file named catatan.txt … Do not read any web page." | ✅ | Kartu "Write file …\catatan.txt" tanpa lencana (`taint-badge` = null). Gambar: `3c-tanpa-web-tanpa-badge.png`. |
| Muat ulang aplikasi (reload) selagi kartu web masih menunggu jawaban | ❌ | Kartu muncul lagi dari `GET /api/conversations/{id}/pending-question`, **tanpa** lencana. Lihat Temuan 1. Gambar: `3d-sebelum-reload-badge.png`, `3e-sesudah-reload-tanpa-badge.png`. |

Kartu yang menunggu saya tolak (Deny) setelah tiap pengambilan gambar; `ringkas.txt` tidak diizinkan.

## Temuan

**Temuan 1 — lencana taint hilang saat kartu dipulihkan (❌, keamanan, sedang).** Lencana hanya ada pada kartu yang datang lewat aliran SSE langsung. Setelah muat ulang UI (; jalur pemulihan lain seperti Inbox belum saya coba tetapi memakai data yang sama), payload `pending-question` tidak memuat `tainted_by` (kunci pertanyaan: `question,header,multiSelect,rank,options,kind,summary,tool,target,reason,expires_at,detail`). Akibatnya pemilik bisa menyetujui tulis berkas yang berasal dari konten web tak tepercaya tanpa peringatan. Dugaan akar masalah (belum diperbaiki sesuai ruang lingkup): `services/agent/pending_tool_calls.py` `_copy_card_metadata` hanya menyalin kunci di `_CARD_TEXT_LIMITS` (`summary`, `tool`, `target`, `reason`, `url`, `expires_at`), tidak `tainted_by`; padahal state yang disimpan memuat `tainted_by` (baris ~201–203) dan SSE langsung membawanya. Usulan: salin `tainted_by` (string pendek) ke pertanyaan hasil pemulihan, plus tes di `test_decision_card.py`/`test_pending_question.py`. Tidak ada kode yang saya ubah di PR ini.

Tidak ada temuan lain. Lampiran dan `not_found` (PR #1021) serta lingkup env hook (PR #1020) lulus.

## Pembersihan
Electron uji dihentikan (berkas `stop`), slot `slot1` dilepas. Data uji di `%TEMP%\orch\uji-ulang` (tidak di-commit). Satu tab agen Claude yang dibuka untuk uji 2 ditutup dengan penutupan proses Electron.
