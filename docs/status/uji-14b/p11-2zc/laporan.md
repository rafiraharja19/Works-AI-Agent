# 11.2zc: penanda write-ahead eksekusi tool izin

Tanggal 2026-11-15. Cabang `fase-14b-p11-2zc-write-ahead`. DB nyata dan kunci API tidak disentuh.

## Ringkasan
Celah 11.2zb0 ditutup: penanda "eksekusi dimulai" ditulis **sebelum** tool izin dijalankan. Bila penanda ada tetapi hasil tidak (proses mati, simpan hasil gagal), Retry **tidak** menjalankan ulang; kartu selesai lokal dengan hasil `execution_uncertain`, tanpa model (jalur lokal 11.2zb).

## Bentuk migrasi
`0073_pending_action_starts.sql`: tabel baru `pending_action_starts (pending_id PK, conversation_id FK ON DELETE CASCADE, tool, created_at)`. Dipilih tabel baru, bukan kolom status di `pending_action_results`, karena `result` di sana NOT NULL + `json_valid`; tabel baru tidak mengubah/menghapus data lama dan tidak butuh rebuild tabel. Baris > 2 hari dibuang saat menulis (sama dengan TTL hasil aksi). Nomor 0073 dicatat main chat; jangan dipakai sesi lain.

## Alur baru
1. Allow: `gemini_client.resume_agentic_stream` memanggil `pending_tool_calls.mark_action_started` sebelum `run_approval`. Gagal tulis → tool **tidak** jalan, hasil `execution_not_started` (tidak disimpan sebagai hasil aksi; Retry boleh mencoba lagi).
2. Tool selesai → `save_action_result` (tidak berubah).
3. Retry: `_local_approval_result` melihat penanda tanpa hasil → `execution_uncertain` (untuk Allow maupun Deny, karena tool mungkin sudah jalan), checkpoint selesai lokal, kirim ulang memutar receipt.
4. Kartu kedaluwarsa/Deny murni tidak menulis penanda. Galat baca penanda dianggap "ada" (lebih aman daripada eksekusi ulang).

## Teks UI (keputusan pemilik 2026-11-15)
Judul baris "Result unknown"; detail "This action may already have run before the app could save its result. Check before trying again." Satu tempat: `apps/ui/src/components/activity/approval-row.tsx` (seperti "Expired"). Tes vitest ditambah (4/4).

## Skenario sebelum/sesudah (tes offline `test_resume_double_execution.py`, 12/12)
| Skenario | Eksekusi tool (sebelum → sesudah) | Hasil |
|---|---|---|
| Simpan hasil gagal + Retry | 2 → **1** | `execution_uncertain`, model 0 panggilan |
| Penanda gagal ditulis | 1 → **0** | tool tidak jalan |
| Proses "mati" setelah penanda + Retry (Allow/Deny) | 2 → **0 tambahan** | `execution_uncertain`, checkpoint selesai |
| Allow normal, model gagal, Retry | 1 → 1 | tidak berubah |
| Deny / kedaluwarsa | 0 → 0 | tidak berubah (11.2zb) |
| Migrasi dari DB 0072 | — | data lama utuh, FK cascade jalan |

## Uji Electron nyata (data sementara, tanpa kunci)
`node apps/desktop/test/p11-2zc-write-ahead.mjs`, terang + gelap, **40/40 cek lulus**: Deny (regresi 11.2zb), Allow normal (tool jalan, galat penyedia + Retry karena tanpa kunci), tidak pasti (baris penanda disemai tanpa hasil → kartu tertutup, 1 request, tanpa galat/Retry, judul "Result unknown", hasil `execution_uncertain` tampil, tool tidak dijalankan ulang). PNG di folder ini.

## Tinjauan keamanan singkat
- Menutup eksekusi ganda `run_shell`/`send_message` pada simpan gagal/proses mati.
- Harga: pada proses mati *sebelum* tool benar-benar jalan (setelah penanda), tool tidak jalan sama sekali dan pengguna diberi tahu "mungkin sudah jalan" (gagal aman, at-most-once). Pengguna harus memeriksa lalu meminta ulang.
- Tanpa `pending_id`/`conversation_id` (jalur tanpa Retry) penanda dilewati, perilaku lama.

## Offline
`cd services/agent && .venv/Scripts/python.exe run_offline_tests.py`: modul=356, test=5092, **failure=0, error=0**, skip=8. `EXPECTED_CONTRACT_SHA256` tidak berubah (tidak ada perubahan API).

## Belum/Tidak dicek
- Penyedia AI sungguhan tidak diuji; "model tidak dipanggil" dibuktikan lewat model palsu dan ketiadaan galat penyedia di Electron.
- Proses mati nyata (kill -9 di tengah tool) tidak diuji; disimulasikan dengan penanda disemai.
- Telegram/WhatsApp memakai endpoint yang sama, tidak diuji terpisah.
- `database.md` belum mencatat migrasi 0070-0072 (utang lama, bukan lingkup).
