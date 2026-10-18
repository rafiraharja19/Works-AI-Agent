# Runbook rollout, canary, dan rollback AI Response (Phase 12)

> **Catatan Fase 1a (Works):** Supabase, auth (`auth.py`), kuota (`usage.py`), penyapu cloud, `tools_rooms.py`, dan retrieval agenda kelas (`rag.py` beserta intent `REMINDER_QUERY`/`TASK_QUERY`/`CALENDAR_QUERY`) sudah dihapus. Bagian dokumen ini yang menyebutnya adalah catatan sejarah; data kini di SQLite lokal ([database.md](database.md)).

## Prinsip
Perilaku baru Phase 5–11 diaktifkan PER PERMINTAAN menurut kohort (`rollout.py`). `WORKS_RELEASE_STAGE` menjadi pagar terluar pada produksi: `foundation` menahan semua capability; `tree` hanya membuka pohon; `research` juga membuka riset; `canary` baru mengizinkan kohort baru, protokol v2, outline, dan artifact tools. Nilai kosong/tidak dikenal gagal aman ke `foundation`, sehingga flag hosting lama tidak dapat melewati urutan fase. Tanpa konfigurasi (`AI_CANARY_MODE` tidak diset) semua pengguna memakai perilaku legacy,
jadi deploy pertama tidak mengubah perilaku produksi. Jangan mengganti 100% traffic sebelum gate canary lulus dan Anda menyetujuinya secara eksplisit.

## Flag dan kohort (environment backend)
| Variabel | Nilai | Efek |
|---|---|---|
| `AI_CANARY_MODE` | `off` (default) / `allowlist` / `percent` / `all` | siapa yang memakai perilaku baru |
| `AI_CANARY_USER_IDS` | id dipisah koma | anggota kohort pada mode `allowlist` |
| `AI_CANARY_PERCENT` | 0–100 | kohort stabil (hash user_id) pada mode `percent` |
| `AI_RESPONSE_PROTOCOL_MAX` | `2` (default) / `1` | `1` = kill switch protokol: semua klien v1 |
| `AI_ROUTING_MODE` | `registry` (default) / `legacy` | routing registry vs legacy (di dalam kohort canary) |
| `AI_QUALITY_GATE`, `AI_QUALITY_GATE_OFF_CLASSES` | `on`/`off`, daftar kelas | gate adaptif |
| `AI_FILE_EXTRACTION` | `on`/`off` | kontrak ekstraksi, presedensi multi-file, klarifikasi versi |
| `AI_ACCOUNT_MEMORY` | `on`/`off` | baca/tulis memory (hapus tetap boleh) |
| `AI_CONVERSATION_SUMMARY`, `AI_CONTEXT_BUDGET`, `AI_HISTORY_TOKEN_BUDGET` | | ringkasan dan jendela konteks |
| `AI_RESPONSE_PLANNER_ENABLED`, `AI_RESPONSE_TELEMETRY_ENABLED` | | planner prompt (Phase 3) dan telemetry |
Kohort legacy mematikan semua perilaku baru di atas apa pun nilai flag per-fitur; flag per-fitur berlaku tambahan di dalam kohort canary. Klien lama tanpa header `X-Response-Protocol: 2` tetap v1.

## 🗺️ Diagram Keputusan Kohort

Sumber: `rollout.py` (`is_legacy_request`), `model_registry.routing_mode()`, tabel flag di atas.

```mermaid
flowchart TD
    REQ["Request chat"] --> MODE{"AI_CANARY_MODE"}
    MODE -- "off (default)" --> LEG["kohort legacy: perilaku lama"]
    MODE -- "allowlist" --> AL{"user_id di AI_CANARY_USER_IDS?"}
    MODE -- "percent" --> PC{"hash(user_id) di bawah AI_CANARY_PERCENT?"}
    MODE -- "all" --> NEW
    AL -- "ya" --> NEW
    AL -- "tidak" --> LEG
    PC -- "ya" --> NEW
    PC -- "tidak" --> LEG
    NEW["kohort canary: perilaku baru, flag per-fitur berlaku"] --> PROTO{"Header X-Response-Protocol 2 dan AI_RESPONSE_PROTOCOL_MAX >= 2?"}
    PROTO -- "ya" --> V2["protokol v2 (segmen)"]
    PROTO -- "tidak" --> V1["protokol v1"]
```

> **Aturan:** ubah logika kohort/flag rollout → ubah diagram ini dalam commit yang sama.

