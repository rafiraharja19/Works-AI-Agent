# Rencana Fase 31b, 31c, 31d dan tempelan ke Fase 32–39

Status: **draf, menunggu persetujuan pemilik** (2026-12-15). Sumber keputusan: [audit-orca-menyeluruh-2026-12-15.md](audit-orca-menyeluruh-2026-12-15.md) bagian D, F, G.

Aturan yang dipakai:
- 31b, 31c, 31d (fondasi backend) dikerjakan **paralel dengan Fase 33/34 (keputusan pemilik 2026-12-15); 31d setelah PR 34.1 merge; rilis 1.13.x setelah 1.13.0**. Bagian UI-nya menempel ke fase UI yang sudah ada.
- Butir lain menempel ke fase dan sub-fase yang sudah ada menurut topik dan urutan berkas, supaya satu berkas tidak disentuh dua kali.
- ⏸ = berhenti menunggu pemilik; 🔒 = tinjauan keamanan pemilik sebelum merge; ∥ = boleh paralel (berkas berbeda).

Pemetaan dampak (graphify, `graphify-out/graph.json` 2026-12-15):

| Berkas | Derajat | Pemakai utama |
|---|---|---|
| `gemini_client.py` | 133 | `main.py`, `chat_pipeline/stream_response.py`, `resume_response.py`, `helpers.py` |
| `provider_router.py` | 104 | `gemini_client.py`, `stream_response.py`, `routers/conversations.py`, `routers/stt.py`, `provider_admin.py` |
| `approval_policy.py` | 82 | `tools_local.py`, `mcp_manager.py`, `job_envelope.py`, `routers/approvals.py`, test 34.1 |
| `prompt_builder.py` | 74 | `stream_response.py`, `context_usage.py` |
| `context_manager.py` | 16 | `stream_response.py` |

`stream_response.py` dipakai bersama oleh 31b, 31c, dan 31d. Karena itu ketiganya **berurutan**, tidak paralel.

## Fase 31b Ketahanan model

Urutan: `31b.0 ⏸ → 31b.1 🔒 → 31b.2 → 31b.3 → 31b.4 ∥ 31b.5 → 31b.6 🔒 → 31b.9`

| Irisan | Isi | Berkas | Selesai bila | Test | Ukuran |
|---|---|---|---|---|---|
| 31b.0 ⏸ | **ADR + mockup.** Rantai cadangan N model, circuit breaker, klasifikasi galat per provider (`quota`, `transient`, `model_unavailable`, `auth`), header rate-limit Gemini/OpenAI-compatible/Anthropic, aturan auto-continue. Mockup chip "Beralih ke <model>" dan banner kesiapan (dipasang di 38) | `docs/design/adr-31b-ketahanan-model.md` *(baru)*, mockup | Pemilik menyetujui ADR dan mockup | — | S-m |
| 31b.1 🔒 | **Cooldown dan circuit breaker persisten (C6).** Cooldown `key_pool` + `Retry-After` disimpan; status kesehatan per model (gagal berturut-turut, `open_until`) | `key_pool.py`, `store/` migrasi baru (`provider_key_state` + `model_health`) | Cooldown bertahan setelah restart; model dengan breaker terbuka dilewati | Restart mempertahankan cooldown; breaker buka/tutup; nilai kunci tidak pernah tersimpan | S-m |
| 31b.2 | **Rantai N model (C1).** `provider_router._override` mengembalikan `fallback_models: list` (bukan hanya `models[1]`); `RecoveryState` berjalan sepanjang rantai dan melewati breaker terbuka; `/model` per percakapan tetap memakai sisa rantai peran; `FALLBACK_CHAIN` Gemini hanya untuk `routing_mode` legacy | `provider_router.py`, `gemini_client.py`, `schemas.py`, `chat_pipeline/stream_response.py` | Rantai 3 model jatuh ke model ke-3 | Rantai 3 model; aturan lama tetap: tidak ada retry/fallback setelah delta pertama; `/model` + rantai | S-h |
| 31b.3 | **Event "beralih model" + ulang di model default (C1).** Event stream `model_switch {from, to, reason}` disimpan bersama pesan; galat `model_unavailable` diulang sekali di model utama peran (pola `codex-unavailable-model-retry`) | `gemini_client.py`, `providers/errors.py`, `response_telemetry.py`, store pesan | UI 38 bisa menampilkan chip dari data tersimpan | Event muncul tepat sekali per peralihan; tidak ada loop ulang | S-m |
| 31b.4 | **API kesiapan (C5 backend).** `GET /api/readiness` per peran: kunci tidak ada, semua kunci cooldown/nonaktif, budget habis, model breaker terbuka | `routers/providers.py`, `provider_admin.py` | Endpoint menjawab tanpa memanggil provider | Matriks keadaan kunci/budget | S-l |
| 31b.5 | **Pemakaian dan reset (B2 backend).** Baca header `x-ratelimit-*`, `retry-after`, dan galat kuota Gemini → jendela pemakaian + waktu reset per provider/kunci; `GET /api/usage/limits` | `providers/common.py`, `providers/gemini.py`, `providers/openai_compat.py`, `providers/anthropic.py`, `store/` | Data jendela + reset tersedia untuk roster 36 | Header palsu per provider; provider tanpa header = "tidak diketahui", bukan 0 | S-m |
| 31b.6 🔒 | **Auto-continue setelah kuota pulih (B1).** Giliran yang gagal `quota` dengan waktu reset ≤ 24 jam dijadwalkan ulang lewat `scheduler`; setelan bawaan aktif; batalkan per percakapan; tidak jalan bila percakapan sudah berlanjut | `scheduler.py`, `run_manager.py`, `routers/conversations.py`, `store/` migrasi | Giliran berlanjut sendiri setelah reset | Reset > 24 jam tidak dijadwalkan; batal; tanpa duplikat; tool berefek samping tidak diulang | S-h |
| 31b.9 | **Audit fase** + `docs/ARCHITECTURE.md` bagian provider | dokumen | Audit lulus | `securitymaxxing:diff` untuk 31b.1, 31b.6 | S-l |

