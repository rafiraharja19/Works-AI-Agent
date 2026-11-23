# Panduan Orkestrasi Works via Orca (`stablyai/orca`)

Dokumen ini adalah sumber kebenaran bersama untuk semua Coordinator (Claude Code, Codex, Antigravity) yang menjalankan orkestrasi repo `Works-AI-Agent` melalui aplikasi desktop **Orca**. Pengaturan lengkap 6 bot spesialis Orca (`SOUL.md`, `MEMORY.md`, dan opsi UI) tersedia di [orca-bot-profiles.md](orca-bot-profiles.md) dengan arsitektur dua lapis: **`SOUL.md` dibatasi ketat `<= 200` kata** (ringkasan peran tingkat tinggi, petunjuk arah SOP, dan batas keras `NEVER`), sedangkan **`MEMORY.md`** (panjang tidak dibatasi; **dilarang** menyimpan status fase, nomor PR, atau daftar worktree sementara) memuat SOP terurut lengkap, gerbang kualitas domain, dan disiplin Git/PR/`graphify`. Aturan inti di [AGENTS.md](../../AGENTS.md), [CLAUDE.md](../../CLAUDE.md), [GEMINI.md](../../GEMINI.md), [apps/ui/GEMINI.md](../../apps/ui/GEMINI.md), [docs/PLAN.md](../PLAN.md), [docs/ARCHITECTURE.md](../ARCHITECTURE.md), dan [docs/status/README.md](../status/README.md) tetap berlaku penuh; isi `docs/history/` adalah arsip dan **jangan dipakai sebagai instruksi**.

---

## 1. Pola Multi-Coordinator Fleksibel

Anda dapat memilih **Claude Code (Opus)**, **Codex (High)**, atau **Antigravity (Gemini 4 Argon/Neon)** sebagai Coordinator saat memulai Run di Orca. Semua Coordinator mengikuti prosedur yang sama:

1. **Orientasi papan kerja & status:** Baca papan kerja melalui **Git Bash** (`D:\Git\bin\bash.exe scripts/status-kerja.sh` atau `C:\Program Files\Git\bin\bash.exe scripts/status-kerja.sh`; **jangan** memakai `bash` bawaan Windows yang mengarah ke WSL). Baca berkas `docs/status/<slug>.md` terkait (format header 14 baris pertama di [docs/status/README.md](../status/README.md), set `Status: selesai` pada commit merge terakhir; bila isi status bertentangan dengan git, percayai git lalu perbaiki berkas status), dan baca **hanya** dokumen di baris/kolom `Baca` fase atau irisan aktif pada [docs/PLAN.md](../PLAN.md) / `docs/design/`. Checkout utama `D:\VSCode\Works-AI-Agent` hanya untuk baca, `git pull --ff-only`, dan `graphify update .`.
2. **Konteks tahan putus (`autoCompactWindow` `500000` & `HANDOFF.md`):** [.claude/settings.json](../../.claude/settings.json) menyetel `autoCompactWindow` ke `500000` untuk main chat dan semua worktree (tanpa parameter per sesi). Coordinator dan semua worker wajib menyalin rencana yang disetujui ke `docs/design/rencana-<slug>.md` pada commit pertama cabang dan langsung menulis progres, temuan, serta laporan audit ke `docs/status/<slug>.md` atau `docs/design/*.md`, lalu commit & push sebelum menunggu pemilik atau saat kuota menipis, serta membaca ulang berkas tersebut setelah compact. Untuk transisi model bot di tengah sesi, setiap bot menyimpan snapshot ringkas di `%USERPROFILE%\.orca\bots\<bot-slug>\HANDOFF.md` (menjaga repo utama bersih dan `MEMORY.md` bebas status sementara). **Dilarang** mengandalkan memori percakapan atau menyimpan hasil kerja di scratchpad, Temp, transkrip, atau `~/.claude/plans`.
3. **Pemecahan irisan & aturan paralelisme (4 aturan):** Pecah tugas besar menjadi sub-fase/irisan kecil yang berdiri sendiri (berkas target, kriteria selesai, batas jelas). Dispatch worker paralel **hanya** untuk irisan dengan berkas kode terpisah; irisan yang menyentuh berkas kode sama wajib berjalan berurutan. Dua atau lebih sub-fase pada domain sama (mis. 2 backend atau 2 UI dengan berkas terpisah) tetap dijalankan paralel menggunakan **worker dan git worktree terpisah** per sub-fase (satu worker/worktree tidak dipakai ulang lintas sub-fase). Berkas indeks bersama (`docs/PLAN.md`, `docs/design/apple-design.md` §11, `services/agent/docs/code-map.md`, `EXPECTED_OPERATIONS` di `services/agent/test_route_inventory.py`, serta dokumen sinkronisasi `services/agent/docs/`) tidak menghalangi paralelisme dan diselesaikan lewat `git merge origin/main` + uji ulang saat PR berikutnya menyusul.
4. **Penyiapan worktree (`orca.yaml`) & skill Orca:** Gunakan skill resmi Orca (`orchestration` dan `orca-cli`) untuk membuat worktree, mengirim brief, memantau status, dan meninjau hasil. Hook `worktree.setup` di [orca.yaml](../../orca.yaml) otomatis membuat junction `node_modules` dan `services/agent/.venv` dari checkout utama, membuat `.tmp-works-data/`, dan menjalankan `scripts/status-kerja.sh` via Git Bash.
5. **Pemrosesan hasil segera:** Begitu satu worker selesai, Coordinator langsung membaca dan memproses hasilnya (audit diff, verifikasi gerbang, Decision Gate) tanpa menunggu semua worker paralel lain selesai — kecuali ada ketergantungan eksplisit antar-irisan.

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
- **Fallback worker otomatis:** Jika sebuah vendor worker terkena batas laju (*rate limit*), kuota habis, atau CLI-nya belum terpasang di mesin lokal, Coordinator langsung menggeser dispatch berikutnya ke cadangan di tier yang sama tanpa menghentikan Run.
- **Transisi model bot tengah sesi (manual + 1 kata `lanjut`):** Karena *Settings → Agent and model* per bot di Orca hanya memakai 1 model aktif dan berlaku untuk percakapan baru, saat model bot utama habis kuota pemilik cukup mengganti model di Settings bot lalu membuka **New Chat** dan mengetik **`lanjut`** (atau pindah ke bot opsional `Works Orchestrator (Backup)` lalu ketik `lanjut`). Bot otomatis membaca `%USERPROFILE%\.orca\bots\<bot-slug>\HANDOFF.md` + `orca bot item` + `scripts/status-kerja.sh` + `gh pr list`, merangkum posisi & approval aktif dalam 3–5 baris, dan langsung melanjutkan tanpa re-input konteks (lihat protokol penuh di [orca-bot-profiles.md](orca-bot-profiles.md)).

