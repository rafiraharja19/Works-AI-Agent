# Fase 26b.3: penyaring kanal Gmail/Telegram/WhatsApp (backend)
- Status: **selesai backend, siap PR ke `main` (UI Inbox `apps/ui` ditahan)**
- Diperbarui: 2026-12-08 WIB (Works Backend, Gemini 4 Neon)
- Branch / worktree: `fase-26b-3-penyaring-kanal` di `D:\Works-AI-Agent\fase-26b-3-penyaring-kanal`
- Langkah terakhir selesai: implementasi penyaring kanal + plumbing taint + kontrak data Inbox + 18 uji `test_channel_screening.py` + pembaruan dokumen; suite penuh 5.682 uji (shard 1/2 = 3.125, shard 2/2 = 2.557), 0 gagal, 0 koneksi non-loopback.
- Langkah berikutnya: CI `ci-ok` hijau pada PR, lalu tunggu izin merge pemilik; tampilan visual label Inbox di `apps/ui` ditahan sampai pemilik menyetujui irisan UI.
- Menunggu: ulasan/CI PR dan izin merge pemilik.
- Rencana disetujui: `docs/design/rencana-fase-26b.md` (§4 baris 26b.3, §5); `docs/ARCHITECTURE.md` §14.
- Aturan khusus alur: backend saja (`apps/ui` tidak disentuh); tidak menyentuh `smart_approval.py`, `tools_connect.py`, `routers/admin.py`; berhenti di PR.

## Keputusan pemilik (2026-12-08, lewat Orchestrator)
1. Batas karakter teks pesan yang dikirim ke Gemini Decision: **2.000 karakter** (sesudah `secret_redaction`).
2. Ambang skor `noul` untuk menandai injeksi: **0,70** (`mark_tainted` + label Inbox; HTTP 400 safety tetap selalu `"dicurigai"`).
3. Kontrak data label Inbox (opsi A): item khusus `kind: "screening"` (`actionable: false`) untuk pesan ditandai (`dicurigai injeksi` / `dicurigai`) + metadata `screening` (`status`, `label`, `urgency`) ditempel ke item kartu izin (`question`) di percakapan terkait.
4. Penyimpanan: `app_settings` (`channel_screening_labels`, ring buffer maks 50 entri / 7 hari, tanpa isi pesan/subjek/pengirim mentah/rahasia, tanpa migrasi DB).

## Berkas yang diubah
Semua jalur kode relatif `services/agent/`.

| Berkas | Perubahan |
|---|---|
| ✅ `channel_screening.py` (baru) | Penyaring kanal memakai `provider_router.decide_models()` + `adapter.decide` (`noul` injeksi ambang 0,70 + `choice` urgensi `low`/`normal`/`high`), `secret_redaction.redact_secrets` sebelum potong 2.000 karakter, tanpa lampiran/media, untrusted hanya di `input`, HTTP 400 safety -> `"dicurigai"`, galat lain -> `"tidak dinilai"` + `injection_scan` tetap jalan, biaya tercatat lewat `usage_calls` (`origin=channel_screen_<kanal>`), penyimpanan data label Inbox di `app_settings` |
| ✅ `untrusted.py` | `channel_taint_source()`, `mark_tainted()`, serta `_is_taint_source()` agar taint kanal (`channel_screen:*`) tidak pernah menghapus taint yang ada |
| ✅ `run_manager.py`, `channels.py` | Parameter opsional `tainted_by` pada `Run`, `RunManager.start`, `ChannelLayer.start_chat`, `ChannelLayer.receive_message`; `RunManager._drive` memanggil `untrusted.mark_tainted(run.tainted_by)` saat giliran mulai |
| ✅ `store/remote.py`, `store/whatsapp.py` | Sakelar per kanal mati bawaan: `email_screening`, `telegram_screening`, `whatsapp_screening` (`False`) |
| ✅ `routers/email.py`, `routers/telegram.py`, `routers/whatsapp.py` | Ekspos `screening` + `screening_last_error` di GET/PUT dan terima field sakelar `*_screening`; tanpa angka biaya |
| ✅ `email_gateway.py`, `telegram_gateway.py`, `whatsapp_gateway.py` | Saring pesan terautentikasi saat sakelar kanal nyala (tanpa lampiran/nama lampiran/media), propagasi `tainted_by`, catat label Inbox + audit tanpa isi/rahasia; saat mati = perilaku lama; pesan tidak pernah dibuang otomatis |
| ✅ `routers/inbox.py` | Tambah `_screening_items()` (`kind: "screening"`, `actionable: false`) untuk pesan ditandai dan tempel field `screening` pada item `question` percakapan terkait |
| ✅ `test_channel_screening.py` (baru) | 18 uji per kanal + jalur SDK HTTP palsu (`httpx2.MockTransport`), 400 safety = `dicurigai`, fitur mati = perilaku lama, pesan tidak terbuang, redaksi sebelum potong, `injection_scan` fallback, kontrak Inbox, propagasi `RunManager` taint |
| ✅ `mcp_manager.py` (perbaikan CI) | Jangan timpa `connection.error` yang sudah ditetapkan (mis. `tools_changed`) saat teardown stdio melempar `ExceptionGroup` di runner Windows (`test_mcp_pin` shard 1/4) |
| ✅ `services/agent/docs/{code-map,api-endpoints,remote}.md`, `docs/ARCHITECTURE.md`, `docs/PLAN.md` | Sinkronisasi modul, kontrak API/Inbox, dan keputusan 26b.3 |

## Kontrak data label Inbox (`GET /api/inbox`, untuk irisan UI nanti)
Field `screening` (muncul pada item `kind: "screening"` dan opsional pada item `kind: "question"` untuk percakapan yang pernah disaring):
```json
{
  "channel": "email | telegram | whatsapp",
  "status": "clean | injection | suspicious | unrated",
  "label": "dicurigai injeksi | dicurigai | tidak dinilai | null",
  "urgency": "low | normal | high | null",
  "injection_score": 0.92,
  "regex_hits": 1,
  "tainted": true
}
```
- Item `kind: "screening"` hanya dibuat untuk pesan yang ditandai (`status` in `injection`/`suspicious` atau `tainted: true`), dengan `actionable: false` (tidak menaikkan `count`) dan `link: {"route": "chat", "conversation": "<id>"}`.

## Verifikasi
- `compileall -q .`: keluar 0.
- `test_channel_screening` (18), `test_docs_sync` (4), `test_route_inventory` (3), `test_repo_hygiene` (9): 0 gagal.
- `run_offline_tests.py --shard 1/2`: modul=194, test=3125, failure=0, error=0, skip=3, koneksi non-loopback=0.
- `run_offline_tests.py --shard 2/2`: modul=194, test=2557, failure=0, error=0, skip=9, koneksi non-loopback=0.
