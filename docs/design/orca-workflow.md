# Panduan Orkestrasi Works via Orca (`stablyai/orca`)

Dokumen ini adalah sumber kebenaran bersama untuk semua Coordinator (Claude Code, Codex, Antigravity) yang menjalankan orkestrasi repo `Works-AI-Agent` melalui aplikasi desktop **Orca**. Pengaturan lengkap 6 bot spesialis Orca (`SOUL.md`, `MEMORY.md`, dan opsi UI) tersedia di [orca-bot-profiles.md](orca-bot-profiles.md). Aturan inti di [AGENTS.md](../../AGENTS.md), [CLAUDE.md](../../CLAUDE.md), [GEMINI.md](../../GEMINI.md), dan [docs/PLAN.md](../PLAN.md) tetap berlaku penuh.

---

## 1. Pola Multi-Coordinator Fleksibel

Anda dapat memilih **Claude Code (Opus)**, **Codex (High)**, atau **Antigravity (Gemini 4 Argon/Neon)** sebagai Coordinator saat memulai Run di Orca. Semua Coordinator mengikuti prosedur yang sama:

1. Baca papan kerja (`bash scripts/status-kerja.sh`), berkas `docs/status/<slug>.md` terkait, dan rencana di `docs/PLAN.md` atau `docs/design/`.
2. Pecah tugas besar menjadi sub-fase/irisan kecil yang berdiri sendiri (berkas target, kriteria selesai, batas jelas).
3. Dispatch worker paralel **hanya** untuk irisan dengan berkas kode terpisah; irisan yang menyentuh berkas kode sama wajib berjalan berurutan. Dua atau lebih sub-fase pada domain yang sama (mis. 2 backend atau 2 UI dengan berkas terpisah) tetap dijalankan paralel menggunakan worker dan git worktree masing-masing. Berkas indeks bersama (`docs/PLAN.md`, `docs/design/apple-design.md` §11, `services/agent/docs/code-map.md`, dan snapshot kontrak rute) tidak menghalangi paralelisme dan diselesaikan lewat `merge origin/main` saat PR menyusul.
4. Gunakan skill resmi Orca (`orchestration` dan `orca-cli`) untuk membuat worktree, mengirim brief, memantau status, dan meninjau hasil.

---

## 2. Matriks Routing Agen & Fallback Kuota (7 Agen)

Coordinator memilih agen dan model worker secara otomatis berdasarkan beban tugas serta ketersediaan CLI/kuota saat itu:

| Tier | Jenis Tugas | Pilihan Utama | Cadangan (bila kuota habis / CLI belum terpasang) |
|---|---|---|---|
| **Tier 0 (Coordinator)** | Perencanaan, pemecahan irisan, penyusunan brief, audit hasil | Claude Opus / Codex High / Antigravity (Argon/Neon) | Saling ganti antar 3 agen di tier ini |
| **Tier 1 (Worker Berat)** | Audit kode, arsitektur, backend/migrasi, banyak kasus tepi, uji Electron | Claude Sonnet (high) | Codex (high) → Gemini Pro → Antigravity |
| **Tier 2 (Worker Standar)** | Implementasi UI, komponen, perbaikan fitur menengah | Claude Sonnet (medium) | Codex → Antigravity |
| **Tier 3 (Worker Mekanis)** | Inventaris, grep, rapikan dokumen, cek CI | Gemini Flash | Claude Haiku (low/medium) |
| **Tier 4 (Riset / Otonom)** | Riset eksternal, eksplorasi referensi, eksperimen otonom | Hermes / OpenCode / OpenClaw | Gemini → Claude Sonnet |

### Aturan Keras Pemilihan Model
- **Hierarki kecerdasan:** Model Worker tidak boleh melampaui tier kecerdasan Coordinator pada Run yang sama.
- **Sebar vendor proaktif saat paralel:** Saat men-dispatch `>= 2` worker berat secara paralel, Coordinator langsung membagi beban lintas vendor (`Claude Sonnet` dan `Codex`/`Antigravity`) sejak awal sebelum terkena batas laju.
- **Fallback otomatis:** Jika sebuah vendor terkena batas laju (*rate limit*), kuota habis, atau CLI-nya belum terpasang di mesin lokal, Coordinator langsung menggeser dispatch berikutnya ke cadangan di tier yang sama tanpa menghentikan Run.

---

