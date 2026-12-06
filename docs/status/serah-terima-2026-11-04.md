# Serah terima Fase 14b, 2026-11-04
- Status: selesai (ditutup batch hygiene 2026-12-06)

Ditulis saat pemilik memindahkan pekerjaan ke akun Claude lain. Dokumen ini berdiri sendiri: sesi dan memori akun lama mungkin tidak terbaca dari akun baru. Sumber rencana tetap [rencana-14b.md](../design/rencana-14b.md); status berjalan tetap [fase-14b.md](fase-14b.md). Angka di sini benar pada `main` = `3d4de8e`; periksa ulang sebelum dipakai.

## 1. Selesai di sesi ini

**14b.17 adopsi kontrol Works selesai seluruhnya; N14b-21 tertutup.** Di `main` tidak ada lagi `NativeSelect`. Input bawaan hanya tersisa di dalam primitif `ui/checkbox.tsx` dan `ui/file-pick-button.tsx`.

| Irisan | PR | Commit di `main` | Isi |
|---|---|---|---|
| 17a | 232 | dbf86df | Primitif: `Select`/`Combobox` diperluas, `Checkbox`, `DateTimeField`, `TimeField`, `FilePickButton`, `SwitchRow`, helper tes `pickOption` |
| 17d | 235 | 8e29531 | Kontrol di blok chat dan setup. Memperbaiki dua cacat primitif: Esc di popover menghentikan stream, dan daftar `Select` merebut fokus tiap token |
| 17f | 234 | 61f4424 | Uji Electron `PromptDialog` 106/106; fokus kembali ke pemicu diperbaiki |
| 17b | 236 | 053988c | 14 `NativeSelect` dan 9 toggle di Settings. Matriks Electron 272/272 |
| 17c | 238 | 3d6b2da | Knowledge dan Tasks; tanggal dan jam. Electron 138/138 |
| 17e | 237 | 986b6b2 | 17 toggle jadi `SwitchRow`; token baru `switch-on`, `switch-off`. Electron 140/140 |
| 17g | 244 | 3d4de8e | Gerbang `controls-gate.test.tsx`, `raw-buttons.test.tsx`, ESLint, skenario `kontrol-seragam` |
| Status | 242 | 265cf3d | Baris status 17a-17f |

Lainnya di sesi ini:
- PR 229: tindak lanjut audit B4 (frame `learning_update`, N14b-18, N14b-20).
- Audit retroaktif selesai dan dilaporkan: 14b.1, 14b.T, B1, B2, B3, B4, 14b.6 (di `fase-14b-audit-komparasi`).
- Keputusan pemilik: Switch untuk toggle nyala/mati, aturannya di `rencana-14b-17-adopsi-kontrol.md` §2C. Checkbox tetap untuk memilih butir daftar, persetujuan, pengubah kolom isian, dan penanda selesai.
- CI pindah ke `windows-latest` (PR 240, oleh sesi lain). Runner lokal mati.
- 45 worktree lama dan dua worktree berisi installer lama dihapus atas izin pemilik; cabangnya tetap ada. Sisa uji di Temp dibersihkan pemilik; disk C: 6 GB bebas saat diukur.

## 2. Keputusan yang menunggu pemilik

1. **Mulai kelompok tindak lanjut audit secara paralel?** Ditanyakan, belum dijawab. Lihat §4.
2. **Lanjutkan audit retroaktif?** Sisa urutan di §3.
3. **PR 208** (`fase-14b-m-kesesuaian-mockup`): konflik (`DIRTY`), tidak bergerak sejak 2 November, 36 berkas. Lanjutkan atau tutup.
4. **PR 211, 127, 42**: lama dan masih terbuka. PR 127 berhenti menunggu kunci pemilik.
5. **PR 245, 241** (CI, CI hijau) dan **PR 243** (aturan kerja, tanpa CI): belum ditinjau di sesi ini.
6. **PR 233** (N14b-28, CI hijau): menunggu tinjauan.

## 3. Audit retroaktif (gerbang §3.6)

Aturan §3.6 `rencana-14b.md`: sub-fase sesudah 9f baru boleh dikerjakan setelah audit pemilik selesai. Tiap sub-fase: laporan `docs/status/komparasi/<sub-fase>.md`, commit dan push ke cabang audit, kirim ke pemilik, lalu berhenti menunggu koreksi.

