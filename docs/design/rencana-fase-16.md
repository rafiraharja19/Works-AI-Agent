# Rencana Fase 16: uji kapabilitas sekali jalan

Dokumen kerja untuk Fase 16 ([PLAN §7.1](../PLAN.md)). Status resmi tetap di PLAN §8; kasus ada di [../uji-kapabilitas.md](../uji-kapabilitas.md); hasil ditulis di `docs/uji-nyata.md` bagian E. Bila berbeda, PLAN menang.

Disusun 2026-10-26, setelah 15.8 ter-merge (PR #60).

## 1. Posisi dan urutan
1. **Rilis 1.5.0 lebih dulu** (PLAN §7.2). Fase 16 dijalankan *setelah* 1.5.0, jadi 15.7 dan 15.8 yang masih punya uji live tertunda (C13-48…C13-57) ikut dijalankan di Fase 16, bukan menahan rilis.
2. Sebelum rilis: PR #61 (skrip live `execute_code`) menunggu CI. **Penghalang saat ini: penagihan GitHub Actions** (job tidak dimulai, pesan "recent account payments have failed or your spending limit needs to be increased"). Tanpa CI hijau tidak ada merge (D2) dan tidak ada tag.
3. Rilis 1.5.0 membutuhkan: versi dan catatan rilis, `npm run build -w @works/ui`, `npm run bundle:python`, `npm run dist`, `test:packaged`, `test:update-feed`, unggah ke R2 (izin eksplisit Anda), konfirmasi auto-update 1.4.2 → 1.5.0 oleh Anda, merge, tag.

## 2. Isi katalog (148 kasus)
| Area | Kasus | [C] belum | [C] lulus | [P] belum | Catatan |
|---|---|---|---|---|---|
| C1 Memory | 10 | 2 | 7 | 1 | |
| C2 Skills | 3 | 3 | 0 | 0 | |
| C3 Scheduled | 4 | 2 | 1 | 1 | |
| C4 Reminder | 3 | 2 | 0 | 1 | |
| C5 Provider | 3 | 2 | 0 | 1 | butuh kunci kedua / Groq / Anthropic atau OpenRouter |
| C6 Peran model | 3 | 3 | 0 | 0 | |
| C7 Allowed folder | 22 | 19 | 0 | 3 | butuh `D:\WorksUji` |
| C8 MCP | 4 | 4 | 0 | 0 | server MCP uji dan Playwright |
| C9 Subagent | 3 | 3 | 0 | 0 | |
| C10 Plugin | 3 | 3 | 0 | 0 | |
| C11 Remote | 6 | 0 | 3 | 3 | Telegram dan Tailscale |
| C12 Tools | 19 | 10 (+1 tertunda) | 6 | 2 | gambar: butuh kuota; Docker |
| C13 Lintas fitur | 57 | 45 (+1 sebagian) | 8 | 0 (3 lulus) | termasuk 15.7 dan 15.8 |
| C14 Tampilan & platform | 8 | 0 | 0 | 8 | semuanya oleh Anda |
| **Jumlah** | **148** | **98** | **25** | **20** | + 3 [P] lulus, 1 [C] sebagian, 1 [C] tertunda |

## 3. Prasyarat (PLAN §3.1–§3.2) menurut keadaan komputer ini
| Prasyarat | Keadaan | Tindakan |
|---|---|---|
| Docker Desktop jalan | ✅ (29.9.2; citra `python:3.12-slim` ada) | pertahankan menyala |
| Node, git, ffmpeg, Claude Code CLI, Tailscale | ✅ terpasang | |
| Edge atau Chrome | ✅ terpasang (tidak di PATH, Works menemukannya sendiri) | |
| Kunci Gemini | ✅ tersimpan di Works; **kuota gambar 0** (429) | aktifkan billing/kuota gambar bila C12-18 ingin dijalankan |
| Token bot Telegram + akun uji | ✅ bot dan satu akun terdaftar; akun tak terdaftar belum | akun kedua opsional untuk C11-01 |
| Token Claude Code | ✅ (batas mingguan sempat habis, reset 27 Okt 16.00 WIB) | buat ulang saat uji dan masukkan lewat perintah aman |
| Kunci kedua Gemini / Groq / Anthropic atau OpenRouter | ❌ belum ada | **butuh dari Anda** untuk C5 dan C13-04…C13-07 |
| Tavily | ❌ belum ada | butuh untuk riset web (C13) |
| Folder uji `D:\WorksUji` | ❌ belum ada | saya buat; Anda izinkan folder itu di Works |
| Tailnet aktif | ❓ Tailscale terpasang, status belum diperiksa | cek `tailscale status`; perlu untuk webhook jarak jauh |
| `npx wrangler login` | ❓ belum diperiksa | hanya untuk rilis |
| Server MCP OAuth nyata | ❌ | opsional |
| CI GitHub Actions | ❌ penagihan gagal | **perbaiki di GitHub (Billing & plans)** |

## 4. Cara menjalankan
**Tahap 0, persiapan (saya):**
- Buat `D:\WorksUji` berisi berkas uji; backend uji dengan `WORKS_DATA_DIR` terpisah, port 8010, token `live-token`, di PowerShell (bukan Bash: Bash memakai sistem berkas berlapis, jadi data asli tidak terlihat).
- Salinan data pengguna hanya lewat `sqlite3.backup()` (bukan menyalin `works.db` mentah, karena `-wal` bisa tertinggal), dihapus setelah selesai.
- Rahasia hanya disalin dengan izin Anda per sesi, dihapus sesudahnya.

**Tahap 1, semua [C] sekaligus (saya, ±125 kasus):**
Urutan: C13 baru (15.7, 15.8) → C12 → C7 → C8 → C10 → C9 → C2 → C6 → C1 → C3 → C4 → C5 → C11. Skrip berkelompok per area seperti gelombang uji 1.4.x, hasil per kasus ditulis ke katalog (✅ / ❌ dengan temuan T13…).
Kasus yang butuh izin atau masukan Anda di tengah jalan ditandai ⏸ dan dikumpulkan di akhir tahap.

**Tahap 2, [P] satu area per pesan (Anda, 20 kasus):**
C14 (8 kasus tampilan; ±30 menit) → C7 (3) → C5 (1) → C6 → C1 (1) → C4 (1) → C3 (1) → C2 → C8 → C10 → C9 → C12 (2) → C11 (3) → C13. Tiap pesan: langkah singkat, Anda jawab ya/tidak dan tempel apa yang tampak; Chrome terhubung membantu kasus yang bisa saya otomatiskan (Telegram Web, UI di browser).

**Tahap 3, penutup:**
Hasil di `docs/uji-nyata.md` bagian E (kasus, hasil, temuan, matriks kesetaraan terkonfirmasi); temuan kecil di cabang `fix-16-…` dan masuk patch; temuan besar jadi item Fase 17 atau 1.5.x.

## 5. Yang saya butuhkan dari Anda (ringkas)
1. **Perbaiki penagihan GitHub Actions** (syarat merge dan rilis).
2. **Izin unggah R2 dan tag** saat 1.5.0 siap, serta konfirmasi auto-update.
3. **Kunci**: Groq, Anthropic atau OpenRouter, Tavily, dan kunci Gemini kedua (atau billing gambar) bila ingin C5 dan C12-18 dijalankan. Boleh dimasukkan lewat Settings > Models & keys; saya tidak membutuhkan nilainya di chat.
4. **Docker Desktop tetap menyala** selama Tahap 1.
5. **Waktu Anda untuk Tahap 2**: sekitar 20 kasus, paling besar C14 (8) dan C7 (3).
6. **Folder Hermes Anda** (`D:\AI\Hermes`) boleh dipakai untuk C13-55 (impor): saya hanya membaca berkas yang dikenal dan tidak pernah membuka `auth.json`/`config.yaml`.
7. **Konfirmasi keadaan Works asli**: apakah aplikasi terbuka normal di komputer Anda (percobaan 18:01 membuat cadangan lalu berhenti), dan hasil auto-update 1.4.1 → 1.4.2.

## 6. Risiko yang diketahui
- Kuota gambar Gemini nol: C12-18 tetap ⏸ tanpa tindakan Anda.
- Batas mingguan Claude Code: C13-37/44 sudah lulus; ulangan butuh langganan yang tidak sedang terbatas.
- Telegram: satu bot tidak boleh di-poll dua proses; Works asli harus tertutup saat backend uji menyalakan bot.
- Uji yang menyentuh aplikasi terpaket (C14) membutuhkan build 1.5.0, jadi dilakukan setelah installer jadi.