---

## 3. Guardrails Works Wajib di Setiap Brief Worker

Setiap brief yang dikirim Coordinator ke worker di Orca harus berdiri sendiri dan mencantumkan aturan berikut:

### Disiplin Git, Cabang, Cakupan & Audit Pra-PR
- **Cabang & PR:** Satu sub-fase kecil = satu worktree = satu cabang `fase-N-M-slug` dari `main` = satu PR; satu irisan = satu commit dengan format `<sub-fase>-<huruf>: <ringkasan>` dan baris `Audit:` serta `Uji:` ([docs/PLAN.md](../PLAN.md) §0.2).
- **Commit aman:** Wajib memakai `git -c user.name="RAFI RAHARJA" commit`. Stage selalu dengan path eksplisit; **dilarang** `git add -A`, dilarang push langsung ke `main`, dilarang force push, dan dilarang menghapus tag.
- **Anti-bias cakupan (`§0.6`):** Kerjakan **hanya** isi irisan (kolom `Tidak termasuk` mengikat; temuan di luar cakupan dicatat di PR bagian `"Temuan lain"` tanpa dikerjakan). Jangan refactor berkas yang tidak disebut tanpa alasan mendesak, dan pakai ulang modul bersama yang sudah ada.
- **Audit pra-PR (`§0.7`):** Sebelum membuka PR, periksa `git diff main...HEAD --stat`, jalankan `code-review` level `medium`, tambahkan `securitymaxxing:diff` untuk irisan keamanan, serta jalankan checklist [apple-design.md](apple-design.md) §10 dan `a11y-enforcer:a11y-check` untuk irisan UI.
- **Pemicu BERHENTI (`§0.5`):** Berhenti dan eskalasi bila butuh kunci/akun/token di luar §3, menyentuh keputusan identitas/penghapusan fitur/pelonggaran keamanan, asumsi salah membuat cakupan bergeser `> ±30%`, atau gerbang lokal masih gagal setelah **2 kali** percobaan berbeda.