## 3. Guardrails Works Wajib di Setiap Brief Worker

Setiap brief yang dikirim Coordinator ke worker di Orca harus berdiri sendiri dan mencantumkan aturan berikut:

- **Cabang & PR:** Satu sub-fase kecil = satu worktree = satu cabang `fase-N-M-slug` = satu PR; satu irisan = satu commit.
- **Commit:** Wajib memakai `git -c user.name="RAFI RAHARJA" commit`. Stage selalu dengan path eksplisit; **dilarang** `git add -A`, dilarang push langsung ke `main`, dilarang force push.
- **Isolasi DB Nyata (Kritis):** Semua skrip, REPL, atau `python -m unittest` yang menyentuh backend wajib dijalankan dengan `WORKS_DATA_DIR=<worktree>\.tmp-works-data` dan `NO_PROXY=127.0.0.1,localhost`. Jangan pernah menulis ke `%APPDATA%\Works\works.db`.
- **Pengujian Bertahap Ringan:** Jalankan test per berkas/folder dulu (`vitest` dengan `--maxWorkers=2`), suite penuh diserahkan ke CI.
- **Batas Konkurensi Electron:** Maksimal **3 worker** menjalankan uji Electron bersamaan untuk mencegah crash GPU (`VIDEO_TDR_FAILURE`).
- **Pencarian Kode (`graphify`):** Di dalam worktree tanpa `graphify-out/` sendiri, jalankan `graphify query "<pertanyaan>" --graph D:/VSCode/Works-AI-Agent/graphify-out/graph.json` sebelum grep/baca file mentah. Verifikasi kode yang baru diubah di cabang aktif dengan grep/read.
- **Batas Wilayah:** Jangan sentuh `D:\VSCode\TaskuBuddyWebDevelopment` dan jangan gunakan Supabase MCP.
- **File Python:** Wajib memakai newline LF.

---

## 4. Decision Gate (Titik Berhenti Pemilik)

Coordinator dan bot spesialis ([orca-bot-profiles.md](orca-bot-profiles.md)) berjalan semi-otonom, tetapi **WAJIB berhenti di Decision Gate Orca** untuk meminta persetujuan pemilik pada:

1. **Sebelum menjalankan eksekusi plan secara otomatis** (sebelum dispatch sub-fase/batch implementasi; satu persetujuan gelombang/batch sudah mengizinkan seluruh sub-fase non-bentrok di gelombang tersebut berjalan paralel).
2. **Setiap kali ada penyesuaian di luar plan yang sudah disetujui** (perubahan cakupan, urutan, atau sisipan irisan baru).
3. Keputusan visual / mockup baru yang belum digambar atau bertentangan dengan [apple-design.md](apple-design.md).
4. Keputusan arsitektur, skema migrasi database, atau perubahan keamanan.
5. Izin eksplisit sebelum merge setiap PR ke `main` (`gh pr merge --merge`, hanya saat PR `OPEN`, `CLEAN`, dan check `ci-ok` hijau).

### Pasca-Merge
Segera setelah PR di-merge oleh Coordinator atas izin pemilik:
1. Jalankan `git -C D:/VSCode/Works-AI-Agent pull --ff-only` agar checkout utama dan peta `graphify` selalu mutakhir.
2. Arsipkan/hapus worktree yang sudah bersih (tidak ada perubahan uncommitted dan tidak ada commit belum di-push).

---

## 5. Pengaturan Lokal Orca & Status CLI

- **Worktree Hooks:** Pastikan *Orca Settings → Repository (`Works-AI-Agent`) → Worktree Hooks* aktif membaca `orca.yaml` di root repo.
- **Skills Resmi Orca:** Aktifkan skill `orchestration` dan `orca-cli` di *Orca Settings → Skills*.
- **CLI Orca:** Jalankan *Orca Settings → CLI → Install CLI* agar perintah `orca` tersedia di PATH Windows.
- **Notifikasi:** Aktifkan notifikasi desktop/mobile untuk event `waiting` (Decision Gate) dan `done`.
- **Verifikasi CLI (hasil cek awal 2026-11-23):**
  - Terdeteksi di PATH: `claude`, `codex`, `hermes`, `opencode`.
  - Perlu dipasang/ditambahkan ke PATH bila ingin diaktifkan: `orca`, `agy` (Antigravity), `gemini`, `openclaw`.
