# Rencana induk baru Fase 25–34: adopsi 7 dokumen + susun ulang sisa Fase 22/22S/23/24

## Context
Pemilik membawa 7 dokumen (Downloads, 2026-11-24): key pool Gemini, kirim berkas ke WA/Telegram, delegasi worktree CLI, Popular MCPs, menu `/` composer, riset Antigravity, riset Grok Bot. Diminta: audit tiap file, cek irisan dengan plan, diskusi satu per satu (selesai, keputusan di §2), lalu **tulis ulang total** sisa plan utama: tanpa duplikasi, urut dari dasar ke permukaan, irisan kecil yang mudah dikerjakan, diaudit, dan dites.

Hasil akhir yang akan dikirim (setelah rencana ini disetujui): satu PR dokumen di worktree baru `D:\Works-AI-Agent\fase-25-rencana-induk` (cabang `fase-25-rencana-induk`), berisi `docs/design/rencana-fase-25-34.md` (baru), baris tabel `docs/PLAN.md` diperbarui, dan kepala "digantikan oleh" di `rencana-fase-22.md` dan `rencana-fase-24-kanal-grup.md`. Commit sebagai RAFI RAHARJA, `git add` eksplisit, lalu BERHENTI menunggu merge.

## 1. Hasil audit (ringkas)
| # | Dokumen | Sudah ada di Works | Delta yang diambil | Irisan lama yang beririsan |
|---|---|---|---|---|
| D1 | Key pool Gemini | `key_pool.py` 15.3-e: priority + round_robin, cooldown 429, nonaktif 401/402, `POST /keys/reset`, `public_keys()`, fallback peran | Batas 7 → 50, impor banyak kunci, metrik per kunci, tabel status + hitung mundur | 22.2-r (keys UI), 14c-3 (`usage_calls`) |
| D2 | Kirim berkas WA/TG | `send_message(file_path)` untuk Telegram (15.6-c), selalu kartu; WA hanya teks (`tools_send.py:128`), sidecar tanpa `send_file` | WA kirim berkas, batas 50 MB, berkas di luar folder kerja lewat kartu, tombol cepat kirim hasil giliran, pilihan bernomor | 24-b/24-c (`group_send` lampiran), 23R (menu bernomor), gateway 14c-7 |
| D3 | Delegasi worktree | 23W (disetujui 2026-11-20), `worktrees.py`, `agent_runs` | Pemilih model pekerja di kartu izin, saran model anak ≤ induk (saran, bukan kunci; tetap sejalan 23M), merge + bersihkan worktree dengan konfirmasi | 23W-0..g (~85% sama) |
| D4 | Popular MCPs | Katalog terkurasi Fase 19, `plugins-section.tsx`, `access-section.tsx`, OSV 22.6-a | Grid kartu (ikon, nama, deskripsi 2 baris, "By …", Set Up), tampilan 3/5/1 | 22U panes |
| D5 | Menu `/` | `chat-composer.tsx:150-259` (filter, panah, Enter, perintah plugin 15.8-f, `/btw`) | Ikon per jenis, urutan Aksi → Fitur Works → Skill, kolom filter di dasar panel, chip perintah di composer | 22.3-e, 23-d, 23M-c (berkas sama) |
| D6 | Antigravity | Subagen, mode Manual/Plan/Auto, aturan izin regex + izin sesi (`approval_policy.py`), sandbox Docker tanpa jaringan, hooks 15.5-h | A1, A7 (lihat §2) | — |
| D7 | Grok Bot | Kartu izin, skill, automations/webhook, vault, MCP | A1, A2 | — |

