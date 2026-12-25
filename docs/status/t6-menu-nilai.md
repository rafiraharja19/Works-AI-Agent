# T6 sesi 1 dari 2: menu pilihan nilai di Settings

Branch `t6-menu-nilai` (dari `main` 1b50e7d0). Acuan: `docs/design/audit-navigasi-halaman.md` §7 baris T6.

## Selesai

| Berkas (`components/settings/`) | Pemilih yang menjadi menu |
|---|---|
| `appearance-section.tsx` | Theme (ikon tema aktif di sebelah menu), Interface text size, Transcript text size, Transcript width, Card size, Motion |
| `chat-section.tsx` | Tool activity, Answer length |
| `approvals-section.tsx` | Rule action, Rule applies to |
| `browser-section.tsx` | Browser to use, Open links in |
| `external-agents-section.tsx` | Coding rules |
| `learning-card.tsx` | Learning level |
| `progress-updates.tsx` | Progress updates (Telegram dan WhatsApp) |
| `providers-section.tsx` | Price source |
| `usage-section.tsx` | Compression preview, Period, Group by |
| `access-section.tsx` | Filter servers by status (hanya kontrolnya; PR #1124 juga menyentuh berkas ini) |

Nilai, label, urutan, dan penyimpanan tetap. Keterangan pilihan aktif tetap di baris atau di bawah kartu seperti sebelumnya. Memilih nilai yang sama tidak memanggil penyimpanan.

Kartu pilihan bergambar atau berbaris (mis. quick add provider, ikon subagent, tema kode) tidak diubah.

## Sesi 2: pemilih di luar Settings

Menjadi menu: skenario kalkulator, tampilan Markdown (pratinjau berkas), kategori kartu aksi, cakupan "Where" di aturan izin, Answer style dan Coding rules di dashboard gaya. Compare versions bersusun tanpa tab. `SegmentedControl` tinggal garis bawah; tes gagal bila berkas selain `sidebar-recents.tsx` mengimpornya.

Diperiksa (`tablist`, `radiogroup`, `aria-pressed`) dan tidak diubah:

| Tempat | Alasan |
|---|---|
| Tab lembar Excel, pemilih kanal Recents | keputusan pemilik |
| Bilah tab workspace, judul side chat | tab sungguhan, bukan pemilih nilai |
| `provider-quick-add`, template foto `avatar-picker` | kartu/daftar pilihan bergambar |
| Warna avatar (`create-bot-modal`, `create-team-modal`, `team-section`), `subagent-icon-picker` | contoh warna dan ikon; menu menghilangkan pratinjau |
| Chip variabel `chat-calc`, jawaban kuis dan kartu pertanyaan | chip pembuka penyunting dan jawaban, bukan setelan |
| Alat gambar `side-chat-draw` | bilah alat berikon |

## Skrip Electron yang menyebut `radio`

- **Dijalankan CI** (`scripts/test-all.mjs desktop`: unit `*.test.mjs` dan lima skrip interaksi): tidak ada yang mencari radio, jadi tidak ada yang diubah.
- **Manual** (sesi 3, 68 berkas, sebagian radio-nya sah: kartu pertanyaan, kanal Recents): `22-2d-sheet-provider-interaksi`, `22-2r-models-keys-interaksi`, `22-3b-coding-rules-interaksi`, `22-3c-terse-interaksi`, `22-sa-1-interaksi`, `22-sa-2-interaksi`, `22u-knowledge-interaksi`, `25-10-style-dashboard-interaksi`, `25-2-quit-server-bertahan`, `25-2-server-lokal-interaksi`, `25-4-model-catalog-interaksi`, `25-8-katalog-ollama-interaksi`, `25b-10-kalkulator-interaksi`, `25b-18-token-interaksi`, `25b-8-kartu-aksi-interaksi`, `25c-2-fokus-tanpa-cahaya-interaksi`, `25c-4-pratinjau-tengah-interaksi`, `25d-1-dropdown-interaksi`, `25d-5a-google-settings-interaksi`, `26-4-edit-rule-interaksi`, `29-2-kontrol-pilihan-interaksi`, `30-5b-logo-cakupan-interaksi`, `30-9d-interaksi`, `34-18e-tema-pratinjau-interaksi`, `35-8b-templates-interaksi`, `36-0f-pemilih-kanal-interaksi`, `adopsi-17c-interaksi`, `biaya-tool-interaksi`, `desain-e2-interaksi`, `dropdown-teams-bots-interaksi`, `fase-34-15-uji-live-d`, `fase-34-17b-browser-cuplikan-beku-interaksi`, `fase-34-7-browser-new-tab-interaksi`, `fase-34-7d-browser-toolbar-menu-interaksi`, `fase-34-8-browser-link-target-interaksi`, `fase-34-9c-browser-mode-tab-interaksi`, `fix-settings-sidebar-header-interaksi`, `full-access-31d2-interaksi`, `g1-22-3a-answer-length-interaksi`, `kontrol-chat-interaksi`, `l3-1-pemilih-ikon-interaksi`, `l3-12-pembuat-aturan-interaksi`, `l3-15b-export-pdf-interaksi`, `l3-4-tool-activity-interaksi`, `l3-6-daftar-mcp-interaksi`, `l3-7c-cari-tasks-interaksi`, `l4-4a-skills-tools-interaksi`, `l4-4b-catalog-waiting-interaksi`, `l4-6-knowledge-interaksi`, `l4-7a-tasks-activity-interaksi`, `navigasi-teams-bots-interaksi`, `p11-2d-kartu-interaksi`, `p11-2f-kartu-interaksi`, `p11-2r-tombol-redup-interaksi`, `p11-2t0-fondasi-interaksi`, `p11-2t1-tasks-interaksi`, `p27-tasku-light-interaksi`, `p5-4-filter-interaksi`, `p7-2-kartu-interaksi`, `p9-9b-permukaan-interaksi`, `revisi-3c-a-filter-interaksi`, `revisi-3c-b-interaksi`, `t2-memory-interaksi`, `t5-subagents-interaksi`, `telegram-progres-interaksi`, `u-sidebar-chip`, `u0-manual-interaksi`, `whatsapp-progres-interaksi`.

## Sisa (sesi 3)

- Sesuaikan skrip manual di atas yang menyentuh pemilih yang kini menu.
- Screenshot terang dan gelap (1280 dan 720), persetujuan pemilik.

## Sesi 3: serah terima (2026-12-25, berhenti di batas 2 compact)

Selesai:
- Skrip `apps/desktop/test/t6-menu-nilai-interaksi.mjs`: `failed: 0`, 0 galat konsol. Jalankan `node test/t6-menu-nilai-interaksi.mjs <outdir>` dari `apps/desktop`.
- Lembar gambar `t6-settings.png` dan `t6-lainnya.png` di `C:/Users/user/AppData/Roaming/orca/chat-scratch/6adf9154cf29f5f6aac5c6881b928ada/`. Menu dan label tidak terpotong, tidak ada segmen tersisa. Persetujuan pemilik belum ada.
- 22 skrip manual disesuaikan ke menu (pembantu `test/select.mjs`); semuanya lolos `node --check`.

Hasil lima skrip perwakilan:

| Skrip | Hasil |
|---|---|
| `p27-tasku-light` | lolos (0 gagal dari 25) |
| `25b-8-kartu-aksi` | 55 OK, 0 GAGAL; exit 1 karena `EPERM` saat `mockup-ukur.mjs:53` menghapus profil sementara |
| `telegram-progres` | GAGAL, 14/20 (dua kali jalan). Belum didiagnosis |
| `22-3c-terse` | GAGAL dua kali sebelum menyentuh pemilih: `halaman app://works tidak ditemukan` (halaman masih splash) |
| `25-10-style-dashboard` | GAGAL 2/5: chip `[data-style-chip]` tidak tampil pada light 720, sebelum pemilih yang diubah. Belum dibuktikan sudah gagal sebelum T6 |

Belum dijalankan (diubah saja): `22-3b-coding-rules`, `g1-22-3a-answer-length`, `25-4-model-catalog`, `kontrol-chat`, `25c-4-pratinjau-tengah`, `25b-10-kalkulator`, `fase-34-8-browser-link-target`, `fase-34-9c-browser-mode-tab`, `30-9d`, `l3-12-pembuat-aturan`, `26-4-edit-rule`, `l3-4-tool-activity`, `l3-6-daftar-mcp`, `whatsapp-progres`, `u0-manual`, `biaya-tool`, `p11-2r-tombol-redup`.

Pengamatan:
- Compare versions masih berdampingan pada 720; bersusun baru di bawah 640 px (diambil gambar 600 px).
- Menu Price source hanya berisi `Manual` pada data seed.
- Filter status akses rata kiri di bawah kolom cari (posisi lama).
- Cek `segClipped` di `p11-2d`/`p11-2f` mencari radio, jadi kini lolos tanpa memeriksa apa pun.

Sisa:
1. Diagnosis `telegram-progres` (periksa `menu`/`choose`/`level` yang ditambal), lalu jalankan `whatsapp-progres`.
2. Cari sebab `22-3c-terse` dan `25-10` (bandingkan dengan `origin/main`).
3. Merge `origin/main` (tertinggal 3 commit, `mergeable`), pastikan `ci-ok` hijau pada SHA terakhir. JANGAN merge PR #1134.

## Sesi 4 (2026-12-25): satu ikon, diagnosis skrip, CI

- Semua `Select`, `Combobox`, dan pemilih font memakai `ChevronDown`; prop `selectorIcon` dihapus. Tes ikon merah sebelum perbaikan, lalu hijau.
- Skrip T6 `failed: 0`. Lembar gambar baru `t6-settings.png` dan `t6-lainnya.png` di `C:/Users/user/AppData/Roaming/orca/chat-scratch/027e590f20c31fd60f52dcfc2bccf18d/`. Persetujuan pemilik belum ada.
- `telegram-progres` dan `whatsapp-progres`: bukan cacat `progress-updates.tsx`. Sebabnya muat pertama backend diam ±40 dtk (`/health` dan `/api/*` tertahan, di mesin sesak) dan skrip mengecek nilai sebelum simpan selesai. Skrip kini menunggu `/health` dan nilai tersimpan: 20/20 keduanya.
- `22-3c-terse`: 60/60 pada run terakhir (build T6). T6 bukan penyebab kegagalan sebelumnya (tidak stabil saat mesin sesak).
- `25-10-style-dashboard`: build dan skrip `merge-base` (`origin/main` 989c8c9b) gagal sama, 2/5 pada chip `[data-style-chip]` light 720. Bukan T6; tidak diperbaiki.
- Di luar cakupan, untuk dicatat: backend diam ±40 dtk sesudah start; `electron.kill()` di skrip manual meninggalkan proses `electron.exe`.
- Sisa: persetujuan tangkapan layar oleh pemilik, lalu merge.
