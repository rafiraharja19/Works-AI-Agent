# Perbaikan pasca-audit demo 14b (P0–P11)
- Status: berjalan
- Diperbarui: 2026-11-06 (main chat, Opus; amandemen A1–A6)
- Branch / worktree: satu branch per sub-phase `fase-14b-<id>-<slug>` dari `origin/main`; P0.1 = `fase-14b-p0-1-dokumen` di `D:\VSCode\Works-p0-1-dokumen`
- Langkah terakhir selesai: rencana disetujui pemilik 2026-11-06
- Langkah berikutnya: P0.1 merge; lalu 0.2 (mockup kartu), 1.1 (tes ke CI), 2.1 (hapus chip frontend), 3.1 (migrasi folder kerja) paralel
- Menunggu: tidak ada
- Rencana disetujui: [docs/design/rencana-perbaikan-pasca-audit-14b.md](../design/rencana-perbaikan-pasca-audit-14b.md)
- Bahan: 11 foto + revisi pemilik (nomor N = foto N), audit A/B/C di rencana
- Aturan khusus alur: merge sendiri setelah CI hijau + gerbang sub-phase (K15, `gh pr merge --merge`); tanya pemilik untuk tiap keputusan visual yang tidak diatur mockup; DB nyata tidak disentuh

## Tabel sub-phase
Status: ☐ belum · ◐ berjalan · ☑ merge · ⏸ menunggu pemilik. Kolom "Beda tersisa" diisi dari gerbang 1.2.

