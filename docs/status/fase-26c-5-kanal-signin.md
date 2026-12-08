# Fase 26c.5: kanal tautan sign-in sekali pakai 🔒
- Status: **PR terbuka, menunggu tinjauan keamanan pemilik sebelum merge**
- Diperbarui: 2026-12-08 WIB (Works Backend, Gemini 4 Neon)
- Branch / worktree: `fase-26c-5-kanal-signin` di `D:\Works-AI-Agent\fase-26c-5-kanal-signin`
- Item papan: 60
- Langkah terakhir selesai: implementasi alur OAuth sekali pakai TTL 10 menit tanpa buka browser backend (`mcp_oauth.py`), perluasan kebijakan kanal `request_connection` hanya untuk `sign_in` pada Telegram/WhatsApp/Gmail (`tools_connect.py`), pengiriman tautan per kanal (`telegram_gateway.py`, `whatsapp_gateway.py`, `email_gateway.py`), uji per kanal (`test_channel_signin.py`, `test_mcp_oauth.py`, `test_tools_connect.py`), pembaruan dokumen, dan verifikasi suite offline
- Langkah berikutnya: CI `ci-ok` hijau, tinjauan keamanan pemilik 🔒 sebelum merge, dan uji live pemilik (satu tautan sign-in dari Telegram yang dibuka di PC); lanjut 26c.6 sesudah 26c.3
- Menunggu: CI `ci-ok` dan tinjauan keamanan pemilik sebelum merge
- Rencana disetujui: `docs/design/rencana-fase-26c.md`, `docs/ARCHITECTURE.md` §13.3 & §13.5
- Keputusan pemilik (2026-12-08, via `orchestration ask`): (1A) izinkan ubah minimal `tools_connect.py` dan `test_tools_connect.py` agar hanya `sign_in` pada `telegram`/`whatsapp`/`email` yang diteruskan, sedangkan `approve`/`install`/`missing_env` dan `web-remote` tetap `connect_needs_desktop`; (2A) Telegram kirim tautan + tombol inline `Done`/`Cancel` (resume via callback yang ada, pratinjau tautan mati), WhatsApp hanya pesan tautan tanpa mengunci `self.pending` (sentuhan minimal menjelang 27.2), Email balasan tautan lalu `layer.stop(run.id)`.
- Aturan khusus alur: tidak menyentuh `apps/ui`, tanpa rute baru atau migrasi DB, perubahan `whatsapp_gateway.py` dijaga minimal untuk irisan 27.2; berhenti di PR.

## Ringkasan perubahan
Semua jalur relatif `services/agent/` kecuali disebut lain.

| Berkas | Perubahan |
|---|---|
| `mcp_oauth.py` | Ubah `FLOW_TIMEOUT_SECONDS` dari `300.0` menjadi `600.0` (10 menit); tambah `open_browser`, `ttl`, `clock`, `url_ready`, `used` pada `Flow`; perketat `safe_authorization_url` (tolak kontrol/whitespace) dan wajibkan parameter `state` di `redirect_handler`; `deliver()` pakai `hmac.compare_digest`, tegakkan sekali pakai (`used` + `result.done()`), tolak `expired` dengan mengembalikan `None` (HTTP 400) sekaligus menyelesaikan future agar thread latar tidak menggantung; tambah `local_callback_url`, `format_channel_sign_in`, `format_desktop_connect`, `connect_question_target`, `start_channel_sign_in` (`open_browser=False`, tanpa buka browser backend, tanpa URL/token di log); bisukan logger `httpx`/`httpx2`/`httpcore`/`httpcore2` ke `WARNING` |
| `tools_connect.py` *(di luar target awal, disetujui 1A)* | Tambah `SIGN_IN_LINK_CHANNELS = ("telegram", "whatsapp", "email")`; lolosan hanya untuk `state == "sign_in"` pada ketiga kanal tersebut agar mengeluarkan jeda `ask_user_question` (`kind="connect"`, tanpa URL/state OAuth di payload/DB/audit/model); keadaan lain (`approve`, `install`, `missing_env`) serta seluruh keadaan di `web-remote`/`scheduler`/`webhook` tetap mengembalikan `connect_needs_desktop` |
| `telegram_gateway.py` | Cabang `kind == "connect"` di `_send_question` (`_send_connect_question`): hanya `sign_in` memulai `mcp_oauth.start_channel_sign_in`, mengirim teks ADR §13.3 dengan `disable_web_page_preview=True` dan tombol inline `Done`/`Cancel` (`a:<pending_id>:0\|1`), audit tanpa URL/state; keadaan lain diarahkan ke PC |
| `whatsapp_gateway.py` | Perubahan minimal di `_ask` (`_send_connect_question`): hanya `sign_in` memulai `mcp_oauth.start_channel_sign_in`, mengirim teks ADR §13.3 tanpa mengisi `self.pending` 2 menit, audit tanpa URL/state; keadaan lain diarahkan ke PC |
| `email_gateway.py` | Cabang `kind == "connect"` di `_chat` (`_connect_reply`): hanya `sign_in` memulai `mcp_oauth.start_channel_sign_in`, membalas teks ADR §13.3 lalu `layer.stop(run.id)`, audit tanpa URL/state; keadaan lain diarahkan ke PC |
| `test_channel_signin.py` *(baru)*, `test_mcp_oauth.py`, `test_tools_connect.py` *(di luar target awal, disetujui 1A)* | Uji per kanal (Telegram, WhatsApp, Gmail) dengan `FakeOAuthMcp`: tautan sekali pakai TTL 10 menit, tanpa buka browser backend, kedaluwarsa ditolak 400, pakai ulang ditolak 400, tautan/`state`/`code`/token tidak ada di log/`audit_log`/DB, `connect_needs_desktop` untuk `approve`/`install`/`missing_env` dan `web-remote`, galat aman, penolakan URL tanpa `state`/berkontrol, dan resume tombol `Done` Telegram |
| `docs/PLAN.md`, `docs/status/fase-26c-5-kanal-signin.md`, `services/agent/docs/code-map.md`, `services/agent/docs/api-endpoints.md`, `services/agent/docs/tools-and-permissions.md`, `services/agent/docs/remote.md` | Sinkronisasi status fase, peta kode, kontrak API callback 10 menit, dan dokumentasi kanal/izin |

## Verifikasi
- Uji terarah (`test_channel_signin`, `test_mcp_oauth`, `test_tools_connect`, `test_telegram_gateway`, `test_whatsapp`, `test_email_gateway`, `test_docs_sync`, `test_route_inventory`, `test_repo_hygiene`): seluruhnya lulus, 0 gagal.
- Suite penuh lokal `run_offline_tests.py`: 389 modul, 5.710 uji — 5.697 lulus, 12 skip, 0 koneksi non-loopback diblokir; 6 failure + 7 error seluruhnya pra-ada pada modul Decision (`test_decide` 5, `test_key_pool` 2, `test_channel_screening` 2, `test_smart_approval` 4) karena `.venv` lokal masih `google-genai==2.28.0` sementara `requirements.lock` di `main` sudah `3.7.0` (PR #868). Verifikasi penuh dengan `google-genai==3.7.0` dijalankan oleh CI (`ci-ok`).
