# Audit: Orca (stablyai/orca) dibanding Works

Tanggal: 2026-10-25. Sumber Orca: README, `AGENTS.md`, struktur `src/`, `skills/`, `cloud/`, `mobile/`, `native/`, dan dokumen `docs/site/content/docs` di repo `stablyai/orca` (MIT, TypeScript, dibuat 2026-03-17, ±105 ribu bintang, aktif harian). Sumber Works: `docs/PLAN.md`, `docs/design/parity.md`, dan kode sampai Fase 15.4. Yang dibaca dari Orca adalah README, dokumen, nama modul, dan beberapa skill; **kode implementasinya tidak dibaca baris demi baris**, jadi kedalaman tiap fitur dinilai dari dokumen dan struktur, bukan dari uji.

## 1. Kesimpulan satu paragraf
Orca dan Works **bukan produk sekelas**. Orca adalah *agent dev environment*: aplikasi Electron untuk menjalankan banyak **CLI agent pihak ketiga** (Claude Code, Codex, Cursor, Gemini, OpenCode, dan 40-an lainnya) berdampingan, masing-masing di git worktree sendiri, dengan terminal, editor, diff, browser, dan kontrol jarak jauh. Orca **tidak punya otak agent sendiri**. Works adalah **agent pribadi** dengan loop agent, provider, memori, skill, dan persetujuan sendiri untuk satu pengguna, bukan pengelola agent lain. Tumpang tindihnya kecil; nilai terbesar untuk Works ada pada **pola operasional** Orca (status agent, notifikasi, aplikasi mobile/remote, CLI yang bisa dipakai agent, hibernasi, pelacak kuota), bukan pada fitur inti.

## 2. Peta Orca (apa yang ada di sana)
| Area | Isi | Bukti |
|---|---|---|
| Orkestrasi | Banyak agent paralel, tiap agent satu worktree git; "race" tiga agent pada tugas sama lalu pilih pemenang; koordinator/pekerja dengan pesan berutas, ask/reply, DAG tugas, decision gate | README, `skills/orchestration`, recipe `parallel-agents` |
| Agent yang didukung | ±45 CLI agent, "apa pun yang jalan di terminal"; deteksi versi, trust workspace, preset trust, hook status per vendor | README, `src/main/<vendor>/`, `agent-hook-listener` (puluhan test) |
| Status agent | Hook terkelola melaporkan working/waiting/done ke UI; feed "Agents" lintas worktree; notifikasi sistem + badge belum dibaca; turn-idle verdict | docs `activity`, `hooks-memory`, `notifications` |
| Terminal | Ghostty-class, WebGL, split tak terbatas, scrollback bertahan lewat restart, daemon PTY | README, `src/main/daemon`, `pty`, `ghostty` |
| Sesi | Riwayat sesi dari transkrip on-disk tiap CLI, resume, lanjutkan di chat atau terminal, "Chat UI" terstruktur (eksperimental), hibernasi agent idle | docs `session-history`, `native-chat`, `hibernation` |
| Kode & review | Editor (VS Code-class) dengan autosave, file explorer, pratinjau Markdown/PDF/gambar, diff + **anotasi diff yang dikirim balik ke agent**, GitHub/GitLab/Bitbucket/Gitea/Azure DevOps/Linear/Jira native | README, `src/main/github`, `linear`, `jira` |
| Browser | Chromium tertanam, **Design Mode** (klik elemen -> HTML, CSS, screenshot masuk prompt), otomasi browser lewat CLI (`snapshot`, `click`, `fill`) | README, `src/main/browser` |
| Computer use | Biner native per OS (macOS/Linux/Windows) agar agent mengoperasikan aplikasi desktop | `native/computer-use-*`, `skills/computer-use` |
| Jarak jauh | Mode SSH (worktree di mesin jauh), Remote Orca Server (`orca serve`, lewat Tailscale/LAN), WSL, VM ephemeral | docs `ssh`, `remote-servers`, `ways-to-run` |
| Mobile | Aplikasi iOS/Android pendamping (pantau, kirim tindak lanjut, notifikasi push), relay awan (`cloud/`: relay, push, fence-broker) | `mobile/`, `cloud/`, dokumen keamanan relay |
| CLI | `orca` mengendalikan aplikasi: worktree, terminal, browser, automations, orkestrasi; **skill resmi** (`orca-cli`, `orchestration`, `computer-use`, emulator Android/iOS, Linear/Jira) yang diajarkan ke agent | `src/cli`, `skills/` |
| Otomasi | Automations terjadwal dengan fencing pemilik, ringkasan hasil, ruang kerja per run | `src/main/automations` |
| Akun & kuota | Banyak akun Claude/Codex/Cursor/Grok, tukar tanpa login ulang; pembaca penggunaan lokal dan batas laju (jendela 5 jam/harian/mingguan, peringatan 80%) | docs `usage-tracking`, `*-accounts`, `rate-limits` |
| Proyek | `orca.yaml` (skrip setup/arsip, tab bawaan, direktori bersama) dan `.worktreeinclude`; grup proyek multi-repo; folder workspace non-git | docs `orca-yaml` |
| Pencarian | Quick open lintas worktree/berkas/agent/perintah; "AI vault" memindai transkrip agent | docs `quick-open`, `ai-vault*` |
| Platform | macOS/Windows/Linux, WSL, penandatanganan Windows (SignPath), Homebrew/AUR, telemetri dengan opt-out | README |
| Disiplin rekayasa | Aturan eksplisit di `AGENTS.md`: lintas OS, remote, mobile, workspace non-git sebagai "first-class"; UI diuji di jendela tersembunyi lewat CDP | `AGENTS.md` |

