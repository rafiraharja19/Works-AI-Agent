# 11.1m Beda Kecil sisa ikut mockup

- Tanggal: 2026-11-13. Dasar: `origin/main` 4e0cb4ee. Brief: [p11-1m-beda-kecil.md](../../penugasan/p11-1m-beda-kecil.md). Mockup `docs/design/mockup-14b.html` tidak diubah.
- Alat: `npm run gerbang:mockup` (Electron nyata, `WORKS_DATA_DIR` sementara). Sapuan akhir: `kartu-inline`, `inbox`, `activity-stream`, `sidebar`, `sidebar-kanal`, `sources`, `settings`; `--state all`, 1280/1712, terang+gelap. Mentah di `D:/Temp/p11m/final` (di luar repo).
- Hasil: **galat konsol 0** di semua 7 seksi (`console.json` `[]`), tanpa crash.
- PNG berdampingan (kiri mockup, kanan Works) di folder ini: 11 berkas `<seksi>-<keadaan>-<tema>-<lebar>-berdampingan.png`.

## Beda → perubahan → bukti

| Beda | Perubahan | Bukti |
|---|---|---|
| T1 toast Settings | `apps/ui/src/routes/__root.tsx`: `Toaster` `bottom-center`, pil `bg-foreground`/`text-background`, ikon centang, tanpa tombol tutup dan warna kaya (`--fill-primary`/`--on-primary` mockup). Berlaku untuk semua toast, termasuk galat berkode | `settings-notif-tersimpan-light-1280` |
| T5 kartu Settings | selisih padding vertikal terukur sekitar 1 px (tinggi baris 58 px sama). Beda nyata = warna kartu: `PaneCard` kini `bg-background` (putih; gelap sama dengan latar), bukan abu | `settings-appearance-awal-light/dark-1280`, `settings-appearance-font-salah-light-1280` |
| ST6 latar modal | **nyata**, bukan artefak foto. `settings.tsx`: modal `bg-surface-2` (abu #e5e5ea) menjadi `bg-background`; item nav aktif juga `bg-background`. Jebakan penamaan: `surface-2` mockup = `background` Works (apple-design §2.6) | foto yang sama |
| SB5 label nav | `app-sidebar.tsx`: label `text-foreground`, ikon tetap `text-muted-foreground`, hover `bg-surface-2`. Bilah filter kanal: berjarak 18 px dari tepi kanan (tidak menyentuh), label "Email" berinset 2 px sama dengan mockup; tidak diubah | `sidebar-kanal-all-dark-1712` |
| SR4 Environment | `environment-card.tsx`: ringkasan model (`summary`) di header kartu (id model apa adanya, mis. "Auto"; tidak ada pemformat nama tampil). Tes `session-cards.test.tsx` menyesuaikan (2 kemunculan). Kartu Changes (`ChatFileChanges`) dan Background tasks sudah ada di UI; tidak tampil di seed gerbang karena tanpa data | `sources-latest-light-1280` |
| N3 judul Inbox | `services/agent/routers/inbox.py`: "Question in: X" → "Chat is waiting for you: X"; "Skill: X" → "Supervisor suggests a new skill: X". Hanya teks judul, bentuk API tetap. `test_inbox.py` menyesuaikan. Tidak diubah (data/keputusan lain): judul izin job ("Scheduled job needs approval: …" vs mockup "…wants to write outside its permissions"), "MCP server" vs "New tool waiting", tombol "Add to job permissions" (job seed tanpa amplop), ikon Updates | `inbox-done-light-1280`, `inbox-updates-dark-1280` |
| SB3 folder/Git | gerbang: `folder-b`/`folder-b-hover` membuka kartu Environment dulu (tertutup bawaan sejak 11.1i). Setelah dibuka baris model, folder, branch, "Connect GitHub", Remote control tampil. Perbaikan nyata: nama folder `shrink-0 max-w-[60%]` supaya tidak terpotong jadi "d…" (path yang menyusut) | `sidebar-folder-b-hover-light-1280` |
| G6 gerbang | `gerbang-mockup.mjs`: opsi `skipTop` (selector toolbar); foto Works `kartu-inline` dimulai di bawah toolbar, jadi pemotongan tengah `cropW` 800 tidak memenggal judul (mockup tanpa toolbar) | `kartu-inline-approval-light-1712` |
| G7 gerbang | `inbox`: `done` = mockup klik `.item.dec .act`, Works klik "Allow once" (lencana Done); `updates` = mockup menggulir `.sec` Updates (langkah `js:` baru di skrip). `activity-stream`: sisi mockup ternyata sudah berbeda tiap keadaan (5 PNG berbeda); pengamatan 11.1k keliru. Sisa: Works `done` dan `stop` identik (percakapan seed sama) dan Works `updates` = `awal` (satu baris Updates, tanpa gulir) | `inbox-done-light-1280`, `activity-stream-wait-light-1280` |

## Catatan

- Konflik mockup: `sidebar` (240 px) menampilkan label nav abu, `sidebar-kanal` (280 px) hitam; mengikuti `sidebar-kanal` (sama dengan keputusan 11.1f). Judul Recents di mockup juga terang sedangkan Works abu; di luar brief, tidak diubah.
- Keputusan sengaja tidak disentuh: sidebar 280 px, "Manual", "Approve and run" hitam, K3, baris ringkas, tombol tutup + "Ctrl K", rail ikut `sources`, "Not now" lokal.
- Gerbang `settings`: pengaturan Appearance bertahan antar keadaan (foto akhir bisa memuat Large/Wide/Reduced sisa keadaan sebelumnya); bawaan gerbang, tidak diubah.
- Seed `inbox` pada sapuan ini memberi urutan kartu berbeda dari mockup (data).

## Uji

- `run_offline_tests.py`: 5061 tes, OK (skipped=8).
- UI: `npm run typecheck` dan `npm run lint` 0 galat; `vitest run` penuh sebelum perbaikan token 1339 lulus dan 1 gagal (`design-tokens.test.ts`, `bg-secondary` di `app-sidebar.tsx`), sudah diperbaiki dan tes itu lulus lagi bersama tes app-sidebar; suite penuh tidak dijalankan ulang.

## Cara mengulang

```bash
cd apps/desktop
npm run gerbang:mockup -- --section <id> --state all --widths 1280,1712 --themes light,dark --out D:/Temp/p11m/final/<id>
```