### Isolasi DB Nyata, Pengujian Backend & Sinkronisasi Dokumen
- **Isolasi DB Nyata (Kritis):** Semua skrip, REPL, atau `python -m unittest` yang mengimpor `main`, `store.db`, `curated_catalog.install`, atau memanggil migrasi **WAJIB** menyetel `WORKS_DATA_DIR=<worktree>\.tmp-works-data` dan `NO_PROXY=127.0.0.1,localhost` dalam **perintah yang sama** (hanya `run_offline_tests.py` yang otomatis membuat folder sementara). **Dilarang** menulis atau memigrasi `%APPDATA%\Works\works.db` nyata; pembacaan DB nyata hanya lewat SQLite `mode=ro` atau GET API lokal.
- **Python `.venv` & Newline:** Wajib memakai `services/agent/.venv/Scripts/python.exe` (Python sistem tidak memiliki `sqlite_vec`/`mcp`). Semua file Python wajib memakai newline **LF**.
- **Pengujian bertahap backend:** Jalankan berkas test yang diubah lebih dulu (dengan `WORKS_DATA_DIR` + `NO_PROXY`) → `test_docs_sync` & `test_route_inventory` → `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` (wajib **0 gagal**). Test perilaku baru wajib memakai SQLite `:memory:` sungguhan atau provider palsu, bukan mock tipis. Jika test supervisor meninggalkan proses (`[Errno 10048]`), hanya boleh mematikan `python -m supervisor.process` milik `.venv` checkout; dilarang menyentuh `D:\actions-runner\...`.
- **Sinkronisasi dokumen (`§0.4`):** Ubah kode → ubah dokumen di commit yang sama: modul baru → `services/agent/docs/code-map.md`; endpoint baru/ubah → `services/agent/docs/api-endpoints.md` + `error-handling.md` + `EXPECTED_OPERATIONS` di `services/agent/test_route_inventory.py`; variabel env → `services/agent/docs/environment.md` (utamakan pengaturan di DB/Settings); migrasi → `services/agent/docs/database.md`; tool → `services/agent/docs/tools-and-permissions.md`. Wajib lolos `test_docs_sync` dan `test_route_inventory`.
- **Gerbang kebersihan:** `rg -i "supabase|tasku"` hanya boleh menemukan `docs/history`, `docs/reference`, `docs/PROVENANCE.md`, dan dokumen backend lama berbanner sejarah.

