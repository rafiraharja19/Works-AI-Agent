# Status: Fase 25d perbaikan S-1 — SaveMenu di semua tombol unduh (UI)

- Status: selesai (sebelumnya: PR #812 terbuka (menunggu CI `ci-ok`; izin merge pemilik diberikan 2026-12-01 bila CI hijau dan tanpa perubahan design); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-12-01 (worker Orca Works UI, Antigravity)
- Branch / worktree: `fix-25d-s1` di `D:\Works-AI-Agent\fix-25d-s1`
- Rujukan: `docs/status/audit-fase-25d.md` (temuan S-1), `docs/status/fase-25d-6.md`, `docs/design/works-design.md` §13.

## Selesai
- `apps/ui/src/lib/files/use-save-file.ts` & `apps/ui/src/components/files/save-menu.tsx`: `useSaveFile().save` mengembalikan `Promise<boolean>` (`true` saat `result.ok`) dan `SaveMenu` / `SaveMenuItems` mendukung `onSaved?: () => void` tanpa menyalin logika 25d.6.
- `apps/ui/src/components/chat-artifact-image.tsx`: mengganti `<a download>` dengan `<SaveMenu>` bersama; `data:` URL didecode langsung ke `Blob` (`dataUrlToBlob`) agar tidak terhalang CSP `connect-src` Electron, sementara URL lain tetap via `fetch`.
- `apps/ui/src/components/chat-export-dialog.tsx` & `apps/ui/src/lib/chat-export.ts`: menambah helper `exportConversationFilename` dan membungkus tombol unduh Markdown/HTML di `ChatExportDialog` dengan `<SaveMenu>` (`onSaved={() => onOpenChange(false)}`); jalur PDF desktop tetap via IPC `exportPdf`.
- `apps/ui/src/components/inspector/files-card.tsx`: mengganti aksi `save(..., "local")` di baris berkas unggahan `FilesCard` dengan `<SaveMenuItems>` bersama di dalam menu baris (`Download`, `Save to Google Drive`, `Change destination folder…`, pemisah, `Jump to message`).
- Tanpa Drive terkonfigurasi, ketiga tempat langsung mengunduh lokal seperti perilaku lama. Toast sukses (`Open`) dan galat (`Retry`) memakai mekanisme 25d.6 (`notify.action`); tidak ada token di renderer.

## Bukti
- Vitest terarah: `save-menu.test.tsx`, `chat-media-blocks.test.tsx`, `chat-export-dialog.test.tsx`, `conversation-menu.test.tsx`, `session-cards-5e.test.tsx` (38/38 lulus), plus folder `src/components/files`, `src/components/inspector`, `src/lib` (`--maxWorkers=2`) lulus. `typecheck` bersih, ESLint 0 galat.
- Electron nyata, satu sesi, tiga tema (`light`, `dark`, `tasku-light`), `1280x800`, respons Google & berkas unggahan disimulasikan (nilai samaran, tanpa kunci/token/ID klien): **25/25 cek lulus**, 9 tangkapan layar + `report.json` di `docs/status/komparasi/bukti/fase-25d-fix-s1/`:
  - Kartu Files (`FilesCard`): `files-card-menu-{light,dark,tasku-light}-1280.png` + toast sukses `Open`.
  - Artefak gambar (`ChatArtifactImage`): `artifact-image-menu-{light,dark,tasku-light}-1280.png` + toast sukses `Open`.
  - Dialog ekspor chat (`ChatExportDialog`): `chat-export-menu-{light,dark,tasku-light}-1280.png` + toast sukses `Open` dan dialog tertutup otomatis.
- Checklist `docs/design/works-design.md` §13: hanya token CSS (tanpa warna hex baru), tiga tema diverifikasi, ikon yang ada, sentence case bahasa Inggris.