- **Sudah ada laporan:** 14b.1, T, B1-B4, 14b.6, 14b.2, 14b.5, 14b.16, 9f.
- **Belum, sesuai urutan:** 14b.qf (#210), 10a (#212), S2-7 (#213), 10b (#214), 10c (#215, #216), 10a-R (#217), 10e (#218), 14b.9 PR 1 dan 9b-2 (#219, #220), 9a (#221), 9c (#222), 9d (#223), 9e (#224).

**Dua cabang audit, keduanya belum masuk `main`:**
- `fase-14b-audit-komparasi` (worktree `wt-14b-b1`): laporan sampai 14b.6.
- `fase-14b-audit-komparasi-2` (worktree `wt-14b-audit-2`): turunan yang lebih baru, sampai 14b.16 dan 9f. Pakai ini sebagai acuan, tetapi koreksi terakhir 14b-6 (hitungan 16 berkas, nomor N14b-35/36) hanya ada di cabang pertama. Satukan keduanya sebelum dibawa ke `main`.

## 4. Peta pekerjaan berikutnya

**Bisa paralel sekarang:**

| Pekerjaan | Keadaan | Bentrok berkas |
|---|---|---|
| N14b-27 `fase-14b-5-rail-boundary` | Rencana di `rencana-14b-5-tindak-lanjut.md`; belum dikerjakan | Belum dicek |
| N14b-29 Globe, Folder, Export | Diputuskan, rencana di dokumen yang sama; belum dikerjakan | Belum dicek |
| 14b.16 lanjut (N14b-30 sampai 34) | Dua commit di `wt-14b-16-lanjut` **belum di-push, tanpa PR**, tertinggal 14 commit dari `main` | `routes/chat.tsx` dengan PR 233 |
| PR 233 | Tinggal ditinjau | `routes/chat.tsx` dengan 14b.16 lanjut |
| Audit retroaktif sisa | Hanya membaca | Tidak ada |

**Jangan bersamaan:** 14b.19 setelah 14b.16 lanjut merge (19b menyentuh `routes/chat.tsx`, `chat-dock.tsx`). 14b.18 (i18n, 84 berkas) paling akhir.

**Setelah gerbang §3.6 dibuka** (diturunkan dari kolom "Butuh" §5, berkasnya belum dicek satu per satu):

| Gelombang | Sub-fase | Syarat |
|---|---|---|
| 1 | 14b.3, 14b.4, 10c PR 2 dan PR 3, 14b.10d (berhenti untuk tinjauan keamanan) | Syarat terpenuhi |
| 2 | 14b.13, 14b.15 | Setelah 14b.4 |
| 3 | 14b.14, 14b.11 | Setelah 14b.13 |
| Berurutan | 14b.12, 14b.7, 14b.8, 14b.R | Masing-masing menunggu yang sebelumnya |

Catatan terbuka lain ada di `fase-14b.md` (audit B3, B4, 14b.2 termasuk N14b-24 sidebar dan N14b-25 ikon SVG).

## 5. Temuan terbuka dari sesi ini

- **N14b-35** (baru, semula salah bernomor N14b-24): tautan dalam teks chat tema gelap berkontras 3,14:1, butuh 4,5:1. Usul: masuk 14b.19.
- **N14b-36** (baru, semula salah bernomor N14b-25): scrollbar global di Electron masih menampilkan tombol panah. Usul: masuk 14b.19.
- **Mode kontras tinggi Switch tidak diukur.** `--accent` gelap `#409cff` dengan bulatan putih mungkin di bawah 3:1.
- **Klik label di Catalog (skenario 17e):** dua kegagalan, sebabnya tidak terkonfirmasi. Lulus setelah koordinat diukur ulang, jadi mungkin hanya tertutupi.
- **Sapuan Electron penuh belum dijalankan untuk 17g**, hanya `kontrol-seragam` 11/11. Skenario itu mengabaikan input berukuran sampai 4 px; `raw-buttons` dan ESLint menjaga dari sisi kode.
- **Batas CI tipis.** Run cloud 11-22 menit, `timeout-minutes` 25. PR 241 mungkin membantu.
- **Backend macet 20 menit di runner lama** tiga kali, di tes berbeda. Tidak terulang di runner cloud, jadi kemungkinan karena runner penuh. Tidak diselidiki lebih lanjut.

## 6. Pelanggaran dan penyimpangan yang perlu diketahui

- **Melanggar D2:** PR 232, 234, 235, 236, 237, 238 di-merge dengan **squash**, padahal `docs/PLAN.md` meminta merge commit. Tidak diperbaiki karena butuh force push. PR 242 dan 244 sudah memakai merge commit. Pakai `gh pr merge --merge`.
- **Penyimpangan dari rencana yang disetujui, dengan sadar:** 17e memakai dua token baru alih-alih "tanpa token baru", karena `bg-accent` ternyata alias `accent-link`. Tercatat di `apple-design.md` §2.1 dan §11.
- **Tes seed backend terlewat di 17d** karena gerbang irisan UI tidak menjalankan suite backend. Bila irisan UI menyentuh `services/`, jalankan suite backend.

## 7. Aturan kerja yang tidak boleh hilang

Aturan lengkap di `CLAUDE.md` dan `docs/PLAN.md`. Yang berasal dari memori akun lama dan mungkin tidak terbawa:

- Jawab dalam Bahasa Indonesia, kecuali teks UI (Inggris, sentence case).
- Main chat Opus effort medium hanya merencanakan, mengorkestrasi, dan membuat rencana penyesuaian. Audit dan implementasi di sesi worktree: Sonnet medium/high, Haiku maksimal medium untuk tugas mekanis. Satu worktree = satu sub-fase kecil. Sesi berhenti di PR.
- Merge hanya dengan izin pemilik dan CI hijau. Berhenti di tiap PR untuk tinjauan. Jangan push ke `main`, jangan force push.
- Rencana perbaikan ditinjau pemilik dulu sebelum dikirim ke worktree.
- Temuan worktree dirangkum di main chat setelah semua worktree selesai, lalu didiskusikan.
- Setelah pekerjaan paralel selesai, hapus worktree yang aman: PR merge atau tanpa commit di luar `main`, bersih, tanpa kerja belum di-push, tanpa sesi berjalan. Selain itu disisakan dan dilaporkan. Worktree berisi artefak yang tidak bisa diambil lagi dengan mudah ditanyakan dulu.
- Tiap phase diuji interaksi di Electron nyata, terang dan gelap, semua keadaan. Tanpa cincin fokus (keputusan pemilik 2026-11-03).
- Kirim notifikasi saat sub-fase selesai atau butuh keputusan.
- Hasil kerja langsung ke repo, bukan scratchpad. Status kerja di `docs/status/`, bukan di memori.
- Jangan sentuh `D:\VSCode\TaskuBuddyWebDevelopment`, jangan pakai Supabase MCP, jangan sentuh DB nyata: jalankan apa pun yang mengimpor backend dengan `WORKS_DATA_DIR` sementara.
- Pemilik sudah mengizinkan agent menerbitkan rilis ke R2 tanpa bertanya lagi.
- Commit: `git -c user.name="RAFI RAHARJA" commit`. Python memakai newline LF.

## 8. Cara kerja dan jebakan yang terbukti

- Backend: `cd services/agent && WORKS_DATA_DIR="$(mktemp -d)" <venv>/python.exe run_offline_tests.py [-k modul]`.
- UI: `cd apps/ui && npm run typecheck && npm run lint && npm test && npm run build`.
- `test-prism-language-map` gagal di worktree bersarang `.claude/worktrees` karena mencari `node_modules` tiga tingkat ke atas. CI hijau; itu masalah lokasi.
- Uji Electron memakai CDP. Zoom dan skala lewat `Emulation.setDeviceMetricsOverride`. `Emulation.setFocusEmulationEnabled` wajib bila ada sesi paralel, karena sesi lain mencuri fokus jendela OS. Harness ada di `apps/desktop/test/`.
- Cabang lama perlu mengambil `main` agar CI berjalan di cloud: `gh pr update-branch <n>`. Menjalankan ulang run lama tetap memakai workflow lama.
- Beberapa PR yang menambah baris di `docs/status/fase-14b.md` pasti konflik. Keluarkan baris itu dari PR dan tulis sekali lewat PR dokumen, seperti PR 242.
- Bila GitHub menolak merge dengan "Head branch was modified" padahal cabang benar, kepala PR tertahan. Tutup lalu buka lagi PR-nya untuk menyegarkan.
- PR yang hanya menyentuh `docs/**` atau `*.md` tidak memicu CI.
- Isi PR memakai `--body-file`; `printf` dengan `%` merusak teks.
- Pengaman izin aplikasi bisa menolak aksi. Jangan cari jalur lain; jelaskan dan biarkan pemilik memutuskan.

## 9. Worktree dan cabang yang tersisa

| Worktree | Keadaan |
|---|---|
| `D:/VSCode/Works-AI-Agent` | Checkout utama, di `fase-21-audit-backend-lanjut` |
| `.claude/worktrees/ci-cache-split`, `ci-runner-switch` | PR 241, 245 |
| `.claude/worktrees/phase-14b-work-sequencing-0190c1` | Bersih; sesi pemilik belum diarsipkan |
| `wt-14b-16-lanjut` | **Dua commit belum di-push** |
| `wt-14b-28` | PR 233 |
| `wt-14b-audit-2`, `wt-14b-b1` | Cabang audit |
| `wt-14b-m`, `wt-14b-rencana` | PR 208, 211 |
| `wt-catatan` | Dua commit 21.7 sudah di-push, tanpa PR, belum di `main` |
| `wt-serah-terima` | Dokumen ini; hapus setelah PR-nya merge |
| `D:/VSCode/Works-aturan-worktree` | PR 243 |
| `D:/VSCode/Works-katalog` | PR 127 |

Sisa kecil: folder kosong `.claude/worktrees/fase-14b-17c-knowledge-tasks-33b5f0` dan `fase-14b-17e-switch-c4bde1`, serta `Works-AI-Agent-Uji/wt-rilis` dan `wt-21-7-9` (0 berkas, sudah lepas dari git, sempat terkunci Windows). Cabang remote `fase-14b-17a` sampai `17g` masih ada dan aman dihapus karena PR-nya sudah merge.

**Memori akun lama yang sudah basi:** "Berhenti setelah 14b.10c" ditulis 2026-11-03. Pemilik sudah mengizinkan audit dan 14b.17 berjalan; koreksi composer tetap ditanyakan kepada pemilik bila belum jelas.
