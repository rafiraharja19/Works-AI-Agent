# T9 side chat tidak terbuka setelah muat ulang (R7 goyah)

- Branch: `fase-14b-t9-side-chat-reload` · Status: **berhenti, akar kedua belum terbukti** (lapor ke main chat)

## Temuan
1. **Terbukti, mode A (tes, bukan produk):** `runStrip` mengisi `location.hash = "#/chat?c=…"` lalu `Page.reload` saat boot masih di `/`. Redirect `<Navigate to="/setup">` (routes/index.tsx; seed tanpa provider) menimpa hash, jadi reload memuat `#/setup`. Bukti: dump kegagalan `hash:"#/setup"`, `url:app://works/index.html#/setup`, pesan 0. Perbaikan: tunggu `location.hash` mulai `#/setup` atau `#/chat` sebelum run (kondisi, bukan sleep/retry).
2. **Masih dugaan, mode B (kemungkinan produk):** setelah perbaikan A, R7 masih gagal ~50% (run beruntun, tanpa proses lain). Dari pencatat 20 ms di halaman: (B1) panel terbuka dengan 3 tab di t≈21 ms lalu hilang 20 ms kemudian (`3/w` → `0/-`), hash dan kolom chat tetap; (B2) panel tidak pernah terbuka (`0/-`). Dugaan: store side chat ter-reset kedua kali (`dismissSideChatLocally` / `loadSideChats` ulang karena `conversationId` dari chat-store berkedip null→id setelah muat ulang), `fetchSideChats` memancarkan `panelOpen:false`. Belum dibuktikan (belum ada log emit store).

## Angka run (`WORKS_ONLY_R7=1`, setelah perbaikan A, tanpa instrumen)
- 10 run: 4 hijau 36/36, 6 gagal (tab=0). Run penuh: 140/140, 77/79, 68/70.
- Dengan pencatat 20 ms: 12 run, 1 hijau, 11 gagal. Dengan pencatat MutationObserver: 15/15 hijau (mengubah waktu).
- Sebelum perbaikan (baseline): 5/5 gagal.

## Berikutnya (perlu persetujuan main chat)
Pasang log sementara di `emit()` store + `useSideChatLifecycle` (dengan stack) untuk melihat siapa memanggil reset kedua; perbaiki di produk + tes unit.