## 3. Perbandingan kemampuan

Legenda: ✅ sudah ada di Works · 🟡 sebagian atau terjadwal di PLAN · ❌ belum ada.

### 3.1 Yang sudah ada di Works (sama atau lebih kuat dari Orca)
| Kemampuan | Works | Catatan perbandingan |
|---|---|---|
| Loop agent sendiri + banyak provider/model (Gemini, Groq, Anthropic, kunci pool, `/model`) | ✅ | Orca tidak punya; ia memanggil CLI vendor |
| Memori jangka panjang, `session_search`, curator, belajar sendiri, persona/About me | ✅ (15.4) | Orca hanya membaca `CLAUDE.md`/`AGENTS.md` milik agent; tidak punya memori sendiri |
| Skill + pipeline persetujuan supervisor (gerbang, penilai, versi terhash) | ✅ | Jauh lebih ketat daripada skill Orca yang berupa berkas panduan |
| Persetujuan per tool, blocklist keras, smart approval, rahasia disamarkan, SSRF-safe fetch | ✅ | Orca mengandalkan izin masing-masing CLI plus preset "trust workspace" |
| Subagent, delegasi, jadwal (cron), inbox, notifikasi | ✅ | Setara untuk jadwal; Orca lebih kaya untuk orkestrasi lintas agent |
| MCP klien (stdio/HTTP, OAuth) | ✅ | Orca tidak menonjolkan MCP; ia mengekspos CLI sendiri |
| Telegram + Tailscale untuk akses jarak jauh | ✅ | Pengganti kasar aplikasi mobile Orca (teks saja, lihat 3.2) |
| Pelacak biaya/token/cache per model, kuota belajar | ✅ (15.3) | Works menghitung dari panggilan API sendiri; Orca membaca berkas lokal CLI |
| Checkpoint/rollback berkas, tool berkas/shell, proses latar, edit gambar, web_extract, vision | ✅ (15.1–15.2) | Orca menyerahkannya ke agent masing-masing |
| Auto-update, tray, autostart, backup, retensi, diagnostik | ✅ | Setara |
| Desain konsisten (token, HIG, uji pemindai) | ✅ | Orca punya STYLEGUIDE + lint design-system; setara |