## Langkah canary (setelah persetujuan deploy)
1. Pra-syarat (BELUM terpenuhi per 2026-09-25): migrasi database diterapkan dan diuji di Supabase lokal/branch (`supabase/tests/*.sql`), verifikasi live dengan akun uji, kelas (C) diverifikasi ulang Codex.
2. Deploy dengan `AI_CANARY_MODE` tidak diset (legacy untuk semua). Periksa `GET /health`: `build.commit` harus sama dengan SHA sumber yang dimaksud; `rollout.canary_mode = "off"`.
3. Aktifkan internal: `AI_CANARY_MODE=allowlist`, `AI_CANARY_USER_IDS=<id akun internal>`. Lalu bila stabil `percent` kecil (mis. 5 → 20 → 50).
4. Kumpulkan >= 7 hari kalender DAN >= 100 respons eligible (yang tercapai terakhir). Evaluasi: `python evaluation/telemetry_report.py --log render.log --feedback feedback.json --days <n>`.
5. Review sampel kualitas inti kohort canary vs legacy (rubrik Phase 4); penurunan rata-rata > 0,10 = gagal.
6. Hanya bila semua kriteria PASS dan Anda menyetujui: `AI_CANARY_MODE=all`.

## Rollback (urutan)
1. Hentikan rollout: `AI_CANARY_MODE=off` (efek segera pada permintaan baru).
2. Kembalikan router/profil: `AI_ROUTING_MODE=legacy`.
3. Protokol: `AI_RESPONSE_PROTOCOL_MAX=1` (klien v2 turun ke v1; pesan v2 tetap terbaca lewat adapter, tidak ada data dihapus).
4. Bila insiden menyentuh privasi/isolasi/kebenaran memory: `AI_ACCOUNT_MEMORY=off` (+ `AI_CONVERSATION_SUMMARY=off`). Data dipertahankan; pengguna tetap dapat melihat/menghapus memory.
5. Pertahankan data dan telemetry untuk diagnosis. Jangan menjalankan migrasi destruktif (`drop`) sebagai rollback darurat.
Rollback drill otomatis: `python -m unittest test_rollout` (dari `Backend/ai`).

## Audit build yang berjalan
`GET /health` -> `build.commit` (env Render `RENDER_GIT_COMMIT`), `build.service`, dan `rollout` (mode, persentase, ukuran allowlist, flag). Tidak memuat secret atau daftar user.
Catat SHA sumber, target deploy, dan waktu pada `Docs/AI_RESPONSE_IMPLEMENTATION_AUDIT.md` setiap kali deploy.

## Observability
Log `[response_telemetry] {json}` (tanpa isi pesan) memuat: `rollout.cohort/protocol_version`, `quality_gate` (outcome, kode gagal, ringkasan `web`/`file`), `segments` (jumlah, fallback, peringatan),
model/fallback, `finish_reason`, `status`, `termination_cause`. `telemetry_report.py` menghitung metrik per kohort dan mengevaluasi gate canary.

## Keputusan default chatbot B8 / Phase 291 (2026-10-09)

Bukti: `.orchestration/astra/audit-kapabilitas/b8/B8-REPORT.md` (root container) -- probe Gemini nyata 16 pertanyaan + 10
non-incognito pada backend `ef1bf25`, ditambah eksperimen target panjang.

| Flag | Default | Dasar keputusan |
|---|---|---|
| `AI_DEPTH_POLICY` | `rich` | penilaian buta B1 rich 11 vs legacy 3; ASCII 7->13/16, artifact 2->15/15 |
| `AI_PROMPT_ASSEMBLY` | `dynamic` | prompt -53%, kapabilitas setara |
| `AI_ARTIFACT_TOOLS` | `off` | Phase 287: artifact turun 12->7/16 saat on |
| `AI_CAPABILITY_REPAIR` | `on` (diubah dari off) | 1/16 giliran bercelah (quiz hilang) dan tertambal; 15/16 tanpa panggilan tambahan; galat/timeout -> jawaban apa adanya |
| `AI_ASCII_REPAIR` | `on` | deterministik tanpa panggilan model; probe: 4/13 diagram dirapikan, batas buffer tidak tercapai |
| `AI_CONVERSATION_TREE` | `off` | WAJIB off di produksi sampai 282-FE dirilis |

Panjang jawaban: rata-rata 335 kata (B8) -> 381 kata setelah target panjang planner 4.1.0 (16/16 valid, tetap 1 panggilan provider
per giliran). Masih di bawah target 450 untuk `detailed`: flash-lite hanya sebagian mengikuti target kata. Langkah lanjutan yang
berbiaya (ekspansi bagian tipis = +1 panggilan per jawaban pendek) butuh keputusan pengguna karena kuota gratis +-480 panggilan/hari.

Urutan rilis (butuh izin pengguna per langkah): (1) terapkan migrasi `20261008130000_pending_tool_calls_resume_lease.sql` dan
`20261008131000_ai_usage_try_increment.sql` ke produksi (kode punya fallback bila belum ada); (2) merge `ai-context-refactor` ->
`main`; (3) verifikasi `/health` commit di Render + satu giliran chat nyata; (4) pantau telemetry `capability_repair`,
`ascii_repair`, `provider_calls` 24 jam. Rollback cepat: `AI_CAPABILITY_REPAIR=off`, `AI_ASCII_REPAIR=off`, `AI_DEPTH_POLICY=legacy`.