## 2. Keputusan pemilik 2026-11-24 (KB = keputusan baru)
| ID | Keputusan |
|---|---|
| KB-1 | D1: ambil delta saja, batas 50 kunci per provider; risiko ketentuan Google (banyak kunci gratis lintas akun) dicatat di §7 rencana |
| KB-2 | D2: berkas ke kanal **selalu lewat kartu**, juga di mode Auto (sejalan 15.6-c, KG-6) |
| KB-3 | D2: sumber berkas **seluruh disk kecuali rahasia** (`.env*`, `.ssh`, kunci, sertifikat, folder sistem Windows/Program Files), lewat kartu; risiko eksfiltrasi lewat injeksi prompt diterima pemilik dan dicatat |
| KB-4 | D3 dilebur ke ADR sesi worktree; bukan fase baru |
| KB-5 | D4: logo resmi hanya bila sumber dan izinnya tercatat di `docs/PROVENANCE.md`, selain itu monogram; 5 kolom jatuh ke 3 di bawah 900 px; mockup dulu |
| KB-6 | D5: bagian Fitur diisi fitur Works yang ada (daftar dipastikan saat audit mini), skill terpasang di bawahnya, chip perintah di composer |
| KB-7 | Adopsi A1 (Always allow / Edit rule di kartu izin → `approval_rules`), A2 (kartu rahasia: agent meminta API key, nilai langsung ke `secret_store`, tidak lewat model/transkrip), A7 (audit: hook tidak boleh mengubah argumen tool diam-diam). A3–A6, A8 ke Cadangan |
| KB-8 | Tulis ulang total, **nomor baru + tabel peta** lama → baru; K-xx, KL-x, KG-x, KM-x, KR-x, KS-x tetap namanya |
| KB-9 | Lapisan **per rilis tematik**: tiap fase berurut backend → kanal → UI → audit; fase diurut menurut ketergantungan |

## 3. Yang sudah merge (tidak masuk rencana baru)
14c seluruhnya (rilis 1.11.0) · 22U GU1, GU2, GU2b, 22.U-sa-1/2 · 22.1-a, 22.1-b · 22.2-a, -b, -c, -d, -r, -e0 (ADR), -f0 (mockup) · 22.3-a, -b, -c, -d0 · 22.6-a, -b, -d. Status file lama dibiarkan (PR 747 merapikan).

## 4. Duplikasi yang dihapus
- **23-d + 23X-d + 23M-c → satu irisan UI** pemilih mode + folder (dibangun sekali setelah mesin ada; mode ACP muncul dari data profil, tanpa UI kedua).
- **D3 → ADR 29.0** (bukan fase baru).
- **D1** hanya delta di atas 15.3-e.
- **D2 `send_file` WA** dipakai ulang oleh `group_send` (Fase 34), tidak ditulis dua kali.
- **U-H** sekali di akhir Fase 27; fase sesudahnya wajib mematuhi §3 teks sendiri.

## 5. Fase dan irisan (urut kerja)
Format tiap irisan di dokumen akhir: `Baca` · `Isi` · `Tidak termasuk` · `Selesai bila` · `Test` · `Sesi` (§0.6 PLAN). 🔒 = tinjauan keamanan pemilik sebelum merge. ⏸ = BERHENTI menunggu pemilik.

### Fase 25 Provider lokal, katalog, kunci → rilis 1.12.0
| Irisan | Isi (asal) | Berkas utama |
|---|---|---|
| 25.1 | Preset model gratis (22.2-a2) | `catalog/provider_presets.json` |
| 25.2 🔒 | Nyalakan server lokal sekali klik, backend (22.2-b2) | `routers/providers.py`, `local_server.py` |
| 25.3 ⏸ | Skema migrasi `price_source` (22.2-e langkah 2) | migrasi |
| 25.4 | Katalog model, kode (22.2-e langkah 3) | `model_catalog.py`, `routers/providers.py` |
| 25.5 🔒 | Katalog + unduh Ollama, backend (22.2-f) | `local_models.py`, `catalog/ollama_models.json` |
| 25.6 | Key pool: batas 50, impor banyak kunci, metrik per kunci (D1, KB-1) | `key_pool.py`, `provider_admin.py`, `routers/providers.py` |
| 25.7 | Statistik gaya, backend (22.3-d) | migrasi `usage_call_style`, `store/usage_calls.py` |
| 25.8 | UI katalog accordion + progres + LM Studio (22.2-g, mockup 22.2-f0) | `local-model-catalog.tsx`, `provider-quick-add.tsx`, `providers-section.tsx`, desktop IPC |
| 25.9 | UI tabel status kunci + impor (D1) | `keys-section.tsx`, `providers-section.tsx` |
| 25.10 | Dashboard gaya di atas composer (22.3-e) | `chat-dock.tsx`, `chat-section.tsx` |
| 25.11 | Audit fase + rilis 1.12.0 (angka ukur Terse, gerbang 10%) | dokumen |
Urutan: 25.1 ∥ 25.7 → 25.2 → 25.3 → 25.4 → 25.5 → 25.6 (berkas `routers/providers.py` sama, berurutan) → 25.8 → 25.9 (`providers-section.tsx` sama) ∥ 25.10 → 25.11.

