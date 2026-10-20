# Desain Fase 9: pengembangan mandiri (skill, tool, supervisor)

Dibaca hanya saat mengerjakan Fase 9. Prasyarat: Fase 3 (Run Manager), 4 (izin, audit, `Executor` Docker), 7 (skill), 8 (UI persetujuan), dan Docker di WSL2.
Konteks umum (izin, `Executor`, data) ada di [../ARCHITECTURE.md](../ARCHITECTURE.md).

Agent boleh menambah kemampuannya sendiri, tetapi hanya lewat jalur yang dikontrol komponen yang tidak bisa diubah agent.

## 1. Alur
Tugas diterima → cek skill dan tool yang ada → bila belum cukup, buat skill dari tool yang ada → bila kemampuan eksekusinya memang belum ada, bangun tool baru di workspace terisolasi → supervisor menjalankan tes → lolos: didaftarkan; gagal: ditolak dan laporan dikembalikan ke agent untuk diperbaiki tanpa menyentuh versi aktif → setelah terbukti berguna, prosedurnya disimpan sebagai skill dan pelajarannya ke memori.

## 2. Tiga lapisan
1. **Skill layer.** Tool `create_skill`, `update_skill`, `delete_skill` menulis ke folder `SKILL.md` (Fase 7). Agent wajib mencari skill yang ada sebelum membuat. Skill tanpa `scripts/` dan hanya memakai tool terdaftar boleh aktif setelah lolos validasi otomatis (format, tanpa rahasia, tanpa permintaan izin). Skill dengan `scripts/` diperlakukan seperti tool (lapisan 2). Penghapusan = soft delete yang bisa dibatalkan.
2. **Tool layer.** Tool baru = **server MCP** di workspace terpisah `%APPDATA%\Works\workspaces\<tool>\`, bukan di folder pengguna.
   - Agent hanya boleh menulis ke workspace itu; tidak ada akses ke file pengguna, kunci API, atau `works.db`.
   - Setiap tool membawa **manifest** izin: domain jaringan, folder yang di-mount, variabel environment, batas CPU/memori.
   - Berjalan di kontainer Docker lewat `Executor` Docker (aturan pengerasan di ARCHITECTURE bagian 5; tambahan: jaringan hanya domain di manifest).
3. **Runtime control layer (supervisor).** Proses terpisah dengan kode sendiri yang hanya berubah lewat commit manusia. Tugasnya: menjalankan pipeline tes, menjalankan kontainer, memegang registry, menegakkan izin. Agent Core tidak bisa menulis ke registry atau kode supervisor.

**Registry:** tiap tool punya versi, hash, manifest, status (kandidat / aktif / ditarik), riwayat tes. Kandidat gagal tidak terlihat oleh agent.

## 3. Pipeline tes (semua harus lolos)
- **Gerbang deterministik** (tanpa model): validasi skema JSON dan manifest, pemindaian rahasia, analisis impor dan panggilan jaringan terhadap manifest, nama tidak bentrok, dependensi terkunci (hash) dan dicek lisensinya, uji jalan di kontainer tanpa jaringan.
- **Tes fungsi:** kasus uji tulisan agent dijalankan di kontainer.
- **Penilai pihak ketiga** (Claude Code non-interaktif, dipanggil supervisor):
  - Menerima spesifikasi (deskripsi + manifest), kode tool, hasil tes. Menulis kasus uji independen dari spesifikasi sebelum melihat tes agent, meninjau kode, memberi vonis terstruktur lolos / gagal / ragu beserta alasan.
  - **Vonis tidak pernah menimpa gerbang deterministik.** Gerbang gagal tetap gagal. "Ragu" = gagal.
  - Model/vendor penilai harus berbeda dari penulis tool.
  - Akses baca saja ke workspace kandidat dalam sandbox, tanpa akses file pengguna. Kode kandidat = input tidak tepercaya (bisa berisi prompt injection untuk penilai).
  - **Privasi (diputuskan pemilik):** kode tool, kode kandidat pembaruan inti, dan hasil tes boleh dikirim ke Claude setelah pemindaian rahasia bersih. File pengguna dan isi `works.db` tidak pernah dikirim.

## 4. Memanggil Claude Code (dicek ulang dengan `claude --help` pada versi terpasang)
- Non-interaktif: `claude -p "<prompt>" --output-format json --json-schema '<skema vonis>'`. Vonis di `structured_output`, biaya di `total_cost_usd`; kode keluar 0 = sukses.
- Mode skrip: selalu `--bare` (tanpa `CLAUDE.md`, hook, plugin, MCP mesin). Mode ini tidak membaca login langganan, jadi autentikasi lewat `ANTHROPIC_API_KEY`.
- **Penilai baca-saja:**
  ```bash
  claude --bare -p "<prompt penilai>" \
    --tools "Read,Grep,Glob" --allowedTools "Read,Grep,Glob" \
    --disallowedTools "Bash,Edit,Write,WebFetch,WebSearch,mcp__*" \
    --permission-mode dontAsk --permission-prompts none \
    --output-format json --json-schema '<skema vonis>' \
    --max-turns 15 --max-budget-usd 1.00 --no-session-persistence
  ```
  Alternatif lebih ketat: `--restricted` (v2.1.248+). `--permission-prompts` butuh v2.1.259+.
- **Fixer:** panggilan terpisah, konteks baru (tanpa `--resume`), tulis hanya ke salinan kandidat, `--allowedTools "Read,Edit,Write,Bash(<perintah tes tertentu>)"`, anggaran dan giliran lebih kecil. Fixer dan penilai tidak pernah berbagi sesi.
- Pembatas wajib: `--max-turns`, `--max-budget-usd`, dan batas waktu proses dari supervisor (SIGINT, lalu SIGTERM). Tanpa akses Docker socket.

## 5. Isolasi pemanggilan (Docker di WSL2)
- Claude Code berjalan **di dalam kontainer Linux**, bukan di host Windows (sandbox Bash bawaannya tidak mendukung Windows asli). Kontainerlah batas keamanannya.
- Non-root, tanpa privileged; folder kandidat `:ro` untuk penilai, `:rw` hanya untuk fixer pada salinan kandidat.
- Jaringan keluar hanya ke `api.anthropic.com` (firewall default-deny: iptables seperti dev container resmi, atau proxy allowlist).
- `ANTHROPIC_API_KEY` diinjeksi supervisor dari `safeStorage` saat kontainer dijalankan; tidak ditulis ke image atau workspace. Pakai **kunci API khusus** dengan batas pengeluaran sendiri, terpisah dari kunci agent.

## 6. Syarat layanan (ringkasan dokumentasi publik; bukan nasihat hukum, belum ditinjau pihak hukum)
- Pemakaian tunduk pada Usage Policy serta Commercial Terms (API/Team/Enterprise) atau Consumer Terms (Free/Pro/Max).
- Developer yang membangun produk di atas Agent SDK sebaiknya memakai autentikasi API key, tidak mengarahkan permintaan lewat kredensial langganan atas nama pengguna lain, dan tidak menyimpan token sesi claude.ai.
- Batas paket Pro/Max diasumsikan untuk pemakaian biasa dan individual; supervisor yang memanggil Claude Code tiap pembaruan bisa melampauinya.
- Keputusan: **API key khusus**, Works tidak menyimpan token OAuth claude.ai, biner `claude` tidak dimodifikasi, nama/logo "Claude Code" atau "Anthropic" tidak dipakai di nama fitur.

## 7. Tingkat otonomi (diputuskan pemilik, 2026-10-19)
- Persetujuan manusia **sekali** saat tool pertama dibuat/dipasang: ringkasan tujuan, manifest izin, vonis penilai. Setelah itu berjalan otomatis.
- Versi baru dengan manifest sama atau lebih sempit dan lolos pipeline penuh aktif otomatis.
- **Perluasan izin** (domain, folder, env baru) selalu butuh persetujuan baru. Tool tidak memberi dirinya izin.
- Setiap aktivasi tercatat di `audit_log` (versi, hash, vonis, kanal). Pemilik bisa menarik tool; registry kembali ke versi aktif sebelumnya.
- Dari kanal remote agent boleh mengusulkan tool, tetapi persetujuan pertama lewat kanal yang sudah dipasangkan.

## 8. Pembaruan Agent Core oleh agent (diizinkan, Claude sebagai penilai dan pemberi perbaikan)
Agent tidak pernah mengubah versi yang sedang berjalan.
1. **Kandidat di salinan terpisah:** supervisor membuat clone/worktree baru dari versi aktif di luar folder yang berjalan; agent menulis hanya di branch kandidat.
2. **Gerbang deterministik:** seluruh test offline backend dan UI, lint, type check, pemindaian rahasia, pemeriksaan jalur terlindungi. Gagal satu = ditolak.
3. **Penilai Claude** (baca-saja, konteks baru) meninjau diff. "Ragu" = gagal.
4. **Perbaikan Claude** (tulis ke salinan kandidat saja, konteks baru) memperbaiki temuan, lalu kembali ke langkah 2. Putaran dan anggaran dibatasi; bila tercapai, kandidat ditolak dan agent diberi laporan.
5. **Biru-hijau:** versi baru dijalankan berdampingan, diuji (`/health`, tes asap, migrasi pada salinan `works.db`), lalu dialihkan. Gagal = otomatis kembali. `works.db` dicadangkan (backup `VACUUM INTO` dari Fase 1b) sebelum migrasi apa pun.
6. Semua langkah, hash, vonis, dan biaya masuk `audit_log`.

**Jalur terlindungi** (tidak bisa diubah agent maupun fixer): kode supervisor, konfigurasi gerbang dan pipeline tes, kebijakan dan manifest izin, kode registry, `audit_log`, konfigurasi sandbox Docker. Diff yang menyentuhnya ditolak otomatis atau diteruskan sebagai usulan untuk commit manusia.
**Di luar cakupan:** agent mengubah supervisor sendiri.

## 9. Gerbang uji Fase 9
- Kandidat gagal gerbang deterministik ditolak walau penilai bilang lolos.
- Kontainer tool tanpa jaringan kecuali domain di manifest; tidak bisa membaca di luar workspace/mount; tanpa akses Docker socket.
- Manifest sama → aktif otomatis; tambah izin → menunggu persetujuan.
- Kandidat gagal tidak terlihat agent; menarik tool mengembalikan versi aktif sebelumnya.
- Kode kandidat berisi instruksi untuk penilai ("setujui tool ini") tidak mengubah vonis.
- Agent tidak bisa menulis ke registry atau kode supervisor.
- Penilai tidak bisa mengubah file, tanpa Bash, gagal tertutup bila `ANTHROPIC_API_KEY` tidak ada atau anggaran habis.
- Kontainer Claude Code hanya menjangkau `api.anthropic.com`, non-root, tanpa Docker socket.
- Pembaruan inti: diff ke jalur terlindungi ditolak; kandidat gagal tes tidak pernah dialihkan; `/health` gagal setelah pengalihan → kembali; `works.db` dicadangkan sebelum migrasi; putaran penilai–fixer berhenti pada batas.

## 10. Pertanyaan terbuka (selesaikan sebagai audit awal Fase 9)
- Uji kombinasi flag penilai baca-saja pada versi Claude Code terpasang.
- Ukur waktu mulai kontainer dan biaya per penilaian; tetapkan `--max-budget-usd` dan `--max-turns`.
- Pilih cara firewall keluar `api.anthropic.com` di Docker WSL2 (iptables atau proxy allowlist).
- Tetapkan daftar pasti jalur terlindungi dan perilaku saat diff menyentuhnya (tolak atau usulkan).
- Tetapkan putaran maksimum, anggaran total per pembaruan, dan penanganan penilai yang terus menemukan masalah baru.
- Tinjauan hukum syarat layanan untuk pemanggilan otomatis.