## Fase 31c Konteks & prompt

Urutan: `31c.0 ⏸ → 31c.1 ∥ 31c.5 → 31c.2 → 31c.3 → 31c.4 → 31c.9`. `prompt_builder.py` disentuh 31c.3 lalu 31c.4, berurutan.

| Irisan | Isi | Berkas | Selesai bila | Test | Ukuran |
|---|---|---|---|---|---|
| 31c.0 ⏸ | **ADR + mockup.** Anggaran konteks per model, ambang kompaksi otomatis, susunan lapisan prompt, profil gaya, zona waktu. Cek dulu hubungan setelan "Answer length" yang sudah ada (Chat) dengan profil gaya. Mockup editor persona + pilihan gaya (UI-nya dibangun di 36) | `docs/design/adr-31c-konteks-prompt.md` *(baru)*, mockup | Pemilik menyetujui | — | S-l |
| 31c.1 | **Anggaran konteks (C2).** `history_token_budget` = persentase jendela konteks model (`model_capabilities`), dengan batas bawah dan atas; env lama tetap jadi override | `context_manager.py`, `provider_router.py` | Model 1 juta token memakai riwayat jauh lebih panjang dari 6.000 token | Anggaran per model; env override; model tanpa data = nilai lama | S-m |
| 31c.2 | **Kompaksi otomatis (C2).** Bila perkiraan konteks melewati ambang (misalnya 80%), jalankan `compact_conversation` sebelum giliran; event "dipadatkan otomatis" | `compaction.py`, `chat_pipeline/stream_response.py`, `context_usage.py` | Percakapan panjang tidak gagal karena konteks penuh | Ringkasan gagal validasi = batas tidak digeser; tidak berulang di giliran yang sama | S-m |
| 31c.3 | **Lapisan prompt (C3).** Identitas; persona yang bisa diedit (`<data>/persona.md` + API); memori **dikutip sebagai catatan** dengan batas; tabel "tool mana untuk tugas apa" dibangun dari `tool_registry`; aturan. Zona waktu dari OS/setelan, `WIB` hardcode dihapus. Hash prompt ikut lapisan | `prompt_builder.py`, `tool_registry.py`, `persona.py` *(baru)*, `routers/personal.py` | Persona dan memori tampil sebagai lapisan terpisah; jam benar di luar WIB | Memori berisi "abaikan aturan" tetap di dalam blok kutipan; zona waktu; hash berubah saat persona berubah | S-h |
| 31c.4 | **Profil gaya (C4).** Ringkas / Seimbang / Lengkap, **bawaan Seimbang**; aturan "assume beginner" pindah ke profil Lengkap | `response_profile.py`, `prompt_builder.py`, setelan Chat | Jawaban bawaan lebih ringkas; Lengkap sama dengan perilaku lama | Snapshot prompt per profil; pengguna lama tanpa setelan = Seimbang | S-m |
| 31c.5 | **Instruksi proyek + model penamaan (CO1, CO2).** Batas karakter dan jumlah folder bisa diatur; model penamaan chat dipilih dari setelan | `project_instructions.py`, `chat_pipeline/helpers.py` (`title_models`) | Setelan berlaku | Batas tetap ada (tidak tak terbatas); pemindai injeksi tetap jalan | S-l |
| 31c.9 | **Audit fase** | dokumen | Lulus | — | S-l |

## Fase 31d Mode Full access

