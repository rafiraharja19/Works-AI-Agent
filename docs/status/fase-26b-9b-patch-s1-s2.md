# Fase 26b.9b: patch S1 dan S2 dari audit keamanan 26b 🔒
- Status: **selesai backend, siap PR ke `main` (menunggu CI hijau dan tinjauan keamanan pemilik)**
- Diperbarui: 2026-12-08 WIB (Works Backend, Gemini 4 Neon)
- Branch / worktree: `fase-26b-9b-patch-s1-s2` di `D:\Works-AI-Agent\fase-26b-9b-patch-s1-s2`
- Item papan: 64
- Langkah terakhir selesai: implementasi penutupan S1 (`tainted_by` dipersistensikan di `pending_tool_calls.state` dan dipulihkan di `ChannelLayer.start_resume`, termasuk perpindahan Email → Desktop dan re-pause berantai) dan S2 (ring buffer 50 entri `channel_screening_labels` dan `latest_for_conversation` hanya menyimpan/memilih entri bertanda lewat `is_flagged`), 4 uji baru di `test_channel_screening.py`, suite offline penuh 5.706 uji (0 gagal, 0 koneksi non-loopback), serta pembaruan dokumen audit & keamanan.
- Langkah berikutnya: pantau CI `ci-ok` hijau pada PR, lalu tunggu izin merge pemilik.
- Menunggu: ulasan keamanan / CI PR dan izin merge pemilik.
- Rencana disetujui: `docs/design/audit-fase-26b.md` (temuan sedang S1 & S2, disetujui pemilik 2026-12-08 sebagai satu irisan patch backend kecil).
- Aturan khusus alur: backend saja (`apps/ui` tidak disentuh); tidak menyentuh gateway kanal (`email_gateway.py`, `telegram_gateway.py`, `whatsapp_gateway.py`), `tools_connect.py`, maupun `mcp_oauth.py` (irisan paralel 26c.5); R1–R4 tidak diubah (R1 diusulkan terpisah di PR); berhenti di PR.

## Berkas yang diubah
Semua jalur kode relatif `services/agent/`.

| Berkas | Perubahan |
|---|---|
| ✅ `pending_tool_calls.py` | `save_pending_tool_call` menyalin `run_context.tainted_by()` ke `state["tainted_by"]` bila belum terisi, sejajar dengan `task_id` (penutupan S1) |
| ✅ `channels.py` | `ChannelLayer.start_resume` membaca `state["tainted_by"]` (dipotong maks 80 karakter, fail-safe) dan meneruskannya ke `RunManager.start(..., tainted_by=...)`, termasuk saat perpindahan kanal Email → Desktop dan jeda ulang berantai (penutupan S1) |
| ✅ `channel_screening.py` | Tambah `is_flagged()`; `record_label` hanya menyimpan entri bertanda (`injection`, `suspicious`, atau `tainted=True`) ke ring buffer 50 entri `channel_screening_labels` (sambil menyaring entri non-flagged lama saat menulis); `recent_labels` dan `latest_for_conversation` hanya memilih entri `is_flagged` sehingga pesan `clean` (atau `unrated` non-tainted) susulan tidak pernah menimpa metadata `screening` kartu izin maupun menggeser ring buffer (penutupan S2) |
| ✅ `routers/inbox.py` | `_screening_items` memakai `channel_screening.is_flagged(entry)` sebagai satu sumber kebenaran |
| ✅ `test_channel_screening.py` | 4 uji baru: (a) taint bertahan setelah jeda, resume, dan re-pause pada Telegram/WhatsApp/Email, (b) taint Email bertahan saat dilanjutkan di Desktop, (c) pesan `clean`/`unrated` susulan (termasuk data legacy di `app_settings`) tidak menimpa metadata `screening` kartu izin Inbox, (d) 60+ entri `clean` dan `unrated` lintas kanal tidak menggeser entri bertanda di ring buffer 50 entri |
| ✅ `docs/design/audit-fase-26b.md`, `docs/security-model.md`, `docs/PLAN.md`, `services/agent/docs/tools-and-permissions.md`, `services/agent/docs/remote.md` | Menutup status S1 dan S2 serta menyelaraskan kontrak taint resume dan ring buffer label Inbox |

## Catatan R1–R4 (tidak diubah di irisan ini)
- **R1** (memberi label eksplisit mis. `"dicurigai injeksi"` pada `channel_screening.py:282` ketika `status == "clean"` tetapi `regex_hits > 0` / `tainted=True`) hanya perubahan 1 baris di berkas yang sama; tidak diterapkan tanpa persetujuan dan dicatat sebagai usulan di deskripsi PR.
- **R2–R4** tidak disentuh.

## Verifikasi
- `compileall -q .`: keluar 0.
- Uji terarah (`test_channel_screening` 22, `test_turn_taint` 6, `test_inbox` 20, `test_pending` 39, `test_docs_sync` 4, `test_route_inventory` 3, `test_repo_hygiene` 9): 0 gagal.
- `run_offline_tests.py --shard 1/2`: modul=194, test=3134, failure=0, error=0, skip=3, koneksi non-loopback=0.
- `run_offline_tests.py --shard 2/2`: modul=194, test=2572, failure=0, error=0, skip=9, koneksi non-loopback=0.