### Fase 26 Izin dan rahasia → rilis 1.13.0 (bagian 1)
| Irisan | Isi | Berkas utama |
|---|---|---|
| 26.0 ⏸ | Mockup kartu izin dengan Always allow / Edit rule, dan kartu rahasia (chat, Inbox, remote) | `mockup-fase-25-34.html` *(baru)* |
| 26.1 🔒 | Audit hooks: hook tidak boleh mengubah argumen tool tanpa tercatat dan terlihat di kartu (A7) | `hooks.py` (dipastikan audit mini), test |
| 26.2 🔒 | Aturan dari kartu: `POST /api/approvals/{id}/rule` membuat entri `approval_rules` dari target kartu (pola disarankan, bisa disunting); agent tetap tanpa tool untuk aturan (A1) | `approval_policy.py`, `routers/approvals.py` |
| 26.3 🔒 | Tool `request_secret`: kartu meminta nilai, nilai langsung ke `secret_store`, model hanya menerima nama `secret:`; ditolak di kanal (arahkan ke desktop/remote) (A2) | `tools_secret.py` *(baru)*, `secret_store.py` |
| 26.4 | UI tombol Always allow / Edit rule di kartu izin | `question-card.tsx` / kartu izin |
| 26.5 | UI kartu rahasia (input tersamar, Save/Cancel, tidak masuk transkrip) | kartu chat, Inbox |
| 26.6 | Audit fase (`securitymaxxing:diff`, `secrets`) | dokumen |

### Fase 27 Remote, diagnostik, butir kecil → rilis 1.13.0 (bagian 2)
| Irisan | Isi (asal) |
|---|---|
| 27.0 ⏸ | ADR + spike push (22.4-0) |
| 27.1 🔒 | Izin per perangkat (22.4-a) |
| 27.2 🔒 | Backend push (22.4-b) |
| 27.3 | PWA + UI notifikasi (22.4-c) |
| 27.4 | Health checks (22.6-c) ∥ 27.5 Web search cadangan Brave (22.6-e) ∥ 27.6 Skill riset mendalam (22.6-f) |
| 27.7 | Sapuan teks U-H (sendirian, terakhir) |
| 27.8 | Audit + rilis 1.13.0 |

### Fase 28 Side chat bekerja → rilis 1.13.1
28.0 ⏸ ADR + mockup (22S-0) · 28.1 🔒 tool penuh (22S-a, sebelum Fase 29 karena `stream_response.py`) · 28.2 🔒 `send_to_main` (22S-b) · 28.3 UI side chat (22S-c) · 28.4 UI kartu di main chat (22S-d) · 28.5 audit + rilis.

### Fase 29 Mesin CLI di chat + mode mesin → rilis 1.14.0
| Irisan | Isi (asal) |
|---|---|
| 29.0 ⏸ | ADR + spike (23-0) dan mockup enam mode (23M-0), satu titik berhenti |
| 29.1 | Kerangka mesin netral (23-a0) |
| 29.2 | Adapter Claude Code (23-a) |
| 29.3 🔒 | Izin satu pintu + mode (23-b) |
| 29.4 🔒 | Semua tool Works lewat MCP (23-c) → 29.5 🔒 integrasi penuh (23-c2) |
| 29.6 🔒 | Adapter Codex (23-e) |
| 29.7 🔒 | Sesi per mesin (23M-a) → 29.8 🔒 paket serah-terima (23M-b) |
| 29.9 🔒 | `coding_agent` lewat mesin, token lama dihapus (23-g) |
| 29.10 🔒 | Otomasi dan kanal lewat CLI (23-f) |
| 29.11 | UI pemilih enam mode + folder + nama model ramah (23-d + 23M-c, dilebur) |
| 29.12 | Audit + uji live + rilis 1.14.0 (23-h) |

### Fase 30 Composer dan katalog → rilis 1.14.1
30.0 ⏸ mockup menu `/` (D5, KB-6) dan Popular MCPs (D4, KB-5) · 30.1 data item menu: aksi, fitur Works, skill terpasang, perintah plugin (rute/daftar yang ada) · 30.2 UI menu `/` + chip perintah (`chat-composer.tsx`, `composer-editor.tsx`) · 30.3 UI grid Popular MCPs + tampilan 3/5/1 (`plugins-section.tsx`/`access-section.tsx`, logo sesuai KB-5, Set Up memakai alur pasang + OSV yang ada) · 30.4 audit + rilis.

