# Rencana: kecepatan Orca + pengaman worker Antigravity + pemadatan konteks

## Context
Pemilik melaporkan dua masalah setelah routing Antigravity (PR #755):
1. Worker antigravity macet. Balasan koordinator tetap `handled:false` dan `worker-show` tetap `activity=working`.
2. Eksekusi di Orca lambat.

Pengukuran baca-saja oleh main chat (2026-11-26):
- **RAM (penyebab terbesar):** total 12 GB, sisa 1,5 GB, commit 20,8/33,5 GB, jadi Windows banyak swap. Pemakai: Claude desktop 1,9 GB, Edge 1,6 GB, Orca 0,7 GB, Defender 416 MB. Pemilik memutuskan **tidak** membatasi worker paralel; batas uji Electron tetap 3.
- **Hook per tool call (sekitar 0,4–0,5 detik):**
  - `graphify hook-guard` sekitar 370 ms (matcher `Bash|Grep`, `Read|Glob`);
  - hook 9remote (bash+curl) sekitar 150 ms padahal server 9remote mati;
  - `rtk` 60–110 ms;
  - Stop/Notification lewat PowerShell sekitar 350 ms.
- **Konteks:** `autoCompactWindow 500000` membuat chat koordinator tumbuh sampai 500 ribu token, sehingga setiap giliran lambat.
- **Antigravity:**
  - sudah punya pemadatan otomatis bawaan ("trajectory compaction" di `agy`), tapi ambangnya tidak bisa diatur lewat `settings.json`, dan Orca tidak punya `/compact` untuk chat antigravity;
  - `~/.gemini/config/hooks.json` (= `D:\Antigravity\DotGemini\config\hooks.json`) berisi tiga grup Stop: `orca-status`, `user-notify` (path relatif `./hooks/…`), dan `9remote` (sintaks POSIX, server mati). Ini dugaan penyebab sinyal Stop Orca hilang, belum terbukti.
- **Polling Orca:** berbasis event, bukan penyebab. `orca orchestration check` memungkinkan worker mengambil mail-nya sendiri.

## Keputusan pemilik (2026-11-26)
- Hapus hook 9remote, persempit graphify hook-guard, notifikasi Stop tanpa PowerShell.
- `autoCompactWindow` → 200000. Untuk Antigravity: andalkan pemadatan otomatis di konteks yang sama, dan pasang aturan kerjanya.
- Worker paralel tidak dibatasi; Electron maksimal 3.
- Routing tetap Antigravity dengan pengaman. Laporan bug Orca tidak dikirim.

## Langkah
### 1. Konfigurasi lokal (main chat; cadangan ke scratchpad dulu)
- `C:\Users\user\.claude\settings.json`:
  - hapus semua entri hook 9remote (perintah yang diawali `csid=$(cat …` dengan curl `localhost:2208`), di semua event;
  - hapus hook `claude-notify.ps1` di Stop dan Notification. Orca dan Claude desktop sudah memberi notifikasi.
  - Hook `rtk` dan `orca-agent-hook.exe` tetap.
- `D:\Antigravity\DotGemini\config\hooks.json`: hapus grup `9remote`. Grup `orca-status` dan `user-notify` tetap.
- Profil bot `~/.orca/bots/*` (aturan di bawah):
  - `works-orchestrator-2` dan `works-orchestrator-backup` MEMORY: aturan Antigravity A–D. Di orchestrator-2, ganti baris "Antigravity bangun-ulang", dan samakan `memory/antigravity-worker-wake.md`.
  - MEMORY 5 bot antigravity (Auditor, Debugger, UI, Ops, Orchestrator backup): baris "Konteks (2026-11-26)".
  - Bot claude (Orchestrator, Planner, Backend): baris konteks versi claude.

### 2. Repo: satu sesi worktree Sonnet medium, satu PR `chore-orca-kinerja`
- `.claude/settings.json`: `autoCompactWindow` 500000 → 200000; matcher graphify `Bash|Grep` → `Grep` dan `Read|Glob` → `Glob`.
- `CLAUDE.md`: angka autoCompactWindow ikut diperbarui.
- `docs/design/orca-workflow.md`: subbagian "Batasan worker Antigravity (Orca 1.4.274)" (aturan A–D), "Kinerja" (temuan di atas + hook yang dipangkas), dan aturan konteks.
- `docs/design/orca-bot-profiles.md` §3: salin ulang MEMORY bot dari berkas live.
- Rencana → `docs/design/rencana-orca-kinerja.md`, status → `docs/status/orca-kinerja.md`. Berhenti di PR; merge dengan izin pemilik.

## Aturan yang ditulis
**A. Spec worker antigravity:**
- Bertanya hanya dengan `orca orchestration ask --question "…" --wait --timeout-ms 1800000`. Bila timeout: `ask --resume <message_id> --wait --timeout-ms 1800000`, ulangi; jangan akhiri giliran sebelum ada jawaban.
- Di setiap batas kerja (sebelum commit, sebelum membuka PR): `orca orchestration check --unread` untuk mengambil mail koordinator.
- Selesaikan sampai PR, lalu `worker_done`.

**B. Koordinator:**
- Pesan susulan ke worker antigravity hanya lewat jawaban `ask` atau mail yang diambil worker lewat `check`.
- Perintah setelah `worker_done` (perbaikan CI, revisi) = `worker-start` baru di worktree yang sama (`--worktree path:<worktree>`).
- 2 menit setelah menjawab, cek `handled` di `orca orchestration inbox --json`. Bila `false`: `orca orchestration worker-stop`, lalu ulang di worktree yang sama dengan fallback claude tier itu.
- Jangan percaya `activity=working`. Bila `lastActivity` > 15 menit tanpa keluaran baru, periksa dengan `worker-read`.

**C. Claude sejak awal:** irisan 🔒 (kemungkinan butuh keputusan pemilik) dan worker perbaikan CI/PR.

**D. Konteks (2026-11-26):**
- Antigravity: konteks dipadatkan otomatis di sesi yang sama; tidak ada `/compact`. Tulis progres ke `docs/status/<slug>.md` di setiap batas sub-fase dan sebelum langkah panjang. Setelah konteks terasa terpotong (ringkasan otomatis, detail awal hilang), baca ulang berkas status dan rencana sebelum lanjut. Jangan menempel log panjang ke chat; simpan ke berkas lalu rujuk path-nya.
- Koordinator (claude dan backup): mulai chat baru dengan `lanjut` di setiap gelombang Run.

## Verifikasi
- Ukur ulang biaya hook: tool call Bash/Read tanpa graphify; `grep -c "2208" ~/.claude/settings.json D:/Antigravity/DotGemini/config/hooks.json` = 0.
- JSON valid: `python -I -m json.tool` untuk kedua berkas.
- Hook Orca tetap jalan: `orca agent hooks status` (claude dan antigravity tetap `installed`).
- Uji bangun-ulang antigravity:
  1. Worker uji bertanya tanpa `--wait`, lalu dijawab.
  2. Cek `handled`.
  3. Bila sekarang `true`, akar masalahnya ada di hook 9remote. Catat di dokumen; aturan A tetap dipakai sebagai pengaman.
- `grep -c "Konteks (2026-11-26)"` = 1 di MEMORY 8 bot. `grep -c "resume"` = 1 di MEMORY kedua Orchestrator.
- PR: `autoCompactWindow` = 200000 di `.claude/settings.json`.
- Opsional pemilik: tutup Edge dan sesi Claude yang tidak dipakai saat Run berjalan.
