# 11.1o Token MCP menampilkan 4 karakter akhir

Keputusan pemilik 2026-11-13: baris Token di Settings › Developer mengikuti mockup (`••••••••3f9a`).

## Perubahan
- `services/agent/mcp_serve.py`: `rotate_token()` menyimpan `token_last4` di JSON `app_settings` yang sama (tanpa migrasi); `clear_token()` menghapusnya; `get_settings()` mengembalikan `token_last4` (null bila tidak ada). Hash dan `verify()` tidak berubah. Router meneruskan lewat `status()` (tanpa ubah kode router).
- `apps/ui/src/lib/settings-api.ts`: tipe `McpServeStatus.token_last4`.
- `apps/ui/src/components/settings/developer-section.tsx`: `••••••••` + last4; tetap `••••••••` bila null.
- `apps/desktop/scripts/gerbang-mockup.mjs`: keadaan `dev-nyala` membuat token dulu; sakelar Developer mode tidak lagi di-toggle bila sudah nyala (foto gelap sebelumnya salah halaman).
- Tes: `test_mcp_serve.py` (rotate → last4 cocok, clear → null, token lama tanpa last4 → null, status router, token polos tidak ada di DB), `developer-section.test.tsx` (dengan dan tanpa last4).

## Hasil uji
- `run_offline_tests.py`: 5062 tes, 0 gagal, 0 error.
- vitest `src/components/settings`: 195 lulus.
- Electron `npm run gerbang:mockup -- --section settings --state dev-nyala` 1280/1712 terang+gelap, konsol bersih (`console.json` kosong). Works menampilkan `••••••••` + 4 karakter token yang baru dibuat; huruf acak per foto (mockup contoh `3f9a`).

## Foto berdampingan
| | Mockup | Works |
|---|---|---|
| 1280 terang | ![](settings-dev-nyala-light-1280-mockup.png) | ![](settings-dev-nyala-light-1280-works.png) |
| 1280 gelap | ![](settings-dev-nyala-dark-1280-mockup.png) | ![](settings-dev-nyala-dark-1280-works.png) |
| 1712 terang | ![](settings-dev-nyala-light-1712-mockup.png) | ![](settings-dev-nyala-light-1712-works.png) |
| 1712 gelap | ![](settings-dev-nyala-dark-1712-mockup.png) | ![](settings-dev-nyala-dark-1712-works.png) |

## Beda tersisa
Mockup menampilkan server Running, Copy aktif, dan kompresi "Saved 18%"; itu data demo mockup, bukan bagian 11.1o (Works: seed bersih, server Off, Copy nonaktif karena token polos sudah disembunyikan).
