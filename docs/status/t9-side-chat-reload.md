# T9 side chat tidak terbuka setelah muat ulang (R7 goyah)
- Status: selesai (ditutup batch hygiene 2026-12-06)

- Branch: `fase-14b-t9-side-chat-reload` · Status: **selesai, PR terbuka** · Hanya tes yang berubah (tidak ada bug produk).

## Akar (dua, keduanya di tes `apps/desktop/test/side-chat-interaksi.mjs`)
1. **Boot vs hash.** `location.hash = "#/chat?c=…"` + `Page.reload` saat boot masih di `/`; redirect `<Navigate to="/setup">` (routes/index.tsx, seed tanpa provider) menimpa hash, reload memuat `#/setup`. Bukti: dump gagal `hash:"#/setup"`, pesan 0. Perbaikan: tunggu hash `#/setup` atau `#/chat` sebelum run.
2. **Klik saat animasi.** Log `emit()` store (sementara, sudah dihapus): `OPENBTW` → `EMIT tabs=3 open=true` (Ctrl+;, sumber `Object.open`) → 45 ms kemudian `EMIT tabs=3 open=false` dari `onClick` (`setSideChatPanelOpen(false)`). Loop klik "New side chat" memakai koordinat saat panel masih bergeser di animasi masuk (5.8), dan mengenai tombol tutup. Store, pintasan, dan pemulihan tab benar. Perbaikan: `await panelBox()` (pola yang sudah dipakai di tes ini) sebelum loop klik.

## Angka
- Sebelum: 5/5 R7 gagal (baseline); setelah akar 1 saja: 4/10 hijau.
- Sesudah keduanya: `WORKS_ONLY_R7=1` 10/10 hijau (36/36), `side-chat-interaksi` penuh 3/3 hijau (140/140).
- `apps/ui`: typecheck bersih, lint 0 error (31 warning lama), vitest 162 file / 1134 tes lulus.

## Berkas
`apps/desktop/test/side-chat-interaksi.mjs`, `docs/status/t9-side-chat-reload.md`. Tidak ada tes unit baru: tidak ada perubahan kode produk.