### 3.2 Yang belum ada di Works
| Kemampuan Orca | Status di Works | Relevansi untuk agent pribadi |
|---|---|---|
| Menjalankan agent CLI pihak ketiga paralel di worktree | ❌ | **Rendah**: di luar tujuan Works (agent sendiri). Kecuali pemilik ingin Works memanggil Claude Code/Codex sebagai pekerja |
| Terminal interaktif tertanam (PTY, split) | ❌ (hanya `run_shell` dan proses latar) | Rendah-menengah |
| Editor kode, file explorer, diff + anotasi | ❌ (ada artifact, checkpoint diff, tanpa editor) | Menengah untuk tugas koding |
| Integrasi GitHub/Linear/Jira (PR, issue, papan) | ❌ | Menengah; bisa lewat MCP |
| Mobile app + push + relay | ❌ (Telegram teks) | Tinggi bila pengguna sering jauh dari PC |
| Mode SSH / server jarak jauh penuh | 🟡 (Remote: Telegram, Tailscale; belum UI penuh) | Menengah |
| Design Mode (pilih elemen di browser -> prompt) | ❌ | Rendah-menengah |
| Computer use (kendali aplikasi desktop) | ❌ | Menengah; ada di daftar kesetaraan lain |
| CLI `works` + skill yang mengajarkan agent lain memakai Works | ❌ | Menengah (lihat 4.3) |
| Orkestrasi koordinator/pekerja, DAG, decision gate | 🟡 (subagent paralel; `/goal`, workflow 15.5) | Menengah |
| Hibernasi agent idle | ❌ | Rendah (tidak ada PTY per agent) |
| Banyak akun per vendor + tukar cepat | 🟡 (pool kunci API, bukan akun langganan) | Rendah |
| Feed aktivitas agent lintas konteks | 🟡 (inbox; belum feed per status) | Menengah |
| Quick open lintas entitas | ❌ (Ctrl+K cari percakapan) | Menengah |
| `orca.yaml` / `.worktreeinclude` | ❌ | Rendah |
| Folder workspace multi-repo | ❌ | Rendah |
| Penandatanganan kode Windows, Homebrew/AUR | ❌ (installer belum ditandatangani) | Menengah untuk distribusi publik |
| Telemetri opt-out terdokumentasi | ❌ (tanpa telemetri) | Tidak perlu |

### 3.3 Yang Works punya dan Orca tidak
Agent dengan otak sendiri dan pemilihan model otomatis, memori + belajar sendiri + curator, supervisor/penilai untuk skill dan tool buatan agent, kartu persetujuan dengan hard blocklist, biaya per model, kutipan/gerbang kualitas jawaban, ekspor dokumen, kalkulator terverifikasi, artifact interaktif, reminder, mode incognito, backup/restore, uji kapabilitas terstruktur.

## 4. Yang bisa diadaptasi ke Works (diurutkan nilai/biaya)

Semua usulan tunduk pada aturan Works: UI bahasa Inggris, token desain, persetujuan tetap berlaku, tidak ada eksekusi tanpa kartu, satu pengguna lokal.

### 4.1 Tinggi nilai, biaya wajar
1. **Status agent yang jelas (working / waiting / done) + feed aktivitas.** Orca menjadikan ini tulang punggung UI. Works sudah punya `run_manager` dan inbox; tambahkan status terstruktur per tugas, lencana belum dibaca, dan satu layar "Activity" berurutan menurut status (running di atas). Cocok dengan 15.5-f (`/bg`, delegate async) dan inbox. *Rencana: gabungkan ke 15.5 sebagai irisan kecil.*
2. **Aplikasi/halaman pendamping mobile.** Ide inti Orca: pantau dan tindak lanjuti dari ponsel. Works sudah punya Remote (Tailscale) dan UI web; langkah termurah adalah PWA yang melayani UI yang sama lewat Tailscale dengan token, plus push (ntfy/Web Push) saat tugas selesai atau butuh persetujuan. Hindari membangun relay awan sendiri (Orca membutuhkan `cloud/` + fence-broker; itu beban operasional besar). *Rencana: sub-fase baru setelah 15.6, bergantung keputusan D2/D7 pemilik karena menambah permukaan serangan.*
3. **Pembaca kuota langganan vendor** (jendela 5 jam/mingguan, peringatan 80%). Berlaku bila pemilik memakai Claude/Codex langganan; untuk API key, Works sudah menghitung biaya sendiri (15.3). Tambahan kecil: peringatan anggaran harian di Usage. *Prioritas rendah-menengah.*
4. **CLI `works` + skill resmi.** Orca mengajarkan agent lain mengendalikannya lewat CLI yang versinya cocok dengan biner. Works bisa menawarkan `works ask|task|memory` (token lokal) dan skill "works-cli" agar Claude Code/Codex milik pemilik bisa menitipkan tugas atau membaca memori. Ini juga jalur aman bila Works kelak mengorkestrasi agent lain. *Terkait 15.8-a (Works sebagai server MCP read-only): MCP lebih kecil dan sudah direncanakan; CLI opsional.*