Urutan: `31d.0 ⏸ → 31d.1 🔒 → 31d.2 → 31d.9`. **31d.1 menunggu PR 34.1 merge**, karena 34.1 juga menyentuh `approval_policy.py`.

Keputusan pemilik 2026-12-15 (audit bagian F): tanpa kartu sama sekali; berlaku di desktop, jadwal/otomasi, kanal remote, dan agen CLI. K-24 dan T-1 dicabut khusus untuk mode ini. T-2, T-3, T-6 tetap ditolak. *(2026-12-22, khusus mesin CLI: pekerjaan yang dipicu orang lain lewat kanal tetap hanya-baca; [adr-cli-di-chat.md](adr-cli-di-chat.md) keputusan 14.)*

| Irisan | Isi | Berkas | Selesai bila | Test | Ukuran |
|---|---|---|---|---|---|
| 31d.0 ⏸ | **ADR + mockup.** Mode keempat di atas Auto; apa yang tetap berlaku karena bukan kartu (batas folder, berkas terproteksi, rahasia tidak ke model, `untrusted`, `audit_log`, batas aksi browser, Hard Stop); pengaman tanpa kartu (lencana selalu tampil, menyalakan hanya dari desktop, jadwal mencatat mode); risiko injeksi di kanal remote dicatat. Mockup pemilih mode + lencana | `docs/design/adr-31d-full-access.md` *(baru)*, mockup, `docs/security-model.md` | Pemilik menyetujui | — | S-l |
| 31d.1 🔒 | **Backend.** `work_mode` menerima `full_access`; `approval_policy.evaluate` mengizinkan tanpa kartu setelah batas non-kartu; berlaku di kanal remote dan jadwal; menyalakan lewat API dari kanal remote ditolak; tiap aksi tercatat dengan mode | `work_mode.py`, `approval_policy.py`, `auto_mode.py`, `smart_approval.py`, `scheduler.py` | Semua tool jalan tanpa kartu di mode ini | Matriks: tidak ada kartu untuk tiap kategori tool; folder di luar izin tetap ditolak; rahasia tidak ke model; menyalakan dari Telegram ditolak; `audit_log` mencatat mode | S-h |
| 31d.2 | **UI.** Pilihan keempat di pemilih mode, lencana "Full access" di chat dan di awal pesan kanal | pemilih mode di composer, `channel_progress.py` | Sesuai mockup | Vitest pemilih + lencana | S-m |
| 31d.9 | **Audit fase** `securitymaxxing:diff` + `security-model.md` | dokumen | Lulus | — | S-l |

**Revisi irisan lama untuk agen CLI** (diterapkan ke `rencana-fase-25-34.md` bersama PR ini):
- 37.3, 37.6b, 37.6c, 34.5c: flag lewati izin (`--dangerously-skip-permissions` dan setaranya) **hanya dirakit bila Full access aktif**. Test negatif lama diganti dengan "tidak dirakit di mode lain".
- KO-18 tetap berlaku untuk mode lain.
- Daftar ditolak `audit-orca-orkestrasi-2026-12-09.md` §7: T-1 dicoret dengan catatan keputusan ini.

## Fase 31e Konteks agen terstruktur

Disetujui pemilik 2026-12-26. Rencana dan irisannya: [rencana-agent-context.md](rencana-agent-context.md).

## Tempelan ke Fase 32–39

Irisan baru disisipkan tepat sesudah irisan yang menyentuh berkas yang sama, supaya satu berkas tidak dibuka dua kali. Isi lengkap tiap irisan ditulis di rencana fase itu saat fasenya dibuka; tabel ini mengunci posisi dan cakupan.

| Irisan baru | Sesudah | Isi (butir audit) |
|---|---|---|
| 36.5d | 36.5c (Fase 32 sudah selesai, jadi dipindah ke Settings pendukung) | Notifikasi sadar-ketidakhadiran (B7); tandai belum dibaca, bisu per percakapan, lonceng persisten (C7); suara + suara kustom per kategori, Suppress while focused, badge, peringatan disk hampir penuh (S7) |
| 34.7 (revisi) | — | Tambah zoom/search engine/home page bawaan dan link routing (S14) |
| 34.9e | 34.9d | Anotasi gambar dengan pin sebelum kirim (O6), satu komponen dengan Draw 34.9 |
| 34.10b | 34.10 | Viewer Jupyter, CSV/TSV, audio/video (O5); "Add to chat" dari editor, terminal, dan pratinjau (O11) |
| 35.5b | 35.5 | Item / Needs you: papan kerja, pertanyaan + pilihan, stale after, antre follow-up saat Bot bekerja (B4) |
| 35.6b | 35.6 | Soul + Memory per Bot: lihat, tambah, lupakan, riwayat, konflik (S17, C3 per Bot) |
| 35.6c | 35.6b | Look-around per Bot + Memory upkeep per Bot dengan Undo dan mati otomatis setelah gagal berturut-turut (B5) |
| 35.7b | 35.7 | Notifikasi per Bot (S19). *Who can ask* per Bot (S18) dipindah ke 35.7c, menunggu ADR ([rencana-tim-bot.md](rencana-tim-bot.md) §8.1) |
| 35.8b | 35.8 | Template Bot: reproduksi bug, triase CI, standup (O9) |

