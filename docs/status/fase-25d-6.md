# Status: Fase 25d.6 Save to Google Drive di semua download (UI)

- Status: siap merge (PR #802, CI `ci-ok` hijau; merge menunggu izin pemilik)
- Diperbarui: 2026-11-28 (worker Orca spec 25d.6)
- Branch / worktree: `fase-25d-6-save-menu` di `D:\Works-AI-Agent\fase-25d-6-save-menu`
- Rujukan: 25d.5 (`docs/status/fase-25d-5.md`), `docs/design/works-design.md`.

## Selesai
- `components/files/save-menu.tsx`: satu pintu bersama. `SaveMenu` (pembungkus tombol) dan `SaveMenuItems` (item di dalam menu mana pun). Tanpa Drive terkonfigurasi: tombol langsung mengunduh, perilaku lama tidak berubah. Dengan Drive: Download, Save to Google Drive (subteks = folder tujuan, bawaan "My Drive"), pemisah, Change destination folder…. Varian berlabel (mis. PDF) menjadi submenu.
- `lib/files/use-save-file.ts`: toast sukses "Saved to Google Drive › {folder}: {name}" dengan aksi Open; galat dengan aksi Retry; `changeFolder` memakai Picker 25d.5 lalu `PUT /api/google/drive/folder` dan menyegarkan status Google bersama. Tanpa token di renderer; unggahan lewat proxy backend.
- `lib/notify.ts`: `notify.action` (toast dengan satu aksi).
- Pemanggil `downloadBlob` langsung dipindah ke pintu itu: code block (menu ⋮, tombol Download, Download all zip), artefak dokumen (Markdown/PDF/Word), panel pratinjau file (tombol unduh, pratinjau Office, Export artefak).

## Bukti
- Vitest: `save-menu.test.tsx` (tanpa Drive, dengan Drive, toast Open, Retry, ganti folder) dan satu tes Drive per pemanggil (`chat-code-block`, `chat-artifact-document`, `chat-file-preview-panel`); dua tes lama diarahkan ke `localSink.save`. `tsc` bersih, ESLint 0 galat.
- Electron nyata, tiga tema (light, dark, tasku-light), 1280x800, skrip `apps/desktop/test/25d-6-save-menu-interaksi.mjs`, 13 cek lulus, hasil di `docs/status/komparasi/bukti/fase-25d-6/` (menu ⋮ dengan subteks folder, toast Open). Respons Google disimulasikan dengan nilai samaran; tidak ada kunci, token, atau ID klien di gambar atau localStorage.

## Batas
- Belum tercakup: kartu file, artefak gambar/diagram/tabel, aksi chat lain yang tidak memanggil `downloadBlob` langsung.
- Spinner export artefak dokumen dihapus; tombol dinonaktifkan selama `busy`.
- Dialog Picker (browser sistem) tidak ditangkap; alurnya dibuktikan di 25d.5.
- Tidak menyentuh backend, workflow, rilis, atau komposer.