### Fase 31 Sesi worktree → rilis 1.15.0
31.0 ⏸ ADR + mockup (23W-0) **ditambah D3**: pemilih model pekerja di kartu izin `start_session`, saran model anak ≤ induk, merge + bersihkan worktree sebagai aksi terpisah dengan `ConfirmDialog` (hanya bila pohon bersih) · 31.1 🔒 relasi induk–anak (23W-a) · 31.2 🔒 `start_session` + runner (23W-b, + pilihan model) · 31.3 🔒 laporan balik + izin latar (23W-c) · 31.4 🔒 subagen dan worktree buatan CLI (23W-f) · 31.5 🔒 merge + bersihkan worktree (D3, bila ADR 31.0 menyetujui) · 31.6 UI sidebar (23W-d) · 31.7 UI rail + kartu laporan (23W-e) · 31.8 audit + uji live + rilis (23W-g).

### Fase 32 Agen eksternal ACP → rilis 1.16.0
32.0 ⏸ ADR riset + spike (23X-0) · 32.1 🔒 adapter ACP (23X-a) · 32.2 profil Hermes (23X-b) ∥ 32.3 profil OpenClaw (23X-c) · 32.4 Settings per mode (23M-d) · 32.5 Subagents per mesin (23M-e) · 32.6 audit + rilis (23X-e). Tidak ada irisan UI pemilih tersendiri (sudah 29.11).

### Fase 33 Kanal: berkas dan mesin → rilis 1.17.0
| Irisan | Isi (asal) |
|---|---|
| 33.0 ⏸ | Teks + mockup kanal: pilih berkas bernomor, kartu Allow/Deny (WA "1. Allow / 2. Deny"), menu `/model` dan `/new` (D2 + 23R-0) |
| 33.1 🔒 | `tools_send.py`: WA boleh `file_path`, `MAX_REMOTE_SEND_FILE_BYTES = 50 MB` di `upload_limits.py`, berkas di luar folder kerja lewat kartu (KB-3), daftar rahasia diblokir keras, kartu selalu (KB-2) |
| 33.2 🔒 | Sidecar WA `send_file` + `WhatsAppGateway.send_to_chat` |
| 33.3 | Tombol cepat kirim berkas hasil giliran (Telegram inline, WA bernomor) + arahan prompt kanal |
| 33.4 🔒 | `/model` dan menu `/new` (23R-a; berkas gateway sama dengan 33.3, berurutan) |
| 33.5 🔒 | Remote PWA memilih mesin (23R-b) |
| 33.6 🔒 | Hermes/OpenClaw di kanal dan jadwal (23R-c) |
| 33.7 | Audit + uji live + rilis (23R-d) |

### Fase 34 Kanal grup → rilis 1.18.0
34.0 ⏸ ADR + spike (24-0) · 34.1 ⏸ mockup (24-m) · 34.2 🔒 sidecar Telegram akun pengguna (24-a) ∥ 34.3 🔒 WA grup dan saluran (24-b) · 34.4 🔒 `group_read`/`group_send` (24-c, lampiran memakai `send_file` 33.2) · 34.5 UI Groups & channels (24-d) ∥ 34.6 UI kartu `group_send` (24-e) · 34.7 audit + uji live (24-f).

### Di luar urutan
Fase 17 (item besar ber-ADR) tetap. Cadangan: A3 simpan sebagai skill, A4 Test/riwayat/jeda automations, A5 verifier, A6 Take control browser, A8 duplikat profil.

## 6. Isi dokumen akhir `rencana-fase-25-34.md`
1. Tujuan dan batas · 2. Keputusan (KB-1..9 + rujukan keputusan lama) · 3. Aturan kerja (salin dari rencana-fase-22 §3, tanpa ubah) · 4. Urutan gelombang (dari §5, berkas yang beririsan) · 5. Fase 25–34, tiap irisan lengkap (Baca, Isi, Tidak termasuk, Selesai bila, Test, Sesi), isi irisan lama **disalin** dari `rencana-fase-22.md`/`rencana-fase-24-kanal-grup.md`, tidak diringkas · 6. Tabel peta nomor lama → baru · 7. Risiko diterima (KB-1, KB-3, + yang lama) · 8. Cadangan.

