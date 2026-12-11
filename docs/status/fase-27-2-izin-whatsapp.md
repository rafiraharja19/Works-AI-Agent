# Fase 27.2: izin WhatsApp (pola claim → finalize) 🔒
- Status: **selesai backend, siap PR ke `main` (menunggu CI hijau dan tinjauan keamanan pemilik sebelum merge)**
- Diperbarui: 2026-12-08 WIB (Works Backend, Gemini 4 Neon)
- Branch / worktree: `fase-27-2-izin-whatsapp` di `D:\Works-AI-Agent\fase-27-2-izin-whatsapp`
- Item papan: 65
- Langkah terakhir selesai: penerapan pola claim → finalize pada persetujuan WhatsApp (`whatsapp_gateway.py`), pembaruan dan penambahan uji menyeluruh (`test_whatsapp.py`), sinkronisasi dokumen (`docs/PLAN.md`, `services/agent/docs/code-map.md`, `services/agent/docs/remote.md`), serta verifikasi suite offline
- Langkah berikutnya: CI `ci-ok` hijau pada PR, tinjauan keamanan pemilik 🔒 sebelum merge, lalu uji live pemilik (persetujuan dari WhatsApp) pada Fase 27.9 sesudah merge
- Menunggu: CI `ci-ok` dan tinjauan keamanan pemilik sebelum merge
- Rencana disetujui: `docs/design/rencana-fase-27-36.md` (§3 butir A2, §5 irisan 27.2)
- Aturan khusus alur: hanya menyentuh `whatsapp_gateway.py`, `test_whatsapp.py`, dan dokumen terkait; pertahankan perubahan 26c.5 (`_send_connect_question`), jangan sentuh gateway lain, `tools_connect.py`, `mcp_oauth.py`, atau `apps/ui`; jangan melemahkan pengecekan pengirim terautentikasi; berhenti di PR.

## Ringkasan perubahan
Semua jalur relatif `services/agent/` kecuali disebut lain.

| Berkas | Perubahan |
|---|---|
| `whatsapp_gateway.py` | Terapkan pola claim → finalize pada `_answer_pending` (sejajar `telegram_gateway.py`): lewati item yang sedang `active` atau `_starting` tanpa menyentuh `pending`; validasi kedaluwarsa (`APPROVAL_TTL_SECONDS`) dan format balasan angka sebelum klaim/pop; balasan tak dikenal dibalas pesan jelas (`Unrecognized reply. Reply with 1 or 2.`) dan kartu tetap terbuka; kartu kedaluwarsa dibersihkan dengan pesan jelas dan audit `blocked` tanpa memanggil `answer_approval` (tidak ada deny diam-diam); klaim lewat `_starting` sebelum memeriksa `layer.pending_approval` dan `layer.answer_approval`, lalu finalisasi (`_clear_pending` berbasis identitas objek + pasang `active[number]`) hanya sesudah `answer_approval` berhasil; tangani `HTTPException` 400/404/409/503 dengan aman; `/stop` tetap bekerja saat run `active`; `/new` membersihkan `pending`; pertahankan pengecekan pengirim DM terautentikasi dan `_send_connect_question` (26c.5) |
| `test_whatsapp.py` | Perbarui dan tambah uji persetujuan WhatsApp: `allow` (`"1"` + audit `approved`), `deny` (`" 2 "` + audit `denied`), balasan tak dikenal (kartu tetap terbuka, balasan `"1"` lanjutan tetap menyetujui), kedaluwarsa (> 2 menit tanpa deny diam-diam, chat berikutnya normal), lewati item `active` + `/stop`, dua balasan serentak (klaim sekali via `asyncio.Event`), dua kartu bersamaan (dua nomor berbeda + kartu berantai dalam satu giliran), pemulihan galat `HTTPException` 503/404, dan pengecekan pengirim tidak terautentikasi |
| `docs/PLAN.md`, `docs/status/fase-27-2-izin-whatsapp.md`, `services/agent/docs/code-map.md`, `services/agent/docs/remote.md` | Sinkronisasi status irisan 27.2, deskripsi modul `whatsapp_gateway.py`, dan dokumentasi persetujuan WhatsApp |

## Verifikasi
- Uji terarah (`test_whatsapp`, `test_whatsapp_progress`, `test_channel_signin`, `test_telegram_gateway`): 79 uji lulus, 0 gagal.
- Uji sinkronisasi & kebersihan (`test_docs_sync`, `test_route_inventory`, `test_repo_hygiene`): 16 uji lulus, 0 gagal.
- Suite offline penuh lokal `run_offline_tests.py` (2 shard): 390 modul, 5.742 uji (shard 1/2: 2.856 uji, 0 gagal, 0 error, 8 skip; shard 2/2: 2.886 uji, 4 skip) — 5.729 lulus, 0 koneksi non-loopback diblokir; 6 failure + 7 error seluruhnya pra-ada pada modul Decision (`test_decide` 5, `test_key_pool` 2, `test_channel_screening` 2, `test_smart_approval` 4) karena `.venv` lokal masih `google-genai==2.28.0` sementara `requirements.lock` di `main` sudah `3.7.0`. Verifikasi penuh dengan `google-genai==3.7.0` dijalankan oleh CI (`ci-ok`).
