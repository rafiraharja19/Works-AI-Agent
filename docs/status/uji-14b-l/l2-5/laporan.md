# Laporan 14b-L L2.5: kartu peringatan + DockHint

## Dikerjakan
- `apps/ui/src/components/warning-card.tsx` (baru): `WarningCard` satu komponen, tiga penempatan (`answer` di bawah jawaban, `toast` pil gelap, `banner` strip di atas composer). Nada `warning`/`danger`; teks `text-foreground`, hanya border + ikon berwarna (keputusan L0.4); aksi opsional (offline tanpa tombol); `role` alert/status.
- `chat-stream-status.tsx`: `ChatStreamStatus` kini memakai `WarningCard` (markup/`data-stream-status`/pengumuman sr-only tetap). Tombol Retry seragam (ikon + 12 px).
- `dock-hint.tsx`: tidak diubah. Sudah sesuai mockup 15 (satu pil, hairline, 12 px).
- `warning-card.test.tsx` (baru): 3 tes (answer+aksi, banner tanpa aksi, toast).

## Hasil
- vitest: warning-card, chat-dock, chat-width-gate, question-card: lulus. tsc: bersih. eslint (3 berkas): bersih.

## Belum / tidak dicek
- Tanpa uji Electron dan tanpa render visual (sesuai brief); pemasangan toast/banner/SetupBanner di L6.2/L6.3/L4.2.
- `ChatNotice` (strip offline) belum dialihkan ke `WarningCard` (di luar batas berkas; L6.2/L6.3).
- Visual: perubahan kecil pada kartu cancelled/failed/interrupted (teks `text-callout`, radius `rounded-lg`, Retry 12 px, cancelled kini teks utama bukan merah); belum dilihat di layar.
- K1 di `docs/design/apple-design.md` (strip tunggal DockHint vs kartu) belum diperbarui: berkas di luar batas; usul untuk main chat/L6.
- Saran: `git reset --hard` ditolak sandbox; branch di-fast-forward ke origin/main (tanpa komit sendiri sebelumnya).