## 7. Langkah eksekusi
**Tahap A: mockup dulu (permintaan pemilik 2026-11-24), BERHENTI sebelum dokumen rencana.**
1. `git -C D:/VSCode/Works-AI-Agent fetch`, worktree baru `D:\Works-AI-Agent\fase-25-rencana-induk` dari `origin/main`.
2. Buat `docs/design/mockup-fase-25-34.html` (pola dan token sama dengan `mockup-fase-22.html`: bingkai mockup, chip keadaan, tema gelap, lebar 720/1280, pratinjau lewat hash). Tab dan keadaan:
   - **Kartu izin** (A1): kartu izin dengan Allow / Deny + "Always allow…" yang membuka Edit rule (pola disarankan, bisa disunting, cakupan); keadaan: biasa, Edit rule terbuka, aturan tersimpan.
   - **Kartu rahasia** (A2): agent meminta API key; input tersamar, Save/Cancel; keadaan: menunggu, tersimpan (transkrip hanya "Saved as secret:nama"), dibatalkan, diminta dari kanal (ditolak, arahkan ke desktop).
   - **API keys pool** (D1): di segmen API keys 22.2-r, baris Gemini dengan N kunci → tabel kunci (status Ready / Cooling down + hitung mundur / Disabled, "…abcd", panggilan, token, ⋯), tombol "Import keys" → sheet tempel banyak kunci (hitung terdeteksi, duplikat, batas 50), "Reset cooldowns"; keadaan: semua siap, sebagian cooldown, satu nonaktif, semua limit (pindah ke fallback peran), impor melebihi 50.
   - **Popular MCPs** (D4): grid kartu sesuai dokumen (ikon/monogram, nama, deskripsi 2 baris, "By …", Set Up), kontrol tampilan 3/5/1, 5 kolom → 3 di bawah 900 px; keadaan: belum terpasang, terpasang, cek OSV berjalan.
   - **Menu `/`** (D5): panel di atas composer (Aksi → Fitur Works → Skill, ikon per jenis, scroll, item pertama terpilih, kolom "Type to filter" di dasar), hasil pilih = chip perintah + teks; keadaan: terbuka, difilter, kosong, sesudah memilih.
   - **Kanal berkas** (D2): percakapan Telegram dan WhatsApp: daftar berkas bernomor, kartu Allow/Deny (TG tombol inline, WA "1. Allow / 2. Deny"), berkas terkirim, terlalu besar (> 50 MB), berkas rahasia ditolak, tombol cepat "Send <berkas> here" setelah giliran membuat berkas.
   - **Sesi worktree** (D3): kartu izin `start_session` dengan judul, brief, cabang, pemilih model pekerja (saran ≤ model induk, peringatan bila lebih tinggi), Launch/Cancel; kartu laporan selesai dengan Review diff, Merge…, Clean up worktree… (`ConfirmDialog`, mati bila pohon kotor).
3. Tiap pilihan visual di atas ditanyakan ke pemilik (pilihan ganda, rekomendasi pertama) sebelum digambar; pilihan dicatat di `docs/status/fase-25-rencana-induk.md`.
4. Pratinjau (Edge headless, terang/gelap, 720/1280), sintaks dicek; commit mockup + status, push, buka PR dokumen draf, lampirkan tangkapan layar di item. **BERHENTI**: pemilik menyetujui atau merevisi mockup.

**Tahap B: setelah mockup disetujui** (bisa di PR yang sama).
1. Rencana §5 disesuaikan dengan hasil mockup.
2. Tulis `rencana-fase-25-34.md` (salin irisan lama apa adanya, tambah irisan D1/D2/D4/D5/A1/A2/A7/D3).
3. Irisan mockup 26.0 dan 30.0 diganti "mockup disetujui di PR ini"; 33.0 dan 31.0 tetap memuat teks/ADR yang belum digambar.
4. `docs/PLAN.md`: baris tabel 22 (sisa), 22U, 22S, 23, 23R, 23M, 23X, 23W, 24 → satu baris per Fase 25–34 dengan tautan; baris lama ditandai "digantikan Fase 25–34 (2026-11-24)".
5. Kepala "Digantikan oleh rencana-fase-25-34.md" di dua rencana lama (isi tidak dihapus, untuk jejak).
6. `docs/status/fase-25-rencana-induk.md` diperbarui.
7. `test_docs_sync` (WORKS_DATA_DIR terisolasi, NO_PROXY) karena PLAN berubah; commit, push, PR, BERHENTI.

## Verifikasi
- Setiap irisan lama ada tepat sekali di tabel peta (skrip grep: semua ID `22.2-a2 … 24-f` dari §5 muncul di peta).
- Tidak ada dua irisan dalam satu gelombang paralel yang menyentuh berkas sama (cek kolom Berkas).
- `services/agent/.venv/Scripts/python.exe -m pytest test_docs_sync.py test_route_inventory.py` lulus.
- Pemilik meninjau PR dokumen sebelum merge.
