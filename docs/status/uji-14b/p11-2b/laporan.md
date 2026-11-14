# 11.2b: hapus kotak jawaban AI (P1)

## Perubahan
- `apps/ui/src/components/chat-message-item.tsx`: pembungkus jawaban kini `cursor-pointer rounded-lg` saja. Hapus `-mx-1.5 px-1.5 py-0.5`, border, `bg-surface`, `hover:bg-surface/55`. Logika pilih (`source-answer.ts`, `role=button`, `aria-pressed`, klik/Enter/Spasi) tidak berubah. Fokus keyboard tetap terlihat lewat `:focus-visible` global (`styles.css`, outline 2px `accent`).
- `docs/design/mockup-14b.html` seksi `sources`: `.msel` tanpa latar/garis/padding (diam, hover, `.cur`); teks keterangan keadaan diperbarui. `docs/design/mockup-14b-spec/sources.md` dibangkitkan ulang.

## Uji
- vitest: chat-bubble, app-sidebar, filter `-t answer` (3 berkas, 4 tes) hijau; tidak ada tes yang mengunci kelas lama, jadi tidak ada assert diubah. `tsc --noEmit` bersih. Suite vitest penuh tidak dijalankan.
- `test_docs_sync.py`: 4 tes OK. `node scripts/mockup-spec.mjs` dijalankan.
- `npm run gerbang:mockup -- --section sources --state all --widths 1280,1712 --themes light,dark`: 24 foto mockup + 24 foto Works, `console.json` kosong. Keluaran: `D:\Temp\gerbang-p11-2b\` (di luar repo). Foto hover 1280 terang diperiksa: jawaban tanpa kotak, kartu Sources tampil.
- Belum diuji: pergantian kartu Sources saat jawaban lain diklik (logika tidak diubah; belum ada klik nyata di Electron), PNG tidak di-commit.