| Id | Judul | Status | PR | Commit merge | Uji | Beda tersisa |
|---|---|---|---|---|---|---|
| 0.1 | Dokumen dasar | ◐ | | | | |
| 0.2 | Mockup kartu pertanyaan/izin | ⏸ | #293 | | docs/status/uji-14b/p0-2/ | menunggu persetujuan pemilik atas tampilan; keputusan pemilik: header Approval tetap 13px abu-abu (bukan 15/500); kode tampil seperti editor (nomor baris, tanpa garis antar baris), warna syntax per token, keadaan Approval (file edit) dengan diff merah/hijau |
| 0.3 | Mockup toolbar, menu ⋯, Environment | 🔍 menunggu persetujuan pemilik | PR terbuka (branch `fase-14b-p0-3-mockup-shell`) | | 16 keadaan × terang/gelap di `docs/status/uji-14b/p0-3/` | Baris Git digambar 2 baris (branch+pill+PR/CI; owner/repo di bawahnya) karena rail hanya 258px; keadaan "tanpa folder kerja" belum digambar (rencana diam) |
| 0.4 | Mockup Appearance + Notifications | ☐ | | | | |
| 0.5 | Lembar spesifikasi mockup | ☐ | | | | |
| 1.1 | Tes interaksi ke CI | ☑ | [#296](https://github.com/rafiraharja19/Works-AI-Agent/pull/296) | e23d337 | CI ui-desktop SUCCESS: activity-interaksi 94/94, chat-16-lanjut 20/20; durasi tambahan ±12 menit (activity) + ±40 dtk (chat-16) per run PR | — |
| 1.2 | Gerbang kesesuaian mockup | ◐ (menunggu merge) | [#302](https://github.com/rafiraharja19/Works-AI-Agent/pull/302) | | `kartu-inline` (choice, approval) dan `sidebar-kanal` (all, whatsapp) jalan, terang+gelap, 1280/1712: docs/status/uji-14b/p1-2/ | Works sidebar belum punya grup/filter kanal (seed tanpa multi-kanal, 1.3); Works Answered/Expired/Cancelled belum ada (1.3); mockup dirender via Chrome/Edge headless + CDP, bukan Playwright (tidak terpasang) |
| 1.3 | Seed demo | ☐ | | | | |
| 2.1 | Hapus chip + Reading mode (frontend) | ☑ (menunggu merge) | #294 | | tsc bersih; vitest 1002 lulus; 1 gagal test-prism-language-map (modul Prism, tidak terkait) | event SSE chip diabaikan; tipe/SSE/store dibersihkan di 2.2 |
| 2.2 | Hapus chip (backend) | ☑ (menunggu merge) | | | tes offline backend, tsc bersih, vitest 149 berkas/1004 lulus | `follow_up_chips.py` dan SSE `follow_ups` dihapus; ekor store tinggal satu timer 20 dtk untuk explain_notes/learning_update; teks prompt "follow-up chips" diganti |
| 2.3 | Hapus ikon ↵ | ☑ | [#301](https://github.com/rafiraharja19/Works-AI-Agent/pull/301) | | vitest composer-layout 8/8; vitest penuh 997 lulus, 7 gagal: 1 pra-ada (test-prism-language-map), 6 flaky di beban penuh yang lulus saat dijalankan ulang terpisah; composer-interaksi 52/52 (Electron); typecheck + lint 0 error | ikon dan `pr-7` dihapus; tes audit-14b-a-composer.mjs diperbarui tapi belum dijalankan (tidak masuk gerbang 2.3) |
| 2.4 | Mode di Environment | ☑ (menunggu merge) | [#300](https://github.com/rafiraharja19/Works-AI-Agent/pull/300) | | tsc bersih; vitest 1003 lulus; 1 gagal test-prism-language-map (sama dengan 2.1, tidak terkait) | kartu Environment hanya Model; sumber mode tunggal ["work-mode"] |
| 2.5 | Scroll jawaban terakhir | ☑ (menunggu merge) | #299 | | tsc bersih; vitest turn-spacer 4/4 (sisa gulir ≤1px, tanpa lompatan) | uji Electron nyata (terang+gelap, seed sementara) 30/30: docs/status/uji-14b/p2-5/ |
| 2.6 | Lebar sidebar | ☑ (menunggu merge) | #299 (cabang sama dengan 2.5) | | tsc bersih; vitest chat-viewport 2/2: 1488→medium, 1712→wide + Electron nyata: sidebar 240 px, 1488→medium, 1712→wide (30/30 bersama 2.5) | — |
| 3.1 | Migrasi folder kerja (0070) | ☑ | [#295](https://github.com/rafiraharja19/Works-AI-Agent/pull/295) | 9fe2a18a | tes baru + suite hijau | |
| 3.2 | Aturan izin folder kerja | ◐ (PR menyusul) | | | tes matriks `test_work_folder_permissions_3_2.py` 13 kasus + suite offline | `inside_allowed` ikut menghitung folder kerja (Auto tanpa kartu di sana); `.env`/berkas rahasia di folder kerja tetap ditolak |
| 3.3 | cwd tool dari folder kerja | ☐ | | | | |
| 3.4 | Migrasi chapters (0071) | ☐ | | | | |
| 3.5 | Info Git | ☐ | | | | |
| 3.6 | Ganti branch/worktree | ☐ | | | | |
| 3.7 | GitHub connector + status PR | ☐ | | | | |
| 3.8 | API memunculkan browser | ☐ | | | | |
| 3.9 | IPC folder/terminal/pilih folder | ☐ | | | | |
| 4.1–4.8 | Token dan komponen dasar (4.7, 4.8 dari amandemen) | ☐ | | | | |
| 5.1–5.8 | Shell | ☐ | | | | |
| 6.1–6.6 | Isi rail | ☐ | | | | |
| 7.1–7.11 | Kolom chat | ☐ | | | | |
| 8.1–8.5 | Settings + Inbox | ☐ | | | | |
| 9.0–9.n | Appearance + Notifications (14b.21) | ☐ | | | | |
| 10.1–10.8 | Backlog non-UI | ☐ | | | | |
| 11.1–11.3 | Gerbang akhir | ☐ | | | | |

## Catatan
- Keputusan pemilik K1–K17 ada di rencana. Kata per kata yang penting:
  - Folder kerja: "Buat Tombol Folder bisa memilih di Area Disk C dan D. Sehingga environtment bisa dipindah-pindah. Bisa mengakses diluar folder environtment juga, tetapi meminta izin. Mode auto tidak perlu meminta izin untuk melakukan aksi didalam folder environtment". Lalu: semua drive lokal; Allow once + for this chat; folder kerja + folder izin = dalam.
  - Environment: "Buat agar kartu environtment dapat menampilkan Branch atau keterangan worktree git hub. Sehingga nantinya chat bisa mengerjakan tugas github dan terhubung dengan MCP Github."
  - Susunan rencana: "semua phase dan sub phase cukup kecil untuk dikerjakan sonnet medium/high … dikerjakan urut dari dasar sampai ke permukaan … jika perubahan menyangkut UI, bisa diberikan acuan visual … Jika menyangkut backend berikan acuan logika berfikir".
- P0.1 juga menyalin `rencana-audit-14b-paralel.md` dan `rencana-demo-semua.md` dari branch `claude/fase-14b-works-lanjutan-15334e` ke main, supaya rujukan di `audit-14b-{a,b,c}.md` valid.
- Amandemen A1–A6 (2026-11-06, bersama [rencana-14b-lanjutan.md](../design/rencana-14b-lanjutan.md)): fokus/tekan ikut mockup di 4.1, 4.7 motion, 4.8 skala z + composer-muted, 3.9 = PathPicker 14b.14a, 7.11 menu tata letak side chat tetap.