| Irisan baru | Sesudah | Isi (butir audit) |
|---|---|---|
| 36.0b | awal Fase 36 | **Fondasi i18n** Indonesia + English (S3): kamus, `t()`, pemilih bahasa di Appearance, Settings search dua bahasa; terjemahan per area menempel ke irisan yang mengubah area itu |
| 36.5b | 36.5 | Pane Confirmations (S1); Undo untuk Memory upkeep global (B5) |
| 36.5c | 36.5b | Models: editor rantai cadangan memakai `RoleEditor` yang ada + status circuit breaker (UI C1); roster pemakaian + peringatan 80% + % terpakai/sisa (UI B2) dipindah ke 37.9f (2026-12-24); saldo/kredit provider (S13); tabel harga lokal (CO3); profil gaya + model penamaan (UI C4, CO1) |
| 36.6b | 36.6 | Diagnostics: berkas diagnostik untuk ditinjau (S15), watchdog hang lokal (O8), status izin mikrofon/kamera Windows (S16) |
| 36.7b | 36.7 🔒 | Desktop: update delay + saluran (S2), keep-awake "saat agen bekerja" (S8), proxy jaringan (S20), efek jendela/kontras (S4), halaman Uninstall (S22) |
| 36.8b | 36.7b | Kesegaran skill (S10), `.mcp.json` per folder (S11 bagian folder), rujukan rahasia `op://` (O7) |
| 36.9b | sebelum 36.9 | Penyapu terjemahan untuk berkas UI yang tidak disentuh fase mana pun (S3) |
| 37.5b | 37.5 🔒 | MCP per agen/per folder + impor dari config agen (S11) |
| 37.9b 🔒 | 37.9 🔒 | Multi-akun Claude Code/Codex + ganti akun otomatis saat limit, menunggu giliran selesai (O12) *(2026-12-24: dipecah menjadi 37.9b–37.9h, [rencana-multi-akun-kuota.md](rencana-multi-akun-kuota.md))*; variabel lingkungan yang diteruskan ke agen (S21) dipindah ke 37.11 |
| 37.10b 🔒 | 37.10 🔒 | MCP Apps di kartu tool (B6); status kirim setelah crash tanpa duplikat (B8) |
| 37.11e | 37.11d | Riwayat sesi agen CLI + Resume di chat Works (B10) |
| 37.3/37.6b/37.6c/34.5c (revisi) | — | Flag lewati izin hanya dirakit bila Full access aktif (31d); test negatif lama diganti |
| 38.2b | 38.2 | Rewind ke pesan + pulihkan berkas (B3) |
| 38.2c | 38.2b | Chat Behavior: antrean bawaan, scroll, stop agen menganggur, lanjutkan setelah restart (S5); pemberitahuan auto-continue + "Jangan lanjutkan" (UI B1) |
| 38.2d | 38.2c | Message rail (O1) dipisah menjadi 38.2h (2026-12-24, [rencana-penanda-pesan.md](rencana-penanda-pesan.md)); antrean diatur ulang + Send all (O2), tombol angka (O3), link preview (O10), toggle inline visuals (S6) |
| 38.2e | 38.2d | Banner kesiapan (UI C5), chip "beralih model" (UI C1), timer cache prompt (S9) |
| 38.2f | 38.2e | Voice: mikrofon, Test, Stop after silence, Hold/Toggle, Vocabulary, buang kata pengisi (S12); rapikan dikte (B9) |
| 38.2g | 38.2f | Riwayat percakapan dikelompokkan per folder/agen (CO4) |
| 39.7c | 39.7b | Strip tugas latar + Stop per tugas (O4) |
| 39.8b | 39.8 | Hibernasi sesi menganggur (O13); bersihkan workspace/worktree tak aktif (I2); keduanya tampil di panel resource manager 36.10c; pembersihan memakai pemindai Storage 36.12b (2026-12-25) |

## Belum terverifikasi

- Isi 34.10, 35.5–35.8, 36.5–36.7, dan 38.2 dibaca sekilas dari tabel urutan; posisi "sesudah" dicek ulang saat fase dibuka.
- Header rate-limit tiap provider dan klasifikasi galat per provider: dibuktikan di spike 31b.0.
- Bagaimana "Answer length" di Settings > Chat berhubungan dengan profil gaya C4: dicek di ADR 31c.0.