### 4.2 Menengah
5. **Anotasi diff yang dikirim balik ke agent.** Works punya checkpoint diff (15.1-e). Tambahkan komentar per baris pada diff yang menjadi pesan lanjutan ke agent. Murah, memperbaiki loop review untuk tugas koding.
6. **Quick open (Ctrl+K) lintas entitas**: percakapan, memori, skill, tool, pengaturan, perintah. Selaras dengan layar Katalog 15.9-e dan peta Settings.
7. **Hook status & turn-idle verdict yang disatukan** (Orca punya puluhan test hook per vendor): untuk Works cukup menormalkan event run (`started`, `needs_approval`, `done`, `failed`) satu skema untuk inbox, tray, Telegram, dan webhook 15.5-e.
8. **`worktree` untuk tugas koding.** Jalankan tugas yang mengubah kode di git worktree terpisah (aman dan bisa dibuang), dengan skrip setup mirip `orca.yaml`. Memperkuat checkpoint 15.1. Hanya bila pemilik sering memakai Works untuk repo.
9. **Integrasi GitHub/Linear lewat MCP bawaan terkurasi** (daftar server yang disetujui, dengan kartu izin) alih-alih integrasi native seperti Orca. Selaras dengan 15.9 (katalog tools eksternal).
10. **Computer use** terbatas: pola Orca (biner native per OS di belakang tool, izin per aplikasi, selalu kartu) bisa menjadi bagian 15.7 (browser/brankas) atau fase terpisah. Risiko tinggi; wajib tinjauan keamanan pemilik.

### 4.3 Rendah atau sebaiknya dilewati
- Menjalankan puluhan agent CLI paralel, split terminal, editor penuh: itu produk Orca; meniru berarti membangun IDE.
- Hibernasi PTY, daemon PTY, Ghostty/WebGL: tidak relevan tanpa terminal per agent.
- Relay awan dan push terkelola: biaya operasional dan permukaan serangan besar untuk satu pengguna.
- Telemetri produk: tidak sesuai prinsip "tanpa login, lokal".

### 4.4 Disiplin yang layak ditiru dari `AGENTS.md` Orca
- Daftar "first-class" di setiap perubahan: **lintas OS, remote, mobile, workspace non-git**. Works bisa menulis versi sendiri di `docs/PLAN.md` §0.6: *Windows (utama), akses jarak jauh/Telegram, mode incognito, dan folder tanpa git*.
- Pengujian UI Electron di jendela tersembunyi lewat CDP agar tidak mengambil fokus pengguna.
- Larangan nama berkas vague (`helpers`, `utils`); Works sudah cukup konsisten, tinggal dijadikan aturan tertulis.
- Satu implementasi sebelum membuat paralel ("Reuse Before Reimplementing"): Works sudah menerapkan lewat `injection_scan` dan `learning._store`.

## 5. Risiko dan batasan temuan
- Orca berubah harian; fitur "eksperimental" (Chat UI, hibernasi, remote server beta) belum stabil, jangan dijadikan acuan kontrak.
- Penilaian kedalaman memakai dokumen; fitur yang tertulis di README bisa lebih dangkal atau lebih dalam daripada kesan di sini.
- Perbandingan Works memakai status PLAN sampai 15.4 (PR #43 belum dimerge saat laporan ini ditulis); 15.5–15.8 masih rencana.
- Tidak ada kode Orca yang disalin; adaptasi berarti menulis ulang berdasarkan ide, dan lisensi MIT tetap mengizinkan menengok pola.

## 6. Rekomendasi urutan
1. Masukkan **status agent + feed aktivitas** dan **normalisasi event run** ke 15.5 (murah, dipakai semua kanal).
2. Putuskan dengan pemilik soal **pendamping mobile (PWA + push)**; jika ya, jadikan sub-fase tersendiri setelah 15.6 dengan tinjauan keamanan.
3. Tambahkan **anotasi diff** dan **Ctrl+K lintas entitas** sebagai irisan UI kecil setelah 15.9.
4. Pertimbangkan **CLI/skill `works`** setelah 15.8-a (server MCP) terbukti dipakai.
5. Tunda computer use dan worktree sampai ada kebutuhan nyata dari pemilik.