### Apple HIG, Aturan UI & Uji Interaksi Electron
- **Kepatuhan HIG & Mockup:** Sumber kebenaran desain adalah [apple-design.md](apple-design.md) (mengalahkan rencana lama bila bertentangan; berlaku untuk `apps/ui` dan menu/jendela/tray `apps/desktop`). Kasus UI baru diputuskan memakai HIG lalu dicatat di `apple-design.md` §11 Keputusan (tanpa rencana baru kecuali menyentuh identitas/fitur/keputusan pemilik). Fitur UI yang belum digambar di mockup (`mockup-14b.html`, dll.) wajib dibuatkan mockup sisipan untuk persetujuan pemilik sebelum implementasi.
- **Token, komponen & larangan keras:** Gunakan hanya token `apps/ui/src/styles.css` dan komponen bersama (`Button`, `IconButton`, `ToolbarButton`, `Card`, `EmptyState`, `Spinner`, `ConfirmDialog`, `FeatureBoundary`, dll.). **Dilarang** memakai hex, `text-[Npx]`, `rounded-[`, palet mentah (`text-amber-700`, dll.), `transition-all`, `z-[...]`, font-weight `700` (atau `500` di luar spesifikasi mockup), `<button>`/`<select>` mentah, `window.prompt/alert/confirm`, serta `max-w-3xl`/`max-w-[768px]`. Gunakan satu aksen `systemBlue`, kontras §2.2 `>= 4.5:1`, maks 1 tombol primary per tampilan, teks bahasa Inggris sentence case, konfirmasi destruktif (judul pertanyaan, tombol kata kerja, default Cancel), dan shortcut Windows (`Ctrl+N`, `Ctrl+,`, `Ctrl+1..4`, `Ctrl+\`).
- **Pengujian bertahap UI:** Jalankan `npm run typecheck -w @works/ui && npm run lint -w @works/ui` → test yang diubah → Vitest per folder terdampak dengan `--maxWorkers=2` (`+ npm test -w @works/desktop` bila menyentuh `apps/desktop`). Suite penuh / `npm run test:all` diserahkan ke CI untuk mencegah crash GPU (`VIDEO_TDR_FAILURE`).
- **Uji interaksi nyata Electron (wajib tiap sub-fase UI):** Hentikan proses Electron lama sebelum build ulang `apps/ui/dist`. Jalankan 1 skenario / 1 jendela sekali jalan (maksimal **3 worker** menjalankan uji Electron bersamaan antar-worker). Uji interaksi nyata (klik, keyboard, kirim, gagal/retry) pada **tema light dan dark** (verifikasi `data-theme` dan warna latar berubah), ukuran **`1280x800`, `720x800`, `720x600`** (`0` horizontal scroll), dan semua keadaan. Jawab **17 butir checklist `apple-design.md` §10** (ya/tidak) dan lampirkan ringkasan hasil uji serta **screenshot berdampingan dengan mockup** (bukti di `docs/status/komparasi/bukti/<slug>/`) di PR. Preview dengan backend lokal wajib memakai `WORKS_DATA_DIR` terpisah + `NO_PROXY=127.0.0.1,localhost`.

### Pencarian Kode (`graphify`)
- **Worktree sengaja melewatkan rebuild `graphify`:** Hook `.git/hooks/post-commit` (serta `post-checkout` dan `post-merge`) mendeteksi worktree (`GIT_DIR != GIT_COMMON_DIR`) dan **sengaja keluar (`exit 0`) tanpa membangun ulang `graphify-out/`**, agar commit WIP cabang fitur tidak mencemari peta `main`.
- **Kueri di dalam worktree:** Karena worktree tidak memiliki `graphify-out/` sendiri, wajib jalankan `graphify query "<pertanyaan>" --graph D:/VSCode/Works-AI-Agent/graphify-out/graph.json` (atau `graphify path` / `graphify explain` dengan `--graph` yang sama) sebelum grep/baca file mentah, **lalu verifikasi kode yang baru diubah/ditambah di cabang aktif dengan grep/Read** (karena peta tersebut mencerminkan `main`).
- **Pencarian lintas dokumen & batasan:** Pencarian konsep/isi memakai `zvec_grep_search` (bila MCP aktif; selain itu grep/`rg`), teks persis memakai grep/`rg`, dan `GRAPH_REPORT.md` hanya untuk tinjauan arsitektur luas. **Dilarang** menjalankan `/graphify` (memakai model sesi). `PONYTAIL_MAP=0` dan `GRAPHIFY_BACKEND=off` aktif di [.claude/settings.json](../../.claude/settings.json).

### Masukan Pemilik & Batas Wilayah Keras
- **Masukan bernomor + foto:** Nomor `N` **selalu** menjelaskan foto ke-`N` sesuai urutan lampiran (jangan cocokkan menurut isi gambar; ulangi pemetaan saat merangkum; tanya bila jumlah nomor dan foto berbeda). Pertanyaan pilihan ganda ke pemilik selalu menempatkan opsi rekomendasi di urutan pertama bertanda `(Recommended)`.
- **Batas wilayah keras:** Dilarang keras menyentuh `D:\VSCode\TaskuBuddyWebDevelopment`, memakai Supabase MCP, menulis/memigrasi `%APPDATA%\Works\works.db` nyata, menyentuh `D:\actions-runner\...`, maupun memakai `docs/history/` sebagai instruksi.

---

## 4. Decision Gate (Titik Berhenti Pemilik), Pasca-Merge & Rilis

Coordinator dan bot spesialis ([orca-bot-profiles.md](orca-bot-profiles.md)) berjalan semi-otonom, tetapi **WAJIB berhenti di Decision Gate Orca** untuk meminta persetujuan pemilik pada:

1. **Sebelum menjalankan eksekusi gelombang/plan otomatis:** Sebelum dispatch `Works Backend` atau `Works UI`. Satu persetujuan gelombang/batch sudah mengizinkan seluruh sub-fase non-bentrok di gelombang tersebut berjalan paralel. **Gelombang berikutnya** baru boleh dimulai setelah **semua PR di gelombang berjalan hijau + di-merge + checkout utama disinkronkan (`pull --ff-only`) + pemilik memberi aba-aba**.
2. **Setiap kali ada penyesuaian di luar plan yang sudah disetujui:** Perubahan cakupan (`> ±30%`), urutan, atau sisipan irisan baru, serta pemicu BERHENTI §0.5.
3. **Keputusan visual / mockup baru:** Fitur UI tanpa mockup, mockup sisipan baru, atau kasus yang bertentangan dengan [apple-design.md](apple-design.md).
4. **Keputusan arsitektur, skema migrasi database, atau perubahan keamanan** (termasuk penghapusan fitur atau perubahan identitas).
5. **Izin eksplisit sebelum merge tiap PR ke `main` & aturan CI Windows:** Merge dijalankan hanya setelah izin eksplisit pemilik per PR saat status `OPEN`, `CLEAN`, dan check **`ci-ok`** hijau (`gh pr merge --merge` — merge commit, bukan squash). **PR dokumen saja tanpa CI tetap menunggu izin pemilik.** CI berjalan di 4 runner Windows lokal (`CI_RUNNER=self`); **`ci-ok`** adalah satu-satunya sinyal kelulusan (`skipped` karena path filter bukan gagal); dilarang memakai `shell: bash` di workflow runner Windows.

### Pasca-Merge & Siklus Pembaruan `graphify`
Segera setelah **PR mana pun di-merge ke `main` — baik yang di-merge oleh bot/Coordinator lewat `gh pr merge` maupun yang di-merge manual lewat UI web GitHub — dan SEBELUM memulai gelombang atau sub-fase berikutnya**:
1. **Sinkronkan checkout utama & bangun ulang `graphify-out/`:** Jalankan `git -C D:/VSCode/Works-AI-Agent pull --ff-only`. Pull di checkout utama otomatis memicu `.git/hooks/post-merge` sehingga `graphify-out/` dibangun ulang dari tree `main` terbaru.
2. **Fallback bila peta masih basi:** Jika `graphify-out/graph.json` belum terbarui atau terasa basi setelah pull, jalankan `graphify update .` di `D:/VSCode/Works-AI-Agent` (tetap dilarang menjalankan `/graphify`).
3. **Pembersihan worktree aman (4 syarat wajib, dilarang `--force`):** Hapus worktree lama **hanya** setelah ke-4 syarat terpenuhi: (1) PR sudah di-merge atau `0` commit di luar `main`, (2) `0` perubahan belum di-commit, (3) `0` commit belum di-push, dan (4) `0` sesi aktif di worktree tersebut. Jalankan `git worktree remove <path>` **tanpa `--force`** (cabang tidak ikut dihapus kecuali disetujui; worktree dengan PR terbuka atau status tidak pasti disisakan dan dilaporkan ke pemilik).

### Build Rilis Worktree & Izin Tetap Rilis R2
- **Build rilis dari workspace `share`/worktree:** Pastikan `services/agent/.venv` dan `node_modules` ditautkan (junction) dari checkout utama sebelum build; jalankan tiap langkah build tanpa pipa yang menelan exit code; verifikasi `apps/desktop/build/python` ada dan log dist bebas `file source doesn't exist`; jalankan uji asap dengan `WORKS_APP_EXE=<...>\dist-installer\win-unpacked\Works.exe` untuk `test:packaged` dan `test:update-feed` (jangan `test:installed`).
- **Izin tetap rilis R2:** Setelah PR rilis di-merge dan tag ter-push, agent boleh langsung menerbitkan ke R2 tanpa meminta izin lagi: jalankan `node scripts/publish-update.mjs --bucket works-updates --url https://updates.test48957390457093.sbs/` dari `apps/desktop`, lalu verifikasi `latest.yml` publik cocok dengan build lokal. (Kode keluar `9` + `UV_HANDLE_CLOSING` setelah baris `OK` adalah galat keluar Node yang jinak, bukan gagal unggah; HTTP `502` Cloudflare bersifat sementara, ulangi.)

---

## 5. Pengaturan Lokal Orca & Status CLI

- **Worktree Hooks:** Pastikan *Orca Settings → Repository (`Works-AI-Agent`) → Worktree Hooks* aktif membaca [orca.yaml](../../orca.yaml) di root repo (junction `node_modules` & `services/agent/.venv`, folder `.tmp-works-data/`, dan papan kerja via Git Bash).
- **Konfigurasi Claude / Hook Lokal:** [.claude/settings.json](../../.claude/settings.json) menetapkan `autoCompactWindow: 500000`, `PONYTAIL_MAP: "0"`, dan `GRAPHIFY_BACKEND: "off"`.
- **Skills Resmi Orca:** Aktifkan skill `orchestration` dan `orca-cli` di *Orca Settings → Skills*.
- **CLI Orca:** Jalankan *Orca Settings → CLI → Install CLI* agar perintah `orca` tersedia di PATH Windows.
- **Notifikasi:** Aktifkan notifikasi desktop/mobile untuk event `waiting` (Decision Gate) dan `done`.
- **Verifikasi CLI (hasil cek awal 2026-11-23):**
  - Terdeteksi di PATH: `claude`, `codex`, `hermes`, `opencode`.
  - Perlu dipasang/ditambahkan ke PATH bila ingin diaktifkan: `orca`, `agy` (Antigravity), `gemini`, `openclaw`.
